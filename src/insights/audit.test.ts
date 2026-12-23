import { afterEach, describe, it, expect, vi } from 'vitest'
import { today, type Task, type Space, type Evidence } from '../model'
import { seed } from '../testSupport/fixture'
import { validateSpace } from '../validation'
import {
  affected,
  dailyLoad,
  hiddenWorkload,
  impactedTasks,
  load,
  revisionDate,
  risksFor,
  stats,
  syncRisks,
  workloadWeeks,
} from './engine'
import { applyDecision, followUp, forecast, simulate, suggestions } from './recovery'
import { difference, portfolioCSV, repeatProject, savePlan, snapshot } from './planning'
import { validPlanning } from './planValidation'
import { activityCSV, periodSummary } from './reporting'
import {
  approvedDeliverables,
  deliveryTiming,
  handoverHTML,
  planConflicts,
  portfolioGroups,
} from './delivery'
import { reconcile } from '../work/Draft'

function fixture() {
  const db: Space = seed()
  db.type = 'Organisasi'
  const [manager, member, peer, , owner] = db.users
  const [project, other] = db.projects
  const base = db.tasks.find((t) => t.id === 'api')!
  db.tasks = []
  db.events = []
  db.evidence = []
  db.risks = {}
  function task(id: string, patch: Partial<Task> = {}) {
    const t: Task = {
      ...base,
      id,
      title: id,
      description: '',
      blocker: undefined,
      deps: [],
      status: 'Belum mulai',
      progress: 0,
      priority: 'Sedang',
      hours: 2,
      start: today(),
      due: today(4),
      ...patch,
    }
    db.tasks.push(t)
    return t
  }
  function proof(t: Task, patch: Partial<Evidence> = {}) {
    const e: Evidence = {
      id: 'bukti-' + t.id,
      taskId: t.id,
      userId: t.assignee,
      at: Date.now(),
      type: 'Dokumen',
      status: 'Menunggu',
      url: 'https://contoh.test/hasil',
      description: 'Privat',
      ...patch,
    }
    db.evidence.unshift(e)
    return e
  }
  return { db, project, other, manager, member, peer, owner, task, proof }
}

afterEach(() => vi.useRealTimers())

describe('Kelayakan jadwal lintas proyek', () => {
  it('K006 K017 menahan episode yang sama saat anggota melihat sebagian proyek', () => {
    const { db, project, other, manager, member, owner, task } = fixture()
    other.members = [member.id, owner.id]
    other.manager = owner.id
    task('utama', { hours: 8, due: today(6) })
    task('terbatas', {
      projectId: other.id,
      reviewer: owner.id,
      hours: 8,
      start: today(4),
      due: today(6),
    })
    syncRisks(db)
    const current = risksFor(db, project)[0]
    applyDecision(db, owner, current, { action: 'confirm' })
    const hidden = hiddenWorkload(db, new Set([project.id]))
    expect(JSON.stringify(hidden)).not.toMatch(/terbatas|komunitas/)
    const subset: Space = {
      ...db,
      projects: [project],
      tasks: [db.tasks[0]],
      hiddenLoad: hidden,
      risks: Object.fromEntries(Object.entries(db.risks).filter(([, r]) => r.projectId === project.id)),
    }
    expect(load(subset, member, project)).toMatchObject({ hours: 16, projectHours: 8, overload: true })
    expect(stats(subset, project).health).toBe(stats(db, project).health)
    savePlan(subset, project.id, manager, 'Rencana awal')
    for (let i = 0; i < 3; i++) syncRisks(subset)
    expect(risksFor(subset, project)).toMatchObject([{ id: current.id, status: 'Dikonfirmasi' }])
  })
  it('K007 K095 menghitung jam sampai tenggat dan memindahkan bagian hari libur ke hari tersedia', () => {
    const { db, member, project, task } = fixture()
    member.capacity = 14
    member.unavailable = [today(7)]
    const t = task('A', { hours: 6, due: today() })
    expect(workloadWeeks(db, db, member, project, t)[0]).toMatchObject({ shortfall: 4, budget: 2 })
    t.due = today(7)
    expect(workloadWeeks(db, db, member, project, t)).toMatchObject([
      { share: 6, shortfall: 0 },
      { share: 0, shortfall: 0, unavailable: false },
    ])
    expect(dailyLoad(db, member, today(7))).toBe(0)
  })
  it('K018 K019 mencegah persetujuan tanpa konfirmasi dan melihat pemakaian jatah bersama', () => {
    const { db, manager, member, project, task } = fixture()
    const source = task('A', { status: 'Terhambat', blocker: 'Izin' })
    const risk = risksFor(db, project)[0]
    manager.hoursByDate = { [today()]: 1 }
    const option = suggestions(risk, source)[0]
    const input = { ...followUp(project, option, source), hours: 8, due: today() }
    expect(simulate(db, project, source, input)).toMatchObject({ warning: true, shortfall: 7 })
    expect(() =>
      applyDecision(db, manager, risk, { action: 'approve', input, option: option.title, edited: true }),
    ).toThrow(/kapasitas/)
    db.tasks = []
    member.hoursByDate = { [today()]: 2 }
    for (const id of ['B', 'C']) task(id, { status: 'Dikerjakan', hours: 8, progress: 75, due: today() })
    const issues = risksFor(db, project).filter((r) => r.category === 'Tenggat')
    expect(issues).toHaveLength(2)
    expect(issues[0].cause).toContain('Kekurangan 2 jam')
  })
  it('K134 mempertahankan 0,025 jam pada pekan tanpa kapasitas', () => {
    const { db, project, member, task } = fixture()
    task('A', { progress: 95, hours: 0.5, status: 'Dikerjakan' })
    member.unavailable = Array.from({ length: 7 }, (_, i) => today(i))
    expect(load(db, member, project)).toMatchObject({ hours: 0.025, overload: true })
  })
})

describe('Risiko dan peninjauan', () => {
  it('K020 K121 menghitung hubungan penyelesaian dan menjaga arah skor', () => {
    const { db, task, project } = fixture()
    task('utama')
    const sub = task('sub', {
      parentId: 'utama',
      status: 'Terhambat',
      blocker: 'Pemasok',
      due: today(3),
    })
    task('lanjut', { deps: ['utama'] })
    expect(impactedTasks(db.tasks).map((t) => t.id)).toEqual(['utama', 'lanjut'])
    expect(affected(db.tasks, sub.id)).toHaveLength(0)
    const before = stats(db, project)
    expect(before.healthLabel).not.toBe('Sehat')
    sub.due = today(2)
    expect(stats(db, project).health).toBeLessThanOrEqual(before.health)
  })
  it('K021 tidak memecah penanganan ketika kategori hambatan berubah', () => {
    const { db, manager, project, task } = fixture()
    const t = task('A', { status: 'Terhambat', blocker: 'Izin' })
    syncRisks(db)
    const risk = risksFor(db, project)[0]
    const option = suggestions(risk, t)[0]
    applyDecision(db, manager, risk, {
      action: 'approve',
      option: option.title,
      input: followUp(project, option, t),
      edited: false,
    })
    const taskId = db.risks[risk.id].taskId
    const next = task('B', { deps: [t.id] })
    syncRisks(db)
    expect(db.risks[risk.id]).toMatchObject({ category: 'Ketergantungan', taskId, cleared: false })
    next.deps = []
    syncRisks(db)
    expect(db.risks[risk.id]).toMatchObject({ category: 'Hambatan', taskId, cleared: false })
  })
  it('K122 membekukan acuan skor, target dan waktu pada arsip', () => {
    const { db, project, task } = fixture()
    vi.useFakeTimers()
    task('A', { status: 'Dikerjakan', progress: 75 })
    project.status = 'Diarsipkan'
    project.archivedAt = Date.now()
    const before = stats(db, project)
    vi.setSystemTime(new Date(today(9) + 'T12:00:00'))
    expect(stats(db, project)).toEqual(before)
  })
  it('K123 menggunakan tenggat tinjauan, pengiriman terlambat dibedakan dari keputusan', () => {
    const { db, project, task, proof } = fixture()
    const t = task('A', { start: today(-4), status: 'Ditinjau', progress: 100, reviewDue: today(-1) })
    proof(t)
    expect(risksFor(db, project)[0].title).toContain('Tenggat tinjauan')
    t.due = today(-1)
    t.reviewDue = today(2)
    expect(risksFor(db, project)).toHaveLength(0)
  })
  it('K127 K128 K129 mempertahankan penanggung jawab dan menutup jadwal saat pemicu hilang', () => {
    const { db, project, task, manager, owner } = fixture()
    vi.useFakeTimers()
    const source = task('T', { status: 'Terhambat', blocker: 'Izin', due: today(7) })
    const risk = risksFor(db, project)[0]
    const option = suggestions(risk, source)[0]
    applyDecision(db, manager, risk, {
      action: 'approve',
      input: followUp(project, option, source),
      option: option.title,
      edited: false,
    })
    const scheduled = today(2)
    applyDecision(db, owner, risk, { action: 'dismiss', reviewOn: scheduled, reason: 'Rapat' })
    db.tasks[0].status = 'Terverifikasi'
    syncRisks(db)
    expect(db.risks[risk.id].reviewOwnerId).toBe(owner.id)
    vi.setSystemTime(new Date(scheduled + 'T12:00:00'))
    syncRisks(db)
    expect(db.risks[risk.id]).toMatchObject({
      reviewOwnerId: owner.id,
      scheduledFor: scheduled,
      status: 'Terbuka',
    })
    source.status = 'Dikerjakan'
    syncRisks(db)
    expect(db.risks[risk.id].scheduledFor).toBeUndefined()
    expect(db.risks[risk.id].reviewOn).toBeUndefined()
  })
  it('K130 K131 K132 memilih peninjau efektif dan meminta konfirmasi pada bukti opsional', () => {
    const { db, project, task, proof, owner, manager } = fixture()
    const source = task('A', { status: 'Terhambat', blocker: 'Izin' })
    const option = suggestions(risksFor(db, project)[0], source)[1]
    expect(followUp(project, option, source, 0)).toEqual(followUp(project, option, source, 2))
    const link = task('B', { status: 'Ditinjau', progress: 100, title: option.action, due: today(1) })
    const item = proof(link)
    link.delegation = {
      by: manager.id,
      to: owner.id,
      evidenceId: item.id,
      reason: 'Cuti',
      until: today(2),
    }
    const input = { ...followUp(project, option, source), link: link.id }
    expect(simulate(db, project, source, input).reviewer?.id).toBe(owner.id)
    delete link.delegation
    link.required = false
    expect(simulate(db, project, source, input).warning).toBe(true)
  })
  it('K150 memproyeksikan jadwal sesuai tanggal pulih, urutan dan hari libur', () => {
    const { db, member, task } = fixture()
    member.capacity = 14
    member.unavailable = [today(1)]
    const t = task('A', { status: 'Terhambat' })
    task('B', { deps: ['A'] })
    const original = structuredClone(db)
    expect(forecast(db, t, today()).map((r) => r.end)).toEqual([today(), today(2)])
    expect(forecast(db, t, today(3)).map((r) => r.end)).toEqual([today(3), today(4)])
    expect(db).toEqual(original)
  })
})

describe('Laporan tim dan pelanggan', () => {
  it('K022 menggunakan dasar lama dan nilai terbaru per kolom', () => {
    const base = { results: 'A', lessons: 'B', next: 'C', template: false }
    const local = { ...base, lessons: 'D', template: true }
    expect(reconcile(base, local, { ...base, results: 'E' })).toEqual({
      combined: { ...local, results: 'E' },
      conflicts: [],
    })
    expect(reconcile(base, local, { ...base, lessons: 'E' }).conflicts).toEqual(['lessons'])
  })
  it('K135 K136 memisahkan keputusan dan mempertahankan penerimaan sebelum koreksi', () => {
    const { db, project, task, manager, proof } = fixture()
    const t = task('T', { status: 'Perlu revisi' })
    t.comments = [
      { id: 'diskusi', kind: 'Keputusan', userId: manager.id, at: Date.now(), text: 'Pilih A' },
    ]
    proof(t, {
      status: 'Perlu revisi',
      reviewedAt: Date.parse(today(-8) + 'T11:00:00'),
      correctedAt: Date.now(),
    })
    expect(revisionDate(db, t)).toBe(db.evidence[0].correctedAt)
    const report = periodSummary(db, project, [], 7)
    expect(report.prior.done).toHaveLength(1)
    expect(report.done).toHaveLength(0)
    expect(report.plans).toHaveLength(1)
    expect(activityCSV(db, project, report.history)).toContain('Pilih A')
    t.status = 'Terverifikasi'
    t.verifiedAt = Date.now()
    const next = periodSummary(db, project, [], 7)
    expect(next.prior.done).toHaveLength(1)
    expect(next.done).toHaveLength(1)
  })
  it('K138 K139 K140 K195 menyimpan komitmen dan mengekspor penambahan lengkap', () => {
    const { db, project, manager, member, task } = fixture()
    task('A')
    task('B')
    const c = task('C', {
      deps: ['A', 'B'],
      start: today(5),
      due: today(8),
      criteria: ['Cek'],
      description: 'Syarat kerja',
    })
    savePlan(db, project.id, manager, 'Awal')
    const first = project.plans![0]
    c.deps.reverse()
    expect(difference(first, snapshot(project, db.tasks, manager.id, '')).length).toBe(0)
    c.priority = 'Kritis'
    c.reviewDue = today(8)
    c.criteria = ['Syarat baru']
    task('D', { hours: 80, due: today(1) })
    savePlan(db, project.id, manager, 'Tambah')
    const csv = portfolioCSV(db, manager, 7)
    for (const key of ['Syarat baru', 'Kritis', 'Tenggat tinjauan', '80', 'Estimasi jam'])
      expect(csv).toContain(key)
    project.review = {
      at: Date.now(),
      by: manager.id,
      results: 'Ya',
      lessons: 'Ya',
      next: '',
      template: { ...project.plans![1], milestones: project.milestones },
    }
    repeatProject(db, project.id, manager, 'ulang', 'Kegiatan kedua', today(), [member.id])
    expect(db.tasks.find((t) => t.projectId === 'ulang' && t.title === 'C')).toMatchObject({
      priority: 'Kritis',
      criteria: ['Syarat baru'],
      description: 'Syarat kerja',
      progress: 0,
    })
  })
  it('K141 menolak estimasi, tanggal, ID dan siklus yang tidak valid dalam versi', () => {
    const { db, project, manager, task } = fixture()
    task('Induk')
    task('Anak', { parentId: 'Induk' })
    savePlan(db, project.id, manager, 'Awal')
    const version = project.plans![0]
    expect(validPlanning(project)).toBe(true)
    version.tasks.reverse()
    expect(validPlanning(project)).toBe(true)
    for (const change of [
      { hours: -10 },
      { due: today(-2) },
      { deps: ['Hilang'] },
      { deps: ['Induk'] },
      { id: 'Induk' },
    ]) {
      const clone = structuredClone(version)
      Object.assign(
        clone.tasks.find((t) => t.id === 'Anak')!,
        change,
      )
      project.plans = [clone]
      expect(validPlanning(project)).toBe(false)
      expect(() => validateSpace(db)).toThrow(/rencana/)
    }
  })
  it('K142 mengunduh hanya bukti yang dipilih dan tidak menyertakan riwayat privat', () => {
    const { db, project, task, proof } = fixture()
    const t = task('Barang', { title: 'Barang <baru>', status: 'Terverifikasi', verifiedAt: Date.now() })
    const item = proof(t, {
      status: 'Diterima',
      note: 'Privat',
      attachment: { name: 'Rahasia.pdf', data: 'data:application/pdf;base64,YQ==', size: 1 },
    })
    proof(task('Lain', { status: 'Terverifikasi', verifiedAt: Date.now() }), { status: 'Diterima' })
    expect(approvedDeliverables(db, project)).toHaveLength(2)
    const html = handoverHTML(db, project, [item.id], 'Kantor A')
    expect(html).toContain('Barang &lt;baru&gt;')
    expect(html).toContain('Kantor A')
    expect(html).toContain('data:application/pdf')
    expect(html).not.toMatch(/Privat|Rahasia|Lain|Budi|Andi|Eka/)
    item.status = 'Perlu revisi'
    expect(() => handoverHTML(db, project, [item.id], '')).toThrow()
  })
  it('K149 menghitung kapasitas anggota sekali per kelompok dan membatasi rincian proyek', () => {
    const { db, member, task, project, other, manager } = fixture()
    member.division = 'Acara'
    task('A', { hours: 4 })
    task('B', { projectId: other.id, hours: 5, start: today(4), due: today(6) })
    for (const p of [project, other]) p.memberRoles = { [member.id]: 'Relawan' }
    expect(portfolioGroups(db, manager, 'division').find((row) => row.label === 'Acara')).toMatchObject({
      hours: 9,
      capacity: 12,
      people: 1,
    })
    expect(
      portfolioGroups(db, manager, 'function').find((row) => row.label === 'Relawan'),
    ).toMatchObject({ hours: 9, capacity: 12 })
    other.members = [member.id]
    other.manager = 'eka'
    expect(portfolioGroups(db, manager, 'division').find((row) => row.label === 'Acara')?.hours).toBe(4)
  })
  it('K197 memeriksa perubahan, pengaruh pada penerus dan akun tertunda', () => {
    const { db, project, task, member } = fixture()
    task('A')
    task('B', { deps: ['A'] })
    task('C', { deps: ['A'] })
    expect(planConflicts(db, project, new Set(['A'])).result).toHaveLength(2)
    member.pending = true
    expect(planConflicts(db, project, new Set(['A'])).errors).toHaveLength(3)
  })
  it('K198 membedakan janji awal, penyerahan dan verifikasi', () => {
    const { db, project, task, proof, manager } = fixture()
    const t = task('A', {
      start: today(-4),
      due: today(-1),
      status: 'Terverifikasi',
      verifiedAt: Date.now(),
    })
    proof(t, { status: 'Diterima', at: Date.parse(today(-2) + 'T12:00:00') })
    savePlan(db, project.id, manager, 'Awal')
    t.due = today(1)
    task('B')
    expect(deliveryTiming(db, project, true)).toMatchObject([
      { delivery: 'Tepat waktu', approval: 'Terlambat' },
      { delivery: 'Tanpa acuan' },
    ])
    expect(deliveryTiming(db, project, false)[0].approval).toBe('Tepat waktu')
  })
})

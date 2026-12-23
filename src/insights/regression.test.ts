import { afterEach, describe, it, expect, vi } from 'vitest'
import { today, type Task } from '../model'
import { seed } from '../testSupport/fixture'
import { initialData, readData, dataKey, updateSpace } from '../store'
import { parseBackup, validateSpace } from '../validation'
import { load, risksFor, stats, syncRisks, workloadWeeks } from './engine'
import { suggestions, simulate, applyDecision, decisionEvent, followUp } from './recovery'
import { periodSummary, activityCSV, reportedBlocks } from './reporting'
import { savePlan, snapshot, difference, repeatProject, portfolioCSV } from './planning'
import { validPlanning } from './planValidation'

function incident() {
  const db = initialData(seed()).spaces[0]
  const manager = db.users[0],
    project = db.projects[0]
  const source = db.tasks.find((t) => t.id === 'api')!
  const risk = risksFor(db, project).find((r) => r.category === 'Ketergantungan')!
  const option = suggestions(risk, source)[0]
  const input = followUp(project, option, source)
  const approve = { action: 'approve' as const, option: option.title, input, edited: false }
  return { db, project, manager, source, risk, input, approve }
}

afterEach(() => vi.unstubAllGlobals())

describe('Capaian tugas utama dan subtugas', () => {
  it('menghitung target dan progres sekali untuk setiap tugas utama', () => {
    const { db, project, source, input } = incident()
    const parent: Task = { ...source, hours: 3, deps: [], due: today(3), progress: 0 }
    const standalone: Task = {
      ...parent,
      id: 'standalone',
      hours: 2,
      status: 'Terverifikasi',
      progress: 100,
      due: today(),
      verifiedAt: Date.now(),
    }
    const child: Task = { ...standalone, id: 'child', hours: 1, parentId: parent.id }
    db.tasks = [parent, standalone, child]
    const summary = stats(db, project)
    expect(summary).toMatchObject({
      total: 2,
      verified: 1,
      progress: 50,
      plan: 50,
      subtaskTotal: 1,
      subtaskVerified: 1,
      mainHours: 5,
      subtaskHours: 1,
    })
    expect(summary.factors[0].reason).toContain('1 dari 1 target')
    const period = periodSummary(db, project, db.events, 7)
    expect(period.done).toEqual([standalone])
    expect(period.subtasksDone).toEqual([child])
    expect(simulate(db, project, parent, input)).toMatchObject({ oldProgress: 50, newProgress: 33 })
    parent.status = 'Terverifikasi'
    parent.verifiedAt = Date.now()
    parent.progress = 100
    expect(stats(db, project)).toMatchObject({ progress: 100, verified: 2, subtaskVerified: 1 })
  })

  it('menjumlahkan jam induk dan subtugas tanpa menaikkan capaian akhir', () => {
    const { db, project, source } = incident()
    const parent: Task = { ...source, hours: 4, deps: [], progress: 0, due: today(4) }
    const child: Task = { ...parent, id: 'child', parentId: parent.id, hours: 2, due: today() }
    db.tasks = [parent, child]
    const owner = db.users.find((u) => u.id === parent.assignee)!
    expect(load(db, owner, project).projectHours).toBe(6)
    expect(stats(db, project)).toMatchObject({ plan: 0, progress: 0, total: 1, subtaskTotal: 1 })
    child.status = 'Terverifikasi'
    child.progress = 100
    child.verifiedAt = Date.now()
    expect(stats(db, project)).toMatchObject({ progress: 0, verified: 0, subtaskVerified: 1 })
    expect(load(db, owner, project).projectHours).toBe(4)
    const period = periodSummary(db, project, db.events, 7)
    expect(period.done).toHaveLength(0)
    expect(period.subtasksDone).toHaveLength(1)
  })
})

describe('Risiko berulang dan riwayat keputusan', () => {
  it('membuka episode kedua dan ketiga setelah muat ulang dan pemulihan cadangan', () => {
    const { db, manager, project, risk } = incident()
    let space = db
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    })
    for (const index of [2, 3]) {
      const api = space.tasks.find((t) => t.id === 'api')!
      api.status = 'Dikerjakan'
      delete api.blocker
      syncRisks(space)
      api.status = 'Terhambat'
      api.blocker = 'Kontrak berubah'
      syncRisks(space)
      const next = risksFor(space, project).find((r) => r.category === 'Ketergantungan' && r.active)!
      expect(next.id).toBe(risk.id + '~' + index)
      const action = { action: 'confirm' as const }
      space = updateSpace(
        space,
        manager,
        (draft) => applyDecision(draft, manager, next, action),
        decisionEvent(next, action),
      )
      store.set(dataKey, JSON.stringify({ revision: 'episode-' + index, spaces: [space] }))
      const data = readData()
      expect(data.recovery).toBeUndefined()
      expect(data.spaces[0].risks[next.id].status).toBe('Dikonfirmasi')
      space = parseBackup(JSON.stringify({ format: 'TeamOur/1', space: data.spaces[0] }))
      expect(space.risks[next.id].status).toBe('Dikonfirmasi')
    }
  })
  it('menjaga keputusan selama pengarsipan dan tidak menerima tindakan saat dijeda', () => {
    const { db, manager, project, risk } = incident()
    applyDecision(db, manager, risk, { action: 'confirm' })
    const old = structuredClone(db.risks)
    for (const status of ['Diarsipkan', 'Ditunda'] as const) {
      project.status = status
      syncRisks(db)
      expect(db.risks).toEqual(old)
      expect(() => applyDecision(db, manager, risk, { action: 'confirm' })).toThrow(/Aktifkan/)
    }
    project.status = 'Aktif'
    syncRisks(db)
    expect(db.risks[risk.id].status).toBe('Dikonfirmasi')
    expect(Object.keys(db.risks).length).toBe(Object.keys(old).length)
  })
  it('mempertahankan penyebab awal, mengatur ulang pelaku dan waktu saat ditinjau kembali', () => {
    const { db, project, source, risk } = incident()
    const record = db.risks[risk.id]
    Object.assign(record, {
      reviewOn: today(),
      status: 'Diabaikan',
      reason: 'Tunggu hasil',
      userId: 'andi',
      at: Date.now() - 2 * 86400000,
    })
    source.blocker = 'Perubahan kedua'
    syncRisks(db)
    const current = db.risks[risk.id]
    expect(current.initialCause).toBe(risk.cause)
    expect(current.cause).toContain(source.blocker)
    expect(current.userId).toBe('')
    expect(current.reason).toBeUndefined()
    expect(current.at).toBe(Date.parse(today() + 'T00:00:00'))
    source.status = 'Dikerjakan'
    syncRisks(db)
    expect(db.risks[risk.id].initialCause).toBe(risk.cause)
    const summary = periodSummary(db, project, db.events, 7)
    expect(summary.history.some((e) => e.text.includes('Selesai otomatis'))).toBe(true)
    expect(summary.plans).toHaveLength(0)
  })
  it('menerima penanganan berikutnya saat pemicu masih ada dan menyertakan ID pada CSV', () => {
    const { db, manager, project, risk, approve } = incident()
    const next = updateSpace(
      db,
      manager,
      (d) => applyDecision(d, manager, risk, approve),
      decisionEvent(risk, approve),
    )
    const task = next.tasks[0]
    const entry = next.events.find((e) => e.target === 'risks/' + risk.id)!
    expect(entry.taskId).toBe(task.id)
    const csv = activityCSV(next, project, [entry])
    expect(csv).toContain(task.id)
    expect(csv).toContain(risk.id)
    const deadline = risksFor(next, project).find((r) => r.category === 'Tenggat')!
    const link = { ...approve, link: task.id }
    const linked = updateSpace(
      next,
      manager,
      (d) => applyDecision(d, manager, deadline, link),
      decisionEvent(deadline, link),
    )
    expect(linked.events.find((e) => e.target === 'risks/' + deadline.id)?.taskId).toBe(task.id)
    task.status = 'Terverifikasi'
    task.progress = 100
    syncRisks(next)
    expect(next.risks[risk.id]).toMatchObject({ status: 'Dikonfirmasi', taskId: undefined })
    applyDecision(next, manager, risk, approve)
    expect(next.risks[risk.id].taskId).not.toBe(task.id)
    expect(next.risks[risk.id].history?.some((h) => h.taskId === task.id)).toBe(true)
  })
})

describe('Beban dan target', () => {
  it('tetap menghitung satu kejadian setelah hambatan pulih dan mengabaikan komentar', () => {
    const { db, manager, project, source } = incident()
    source.status = 'Dikerjakan'
    db.events = []
    const event = {
      kind: 'Tugas' as const,
      taskId: source.id,
      projectId: project.id,
      text: 'Pekerjaan terhenti',
    }
    const blocked = updateSpace(
      db,
      manager,
      (d) => {
        d.tasks.find((t) => t.id === source.id)!.status = 'Terhambat'
      },
      event,
    )
    const commented = updateSpace(blocked, manager, () => {}, {
      ...event,
      text: 'Komentar tentang tugas terhambat',
    })
    const restored = updateSpace(
      commented,
      manager,
      (d) => {
        d.tasks.find((t) => t.id === source.id)!.status = 'Dikerjakan'
      },
      event,
    )
    expect(reportedBlocks(restored.events, project.id, 0)).toHaveLength(1)
    expect(stats(restored, project).blocked).toBe(0)
  })
  it('mengharuskan konfirmasi untuk tugas tanpa peninjau independen', () => {
    const { db, manager, project, source, risk, input, approve } = incident()
    project.members = project.members.filter((id) => id !== 'eka')
    const sim = simulate(db, project, source, input)
    expect(sim.warning).toBe(true)
    expect(sim.candidate.required).toBe(false)
    expect(() => applyDecision(db, manager, risk, approve)).toThrow()
    expect(simulate(db, project, source, { ...input, assignee: 'citra' }).candidate.required).toBe(true)
  })
  it('memperingatkan 80 jam untuk pekan berikut dengan kapasitas 20 jam', () => {
    const { db, project, manager, source, input } = incident()
    db.tasks = [source]
    project.start = today(7)
    project.due = today(17)
    source.start = today(7)
    source.due = today(15)
    const result = simulate(db, project, source, { ...input, hours: 80, due: today(12) })
    expect(result).toMatchObject({
      warning: true,
      after: { capacity: 20, hours: 80 },
      weeks: [{ week: 1 }],
    })
    expect(workloadWeeks(db, db, manager, project, source).map((w) => w.week)).toEqual([1, 2])
  })
  it('membedakan cuti, pola hari kerja, dan kapasitas kecil', () => {
    const { db, project, manager, source, input } = incident()
    manager.unavailable = [today()]
    const sim = simulate(db, project, source, { ...input, due: today() })
    expect(sim.warning).toBe(true)
    expect(sim.unavailable).toHaveLength(1)
    manager.dailyHours = Array.from({ length: 7 }, (_, i) => (i === new Date().getDay() ? 20 : 0))
    manager.hoursByDate = { [today()]: 3.5 }
    expect(load(db, manager).label).toBe('Tidak tersedia')
    manager.unavailable = []
    expect(load(db, manager).capacity).toBe(3.5)
    delete manager.hoursByDate
    delete manager.dailyHours
    manager.capacity = 0.01
    expect(load(db, manager).capacity).toBe(0.01)
  })
  it('menghitung pembebasan prasyarat terpisah dari kesiapan mulai', () => {
    const { db, project, source, input } = incident()
    const result = simulate(db, project, source, input)
    expect(result.freed).toHaveLength(2)
    expect(result.ready).toHaveLength(0)
  })
  it('menolak tautan tanpa pilihan dan tugas terhambat walaupun judulnya sama', () => {
    const { db, project, source, input } = incident()
    const duplicate = { ...source, id: 'other', deps: [], due: today(1), title: input.title }
    db.tasks.unshift(duplicate)
    expect(simulate(db, project, source, input).problem).toContain('Pilih tugas')
    expect(simulate(db, project, source, { ...input, link: duplicate.id }).problem).toContain(
      'terhambat',
    )
    expect(simulate(db, project, source, { ...input, link: '' }).problem).toBe('')
    duplicate.status = 'Dikerjakan'
    expect(simulate(db, project, source, { ...input, link: duplicate.id }).warning).toBe(true)
    expect(risksFor(db, project).find((r) => r.category === 'Beban kerja')?.source).toBe(source.id)
  })
  it('memisahkan pencapaian target dari penyelesaian lebih awal', () => {
    const { db, project, source } = incident()
    db.tasks = [
      { ...source, status: 'Dikerjakan', due: today(-1), deps: [] },
      { ...source, id: 'early', status: 'Terverifikasi', progress: 100, due: today(7), deps: [] },
    ]
    const result = stats(db, project)
    expect(result.progress).toBe(50)
    expect(result.factors[0].value).toBe(0)
    expect(result.factors[0].reason).toContain('0 dari 1')
  })
  it('mendeteksi tenggat dengan sisa 30 jam serta mengeluarkan antrean tinjauan dari aktivitas', () => {
    const { db, project, source } = incident()
    const t: Task = { ...source, hours: 100, progress: 70, due: today(), deps: [], status: 'Dikerjakan' }
    db.tasks = [t]
    expect(stats(db, project).factors[1].value).toBeLessThan(100)
    t.status = 'Ditinjau'
    expect(stats(db, project).factors[4].value).toBeNull()
  })
  it('tidak menyatakan sehat ketika tugas prioritas sedang menahan jalur kerja', () => {
    const { db, project, source } = incident()
    db.tasks = [
      { ...source, priority: 'Sedang', hours: 4, due: today(5), deps: [] },
      { ...source, id: 'child', status: 'Belum mulai', due: today(7), deps: ['api'], hours: 3 },
    ]
    const result = stats(db, project)
    expect(result.healthLabel).toBe('Perlu perhatian')
    expect(result.health).toBeLessThan(100)
    expect(result.factors[0].value).toBeNull()
  })
})

describe('Versi rencana, portofolio dan evaluasi', () => {
  it('mencatat alasan, membatasi versi identik dan mengekspor hanya proyek terjangkau', () => {
    const { db, project, manager, source } = incident()
    savePlan(db, project.id, manager, 'Kesepakatan tim')
    expect(() => savePlan(db, project.id, manager, 'Duplikat')).toThrow()
    source.hours += 2
    savePlan(db, project.id, manager, 'Revisi kebutuhan')
    expect(difference(project.plans![0], project.plans![1])).toHaveLength(1)
    expect(portfolioCSV(db, manager, 7)).toContain('Revisi kebutuhan')
    project.plans!.forEach((v) => (v.at = Date.now() - 10 * 86400000))
    expect(portfolioCSV(db, manager, 7)).not.toContain('Revisi kebutuhan')
    const member = db.users[2]
    project.members = project.members.filter((id) => id !== member.id)
    expect(portfolioCSV(db, member, 0)).not.toContain('Revisi kebutuhan')
    expect(() => savePlan(db, project.id, member, 'Catatan')).toThrow()
    expect(validPlanning(project)).toBe(true)
    expect(validPlanning({ ...project, plans: [{ ...project.plans![0], tasks: null! }] })).toBe(false)
  })
  it('menyalin struktur tanpa menyalin pekerjaan lama, bukti atau riwayat', () => {
    const { db, project, manager } = incident()
    project.review = {
      results: 'Hasil',
      lessons: 'Perbaikan',
      next: 'Diskusi',
      by: manager.id,
      at: Date.now(),
      template: {
        ...snapshot(project, db.tasks, manager.id, 'Evaluasi'),
        milestones: project.milestones,
      },
    }
    expect(() => repeatProject(db, project.id, manager, 'repeat', 'Proyek ulang', today(), [])).toThrow()
    repeatProject(db, project.id, manager, 'repeat', 'Proyek ulang', today(), ['budi', 'citra'])
    const list = db.tasks.filter((t) => t.projectId === 'repeat')
    expect(list).toHaveLength(project.review.template!.tasks.length)
    expect(
      list.every(
        (t) =>
          !t.progress &&
          !t.comments.length &&
          t.deps.every((id) => list.some((d) => d.id === id && d.due < t.start)),
      ),
    ).toBe(true)
    expect(new Set(list.map((t) => t.assignee)).size).toBe(2)
    expect(() => validateSpace(db)).not.toThrow()
  })
})

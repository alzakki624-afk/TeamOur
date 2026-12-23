import { describe, expect, it } from 'vitest'
import { seed } from '../testSupport/fixture'
import { today, type Task, type Space, type Evidence } from '../model'
import { risksFor, stats, load, syncRisks } from './engine'
import { applyDecision, decisionEvent, forecast, simulate } from './recovery'
import {
  approvedDeliverables,
  reconcileSelection,
  recordHandover,
  deliveryTiming,
  handoverHTML,
  portfolioGroups,
} from './delivery'
import { validPlanning } from './planValidation'
import { savePlan } from './planning'
import { agenda, waitingEvidence } from './reporting'

function fixture() {
  const db: Space = seed()
  const [manager, member, peer, , owner] = db.users
  const project = db.projects[0]
  const sample = db.tasks.find((t) => t.id === 'api')!
  db.projects = [project]
  db.events = []
  db.evidence = []
  db.tasks = []
  db.risks = {}
  member.capacity = 14
  member.division = 'Operasi'
  manager.division = 'Manajemen'
  owner.division = 'Direksi'
  function task(id: string, patch: Partial<Task> = {}) {
    const value: Task = {
      ...sample,
      id,
      title: id,
      start: today(),
      due: today(8),
      assignee: member.id,
      reviewer: manager.id,
      deps: [],
      hours: 1,
      updated: Date.now(),
      status: 'Belum mulai',
      progress: 0,
      priority: 'Sedang',
      blocker: undefined,
      ...patch,
    }
    db.tasks.push(value)
    return value
  }
  function proof(task: Task, at = Date.now()) {
    const evidence: Evidence = {
      id: 'e' + task.id,
      userId: task.assignee,
      taskId: task.id,
      at,
      type: 'Dokumen',
      status: 'Menunggu',
      description: 'Internal',
      url: 'https://example.org/file',
    }
    db.evidence.push(evidence)
    return evidence
  }
  function result(id: string) {
    const t = task(id, { status: 'Terverifikasi', progress: 100, verifiedAt: Date.now() })
    const item = proof(t)
    item.status = 'Diterima'
    item.reviewedAt = Date.now()
    return item
  }
  const issue = () => risksFor(db, project).find((r) => r.active)!
  return { db, project, manager, owner, member, peer, task, proof, result, issue }
}

describe('Waktu keputusan dan jadwal pemulihan', () => {
  it('D126 memakai tenggat tinjauan yang tersimpan dalam versi acuan', () => {
    const { db, project, manager, task, proof } = fixture()
    const t = task('t', {
      start: today(-3),
      due: today(3),
      reviewDue: today(-1),
      status: 'Terverifikasi',
      verifiedAt: Date.now(),
    })
    const e = proof(t, Date.parse(today(-2) + 'T12:00:00'))
    e.status = 'Diterima'
    e.reviewedAt = Date.now()
    savePlan(db, project.id, manager, 'Awal')
    t.reviewDue = today(2)
    expect(deliveryTiming(db, project, true)[0]).toMatchObject({
      delivery: 'Tepat waktu',
      approval: 'Terlambat',
      approvalLate: 1,
      reviewDue: today(-1),
    })
    expect(deliveryTiming(db, project, false)[0].approval).toBe('Tepat waktu')
  })
  it('D127 D132 memakai kalender dan urutan yang sama meski data dibalik', () => {
    const { task, db, project, manager, peer } = fixture()
    const z = task('source', { status: 'Terhambat', assignee: peer.id })
    task('long', { deps: [z.id], hours: 6, due: today(7) })
    task('short', { deps: [z.id], due: today(1) })
    const rows = forecast(db, z, today())
    db.tasks.reverse()
    expect(forecast(db, z, today())).toEqual(rows)
    expect(rows.find((r) => r.task.id === 'short')).toMatchObject({ start: today(1), end: today(1) })
    const scenario = simulate(db, project, z, {
      title: 'Tindakan',
      description: '',
      due: today(1),
      recoveryOn: today(),
      hours: 1,
      assignee: manager.id,
    })
    expect(scenario.freed).toHaveLength(2)
    expect(scenario.ready).toHaveLength(0)
    expect(scenario.forecast.find((r) => r.task.id === 'short')!.start! > today()).toBe(true)
  })
  it('D128 memperhitungkan keputusan yang lebih lambat dari tugas sumber', () => {
    const { task, db, project, proof } = fixture()
    const z = task('source', { status: 'Terhambat' })
    const linked = task('next', {
      status: 'Ditinjau',
      progress: 100,
      due: today(3),
      reviewDue: today(9),
    })
    proof(linked)
    const sim = simulate(db, project, z, { ...linked, link: linked.id })
    expect(sim.margin).toBe(-1)
    expect(sim.problem).toContain('tinjauan')
  })
  it('D129 mendeteksi kekurangan 4 jam walau pekan memiliki sisa kapasitas', () => {
    const { task, db, project, member, issue } = fixture()
    const future = task('future', { priority: 'Kritis', hours: 12, start: today(3), due: today(6) })
    expect(load(db, member).overload).toBe(false)
    expect(issue().cause).toContain('Kekurangan 4 jam')
    expect(stats(db, project).health).toBeLessThan(100)
    future.hours = 8
    expect(risksFor(db, project).filter((r) => r.active)).toHaveLength(0)
  })
  it('D133 memisahkan hambatan menyeluruh dari kelancaran target', () => {
    const { db, task, project } = fixture()
    task('stop', { status: 'Terhambat', priority: 'Rendah' })
    expect(stats(db, project)).toMatchObject({ stalled: true, healthLabel: 'Perlu perhatian' })
    expect(stats(db, project).health).toBeLessThan(100)
    task('available')
    expect(stats(db, project).stalled).toBe(false)
  })
  it('D135 menampilkan kebutuhan enam menit tanpa membulatkan menjadi satu jam', () => {
    const { member, task, issue } = fixture()
    member.unavailable = [today()]
    task('last', { due: today(), status: 'Dikerjakan', progress: 90 })
    expect(issue().cause.match(/6 menit/g)).toHaveLength(2)
  })
})

describe('Tanggung jawab dan portofolio', () => {
  it('D130 D140 D147 memisahkan peninjau efektif, pelaksana dan usia tunggakan', () => {
    const { db, project, task, proof, manager, owner } = fixture()
    const t = task('check', { status: 'Ditinjau', progress: 100, reviewDue: today(-1) })
    const e = proof(t, Date.parse(today(-8) + 'T12:00:00'))
    t.delegation = { evidenceId: e.id, by: manager.id, to: owner.id, until: today(2), reason: 'Cuti' }
    const groups = (view: 'responsible' | 'affected') =>
      portfolioGroups(db, owner, 'division', view).filter((r) => r.risks)
    expect(groups('responsible').map((r) => r.label)).toEqual(['Direksi'])
    expect(groups('affected').map((r) => r.label)).toEqual(['Operasi'])
    expect(agenda(db, project)[0]).toMatchObject({ owner: owner.name, due: today(-1) })
    expect(waitingEvidence(db, project, Date.parse(today(-6) + 'T00:00:00'))).toEqual({
      recent: [],
      backlog: [t],
      oldest: e.at,
    })
  })
  it('D131 D148 mengunci janji sampai dialihkan secara eksplisit dan dituntaskan', () => {
    const { db, project, manager, owner, task, issue } = fixture()
    task('blocked', { status: 'Terhambat' })
    applyDecision(db, manager, issue(), { action: 'dismiss', reason: 'Perlu waktu', reviewOn: today(1) })
    expect(() => applyDecision(db, owner, issue(), { action: 'reopen' })).toThrow()
    const rec = db.risks[issue().id]
    rec.reviewOn = today()
    rec.scheduledFor = today()
    syncRisks(db)
    applyDecision(db, owner, issue(), { action: 'confirm' })
    expect(issue()).toMatchObject({ scheduledFor: today(), reviewOwnerId: manager.id })
    const action = { action: 'transfer', to: owner.id, name: owner.name } as const
    expect(decisionEvent(issue(), action).mentions).toEqual([owner.id])
    applyDecision(db, owner, issue(), action)
    expect(issue().reviewOwnerId).toBe(owner.id)
    expect(issue().history?.at(-1)?.text).toContain(owner.name)
    applyDecision(db, owner, issue(), { action: 'reviewed' })
    expect(risksFor(db, project)[0].scheduledFor).toBeUndefined()
  })
  it('D134 menjumlahkan jam pecahan sebelum pembulatan', () => {
    const { db, project, owner, task } = fixture()
    for (let i = 0; i < 3; i++) {
      const p = i ? { ...project, id: 'p' + i } : project
      if (i) db.projects.push(p)
      task('t' + i, { projectId: p.id, due: today(6), hours: 0.5, progress: 50, status: 'Dikerjakan' })
    }
    expect(portfolioGroups(db, owner, 'division').find((r) => r.label === 'Operasi')?.hours).toBe(0.75)
  })
  it('D136 menampilkan konflik lintas fungsi dari kapasitas pribadi yang sama', () => {
    const { db, project, owner, task, member } = fixture()
    project.memberRoles = { [member.id]: 'Dev' }
    db.projects.push({ ...project, id: 'q', memberRoles: { [member.id]: 'Ops' } })
    for (const p of db.projects) task('task' + p.id, { projectId: p.id, due: today(6), hours: 8 })
    const functions = portfolioGroups(db, owner, 'function').filter((g) => g.hours > 0)
    expect(functions).toHaveLength(2)
    for (const group of functions)
      expect(group).toMatchObject({ shared: 1, short: 2, free: 0, hours: 8 })
  })
  it('D149 mempertahankan dua risiko bernama sama dengan ID berbeda', () => {
    const { db, task, owner } = fixture()
    for (const id of ['a', 'b']) task(id, { title: 'Konfirmasi', start: today(-2), due: today(-1) })
    const major = portfolioGroups(db, owner, 'division').find((r) => r.label === 'Operasi')!.major
    expect(new Set(major.map((r) => r.id)).size).toBe(2)
  })
})

describe('Serah terima berkas', () => {
  it('D143 membatalkan pilihan ketika salah satu persetujuan dikoreksi', () => {
    const { db, manager, project, result } = fixture()
    result('satu')
    const old = result('dua')
    const selected = approvedDeliverables(db, project)
    old.status = 'Perlu revisi'
    const next = reconcileSelection(approvedDeliverables(db, project), selected)
    expect(next.valid.map((r) => r.title)).toEqual(['satu'])
    expect(next.removed.map((r) => r.title)).toEqual(['dua'])
    expect(() => recordHandover(db, project.id, manager.id, { sent: selected })).toThrow()
  })
  it('D146 memisahkan pratinjau, pengiriman dan penerimaan per versi dengan izin pengelola', () => {
    const { db, project, manager, owner, member, result } = fixture()
    result('hasil')
    const selected = approvedDeliverables(db, project)
    expect(
      handoverHTML(
        db,
        project,
        selected.map((r) => r.id),
        '',
      ),
    ).toContain('Versi 1')
    expect(project.handovers).toBeUndefined()
    expect(() => recordHandover(db, project.id, member.id, { sent: selected })).toThrow()
    recordHandover(db, project.id, manager.id, { sent: selected })
    const entry = project.handovers![0]
    expect(entry.sentBy).toBe(manager.id)
    expect(entry.receivedAt).toBeUndefined()
    recordHandover(db, project.id, owner.id, { received: entry.id, note: 'Sesuai' })
    expect(entry).toMatchObject({ receivedBy: owner.id, note: 'Sesuai', items: [{ version: 1 }] })
    expect(validPlanning(project)).toBe(true)
    entry.items[0].version = 0
    expect(validPlanning(project)).toBe(false)
  })
})

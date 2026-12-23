import { describe, it, expect } from 'vitest'
import { seed } from '../testSupport/fixture'
import { today } from '../model'
import { activityCSV, agenda, eventActors, periodSummary } from './reporting'
import { risksFor, syncRisks } from './engine'
import { riskMatches, projectMargin } from './riskSummary'
describe('Laporan proyek', () => {
  it('memisahkan janji tiap risiko pada satu sumber dan mengurutkan tanggal', () => {
    const db = seed()
    const project = db.projects[0]
    syncRisks(db)
    const source = db.tasks.find((t) => t.id === 'api')!
    const issues = risksFor(db, project).filter((r) => r.active && r.source === source.id)
    expect(issues.length).toBeGreaterThanOrEqual(2)
    const manager = db.users.find((u) => u.id === project.manager)!
    const owner = db.users.find((u) => u.role === 'Owner')!
    Object.assign(db.risks[issues[0].id], { scheduledFor: today(3), reviewOwnerId: manager.id })
    Object.assign(db.risks[issues[1].id], { scheduledFor: today(1), reviewOwnerId: owner.id })
    const rows = agenda(db, project).filter((r) => r.task.id === source.id && r.issue?.scheduledFor)
    expect(rows.map((r) => [r.issue?.id, r.owner, r.due])).toEqual([
      [issues[1].id, owner.name, today(1)],
      [issues[0].id, manager.name, today(3)],
    ])
    const matches = riskMatches(db, db.tasks, risksFor(db, project), owner.name)
    expect(matches.has(issues[1].id)).toBe(true)
  })
  it('membedakan acara otomatis, mantan anggota, zona dan waktu ISO', () => {
    const db = seed()
    const person = db.users.pop()!
    db.formerUsers = [person]
    const actor = eventActors(db)
    expect(actor(person.id)).toBe(person.name)
    expect(actor('')).toBe('Sistem')
    const at = Date.parse('2026-04-01T09:30:24.210Z')
    const event = { ...db.events[0], projectId: db.projects[0].id, userId: person.id, at }
    const csv = activityCSV(db, db.projects[0], [event])
    expect(csv).toContain('2026-04-01T09:30:24.210Z')
    expect(csv).toContain(Intl.DateTimeFormat().resolvedOptions().timeZone)
    expect(csv).toContain(person.name)
  })
  it('membedakan akhir jalur dari tenggat dan ketidakpastian', () => {
    expect(projectMargin(today(), [{ end: today(4) }, { end: today(-2) }])).toBe(
      '4 hari melewati tenggat proyek',
    )
    expect(projectMargin(today(), [{ end: today(-3) }])).toBe('3 hari sebelum tenggat proyek')
    expect(projectMargin(today(), [{ end: today() }])).toBe('Tepat di tenggat proyek')
    expect(projectMargin(today(), [{ end: null }])).toBe('Selisih belum pasti')
  })
  it('membedakan keputusan dan catatan yang dibuat setelah verifikasi', () => {
    const db = seed()
    const project = db.projects[0]
    const old = Date.parse(today(-10) + 'T10:00:00')
    const recent = Date.parse(today(-1) + 'T10:00:00')
    const events = db.events.slice(0, 3)
    Object.assign(events[0], { kind: 'Keputusan', at: recent })
    Object.assign(events[1], { kind: 'Risiko', at: recent })
    Object.assign(events[2], { at: old })
    db.tasks.find((t) => t.id === 'req')!.updated = recent
    db.evidence.forEach((e) => {
      if (e.status !== 'Diterima') return
      const task = db.tasks.find((t) => t.id === e.taskId)!
      task.verifiedAt = e.taskId === 'req' ? old : recent
      e.reviewedAt = task.verifiedAt
    })
    const report = periodSummary(db, project, events, 7)
    expect(report.history).toHaveLength(2)
    expect(report.plans).toHaveLength(2)
    expect(report.done).toHaveLength(2)
    expect(report.prior.done).toHaveLength(1)
    expect(report.prior.history).toHaveLength(1)
  })
  it('memisahkan kedua periode tepat pada tengah malam lokal', () => {
    const db = seed()
    const at = Date.parse(today(-6) + 'T00:00:00')
    const task = db.tasks.find((t) => t.id === 'db')!
    task.verifiedAt = at - 1
    expect(periodSummary(db, db.projects[0], [], 7).prior.done).toContain(task)
    task.verifiedAt = at
    const report = periodSummary(db, db.projects[0], [], 7)
    expect(report.prior.done).not.toContain(task)
    expect(report.done).toContain(task)
  })
  it('menjaga lingkup ekspor dan mengutip nilai bebas dengan aman', () => {
    const db = seed()
    const events = db.events.slice(0, 2)
    events[0].text = '=SUM(1,2) "contoh"'
    events[1].projectId = db.projects[1].id
    const data = activityCSV(db, db.projects[0], events)
    expect(data).toContain("'=SUM(1,2)")
    expect(data).toContain('""contoh""')
    expect(data).not.toContain(events[1].text)
  })
})

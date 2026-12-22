import { describe, it, expect } from 'vitest'
import { seed } from '../seed'
import { today } from '../model'
import { activityCSV, periodSummary } from './reporting'
describe('Laporan proyek', () => {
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
      if (e.status === 'Diterima') e.reviewedAt = e.taskId === 'req' ? old : recent
    })
    const report = periodSummary(db, project, events, 7)
    expect(report.history).toHaveLength(2)
    expect(report.plans).toHaveLength(2)
    expect(report.done).toHaveLength(2)
    expect(report.prior.done).toHaveLength(1)
    expect(report.prior.history).toHaveLength(1)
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

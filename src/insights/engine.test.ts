import { describe, expect, it } from 'vitest'
import { seed } from '../testSupport/fixture'
import { today } from '../model'
import { affected, impactedTasks, verificationDate, load, risksFor, stats, syncRisks } from './engine'
import { applyDecision, decisionEvent, followUp, simulate, suggestions } from './recovery'
import { updateSpace } from '../store'

describe('Indikator proyek', () => {
  it('menghasilkan ringkasan dari tugas dan kapasitas Aurora', () => {
    const db = seed()
    const project = db.projects[0]
    const summary = stats(db, project)
    expect(summary).toMatchObject({
      health: 70,
      plan: 25,
      elapsed: 45,
      progress: 25,
      blocked: 1,
      pending: 1,
      risks: 3,
      revision: 1,
    })
    expect(summary.factors.map((factor) => factor.value)).toEqual([100, 12, 90, 60, 100])
    expect(db.users.map((user) => load(db, user, project).hours)).toEqual([18, 15, 8, 3.5, 10.7])
    expect(load(db, db.users[1], project)).toMatchObject({ percent: 125, label: 'Berlebih' })
    expect(affected(db.tasks, 'api').map((t) => t.id)).toEqual([
      'integration',
      'auth',
      'testing',
      'deploy',
    ])
  })

  it('menangani kapasitas kosong dan proyek baru tanpa skor semu', () => {
    const db = seed()
    db.users.forEach((u) => {
      u.capacity = 0
    })
    expect(load(db, db.users[0], db.projects[0])).toMatchObject({ percent: 0, label: 'Belum diatur' })
    expect(stats(db, db.projects[0]).factors[2].value).toBeNull()
    expect(stats(db, db.projects[1])).toMatchObject({ healthLabel: 'Data belum cukup', risks: 0 })
  })

  it('menghitung ulang saat tugas ditinjau lalu diverifikasi', () => {
    const db = seed()
    const task = db.tasks.find((t) => t.id === 'plan')!
    task.status = 'Terverifikasi'
    expect(stats(db, db.projects[0])).toMatchObject({ progress: 33, pending: 0 })
  })

  it('menutup risiko saat pemicu hilang dan membuka ulang bila hambatan kembali', () => {
    const db = seed()
    const project = db.projects[0]
    syncRisks(db)
    syncRisks(db)
    expect(Object.keys(db.risks)).toHaveLength(3)
    const api = db.tasks.find((t) => t.id === 'api')!
    api.status = 'Terverifikasi'
    api.progress = 100
    syncRisks(db)
    expect(
      risksFor(db, project)
        .filter((r) => r.active)
        .map((r) => r.source)
        .sort(),
    ).toEqual(['auth', 'deploy', 'testing'])
    expect(
      risksFor(db, project)
        .filter((r) => r.source === 'api')
        .every((r) => r.status === 'Selesai'),
    ).toBe(true)
    api.status = 'Terhambat'
    api.progress = 40
    syncRisks(db)
    expect(stats(db, project).risks).toBe(3)
  })
})

describe('Pemulihan', () => {
  it('mencegah persetujuan oleh anggota serta menolak alasan kosong', () => {
    const db = seed()
    const risk = risksFor(db, db.projects[0])[0]
    expect(() => applyDecision(db, db.users[2], risk, { action: 'confirm' })).toThrow()
    expect(() =>
      applyDecision(db, db.users[0], risk, { action: 'dismiss', reviewOn: today(1), reason: '  ' }),
    ).toThrow()
    applyDecision(db, db.users[0], risk, {
      action: 'dismiss',
      reviewOn: today(1),
      reason: 'Jadwal berubah',
    })
    syncRisks(db)
    expect(stats(db, db.projects[0]).risks).toBe(3)
    expect(db.risks[risk.id]).toMatchObject({ reason: 'Jadwal berubah', status: 'Diabaikan' })
  })

  it('membuat satu tugas dan jejak keputusan hanya setelah persetujuan', () => {
    const db = seed()
    const manager = db.users[0]
    const project = db.projects[0]
    const risk = risksFor(db, project)[0]
    const options = suggestions(
      risk,
      db.tasks.find((t) => t.id === risk.source)!,
    )
    const input = followUp(
      project,
      options[0],
      db.tasks.find((t) => t.id === risk.source)!,
    )
    applyDecision(db, manager, risk, { action: 'reject', option: options[1].title })
    syncRisks(db)
    expect(db.risks[risk.id].rejected).toEqual([options[1].title])
    expect(db.tasks).toHaveLength(12)
    const approve = {
      action: 'approve',
      option: options[0].title,
      input: { ...input, due: today(1), assignee: 'citra' },
      edited: true,
    } as const
    const next = updateSpace(
      db,
      manager,
      (draft) => applyDecision(draft, manager, risk, approve),
      decisionEvent(risk, approve),
    )
    expect(next.tasks).toHaveLength(13)
    expect(next.tasks[0]).toMatchObject({
      assignee: 'citra',
      title: 'Sepakati kontrak API',
      due: today(1),
    })
    expect(next.risks[risk.id]).toMatchObject({
      taskId: next.tasks[0].id,
      status: 'Tindakan direncanakan',
    })
    expect(next.events[0]).toMatchObject({
      kind: 'Keputusan',
      projectId: project.id,
      target: 'risks/' + risk.id,
    })
    expect(() => applyDecision(next, manager, risk, approve)).toThrow()
  })
})
describe('Regresi keputusan dan riwayat', () => {
  it('menghitung risiko dan beban per periode, termasuk proyek lain', () => {
    const db = seed(),
      project = db.projects[0],
      user = db.users[1]
    const api = db.tasks.find((t) => t.id === 'api')!
    expect(load(db, user, project, 1).hours).toBe(10)
    db.tasks.push({ ...api, projectId: db.projects[1].id, id: 'bantuan', hours: 5, progress: 0 })
    expect(load(db, user, project)).toMatchObject({ projectHours: 15, hours: 20, capacity: 12 })
    user.unavailable = Array.from({ length: 7 }, (_, day) => today(day))
    expect(load(db, user, project)).toMatchObject({
      capacity: 0,
      label: 'Tidak tersedia',
      overload: true,
    })
    api.status = 'Dikerjakan'
    api.due = today(-1)
    expect(impactedTasks(db.tasks)).toHaveLength(4)
    expect(risksFor(db, project).find((r) => r.category === 'Ketergantungan')?.related).toHaveLength(4)
  })
  it('memakai waktu verifikasi dan mempertahankan revisi saat ada perubahan progres', () => {
    const db = seed(),
      project = db.projects[0]
    const task = db.tasks.find((t) => t.id === 'req')!
    const copy = db.tasks.find((t) => t.id === 'copy')!
    const before = stats(db, project)
    task.updated = Date.now()
    copy.status = 'Dikerjakan'
    copy.progress = 60
    expect(verificationDate(db, task)).toBeLessThan(Date.now() - 7 * 86400000)
    expect(stats(db, project)).toMatchObject({ revision: 1, health: before.health })
  })
  it('membedakan episode berulang dan mencatat pembatalan tugas', () => {
    const db = seed(),
      project = db.projects[0]
    syncRisks(db)
    const source = db.tasks.find((t) => t.id === 'api')!
    const initial = risksFor(db, project).find((r) => r.category === 'Ketergantungan')!
    const option = suggestions(initial, source)[0]
    const input = followUp(project, option, source)
    const decision = { action: 'approve' as const, option: option.title, input, edited: false }
    expect(simulate(db, project, source, input).freed).toHaveLength(2)
    expect(() =>
      applyDecision(db, db.users[0], initial, { ...decision, input: { ...input, due: today(3) } }),
    ).toThrow()
    expect(db.tasks).toHaveLength(12)
    applyDecision(db, db.users[0], initial, decision)
    const taskId = db.tasks[0].id
    const second = risksFor(db, project).find((r) => r.category === 'Tenggat' && r.source === 'api')!
    expect(() => applyDecision(db, db.users[0], second, decision)).toThrow()
    applyDecision(db, db.users[0], second, { ...decision, link: taskId })
    expect(db.tasks).toHaveLength(13)
    source.status = 'Dikerjakan'
    syncRisks(db)
    source.status = 'Terhambat'
    syncRisks(db)
    const current = risksFor(db, project).find((r) => r.category === 'Ketergantungan' && r.active)!
    expect(current.id).not.toBe(initial.id)
    expect(db.risks[initial.id]).toMatchObject({ status: 'Selesai', taskId })
    expect(db.risks[initial.id].history?.at(-1)?.text).toContain('otomatis')
    db.tasks.shift()
    syncRisks(db)
    expect(db.risks[second.id].taskId).toBeUndefined()
    expect(db.risks[second.id].status).toBe('Dikonfirmasi')
    expect(db.risks[second.id].history?.at(-1)?.text).toContain('dibatalkan')
  })
})

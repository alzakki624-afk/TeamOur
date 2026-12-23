import { expect, test } from 'vitest'
import { today, type Evidence, type Task } from '../model'
import { seed } from '../testSupport/fixture'
import {
  compareActions,
  needsAttention,
  pendingProofs,
  resolveScope,
  reviewQueue,
} from './dashboardActions'

test('Tugas yang belum dimulai masuk antrean pada hari tenggat', () => {
  const task: Task = { ...seed().tasks[0], status: 'Belum mulai', due: today(), priority: 'Kritis' }
  expect(needsAttention(task)).toBe(true)
  expect(needsAttention({ ...task, due: today(1) })).toBe(false)
  expect(needsAttention({ ...task, due: today(-1) })).toBe(true)
  expect(needsAttention({ ...task, status: 'Terverifikasi' })).toBe(false)
})

test('Tugas lewat tenggat didahulukan sebelum antrean dipotong', () => {
  const task: Task = { ...seed().tasks[0], status: 'Belum mulai', due: today(-1), priority: 'Kritis' }
  const review: Task = { ...task, status: 'Ditinjau', reviewDue: today(5) }
  const other: Task = { ...task, priority: 'Sedang' }
  const rows = [review, review, review, review, other, task].sort(compareActions)
  expect(rows[0]).toBe(task)
  expect(rows[1]).toBe(other)
})

test('Urutan kiriman tidak mengubah penerima delegasi atau waktu tinjauan', () => {
  const db = seed()
  const task = db.tasks.find((t) => t.id === 'plan')!
  const latest = db.evidence.find((e) => e.taskId === task.id)!
  const old: Evidence = { ...latest, id: 'lama', status: 'Perlu revisi', at: latest.at - 2000 }
  task.delegation = {
    by: task.reviewer,
    to: 'eka',
    evidenceId: latest.id,
    until: today(1),
    reason: 'Cuti',
  }
  for (const items of [
    [latest, old],
    [old, latest],
  ]) {
    const proofs = pendingProofs(items)
    expect(proofs.get(task.id)).toBe(latest)
    expect(reviewQueue([task], task.reviewer, proofs)).toEqual([])
    expect(reviewQueue([task], 'eka', proofs)).toEqual([task])
  }
})

test('Filter arsip dipulihkan dengan anggota yang masih terdaftar', () => {
  const db = seed()
  const project = { ...db.projects[0], status: 'Diarsipkan' as const, members: [db.users[0].id] }
  const saved = { project: project.id, member: db.users[0].id, archives: false }
  const scope = resolveScope(saved, [project], db.users)
  expect(scope).toMatchObject({ ...saved, archives: true })
  expect(scope.message).toContain('Arsip disertakan')
  expect(resolveScope({ ...saved, member: db.users[1].id }, [project], db.users).member).toBe('')
  expect(resolveScope(saved, [], db.users).project).toBe('')
})

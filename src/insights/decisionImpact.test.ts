import { expect, it } from 'vitest'
import { seed } from '../testSupport/fixture'
import { today, type Task } from '../model'
import { decisionImpact } from './decisionImpact'
import { reviewTiming } from './reviewTiming'

const db = seed()
const [project] = db.projects
const first = db.tasks.find((t) => t.id === 'plan')!
const item = db.evidence.find((e) => e.taskId === first.id)!
const proof = { ...first, deps: [] }
const next: Task = {
  ...proof,
  id: 'print',
  title: 'Cetak',
  start: today(),
  status: 'Belum mulai',
  deps: [proof.id],
}

it('hanya memperkirakan dampak di proyek terpilih tanpa menulis data', () => {
  const tasks = [proof, next, { ...next, id: 'private', projectId: 'other' }]
  const state = decisionImpact(project, tasks, proof.id)
  expect(state.before.progress).toBe(0)
  expect(state.after.progress).toBe(50)
  expect(state.next.map((n) => n.task.id)).toEqual(['print'])
  expect(state.next[0].ready).toBe(true)
  expect(proof.status).toBe('Ditinjau')
})
it('tidak menggandakan prasyarat, menambah progres induk, atau membuka pekerjaan terlalu dini', () => {
  const tasks: Task[] = [
    { ...proof, parentId: next.id },
    next,
    { ...next, id: 'other', deps: [proof.id, 'missing'] },
    { ...next, id: 'future', start: today(1) },
    { ...next, id: 'blocked', status: 'Terhambat' },
  ]
  const state = decisionImpact(project, tasks, proof.id)
  expect(state.after.progress).toBe(0)
  expect(state.next.filter((t) => t.ready).map((t) => t.task.id)).toEqual([next.id])
  expect(state.next.find((t) => t.task.id === 'other')?.other).toBe(1)
  expect(state.next.find((t) => t.task.id === 'future')?.later).toBe(today(1))
})
it('menghubungkan keputusan gabungan hanya jika semua bukti terbaru menunggu', () => {
  const second = { ...proof, id: 'second' }
  const secondItem = { ...item, id: 'second-item', taskId: second.id }
  const tasks = [proof, second, { ...next, deps: [proof.id, second.id] }]
  const both = [item, secondItem]
  const result = reviewTiming(project, tasks, both, false, Date.now())
  expect(result.joint.map((group) => group.items)).toEqual([both])
  expect(result.queue.every((entry) => entry.next.length === 0)).toBe(true)
  expect(reviewTiming(project, tasks, [item], false, Date.now()).joint).toEqual([])
  expect(reviewTiming(project, tasks, both, true, Date.now()).joint).toEqual([])
  expect(
    reviewTiming(
      project,
      tasks,
      [...both, { ...item, id: 'changed', at: item.at + 1, status: 'Perlu revisi' }],
      false,
      Date.now(),
    ).joint,
  ).toEqual([])
})

import { expect, it } from 'vitest'
import { type Evidence, type Task, today } from '../model'
import { seed } from '../testSupport/fixture'
import { elapsed, reviewTiming } from './reviewTiming'

const db = seed()
const [project] = db.projects
const review = db.tasks.find((task) => task.id === 'plan')!
const item = db.evidence.find((row) => row.taskId === review.id)!
const now = Date.now()
const hour = 3_600_000

it('menghitung median keputusan pertama dari versi sah pada satu proyek', () => {
  const old: Evidence = { ...item, at: now - 8 * hour, status: 'Perlu revisi' }
  const other = { ...review, id: 'other', projectId: 'other' }
  const { history, median, queue } = reviewTiming(
    project,
    [review, other],
    [
      { ...old, id: 'a', reviewedAt: now - 7 * hour },
      { ...old, id: 'b', reviewedAt: now - 4 * hour, correctedAt: now },
      { ...old, id: 'c', reviewedAt: now + 1 },
      { ...old, id: 'd', reviewedAt: old.at - 1 },
      { ...old, id: 'e', taskId: other.id, reviewedAt: now },
      { ...item, id: 'f', taskId: other.id },
      item,
    ],
    false,
    now,
  )
  expect(history.map((row) => row.item.id)).toEqual(['b', 'a'])
  expect(median).toBe(2.5 * hour)
  expect(elapsed(median!)).toBe('2 jam 30 menit')
  expect(queue.map((row) => row.duration)).toEqual([now - item.at])
})

it('menunjukkan hanya pekerjaan yang benar-benar siap setelah persetujuan dan mengikuti delegasi', () => {
  const next: Task = { ...review, status: 'Belum mulai', start: today(), id: 'next', deps: [review.id] }
  const parent = { ...next, id: 'parent', deps: [] }
  const delegated = {
    ...review,
    parentId: parent.id,
    delegation: {
      by: review.reviewer,
      to: 'citra',
      until: today(),
      evidenceId: item.id,
      reason: 'Cuti',
    },
  }
  const tasks: Task[] = [
    delegated,
    parent,
    next,
    { ...next, id: 'multi', deps: [review.id, next.id] },
    { ...next, id: 'later', start: today(1) },
    { ...next, id: 'blocked', status: 'Terhambat' },
  ]
  const { queue, median } = reviewTiming(project, tasks, [item], false, now)
  expect(queue[0].reviewer).toBe('citra')
  expect(queue[0].next.map((task) => task.id)).toEqual(['parent', 'next'])
  expect(median).toBeUndefined()
  expect(reviewTiming(project, tasks, [item], true, now).queue[0].next).toEqual([])
  expect(
    reviewTiming({ ...project, status: 'Ditunda' }, tasks, [item], false, now).queue[0].next,
  ).toEqual([])
})

it('menjaga versi dan ketergantungan 10.000 tugas saat antrean besar', () => {
  const tasks: Task[] = []
  const evidence: Evidence[] = []
  const day = today()
  for (let i = 0; i < 5000; i++) {
    const id = 'review-' + i
    tasks.push(
      { ...review, id, deps: [] },
      { ...review, id: 'next-' + i, status: 'Belum mulai', start: day, deps: [id] },
    )
    evidence.push(
      { ...item, id: 'new-' + i, taskId: id, at: now - i * 1000 },
      {
        ...item,
        id: 'old-' + i,
        taskId: id,
        status: 'Perlu revisi',
        at: now - 4 * hour,
        reviewedAt: now - 2 * hour,
      },
    )
  }
  const { queue, median, history } = reviewTiming(project, tasks, evidence, false, now)
  expect(queue).toHaveLength(5000)
  expect(history).toHaveLength(5000)
  expect(median).toBe(2 * hour)
  expect(queue[0].item.id).toBe('new-4999')
  expect(queue.every(({ task, next }) => next.length === 1 && next[0].deps[0] === task.id)).toBe(true)
})

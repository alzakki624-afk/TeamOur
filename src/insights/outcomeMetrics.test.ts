import { expect, it } from 'vitest'
import { seed } from '../testSupport/fixture'
import { calendarPath, indicators, beforeDeadline } from './outcomeMetrics'
import type { Task } from '../model'
const db = seed()
const day = '2026-12-24'
const [a, b] = db.users.map((u) => Object.assign(u, { capacity: 56, dailyHours: Array(7).fill(8) }))
const t: Task = {
  ...db.tasks[0],
  id: 'first',
  title: 'Bahan',
  deps: [],
  progress: 0,
  status: 'Belum mulai',
  hours: 8,
  start: day,
  due: '2026-12-30',
  parentId: undefined,
  assignee: a.id,
}
const p = { ...t, id: 'second', title: 'Foto', assignee: b.id }
it('jalur paralel dan penundaan tidak menggandakan jam', () => {
  expect(calendarPath(db, [p, t], day).end).toBe(day)
  expect(calendarPath(db, [{ ...p, assignee: a.id }, t], day).end).toBe('2026-12-25')
  const linked = { ...p, deps: [t.id] }
  expect(calendarPath(db, [linked, t], day, t.id, 2)).toMatchObject({
    path: ['Bahan', 'Foto'],
    end: '2026-12-27',
  })
  expect(calendarPath(db, [linked, { ...t, deps: [p.id] }], day).blocked).toBeTruthy()
})
it('jam sesudah tenggat, jam terlewat dan hari cuti dikecualikan', () => {
  const empty = { ...db, tasks: [] }
  const now = new Date(2026, 11, 24, 10, 30)
  expect(beforeDeadline(empty, a, day, 14, 8, now)?.spare).toBe(3.5)
  expect(beforeDeadline(empty, { ...a, unavailable: [day] }, day, 17, 8, now)?.spare).toBe(0)
  expect(beforeDeadline(empty, a, day, 8, 9, now)?.spare).toBe(0)
  expect(beforeDeadline(empty, a, '2026-12-23', 17, 8, now)).toBeNull()
})
it('bobot sebagian, jam yang belum dicatat dan durasi invalid tidak menjadi nol', () => {
  const done: Task = { ...p, status: 'Terverifikasi' }
  const measures = [{ task: t.id, weight: 1, hours: 7 }]
  expect(indicators([done, t], measures, db)).toMatchObject({
    percent: null,
    recorded: 0,
    reviewMinutes: null,
  })
  const evidence = [20, 40, -1].map((time) => ({
    ...db.evidence[0],
    taskId: t.id,
    at: 1e6,
    reviewedAt: 1e6 + time * 60000,
  }))
  expect(
    indicators(
      [done, t, { ...t, id: 'sub', parentId: t.id }],
      [...measures, { task: p.id, weight: 3, hours: 6 }],
      { ...db, evidence },
    ),
  ).toMatchObject({
    tasks: 2,
    percent: 75,
    recorded: 1,
    actual: 6,
    estimate: 8,
    reviewed: 2,
    reviewMinutes: 30,
  })
})

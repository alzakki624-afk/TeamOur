import { expect, it } from 'vitest'
import { today, type Task } from '../model'
import { seed } from '../testSupport/fixture'
import { reviewTiming } from './reviewTiming'
import { handoffLoad, reviewPlan } from './reviewPlan'

const db = seed()
const [project] = db.projects
const first = db.tasks.find((t) => t.id === 'plan')!
const item = db.evidence.find((e) => e.taskId === first.id)!
const pending = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => ({ ...first, id, deps: [] }))
const files = pending.map((t) => ({ ...item, taskId: t.id, id: 'file' + t.id }))
const next = (id: string, deps: string[], due = today()): Task => ({
  ...first,
  id,
  deps,
  start: today(),
  status: 'Belum mulai',
  due,
  progress: 0,
})
function simulate(tasks: Task[], archived = false) {
  return reviewTiming(project, [...pending, ...tasks], files, archived, Date.now())
}

it('menguji dampak sendiri dan gabungan tanpa memutuskan bukti', () => {
  const queue = simulate([next('p', ['a', 'b', 'a']), next('q', ['b', 'c']), next('r', ['a', 'b', 'c'])])
  const { plans } = reviewPlan(queue, 'deadline')
  expect(plans.map((p) => p.count)).toEqual([0, 1, 3])
  expect(plans[2].reviews.map((r) => r.affected.length)).toEqual([2, 3, 2])
  expect(reviewPlan(queue, 'deadline', 'fileb').plans[2].count).toBe(0)
  expect(files.every((e) => e.status === 'Menunggu')).toBe(true)
})

it('membedakan tenggat dari volume dan menghormati jadwal serta pengarsipan', () => {
  const tasks = [
    next('later', ['a'], today(1)),
    next('more', ['a'], today(2)),
    next('late', ['b'], today(-1)),
    { ...next('future', ['c']), start: today(2) },
    { ...next('blocked', ['c']), status: 'Terhambat' as const },
    { ...next('hidden', ['b']), projectId: 'another' },
    next('missing', ['e', 'absent']),
  ]
  const timing = simulate(tasks)
  expect(reviewPlan(timing, 'count').plans[0].count).toBe(2)
  expect(reviewPlan(timing, 'deadline').plans[0].tasks[0].id).toBe('late')
  expect(reviewPlan(timing, 'deadline').plans[2].reviews).toHaveLength(2)
  expect(reviewPlan(simulate(tasks, true), 'deadline').plans[2].count).toBe(0)
})

it('tidak mengklaim tiga keputusan cukup jika empat syarat belum terpenuhi', () => {
  const result = reviewPlan(simulate([next('wait', ['a', 'b', 'c', 'd'])]), 'count')
  expect(result.minimum).toBe(4)
  expect(result.plans.every((p) => p.count === 0)).toBe(true)
})

it('mencocokkan seluruh pilihan dengan enumerasi independen pada 80 jaringan prasyarat', () => {
  let state = 28
  const random = () => (state = (state * 16807) % 2147483647)
  const subsets = Array.from({ length: 128 }, (_, mask) =>
    pending.filter((_, i) => mask & (1 << i)).map((t) => t.id),
  )
  const day = today()
  const tomorrow = today(1)
  for (let n = 0; n < 80; n++) {
    const tasks = Array.from({ length: 24 }, (_, i) =>
      next('out' + i, subsets[1 + (random() % 127)], random() % 2 ? day : tomorrow),
    )
    const queue = simulate(tasks)
    const skip = n % 2 ? 'a' : ''
    const options = subsets
      .filter((ids) => ids.length <= 3 && !ids.includes(skip))
      .map((ids) => {
        const opened = tasks.filter((t) => t.deps.every((id) => ids.includes(id)))
        return {
          count: opened.length,
          urgent: opened.filter((t) => t.due === day).length,
          size: ids.length,
        }
      })
    for (const mode of ['deadline', 'count'] as const) {
      const { plans } = reviewPlan(queue, mode, skip ? 'filea' : '', day)
      plans.forEach((p, i) => {
        const sorted = options
          .filter((o) => o.size <= i + 1)
          .sort(
            (a, b) =>
              (mode === 'deadline' ? b.urgent - a.urgent : b.count - a.count) ||
              b.count - a.count ||
              b.urgent - a.urgent ||
              a.size - b.size,
          )
        expect({ count: p.count, urgent: p.urgent, size: p.reviews.length }).toEqual(sorted[0])
      })
    }
  }
})

it('tidak menjumlahkan dua kali beban hari ini dan memperhitungkan jam privat', () => {
  const user = { ...db.users[0], capacity: 28, unavailable: [], dailyHours: undefined, hoursByDate: {} }
  const task = { ...next('out', ['a']), assignee: user.id, hours: 3 }
  const space = { ...db, users: [user], tasks: [task], hiddenLoad: { [user.id]: { [today()]: 2 } } }
  expect(handoffLoad(space, user.id)).toEqual({ capacity: 4, hours: 5, overloaded: true })
  expect(
    handoffLoad({ ...space, users: [{ ...user, unavailable: [today()] }] }, user.id)?.capacity,
  ).toBe(0)
  expect(handoffLoad(space, 'unknown')).toBeUndefined()
})

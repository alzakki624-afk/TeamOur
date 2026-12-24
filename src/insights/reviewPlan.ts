import { today, type Space, type Task } from '../model'
import { available, dailyLoad } from './engine'
import type { reviewTiming } from './reviewTiming'

type Timing = Pick<ReturnType<typeof reviewTiming>, 'queue' | 'joint'>
type Target = { task: Task; needs: number[] }
export type Focus = 'deadline' | 'count'
type Score = { count: number; urgent: number }

function rank(a: Score, b: Score, focus: Focus) {
  return focus === 'deadline'
    ? b.urgent - a.urgent || b.count - a.count
    : b.count - a.count || b.urgent - a.urgent
}

// Each eligible task has exactly one set of outstanding proofs. Index those
// sets once so testing a group of three needs at most seven lookups.
export function reviewPlan({ queue, joint }: Timing, focus: Focus, skip = '', date = today()) {
  const positions = new Map(queue.map(({ item }, i) => [item.id, i]))
  const groups = new Map<string, Score>()
  const targets: Target[] = []
  const pairs = new Map<number, Set<number>>()
  const singles = new Set<number>()
  const triples: number[][] = []
  const excluded = positions.get(skip)
  const add = (task: Task, needs: number[]) => {
    if (needs.some((i) => i === excluded || i < 0)) return
    needs.sort((a, b) => a - b)
    targets.push({ task, needs })
    if (needs.length > 3) return
    const key = needs.join()
    let group = groups.get(key)
    if (!group) {
      group = { count: 0, urgent: 0 }
      groups.set(key, group)
      const [a, b] = needs
      if (needs.length === 1) singles.add(a)
      else if (needs.length === 3) triples.push(needs)
      else {
        if (!pairs.has(a)) pairs.set(a, new Set())
        if (!pairs.has(b)) pairs.set(b, new Set())
        pairs.get(a)!.add(b)
        pairs.get(b)!.add(a)
      }
    }
    group.count++
    if (task.due <= date) group.urgent++
  }
  queue.forEach(({ next }, i) => next.forEach((task) => add(task, [i])))
  joint.forEach(({ task, items }) =>
    add(
      task,
      items.map((item) => positions.get(item.id) ?? -1),
    ),
  )

  const best = Array.from({ length: 3 }, () => ({ indices: [] as number[], count: 0, urgent: 0 }))
  const consider = (indices: number[]) => {
    indices.sort((a, b) => a - b)
    const option = { indices, count: 0, urgent: 0 }
    const sum = (key: string) => {
      const group = groups.get(key)
      if (group) {
        option.count += group.count
        option.urgent += group.urgent
      }
    }
    for (const i of indices) {
      sum(String(i))
      for (const j of indices) if (j > i) sum(i + ',' + j)
    }
    if (indices.length === 3) sum(indices.join())
    for (let slot = indices.length - 1; slot < 3; slot++) {
      const previous = best[slot]
      const order =
        rank(option, previous, focus) ||
        indices.length - previous.indices.length ||
        indices.reduce((cmp, i, j) => cmp || i - previous.indices[j], 0)
      if (order < 0) best[slot] = option
    }
  }
  // An optimum is a set of independent singles, an explicit triple, or a pair
  // plus its best independent neighbour or another pair sharing a proof.
  const standalone = [...singles]
    .sort((a, b) => rank(groups.get(String(a))!, groups.get(String(b))!, focus) || a - b)
    .slice(0, 3)
  standalone.forEach((_, i) => consider(standalone.slice(0, i + 1)))
  triples.forEach(consider)
  for (const [a, adjacent] of pairs) {
    for (const b of adjacent) {
      if (a >= b) continue
      consider([a, b])
      const extra = standalone.find((i) => i !== a && i !== b)
      if (extra !== undefined) consider([a, b, extra])
      for (const c of adjacent) if (c > b) consider([a, b, c])
      for (const c of pairs.get(b)!) if (c !== a) consider([a, b, c])
    }
  }
  const plans = best.map(({ indices, ...score }) => {
    const ready = targets.filter(({ needs }) => needs.every((i) => indices.includes(i)))
    const reviews = indices.map((i) => ({
      ...queue[i],
      affected: ready.filter(({ needs }) => needs.includes(i)).map(({ task }) => task),
    }))
    const tasks = ready.map(({ task }) => task).sort((a, b) => a.due.localeCompare(b.due))
    return { ...score, reviews, tasks }
  })
  const minimum = targets.reduce((min, t) => Math.min(min, t.needs.length), Infinity)
  return { plans, minimum }
}

export function handoffLoad(db: Space, assignee: string, day = today()) {
  const person = db.users.find((u) => u.id === assignee && !u.pending)
  if (!person) return
  // Newly ready tasks are already in the schedule. Adding their hours again
  // would double count demand, especially for work shared across projects.
  const capacity = available(person, day, day)
  const hours = dailyLoad(db, person, day)
  return { capacity, hours, overloaded: hours > capacity + 1e-6 }
}

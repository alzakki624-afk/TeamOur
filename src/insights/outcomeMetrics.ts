import { today, type Space, type Task, type User } from '../model.ts'
import { available, daysBetween, scheduledHours, remaining } from './engine.ts'

export interface Measurement {
  kind?: string
  task: string
  weight?: number
  hours?: number
}
export type Snapshot = ReturnType<typeof indicators>
export const round = (v: number) => Math.round(v * 100) / 100
const dayAt = (start: string, offset: number) =>
  new Date(Date.parse(start) + offset * 86400000).toISOString().slice(0, 10)

export function indicators(tasks: Task[], measures: Measurement[], db: Space, day = today()) {
  const main = tasks.filter((t) => !t.parentId)
  const values = new Map(measures.map((v) => [v.task, v]))
  const ids = new Set(tasks.map((t) => t.id))
  let weight = 0,
    earned = 0,
    actual = 0,
    estimate = 0,
    recorded = 0,
    weighted = 0
  for (const t of main) {
    const v = values.get(t.id)
    if (v?.weight && v.weight > 0) {
      weight += v.weight
      weighted++
      if (t.status === 'Terverifikasi') earned += v.weight
    }
    if (t.status === 'Terverifikasi' && v?.hours != null && v.hours >= 0) {
      actual += v.hours
      estimate += t.hours
      recorded++
    }
  }
  const proofs = db.evidence.filter((e) => ids.has(e.taskId))
  const minutes = proofs
    .flatMap((e) => (e.reviewedAt && e.reviewedAt >= e.at ? [(e.reviewedAt - e.at) / 60000] : []))
    .sort((a, b) => a - b)
  const middle = Math.floor(minutes.length / 2)
  return {
    tasks: main.length,
    done: main.filter((t) => t.status === 'Terverifikasi').length,
    weighted,
    weight: round(weight),
    earned: round(earned),
    percent: weight > 0 && weighted === main.length ? round((earned * 100) / weight) : null,
    actual: round(actual),
    estimate: round(estimate),
    recorded,
    overdue: main.filter((t) => t.due < day && t.status !== 'Terverifikasi').length,
    changes: proofs.filter((e) => e.status === 'Perlu revisi').length,
    waiting: proofs.filter((e) => e.status === 'Menunggu').length,
    reviewed: minutes.length,
    reviewMinutes: minutes.length
      ? round((minutes[middle] + minutes[Math.floor((minutes.length - 1) / 2)]) / 2)
      : null,
  }
}

export function calendarPath(db: Space, tasks: Task[], now = today(), delayId = '', delayDays = 0) {
  const active = tasks.filter((t) => t.status !== 'Terverifikasi')
  const byId = new Map(active.map((t) => [t.id, t]))
  const users = new Map(db.users.map((u) => [u.id, u]))
  const booked = new Map<string, Map<number, number>>()
  const last = new Map<string, { end: number; prior?: string }>()
  const visit = (t: Task, seen: Set<string>): number => {
    const hit = last.get(t.id)
    if (hit) return hit.end
    if (seen.has(t.id) || seen.size > 400) return Infinity
    seen.add(t.id)
    let prior: string | undefined
    let start = Math.max(0, daysBetween(now, t.start))
    for (const id of t.deps) {
      const parent = byId.get(id)
      if (!parent) continue
      const end = visit(parent, seen)
      if (end >= start) {
        start = end
        prior = id
      }
    }
    seen.delete(t.id)
    const user = users.get(t.assignee)
    if (!user || !Number.isFinite(start)) return Infinity
    const assignments = booked.get(user.id) ?? new Map<number, number>()
    booked.set(user.id, assignments)
    let left = remaining(t)
    let cursor = start + (delayId === t.id ? delayDays : 0)
    for (; left > 0.000001 && cursor < 730; cursor++) {
      const day = dayAt(now, cursor)
      const used = assignments.get(cursor) ?? 0
      const hours = Math.min(left, Math.max(0, available(user, day, day) - used))
      assignments.set(cursor, used + hours)
      left -= hours
    }
    const end = left > 0.000001 || cursor > 730 ? Infinity : cursor
    last.set(t.id, { end, prior })
    return end
  }
  let finish = 0,
    tail: string | undefined
  for (const t of active.sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id))) {
    const end = visit(t, new Set())
    if (!Number.isFinite(end)) return { end: null, path: [], blocked: t.title }
    if (end > finish) {
      finish = end
      tail = t.id
    }
  }
  const path: string[] = []
  while (tail) {
    path.unshift(byId.get(tail)!.title)
    tail = last.get(tail)?.prior
  }
  return { end: finish ? dayAt(now, finish - 1) : null, path, blocked: null }
}

// Count only the intersection of the local shift and the remaining deadline window.
export function beforeDeadline(
  db: Space,
  user: User,
  end: string,
  hour: number,
  shift: number,
  now = new Date(),
) {
  const from = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')
  const span = daysBetween(from, end)
  if (!Number.isFinite(span) || span < 0 || span > 730) return null
  let hours = 0,
    booked = 0
  for (let i = 0; i <= span; i++) {
    const day = dayAt(from, i)
    const start = i === 0 ? Math.max(shift, now.getHours() + now.getMinutes() / 60) : shift
    const stop = Math.min(i === span ? hour : 24, shift + available(user, day, day))
    const usable = Math.max(0, stop - start)
    if (usable > 0) {
      hours += usable
      booked += Math.min(usable, scheduledHours(db, user, day, day))
    }
  }
  return { hours: round(hours), booked: round(booked), spare: round(Math.max(0, hours - booked)) }
}

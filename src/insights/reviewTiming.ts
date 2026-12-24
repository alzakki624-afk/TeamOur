import { effectiveReviewer, today, type Evidence, type Project, type Task } from '../model'
import { readyToday } from '../work/schedule'
import { evidenceQueue } from '../work/workflow'
import { actionDue } from './engine'
import { pendingRequirements } from './decisionImpact'

export function elapsed(ms: number) {
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 1) return 'kurang dari semenit'
  if (minutes < 60) return minutes + ' menit'
  const hours = Math.floor(minutes / 60)
  return hours < 24
    ? hours + ' jam' + (minutes % 60 ? ' ' + (minutes % 60) + ' menit' : '')
    : Math.floor(hours / 24) + ' hari' + (hours % 24 ? ' ' + (hours % 24) + ' jam' : '')
}

export function reviewTiming(
  project: Project,
  tasks: Task[],
  items: Evidence[],
  archived: boolean,
  now: number,
) {
  const scoped = tasks.filter((task) => task.projectId === project.id)
  const byId = new Map(scoped.map((task) => [task.id, task]))
  const { evidence, latest } = evidenceQueue(scoped, items)
  const history = evidence
    .flatMap((item) => {
      const end = item.reviewedAt
      if (
        item.status === 'Menunggu' ||
        end === undefined ||
        !(item.at > 0 && item.at <= end && end <= now)
      )
        return []
      return [{ item, task: byId.get(item.taskId)!, end, duration: end - item.at }]
    })
    .sort((a, b) => b.end - a.end)
  const times = history.map((row) => row.duration).sort((a, b) => a - b)
  const middle = Math.floor(times.length / 2)
  const median = times.length ? (times[middle] + times[times.length - 1 - middle]) / 2 : undefined

  const missing = pendingRequirements(scoped)
  const pending = new Map(
    latest
      .filter((item) => item.status === 'Menunggu' && byId.get(item.taskId)?.status === 'Ditinjau')
      .map((item) => [item.taskId, item]),
  )
  const joint: { task: Task; items: Evidence[] }[] = []
  const released = new Map<string, Task[]>()
  for (const task of scoped) {
    const blockers = missing.get(task.id)!
    if (archived || !blockers.size || !readyToday(task, [], project)) continue
    if (blockers.size > 1) {
      const ids = [...blockers]
      if (ids.every((id) => pending.has(id)))
        joint.push({ task, items: ids.map((id) => pending.get(id)!) })
      continue
    }
    const [id] = blockers
    const list = released.get(id) ?? []
    list.push(task)
    released.set(id, list)
  }
  const date = today()
  const queue = latest
    .flatMap((item) => {
      const task = byId.get(item.taskId)!
      if (item.status !== 'Menunggu' || task.status !== 'Ditinjau') return []
      return [
        {
          task,
          item,
          reviewer: effectiveReviewer(task, item.id, date),
          late: actionDue(task) < date,
          duration: item.at > 0 && item.at <= now ? now - item.at : undefined,
          next: released.get(task.id) ?? [],
        },
      ]
    })
    .sort(
      (a, b) =>
        Number(b.late) - Number(a.late) ||
        b.next.length - a.next.length ||
        (b.duration ?? -1) - (a.duration ?? -1),
    )
  joint.sort((a, b) => a.task.due.localeCompare(b.task.due) || a.items.length - b.items.length)
  return { history, median, queue, joint }
}

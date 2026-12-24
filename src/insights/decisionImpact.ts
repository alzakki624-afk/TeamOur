import { today, type Project, type Task } from '../model'
import { completion } from './engine'
import { readyToday } from '../work/schedule'

// A child can also be an explicit prerequisite. Count its verification only once.
export function pendingRequirements(scoped: Task[]) {
  const verified = new Set(scoped.filter((t) => t.status === 'Terverifikasi').map((t) => t.id))
  const missing = new Map(scoped.map((t) => [t.id, new Set(t.deps.filter((id) => !verified.has(id)))]))
  for (const task of scoped) {
    if (task.parentId && !verified.has(task.id)) missing.get(task.parentId)?.add(task.id)
  }
  return missing
}

export function decisionImpact(project: Project, all: Task[], id: string) {
  const tasks = all.filter((t) => t.projectId === project.id)
  const before = completion(tasks)
  const after = completion(tasks.map((t) => (t.id === id ? { ...t, status: 'Terverifikasi' } : t)))
  const missing = pendingRequirements(tasks)
  const day = today()
  const next = tasks
    .flatMap((task) => {
      const needs = missing.get(task.id)!
      if (!needs.has(id) || task.status === 'Terverifikasi' || task.status === 'Ditinjau') return []
      const ready = needs.size === 1 && readyToday(task, [], project)
      const start = task.startedOn ?? task.start
      return [{ task, ready, other: needs.size - 1, later: start > day ? start : undefined }]
    })
    .sort((a, b) => Number(b.ready) - Number(a.ready) || a.task.due.localeCompare(b.task.due))
  return { before, after, next }
}

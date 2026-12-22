import type { Task } from '../model'

export const needsRevision = (task: Task) => task.status === 'Perlu revisi' || !!task.revisionPending

export function validRevisionHours(hours: number) {
  return (
    Number.isFinite(hours) &&
    hours >= 0.01 &&
    hours <= 9999.99 &&
    Math.abs(hours * 100 - Math.round(hours * 100)) < 1e-7
  )
}

export function remaining(task: Task) {
  if (needsRevision(task) && task.revisionHours !== undefined) return task.revisionHours
  return (task.hours * Math.max(0, 100 - task.progress)) / 100
}

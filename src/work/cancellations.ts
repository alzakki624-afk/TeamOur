import { today, type Space, type Task, type Project } from '../model'
import { checkAllocation, scheduleWarnings } from './schedule'
import { isLocked, validateTask } from './workflow'

export function canCancel(db: Space, task: Task) {
  return (
    !isLocked(task) &&
    !db.tasks.some((t) => t.deps.includes(task.id) || t.parentId === task.id) &&
    !db.evidence.some((e) => e.taskId === task.id)
  )
}

export function cancellableSeries(db: Space, selected: Task) {
  if (!selected.seriesId || !canCancel(db, selected)) return []
  return db.tasks
    .filter(
      (t) =>
        t.projectId === selected.projectId &&
        t.seriesId === selected.seriesId &&
        t.id !== selected.id &&
        t.start > selected.start &&
        t.start >= today() &&
        t.status === 'Belum mulai' &&
        !t.progress &&
        !t.deps.length &&
        !t.parentId &&
        canCancel(db, t),
    )
    .sort((a, b) => a.start.localeCompare(b.start))
}

export function cancelTasks(db: Space, selected: Task[], by: string, reason: string, batchId?: string) {
  if (!reason.trim() || !selected.length) throw Error('Tugas dan alasan pembatalan harus diisi.')
  const ids = new Set(selected.map((t) => t.id))
  const current = db.tasks.filter((t) => ids.has(t.id))
  if (
    current.length !== selected.length ||
    current.some((t) => !canCancel(db, t) || selected.find((x) => x.id === t.id)?.updated !== t.updated)
  )
    throw Error('Daftar tugas berubah. Tinjau kembali pembatalan.')
  const at = Date.now()
  db.cancelled ??= []
  db.cancelled.unshift(...current.map((task) => ({ task, by, reason: reason.trim(), at, batchId })))
  db.tasks = db.tasks.filter((t) => !ids.has(t.id))
}

export function restorePreview(db: Space, project: Project, tasks: Task[]) {
  const combined = [...db.tasks, ...tasks]
  for (const task of tasks) {
    const problem = validateTask(task, project, db.users, combined)
    if (problem) return { problem: task.title + ' · ' + problem.message, warnings: [], overview: [] }
  }
  const allocation = checkAllocation(db, project, tasks)
  const warnings = [
    ...tasks.filter((t) => t.due < today()).map((t) => t.title + ' sudah lewat tenggat.'),
    ...scheduleWarnings(db.tasks, tasks),
    ...allocation.warnings,
  ]
  return { problem: '', warnings, overview: allocation.overview }
}

export function restoreTasks(space: Space, project: Project, tasks: Task[]) {
  const ids = new Set(tasks.map((t) => t.id))
  if (
    ids.size !== tasks.length ||
    space.tasks.some((t) => ids.has(t.id)) ||
    !tasks.every(
      (t) =>
        t.projectId === project.id &&
        space.cancelled?.some((c) => c.task.id === t.id && c.task.projectId === project.id),
    )
  )
    throw Error('Daftar pembatalan berubah. Periksa kembali tugas yang dipilih.')
  const { problem } = restorePreview(space, project, tasks)
  if (problem) throw Error(problem)
  space.tasks.unshift(...tasks.map((t) => ({ ...t, updated: Date.now() })))
  space.cancelled = space.cancelled?.filter((entry) => !ids.has(entry.task.id))
}

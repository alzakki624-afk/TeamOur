import { canManageProject, type Priority, type Session } from '../model'
import { isLocked, isWritable } from '../work/workflow'
import { fold } from '../knowledge/library'
export function accessKey(s: Session) {
  return JSON.stringify([
    s.db.id,
    s.me.id,
    s.me.role,
    !!s.me.pending,
    !!s.db.archived,
    s.canManage,
    s.project?.id,
    s.projects.map((p) => [p.id, p.status, canManageProject(s.me, p)]).sort(),
  ])
}
export type PriorityDraft = {
  task: string
  title: string
  project: string
  before: Priority
  after: Priority
  at: number
  key: string
}
export function parsePriority(line: string) {
  const match =
    /^(?:tolong )?(?:ubah|ganti|atur) prioritas (?:tugas )?(.+?) (?:menjadi|ke|jadi) (rendah|sedang|tinggi|kritis)$/i.exec(
      fold(line),
    )
  if (!match) return
  return { name: match[1], priority: (match[2][0].toUpperCase() + match[2].slice(1)) as Priority }
}
export function priorityPreview(s: Session, taskId: string, after: Priority): PriorityDraft | undefined {
  const task = s.db.tasks.find((t) => t.id === taskId)
  const p = s.projects.find((p) => p.id === task?.projectId)
  if (
    !task ||
    !p ||
    s.sheet?.type !== 'advice' ||
    s.db.archived ||
    s.me.pending ||
    !s.canManage ||
    !canManageProject(s.me, p) ||
    !isWritable(p) ||
    isLocked(task) ||
    task.priority === after ||
    !s.db.users.some((u) => u.id === s.me.id && !u.pending && u.role === s.me.role)
  )
    return
  return {
    task: task.id,
    title: task.title,
    project: p.name,
    before: task.priority,
    after,
    at: task.updated,
    key: accessKey(s),
  }
}
export function commitPriority(s: Session, draft: PriorityDraft) {
  const current = priorityPreview(s, draft.task, draft.after)
  if (!current || JSON.stringify(current) !== JSON.stringify(draft)) return
  const task = s.db.tasks.find((t) => t.id === draft.task)!
  const updated = Math.max(Date.now(), task.updated + 1)
  if (
    !s.save(
      (db) => {
        const t = db.tasks.find((t) => t.id === draft.task)
        if (!t || t.updated !== draft.at || t.priority !== draft.before || isLocked(t))
          throw Error('Tugas sudah berubah.')
        t.priority = draft.after
        t.updated = updated
      },
      {
        kind: 'Tugas',
        taskId: draft.task,
        projectId: task.projectId,
        text:
          'mengubah prioritas ' +
          task.title +
          ' dari ' +
          draft.before +
          ' ke ' +
          draft.after +
          ' melalui asisten',
      },
    )
  )
    return
  return { ...draft, before: draft.after, after: draft.before, at: updated }
}

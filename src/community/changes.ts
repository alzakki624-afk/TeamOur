import { type EventLog, type Space, type User, type Change, uid, dateLabel } from '../model'
import { recipientsFor } from './inbox'

export function describeChanges(before: Space, after: Space, me: User, change: Change) {
  const original = new Map(before.tasks.map((t) => [t.id, t]))
  const current = new Map(after.tasks.map((t) => [t.id, t]))
  const name = (id: string) => before.users.find((u) => u.id === id)?.name ?? id
  const details: string[] = []
  const extras: EventLog[] = []
  for (const [id, old] of original) {
    const task = current.get(id)
    const assigned = task?.assignee !== old.assignee
    const lines: string[] = []
    if (assigned)
      lines.push(
        task
          ? 'pelaksana dari ' + name(old.assignee) + ' ke ' + name(task.assignee)
          : 'penugasan dibatalkan',
      )
    if (task && task.priority !== old.priority) lines.push('prioritas ' + task.priority)
    if (task && task.due !== old.due)
      lines.push('tenggat dari ' + dateLabel(old.due) + ' ke ' + dateLabel(task.due))
    if (task && task.reviewer !== old.reviewer) lines.push('peninjau ' + name(task.reviewer))
    if (task && task.status !== old.status && [old.status, task.status].includes('Terhambat'))
      lines.push(
        task.status === 'Terhambat' ? 'hambatan ' + (task.blocker ?? 'baru') : 'hambatan selesai',
      )
    if (!lines.length) continue
    const text = old.title + ' · ' + lines.join(', ')
    if (id === change.taskId) {
      details.push(text)
      continue
    }
    const event: EventLog = {
      id: uid(),
      at: Date.now(),
      text: 'memperbarui ' + text,
      kind: 'Tugas',
      projectId: old.projectId,
      taskId: id,
      userId: me.id,
      readBy: [me.id],
      changes: [text],
    }
    event.recipients = recipientsFor(event, after, old)
    if (assigned && old.assignee !== me.id && !event.recipients.includes(old.assignee))
      event.recipients.push(old.assignee)
    extras.push(event)
  }
  for (const p of after.projects) {
    const old = before.projects.find((i) => i.id === p.id)
    if (!old) continue
    if (old.due !== p.due)
      details.push(p.name + ' · Tenggat dari ' + dateLabel(old.due) + ' ke ' + dateLabel(p.due))
    if (old.manager !== p.manager) details.push(p.name + ' · Koordinator ' + name(p.manager))
  }
  const prev = change.taskId && original.get(change.taskId)
  const prior = prev && prev.assignee !== current.get(prev.id)?.assignee ? prev.assignee : undefined
  return { prior, details, extras }
}

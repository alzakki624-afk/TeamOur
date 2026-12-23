import { effectiveReviewer, today, type Evidence, type Project, type Task, type User } from '../model'
import { actionDue, priority, type Risk } from '../insights/engine'

export function pendingProofs(items: Evidence[]) {
  const pending = new Map<string, Evidence>()
  for (const item of items) {
    if (item.status !== 'Menunggu') continue
    const latest = pending.get(item.taskId)
    if (!latest || item.at > latest.at) pending.set(item.taskId, item)
  }
  return pending
}

export function reviewQueue(tasks: Task[], id: string, proofs: Map<string, Evidence>) {
  const age = (t: Task) => proofs.get(t.id)?.at ?? t.updated
  return tasks
    .filter((t) => t.status === 'Ditinjau' && effectiveReviewer(t, proofs.get(t.id)?.id) === id)
    .sort(
      (a, b) => actionDue(a).localeCompare(actionDue(b)) || age(a) - age(b) || a.id.localeCompare(b.id),
    )
}

export function needsAttention(task: Task, day = today(), soon = today(2)) {
  return (
    task.status === 'Terhambat' ||
    task.status === 'Perlu revisi' ||
    (task.status === 'Belum mulai' && task.due <= day) ||
    (task.status === 'Dikerjakan' && task.due <= soon)
  )
}

type Action = Task | Risk
const due = (row: Action) => ('assignee' in row ? actionDue(row) : row.scheduledFor!)
const rank = (row: Action) => priority['assignee' in row ? row.priority : row.severity]
export function compareActions(a: Action, b: Action) {
  return due(a).localeCompare(due(b)) || rank(b) - rank(a)
}

type SearchScope = { project: string; member: string; archives: boolean }
export function resolveScope(saved: SearchScope, projects: Project[], users: User[]) {
  const project = projects.find((p) => p.id === saved.project)
  const member = users.find((u) => u.id === saved.member && (!project || project.members.includes(u.id)))
  const archives = saved.archives || project?.status === 'Diarsipkan'
  const messages = []
  if (saved.project && !project) messages.push('Proyek tidak tersedia. Filter proyek dilepas.')
  if (archives && !saved.archives) messages.push('Proyek ini sudah diarsipkan. Arsip disertakan.')
  if (saved.member && !member) messages.push('Anggota tidak tersedia. Filter anggota dilepas.')
  return { project: project?.id ?? '', member: member?.id ?? '', archives, message: messages.join(' ') }
}

import { canManageProject, uid, type Session, type Task, type TaskComment } from '../model'
import { canWork, isWritable, isLocked } from './workflow'

export function commentThreads(task: Task) {
  const all = task.comments.map((entry, i) => ({
    ...entry,
    id: entry.id ?? 'legacy-' + entry.at + '-' + i,
  }))
  const parents = new Set(all.filter((c) => !c.replyTo).map((c) => c.id))
  const roots = all.filter((c) => !c.replyTo || !parents.has(c.replyTo))
  return roots.map((root) => {
    const replies = all.filter((c) => c.replyTo === root.id)
    return { root, replies, answered: replies.some((c) => c.kind === 'Terjawab') }
  })
}

export function invitedToReply(app: Session, task: Task, rootId: string) {
  const project = app.projects.find((p) => p.id === task.projectId)
  return (
    !app.db.archived &&
    !!project &&
    isWritable(project) &&
    project.members.includes(app.me.id) &&
    !!commentThreads(task).some(
      ({ root, replies }) =>
        root.id === rootId && [root, ...replies].some((c) => c.mentions?.includes(app.me.id)),
    )
  )
}

export function postComment(
  app: Session,
  taskId: string,
  text: string,
  mentions: string[],
  kind?: TaskComment['kind'],
  replyTo?: string,
  evidenceId?: string,
) {
  const task = app.db.tasks.find((t) => t.id === taskId)
  if (!task) return false
  const project = app.projects.find((p) => p.id === task.projectId)
  const manager = app.canManage && canManageProject(app.me, project)
  const invited = kind === 'Balasan' && replyTo && invitedToReply(app, task, replyTo)
  if (!invited && (!canWork(app, task) || (!evidenceId && !manager && isLocked(task)))) return false
  if (evidenceId && !app.db.evidence.some((e) => e.id === evidenceId && e.taskId === taskId))
    return false
  if (!text.trim() || text.trim().length > 1000) return false
  if (kind === 'Keputusan' && !manager) return false
  const thread = replyTo ? commentThreads(task).find((t) => t.root.id === replyTo) : undefined
  if (Boolean(thread) !== (kind === 'Balasan' || kind === 'Terjawab') || (replyTo && !thread)) {
    app.toast('Catatan asal tidak tersedia. Periksa kembali utas ini.', true)
    return false
  }
  if (
    kind === 'Terjawab' &&
    (!thread ||
      thread.root.kind !== 'Pertanyaan' ||
      thread.answered ||
      (!manager && thread.root.userId !== app.me.id))
  )
    return false
  const commentId = uid()
  const proof = evidenceId ?? thread?.root.evidenceId
  const called = new Set(mentions)
  if (thread) called.add(thread.root.userId)
  const recipients = [...called].filter((id) => id !== app.me.id && project?.members.includes(id))
  const action =
    kind === 'Terjawab'
      ? 'menandai pertanyaan terjawab'
      : kind === 'Keputusan'
        ? 'mencatat keputusan'
        : kind === 'Pertanyaan'
          ? 'mengajukan pertanyaan'
          : kind === 'Balasan'
            ? 'membalas catatan'
            : 'menambahkan catatan'
  return app.save(
    (draft) => {
      const item = draft.tasks.find((t) => t.id === task.id)!
      if (item.comments.length !== task.comments.length)
        throw new Error('Catatan berubah. Periksa utas ini sebelum mengirim.')
      item.updated = Date.now()
      item.comments.push({
        id: commentId,
        evidenceId: proof,
        kind,
        replyTo,
        userId: app.me.id,
        text: text.trim(),
        mentions: recipients,
        at: item.updated,
      })
    },
    {
      kind: proof ? 'Bukti' : 'Tugas',
      evidenceId: proof,
      commentId,
      decisionText: kind === 'Keputusan' ? text.trim() : undefined,
      projectId: task.projectId,
      taskId: task.id,
      mentions: recipients,
      text: action + ' pada ' + task.title,
    },
    'Catatan ditambahkan.',
  )
}

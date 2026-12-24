import { canManageProject, type Session, type Space, type Task } from '../model.ts'

export const correctionPrefix = 'Koreksi persetujuan · '

function startedSuccessor(tasks: Task[], source: Task) {
  const outgoing = new Map<string, Task[]>()
  const connect = (id: string, next: Task) => {
    const list = outgoing.get(id) ?? []
    list.push(next)
    outgoing.set(id, list)
  }
  for (const task of tasks) {
    for (const id of task.deps) connect(id, task)
    if (task.parentId) {
      const parent = tasks.find((t) => t.id === task.parentId)
      if (parent) connect(task.id, parent)
    }
  }
  const visited = new Set([source.id])
  for (const id of visited) {
    for (const next of outgoing.get(id) ?? []) {
      if (next.status !== 'Belum mulai' || next.progress > 0) return next
      visited.add(next.id)
    }
  }
}

export function correctionIssue(db: Space, actor: string, taskId: string, evidenceId: string) {
  const task = db.tasks.find((t) => t.id === taskId)
  const project = db.projects.find((p) => p.id === task?.projectId)
  const me = db.users.find((u) => u.id === actor)
  const item = db.evidence.find((e) => e.id === evidenceId && e.taskId === taskId)
  if (db.archived || !project || project.status !== 'Aktif')
    return 'Koreksi hanya tersedia pada proyek aktif di ruang yang tidak diarsipkan.'
  if (!task || task.status !== 'Terverifikasi' || !item || item.status !== 'Diterima')
    return 'Keputusan sudah berubah. Periksa kembali status tugas dan bukti.'
  if (
    !me ||
    !canManageProject(me, project) ||
    !project.members.includes(actor) ||
    !item.reviewer ||
    project.memberOnly?.includes(actor) ||
    task.reviewer !== actor ||
    task.assignee === actor ||
    item.userId === actor
  )
    return 'Hanya peninjau tetap tugas ini yang dapat mengoreksi keputusan, termasuk keputusan pengganti.'
  if (!project.members.includes(task.assignee) || !db.users.some((u) => u.id === task.assignee))
    return 'Penanggung jawab tugas sudah tidak tersedia di proyek.'
  const latest = db.evidence.filter((e) => e.taskId === taskId).sort((a, b) => b.at - a.at)[0]
  if (latest.id !== evidenceId) return 'Hanya versi terbaru yang dapat dikoreksi.'
  const tasks = db.tasks.filter((t) => t.projectId === project.id)
  if (
    task.deps.some((id) => !tasks.some((t) => t.id === id && t.status === 'Terverifikasi')) ||
    tasks.some((t) => t.parentId === taskId && t.status !== 'Terverifikasi')
  )
    return 'Periksa pendahulu dan subtugas yang belum selesai.'
  const successor = startedSuccessor(tasks, task)
  if (successor) return 'Koreksi terkunci karena ' + successor.title + ' sudah dimulai.'
}

export function correctApproval(
  app: Session,
  taskId: string,
  evidenceId: string,
  reason: string,
  confirmed: boolean,
) {
  const note = reason.trim()
  const issue = correctionIssue(app.db, app.me.id, taskId, evidenceId)
  if (!app.canManage || issue || !note || note.length > 400 || !confirmed) {
    app.toast(
      issue ??
        (!note || note.length > 400
          ? 'Tulis alasan koreksi maksimal 400 karakter.'
          : 'Konfirmasi terlebih dahulu untuk mengoreksi persetujuan.'),
      true,
    )
    return false
  }
  const task = app.db.tasks.find((t) => t.id === taskId)!
  return app.save(
    (draft) => {
      const changed = correctionIssue(draft, app.me.id, taskId, evidenceId)
      if (changed) throw new Error(changed)
      const current = draft.tasks.find((t) => t.id === taskId)!
      const item = draft.evidence.find((e) => e.id === evidenceId)!
      item.status = 'Perlu revisi'
      item.note = correctionPrefix + note
      item.correctedAt = Date.now()
      current.status = 'Perlu revisi'
      current.revisionPending = true
      current.progress = Math.max(0, Math.min(99, item.priorProgress ?? 0))
      delete current.verifiedAt
      current.updated = Date.now()
    },
    {
      kind: 'Bukti',
      taskId,
      evidenceId,
      projectId: task.projectId,
      text: 'mengoreksi persetujuan bukti ' + task.title + ' dan meminta revisi. Alasan: ' + note,
    },
    'Koreksi dicatat. Tugas kembali ke penanggung jawab untuk direvisi.',
  )
}

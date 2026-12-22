import { today, uid, type EventLog, type Space, type Task, type User } from '../model'

function ready(task: Task, done: Set<string>) {
  return task.status === 'Belum mulai' && task.deps.length > 0 && task.deps.every((dep) => done.has(dep))
}

export function noteReadyTasks(old: Space, draft: Space, me: User) {
  const completed = (space: Space) =>
    new Set(space.tasks.filter((t) => t.status === 'Terverifikasi').map((t) => t.id))
  const done = completed(draft)
  const before = completed(old)
  if (![...done].some((id) => !before.has(id))) return
  const waiting = new Set(
    old.tasks.filter((t) => t.deps.some((dep) => !before.has(dep))).map((t) => t.id),
  )
  for (const task of draft.tasks) {
    if (!waiting.has(task.id) || !ready(task, done)) continue
    draft.events.unshift({
      id: uid(),
      at: Date.now(),
      kind: 'Tugas',
      projectId: task.projectId,
      taskId: task.id,
      userId: me.id,
      readBy: [me.id],
      text: 'menuntaskan prasyarat untuk ' + task.title + '. Tugas siap dimulai.',
    })
  }
}

function mentioned(event: EventLog, me: User) {
  const text = event.text.toLocaleLowerCase('id')
  const handle = '@' + me.name.trim().toLocaleLowerCase('id')
  return text
    .split(handle)
    .slice(1)
    .some((t) => !t || !/^\p{L}|^\d/u.test(t))
}
export type Notice = { event: EventLog; action?: string; until?: number }
export function inboxItems(events: EventLog[], db: Space, me: User, now = Date.now()) {
  const tasks = new Map(db.tasks.map((t) => [t.id, t]))
  const managed = new Set(db.projects.filter((p) => p.manager === me.id).map((p) => p.id))
  const active = new Set(
    db.projects.filter((p) => p.status === 'Aktif' || p.status === 'Perencanaan').map((p) => p.id),
  )
  const done = new Set(db.tasks.filter((t) => t.status === 'Terverifikasi').map((t) => t.id))
  const handled = new Set<string>()
  const items: Notice[] = []
  const tomorrow = today(1)
  for (const event of [...events].sort((a, b) => b.at - a.at)) {
    if (event.userId === me.id) continue
    const task = tasks.get(event.taskId ?? '')
    const isMine = task?.assignee === me.id
    const called = mentioned(event, me)
    const manages = me.role === 'Owner' || managed.has(event.projectId ?? '')
    const reviewing = task?.reviewer === me.id && event.kind === 'Bukti'
    if (
      !called &&
      !isMine &&
      !manages &&
      !reviewing &&
      event.kind !== 'Tim' &&
      event.kind !== 'Proyek' &&
      event.kind !== 'Keputusan'
    )
      continue
    let action: string | undefined
    if (
      task &&
      !db.archived &&
      active.has(task.projectId) &&
      task.status !== 'Terverifikasi' &&
      !handled.has(task.id)
    ) {
      if (task.status === 'Ditinjau' && reviewing) action = 'Tinjau bukti'
      else if (
        isMine &&
        (task.status === 'Perlu revisi' || task.revisionPending) &&
        event.kind === 'Bukti'
      )
        action = 'Perbaiki hasil'
      else if (isMine && ready(task, done)) action = 'Siap dimulai'
      else if (task.status === 'Terhambat' && (isMine || manages)) action = 'Periksa hambatan'
      else if (isMine && task.status !== 'Ditinjau' && task.due <= tomorrow) action = 'Periksa tenggat'
      else if (isMine && task.status === 'Belum mulai' && !task.deps.length) action = 'Lihat penugasan'
      if (action) handled.add(task.id)
    }
    if (!action && called && task?.status !== 'Terverifikasi' && !event.readBy.includes(me.id))
      action = 'Anda disebut'
    const until = event.snoozed?.[me.id]
    items.push({ event, action, until: until && until > now ? until : undefined })
  }
  return items
}

export function inboxFor(events: EventLog[], db: Space, me: User) {
  return inboxItems(events, db, me)
    .filter((item) => !item.until)
    .map((item) => item.event)
}

export function setRead(events: EventLog[], ids: Set<string>, userId: string, read: boolean) {
  for (const item of events) {
    if (!ids.has(item.id)) continue
    item.readBy = item.readBy.filter((id) => id !== userId)
    if (read) item.readBy.push(userId)
  }
}

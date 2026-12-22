import {
  dateLabel,
  effectiveReviewer,
  today,
  uid,
  type EventLog,
  type Space,
  type Task,
  type User,
} from '../model'
import { canSeeRequestEvent } from './requests'
import { displayName } from '../labels'
import { actionDue, risksFor } from '../insights/engine'

const duePrefix = 'due:'

export function noticeActor(event: EventLog, name?: string) {
  if (event.id.startsWith(duePrefix)) return 'Pengingat'
  return event.userId ? (name ?? 'Anggota sebelumnya') : 'Sistem'
}

export function noticePeriod(value?: string) {
  const days = Number(value)
  return [7, 14, 30].includes(days) ? days : 0
}

export function markNotices(db: Space, ids: Set<string>, userId: string, read: boolean) {
  setRead(db.events, ids, userId, read)
  const reminders = Array.from(ids).filter((id) => id.startsWith(duePrefix))
  const me = db.users.find((u) => u.id === userId)
  if (!me || !reminders.length) return
  me.notifications ??= {}
  const live = new Set(inboxItems([], db, me).map((n) => n.event.id))
  const marked = new Set(me.notifications.readDue?.filter((id) => live.has(id)))
  for (const id of reminders) {
    if (read && live.has(id)) marked.add(id)
    else marked.delete(id)
  }
  me.notifications.readDue = Array.from(marked)
}

function dueId(id: string, date: string) {
  return (
    duePrefix + id + ':' + date + ':' + (date < today() ? 'late' : date === today() ? 'today' : 'soon')
  )
}
function reminderKey(id: string) {
  return id.replace(/:(late|today|soon)$/, '')
}

export function snoozeNotice(db: Space, event: EventLog, userId: string, at?: number) {
  if (event.id.startsWith(duePrefix)) {
    const me = db.users.find((u) => u.id === userId)
    if (!me) return
    me.notifications ??= {}
    const times = (me.notifications.snoozedDue ??= {})
    for (const key in times) if (times[key] <= Date.now()) delete times[key]
    if (at) times[reminderKey(event.id)] = at
    else delete times[reminderKey(event.id)]
  } else {
    const target = db.events.find((item) => item.id === event.id)
    if (!target) throw Error('Notifikasi tidak tersedia lagi.')
    target.snoozed ??= {}
    if (at) target.snoozed[userId] = at
    else delete target.snoozed[userId]
  }
  if (at) markNotices(db, new Set([event.id]), userId, false)
}

export function isQuiet(me: User, now = Date.now()) {
  const { quietStart: start, quietEnd: end } = me.notifications ?? {}
  if (start === undefined || end === undefined || start === end) return false
  const hour = new Date(now).getHours()
  return start < end ? hour >= start && hour < end : hour >= start || hour < end
}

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
    if (
      !waiting.has(task.id) ||
      !ready(task, done) ||
      !draft.projects.some((p) => p.id === task.projectId && ['Aktif', 'Perencanaan'].includes(p.status))
    )
      continue
    const event: EventLog = {
      id: uid(),
      at: Date.now(),
      kind: 'Tugas',
      projectId: task.projectId,
      taskId: task.id,
      userId: me.id,
      readBy: [me.id],
      text:
        'menuntaskan prasyarat untuk ' +
        task.title +
        (task.start > today() ? '. Mulai ' + dateLabel(task.start) + '.' : '. Tugas siap dimulai.'),
    }
    event.recipients = recipientsFor(event, draft)
    draft.events.unshift(event)
  }
}

function mentioned(event: EventLog, me: User, db: Space) {
  if (event.mentions) return event.mentions.includes(me.id)
  if (!event.text.includes('@')) return false
  const text = event.text.toLocaleLowerCase('id')
  const name = me.name.trim().toLocaleLowerCase('id')
  const names = db.users.map((u) => u.name.trim().toLocaleLowerCase('id'))
  if (names.filter((s) => s === name).length !== 1) return false
  return text
    .split('@')
    .slice(1)
    .some((part) => {
      const matches = (s: string) => part.startsWith(s) && !/^[\p{L}\d_]/u.test(part.slice(s.length))
      return matches(name) && !names.some((s) => s.length > name.length && matches(s))
    })
}

export function recipientsFor(event: EventLog, db: Space, previous?: Task) {
  const task = db.tasks.find((item) => item.id === event.taskId)
  const project = db.projects.find((item) => item.id === event.projectId)
  return db.users
    .filter(
      (u) =>
        u.id !== event.userId &&
        canSeeRequestEvent(event, db, u) &&
        (!project || u.role === 'Owner' || project.manager === u.id || project.members.includes(u.id)) &&
        (u.role === 'Owner' ||
          project?.manager === u.id ||
          task?.assignee === u.id ||
          (task &&
            previous?.id === task.id &&
            task.reviewer !== previous.reviewer &&
            task.reviewer === u.id) ||
          (task && event.kind === 'Bukti' && effectiveReviewer(task, event.evidenceId) === u.id) ||
          ['Tim', 'Proyek', 'Keputusan'].includes(event.kind) ||
          mentioned(event, u, db)),
    )
    .map((u) => u.id)
}
export type Notice = { event: EventLog; action?: string; until?: number }
export function compareNotices(a: Notice, b: Notice) {
  if (a.until && b.until) return a.until - b.until
  return b.event.at - a.event.at
}
export function matchesNoticeDate(notice: Notice, since: number, day = '') {
  if (day) {
    const start = new Date(day + 'T00:00:00')
    const next = new Date(start)
    next.setDate(start.getDate() + 1)
    return notice.event.at >= start.getTime() && notice.event.at < next.getTime()
  }
  return (notice.until ?? notice.event.at) >= since
}

export function activityTarget(day: string, space: string, project: string) {
  return day + '?' + new URLSearchParams({ space, project })
}

export function activityContext(
  day: string,
  query: string,
  space: string,
  projects: { id: string }[],
  selected?: string,
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day))) return
  const params = new URLSearchParams(query)
  const project = params.get('project')
  if (
    (params.has('space') && params.get('space') !== space) ||
    (project !== null && !projects.some((p) => p.id === project))
  )
    return null
  return { day, projectId: project ?? selected ?? '' }
}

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
  const requests = (db.requests ?? []).filter(
    (r) =>
      !db.archived &&
      !r.result &&
      (r.type === 'Cuti'
        ? me.role === 'Owner'
        : r.to === me.id &&
          r.start <= today() &&
          db.projects.some((p) => p.id === r.projectId && p.members.includes(me.id))),
  )
  const pending = new Set(requests.map((r) => r.id))
  const scheduled = new Set(
    (db.requests ?? [])
      .filter((r) => !r.result && r.type === 'Serah terima' && r.start > today())
      .map((r) => r.id),
  )
  for (const event of [...events].sort((a, b) => b.at - a.at)) {
    if (
      event.userId === me.id ||
      !canSeeRequestEvent(event, db, me) ||
      (event.requestId && pending.has(event.requestId))
    )
      continue
    const task = tasks.get(event.taskId ?? '')
    const isMine = task?.assignee === me.id
    const called = mentioned(event, me, db)
    const manages = me.role === 'Owner' || managed.has(event.projectId ?? '')
    const reviewing =
      task &&
      event.kind === 'Bukti' &&
      effectiveReviewer(task) === me.id &&
      (!event.evidenceId ||
        task.delegation?.evidenceId === event.evidenceId ||
        db.evidence.some(
          (e) => e.taskId === task.id && e.id === event.evidenceId && e.status === 'Menunggu',
        ))
    if (
      event.recipients
        ? !event.recipients.includes(me.id)
        : !called &&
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
      if (
        task.status === 'Ditinjau' &&
        reviewing &&
        !(
          actionDue(task) <= tomorrow &&
          db.evidence.some((e) => e.taskId === task.id && e.status === 'Menunggu')
        )
      )
        action = 'Tinjau bukti'
      else if (
        isMine &&
        (task.status === 'Perlu revisi' || task.revisionPending) &&
        event.kind === 'Bukti'
      )
        action = 'Perbaiki hasil'
      else if (isMine && ready(task, done))
        action = task.start > today() ? 'Cek jadwal mulai' : 'Siap dimulai'
      else if (task.status === 'Terhambat' && (isMine || manages)) action = 'Periksa hambatan'
      else if (isMine && task.status === 'Belum mulai' && !task.deps.length && task.due > tomorrow)
        action = 'Lihat penugasan'
      if (action) handled.add(task.id)
    }
    if (
      !action &&
      called &&
      !scheduled.has(event.requestId ?? '') &&
      task?.status !== 'Terverifikasi' &&
      !event.readBy.includes(me.id)
    )
      action = 'Anda disebut'
    const until = event.snoozed?.[me.id]
    if (!action && !called && !until && me.notifications?.muted?.includes(event.kind)) continue
    items.push({
      event: until && until <= now ? { ...event, at: Math.max(event.at, until) } : event,
      action,
      until: until && until > now ? until : undefined,
    })
  }
  if (!db.archived) {
    const accessible = new Set(
      db.projects
        .filter((p) => me.role === 'Owner' || p.manager === me.id || p.members.includes(me.id))
        .map((p) => p.id),
    )
    function remind(
      id: string,
      action: string,
      fields: Pick<EventLog, 'text' | 'kind' | 'projectId' | 'taskId' | 'target' | 'evidenceId'>,
    ) {
      const until = me.notifications?.snoozedDue?.[reminderKey(id)]
      const event: EventLog = {
        id,
        userId: '',
        ...fields,
        at: Math.max(Date.parse(today() + 'T00:00:00'), until && until <= now ? until : 0),
        readBy: me.notifications?.readDue?.includes(id) ? [me.id] : [],
        snoozed: until ? { [me.id]: until } : undefined,
      }
      items.push({ event, action, until: until && until > now ? until : undefined })
    }
    for (const r of requests) {
      const member = db.users.find((u) => u.id === r.by)
      const applicant = member ? displayName(member, db.users) : 'Mantan anggota'
      const hand = r.type === 'Serah terima'
      remind(dueId('request-' + r.id, r.start), hand ? 'Tinjau serah terima' : 'Tinjau jadwal', {
        kind: hand ? 'Proyek' : 'Tim',
        projectId: hand ? r.projectId : undefined,
        target: 'workspace/req-' + r.id,
        text:
          applicant +
          ' · ' +
          (hand ? 'Serah terima' : r.hours ? 'Jam khusus' : 'Cuti') +
          ' mulai ' +
          dateLabel(r.start),
      })
    }
    for (const project of db.projects) {
      if (
        !active.has(project.id) ||
        !accessible.has(project.id) ||
        !Object.values(db.risks).some((r) => r.projectId === project.id && r.reviewOwnerId === me.id)
      )
        continue
      for (const r of risksFor(db, project)) {
        if (r.active && r.reviewOwnerId === me.id && r.scheduledFor && r.scheduledFor <= today())
          remind(dueId('risk-' + r.id, r.scheduledFor), 'Tinjau risiko', {
            projectId: project.id,
            kind: 'Risiko',
            target: 'risks/' + r.id,
            text: r.title + ' · Tinjauan ' + dateLabel(r.scheduledFor),
          })
      }
    }
    for (const task of db.tasks) {
      if (
        task.status === 'Ditinjau' &&
        active.has(task.projectId) &&
        accessible.has(task.projectId) &&
        effectiveReviewer(task) === me.id &&
        (!handled.has(task.id) || actionDue(task) <= tomorrow)
      ) {
        const proof = db.evidence.find((e) => e.taskId === task.id && e.status === 'Menunggu')
        const due = actionDue(task)
        if (proof)
          remind(dueId('review-' + proof.id, due), 'Tinjau bukti', {
            kind: 'Bukti',
            evidenceId: proof.id,
            taskId: task.id,
            projectId: task.projectId,
            text:
              task.title +
              ' · ' +
              (due < today() ? 'Tinjauan lewat tenggat ' : 'Tenggat tinjauan ') +
              dateLabel(due),
          })
      }
      if (
        task.assignee !== me.id ||
        !accessible.has(task.projectId) ||
        !active.has(task.projectId) ||
        task.status === 'Terverifikasi' ||
        task.status === 'Ditinjau' ||
        task.due > tomorrow
      )
        continue
      const id = dueId(task.id, task.due)
      remind(id, 'Periksa tenggat', {
        taskId: task.id,
        projectId: task.projectId,
        kind: 'Tugas',
        text:
          task.title +
          ' · ' +
          (task.due < today() ? 'Lewat tenggat ' : 'Tenggat ') +
          dateLabel(task.due),
      })
    }
  }
  return items
}

export function inboxFor(events: EventLog[], db: Space, me: User) {
  return inboxItems(events, db, me)
    .filter((item) => !item.until && (item.action || !isQuiet(me)))
    .map((item) => item.event)
}

export function setRead(events: EventLog[], ids: Set<string>, userId: string, read: boolean) {
  for (const item of events) {
    if (!ids.has(item.id)) continue
    item.readBy = item.readBy.filter((id) => id !== userId)
    if (read) item.readBy.push(userId)
  }
}

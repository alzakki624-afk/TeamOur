import { recordAccess } from './records.ts'
import {
  type Change,
  type EventLog,
  type Space,
  type User,
  uid,
  canCreateProject,
  canManageProject,
} from './model'
import { describeChanges } from './community/changes'
import { syncRisks } from './insights/engine'

import { validateSpace, readArchive } from './validation'
import { unpack, writeSnapshot } from './segments'
import { noteReadyTasks, recipientsFor } from './community/inbox'
import { profileIssue, rosterFields } from './community/profileFields'
import { emptyAccountSpace, localAccount, workspaceKey } from './access/localAccounts'

export interface Data {
  revision: string
  spaces: Space[]
  isolated?: string[]
  recovery?: 'invalid' | 'quota'
}
export const dataKey = workspaceKey(localAccount)
export function initialData(db = emptyAccountSpace()): Data {
  if (!db) return { revision: '', spaces: [] }
  syncRisks(db)
  return { revision: uid(), spaces: [db] }
}
export function read(key: string, tab = false) {
  try {
    return (tab ? sessionStorage : localStorage).getItem(key) ?? ''
  } catch {
    return ''
  }
}
export function remember(key: string, value: string, tab = false) {
  try {
    ;(tab ? sessionStorage : localStorage).setItem(key, value)
  } catch {
    return false
  }
  return true
}
export function readData(): Data {
  const raw = read(dataKey)
  if (!raw) {
    const data: Data = initialData()
    if (!data.spaces.length) return data
    if (!remember(dataKey, JSON.stringify(data))) data.recovery = 'quota'
    return data
  }
  try {
    const data = unpack(raw, localStorage)
    if (!data.spaces?.length || !data.revision) throw Error()
    const before = JSON.stringify(data)
    for (const space of data.spaces) {
      validateSpace(space)
      syncRisks(space)
    }
    if (before !== JSON.stringify(data) && raw === read(dataKey)) {
      try {
        writeSnapshot(localStorage, dataKey, raw, data)
      } catch {
        data.recovery = 'quota'
      }
    }
    return data
  } catch {
    try {
      const { spaces, errors } = readArchive(raw, localStorage)
      const revision = JSON.parse(raw).revision
      if (!errors.length || !revision) throw Error()
      for (const s of spaces) syncRisks(s)
      return { revision, spaces, isolated: errors }
    } catch {
      return { ...initialData(), recovery: 'invalid' }
    }
  }
}
export const visibleProjects = (db: Space, me: User) =>
  db.projects.filter(
    (p) =>
      me.role === 'Owner' ||
      p.members.includes(me.id) ||
      (me.role === 'Project Manager' && p.manager === me.id),
  )
const changed = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b)
function projectSlice(space: Space, include: (id: string) => boolean): Space {
  const tasks = space.tasks.filter((t) => include(t.projectId))
  const taskIds = new Set(tasks.map((t) => t.id))
  return {
    ...space,
    projects: space.projects.filter((p) => include(p.id)),
    tasks,
    evidence: space.evidence.filter((e) => taskIds.has(e.taskId)),
    cancelled: space.cancelled?.filter((c) => include(c.task.projectId)),
    risks: Object.fromEntries(Object.entries(space.risks).filter(([, r]) => include(r.projectId))),
  }
}
function checkAccess(old: Space, draft: Space, me: User) {
  if (
    old.archived &&
    (changed(old.projects, draft.projects) ||
      changed(old.tasks, draft.tasks) ||
      changed(old.evidence, draft.evidence) ||
      changed(old.risks, draft.risks))
  )
    return false
  if (
    me.role !== 'Owner' &&
    (changed(rosterFields(old.users, me.id), rosterFields(draft.users, me.id)) ||
      old.name !== draft.name ||
      old.description !== draft.description ||
      old.type !== draft.type ||
      changed(old.defaultDailyHours, draft.defaultDailyHours) ||
      old.archived !== draft.archived ||
      changed(old.formerUsers, draft.formerUsers))
  )
    return false
  if (me.role === 'Owner') return true
  const previous = new Map(old.projects.map((p) => [p.id, p]))
  for (const p of draft.projects) {
    const before = previous.get(p.id)
    if (before && before.createdBy !== p.createdBy) return false
    if (
      !before &&
      (!canCreateProject(me, old) || !canManageProject(me, p) || (p.createdBy && p.createdBy !== me.id))
    )
      return false
  }
  if (me.role === 'Project Manager') {
    const limited = new Set(old.projects.filter((p) => p.memberOnly?.includes(me.id)).map((p) => p.id))
    if (limited.size) {
      const slice = (space: Space) => projectSlice(space, (id) => limited.has(id))
      if (!checkAccess(slice(old), slice(draft), { ...me, role: 'Member' })) return false
    }
    if (
      draft.projects.some(
        (p) =>
          old.projects.some(
            (a) => a.id === p.id && (p.memberOnly ?? []).some((id) => !a.memberOnly?.includes(id)),
          ) && canManageProject(me, p),
      )
    )
      return false
    const allowed = new Set(visibleProjects(old, me).map((p) => p.id))
    for (const p of draft.projects)
      if (!old.projects.some((x) => x.id === p.id) && p.members.includes(me.id)) allowed.add(p.id)
    const outside = (s: Space) => {
      const tasks = s.tasks.filter((t) => !allowed.has(t.projectId))
      const ids = new Set(tasks.map((t) => t.id))
      return [
        s.projects.filter((p) => !allowed.has(p.id)),
        tasks,
        s.evidence.filter((e) => ids.has(e.taskId)),
        Object.entries(s.risks).filter(([, r]) => !allowed.has(r.projectId)),
      ]
    }
    return !changed(outside(old), outside(draft))
  }
  // Apply member-only checks to every project outside this creator's own scope.
  const managed = new Set(old.projects.filter((p) => canManageProject(me, p)).map((p) => p.id))
  for (const p of draft.projects) if (!previous.has(p.id)) managed.add(p.id)
  if (managed.size) {
    const next = new Map(draft.projects.map((p) => [p.id, p]))
    for (const id of managed) {
      const p = next.get(id)
      if (!p || !canManageProject(me, p)) return false
      const before = previous.get(id)
      if (changed(before?.memberOnly ?? [], p.memberOnly ?? [])) return false
    }
    const restricted = (id: string) => !managed.has(id)
    old = projectSlice(old, restricted)
    draft = projectSlice(draft, restricted)
  }
  if (
    changed(old.cancelled ?? [], draft.cancelled ?? []) ||
    changed(old.projects, draft.projects) ||
    changed(old.risks, draft.risks) ||
    draft.tasks.length !== old.tasks.length
  )
    return false
  const visible = visibleProjects(old, me)
  const own = new Set(
    old.tasks
      .filter((t) => t.assignee === me.id && visible.some((p) => p.id === t.projectId))
      .map((t) => t.id),
  )
  const byId = new Map(draft.tasks.map((t) => [t.id, t]))
  for (const t of old.tasks) {
    const updated = byId.get(t.id)
    if (!updated) return false
    if (!changed(updated, t)) continue
    if (
      visible.some((p) => p.id === t.projectId && ['Aktif', 'Perencanaan'].includes(p.status)) &&
      !changed({ ...t, comments: updated.comments, updated: updated.updated }, updated) &&
      !changed(updated.comments.slice(0, t.comments.length), t.comments) &&
      updated.comments.length > t.comments.length &&
      updated.comments
        .slice(t.comments.length)
        .every(
          (c) =>
            c.userId === me.id &&
            c.kind === 'Balasan' &&
            c.replyTo &&
            t.comments.some(
              (root, i) => (root.id ?? 'legacy-' + root.at + '-' + i) === c.replyTo && !root.replyTo,
            ) &&
            t.comments.some(
              (row, i) =>
                ((row.id ?? 'legacy-' + row.at + '-' + i) === c.replyTo || row.replyTo === c.replyTo) &&
                row.mentions?.includes(me.id),
            ),
        )
    )
      continue
    if (
      own.has(t.id) &&
      !changed({ ...t, comments: updated.comments, updated: updated.updated }, updated) &&
      updated.comments.length > t.comments.length &&
      !changed(updated.comments.slice(0, t.comments.length), t.comments) &&
      updated.comments
        .slice(t.comments.length)
        .every(
          (c) =>
            c.userId === me.id &&
            c.evidenceId &&
            old.evidence.some((e) => e.id === c.evidenceId && e.taskId === t.id),
        )
    )
      continue
    if (
      !own.has(t.id) ||
      (updated.status === 'Terverifikasi' && t.required) ||
      (t.status === 'Ditinjau' && updated.status !== t.status)
    )
      return false
    if (
      changed(
        [t.projectId, t.assignee, t.reviewer, t.deps, t.required, t.hours, t.priority, t.start, t.due],
        [
          updated.projectId,
          updated.assignee,
          updated.reviewer,
          updated.deps,
          updated.required,
          updated.hours,
          updated.priority,
          updated.start,
          updated.due,
        ],
      )
    )
      return false
  }
  const proofs = new Map(draft.evidence.map((e) => [e.id, e]))
  const known = new Set(old.evidence.map((e) => e.id))
  if (old.evidence.some((e) => changed(e, proofs.get(e.id)))) return false
  return draft.evidence.every(
    (e) => known.has(e.id) || (e.userId === me.id && own.has(e.taskId) && e.status === 'Menunggu'),
  )
}
export function updateSpace(db: Space, me: User, mutate: (draft: Space) => void, event?: Change) {
  const draft = structuredClone(db)
  mutate(draft)
  if (changed(db.records, draft.records)) {
    const previous = new Map(db.records?.map((r) => [r.id, r]))
    const next = new Map(draft.records?.map((r) => [r.id, r]))
    for (const [id, item] of previous)
      if (changed(item, next.get(id)) && !recordAccess(db, me, item, true))
        throw Error('Anda tidak dapat mengubah catatan ini.')
    for (const [id, item] of next)
      if (changed(item, previous.get(id)) && (item.by !== me.id || !recordAccess(db, me, item, true)))
        throw Error('Tidak dapat menyimpan catatan ini.')
  }
  if (!db.users.some((u) => u.id === me.id && u.role === me.role))
    throw Error('Peran Anda sudah berubah. Buka ulang ruang kerja.')
  if (!checkAccess(db, draft, me)) throw Error('Perubahan ini memerlukan akses pengelola.')
  const current = draft.users.find((u) => u.id === me.id)
  const previous = new Map(db.users.map((user) => [user.id, user]))
  for (const user of draft.users) {
    if (user.id !== me.id && user.bio !== previous.get(user.id)?.bio)
      throw Error('Deskripsi hanya dapat diubah pemilik profil.')
  }
  const issue = current && profileIssue(me, current)
  if (issue) throw Error(issue.message)
  const rosterChanged = changed(rosterFields(db.users, me.id), rosterFields(draft.users, me.id))
  if (
    !draft.events.every((e) => e.recipients !== undefined) &&
    (changed(db.projects, draft.projects) ||
      rosterChanged ||
      db.tasks.some((t) => draft.tasks.find((n) => n.id === t.id)?.assignee !== t.assignee))
  ) {
    for (const e of draft.events) e.recipients ??= recipientsFor(e, db)
  }
  if (event?.kind === 'Keputusan' && event.target?.startsWith('risks/')) {
    const taskId = draft.risks[event.target.slice(6)]?.taskId
    if (taskId) event = { ...event, taskId }
  }
  if (event) {
    const task = event.taskId ? draft.tasks.find((t) => t.id === event.taskId) : undefined
    const { extras, prior, details } = describeChanges(db, draft, me, event)
    const entry: EventLog = {
      taskStatus:
        task && task.status !== db.tasks.find((t) => t.id === task.id)?.status ? task.status : undefined,
      ...event,
      ...(details.length ? { changes: details } : {}),
      userId: me.id,
      id: uid(),
      at: Date.now(),
      readBy: [me.id],
    }
    draft.events.unshift(entry, ...extras)
    entry.recipients = recipientsFor(
      entry,
      draft,
      db.tasks.find((t) => t.id === entry.taskId),
    )
    if (prior && prior !== me.id && !entry.recipients.includes(prior)) entry.recipients.push(prior)
    noteReadyTasks(db, draft, me)
  }
  if (event || changed(db.tasks, draft.tasks) || changed(db.projects, draft.projects) || rosterChanged)
    syncRisks(draft)
  validateSpace(draft)
  return draft
}

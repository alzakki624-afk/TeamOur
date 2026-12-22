import { type Change, type Space, type User, uid } from './model'
import { seed } from './seed'
import { syncRisks } from './insights/engine'

import { validateSpace } from './validation'
import { unpack, writeSnapshot } from './segments'
import { noteReadyTasks } from './community/inbox'

export interface Data {
  revision: string
  spaces: Space[]
  recovery?: 'invalid' | 'quota'
}
export const dataKey = 'teamour.data.1'
export function initialData() {
  const db = seed()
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
    return { ...initialData(), recovery: 'invalid' }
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
    (changed(old.users, draft.users) ||
      old.name !== draft.name ||
      old.description !== draft.description ||
      old.type !== draft.type ||
      old.archived !== draft.archived ||
      changed(old.formerUsers, draft.formerUsers))
  )
    return false
  if (me.role === 'Owner') return true
  if (me.role === 'Project Manager') {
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
  if (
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
  if (!db.users.some((u) => u.id === me.id && u.role === me.role))
    throw Error('Peran Anda sudah berubah. Buka ulang ruang kerja.')
  if (!checkAccess(db, draft, me)) throw Error('Perubahan ini memerlukan akses pengelola.')
  if (event)
    draft.events.unshift({ ...event, userId: me.id, id: uid(), at: Date.now(), readBy: [me.id] })
  if (event) noteReadyTasks(db, draft, me)
  if (
    event ||
    changed(db.tasks, draft.tasks) ||
    changed(db.projects, draft.projects) ||
    changed(db.users, draft.users)
  )
    syncRisks(draft)
  return draft
}

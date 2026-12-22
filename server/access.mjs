import { isDeepStrictEqual as same } from 'node:util'
import { registerHooks } from 'node:module'
import { validateSpace } from '../src/validation.ts'

// The app's TypeScript uses Vite extension resolution. Reuse its risk calculator in Node.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (
      specifier === '../model' &&
      context.parentURL === new URL('../src/insights/engine.ts', import.meta.url).href
    ) {
      return next(new URL('../src/model.ts', import.meta.url).href, context)
    }
    return next(specifier, context)
  },
})
const { syncRisks } = await import('../src/insights/engine.ts')
hooks.deregister()

export class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function requireThat(ok, message = 'Perubahan ini tidak diizinkan.', status = 403) {
  if (!ok) throw new RequestError(status, message)
}
const byId = (list) => new Map(list.map((item) => [item.id, item]))
const without = (object, keys) =>
  Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)))
const scope = (project, me) =>
  me.role === 'Owner' ||
  project.members.includes(me.id) ||
  (me.role === 'Project Manager' && project.manager === me.id)

export function view(db, me) {
  if (me.role === 'Owner') return db
  const projects = db.projects.filter((p) => scope(p, me))
  const ids = new Set(projects.map((p) => p.id))
  const visible = (t) => ids.has(t.projectId)
  const tasks = db.tasks.filter(visible)
  const taskIds = new Set(tasks.map((t) => t.id))
  return {
    ...db,
    projects,
    tasks,
    evidence: db.evidence.filter((e) => taskIds.has(e.taskId)),
    events: db.events.filter((e) => !e.projectId || visible(e)),
    risks: Object.fromEntries(Object.entries(db.risks).filter(([, risk]) => visible(risk))),
    cancelled: db.cancelled?.filter((c) => visible(c.task)),
  }
}

function checkLogs(old, next, me, projectIds) {
  const ids = byId(next.events)
  const previous = byId(old.events)
  for (const before of old.events) {
    const event = ids.get(before.id)
    requireThat(
      event && same(without(event, ['readBy', 'snoozed']), without(before, ['readBy', 'snoozed'])),
    )
    requireThat(
      same(
        before.readBy.filter((id) => id !== me.id),
        event.readBy.filter((id) => id !== me.id),
      ),
    )
    requireThat(same(without(before.snoozed ?? {}, [me.id]), without(event.snoozed ?? {}, [me.id])))
  }
  for (const event of next.events) {
    if (previous.has(event.id)) continue
    requireThat(event.userId === me.id && same(event.readBy, [me.id]) && !event.snoozed)
    requireThat(!event.projectId || projectIds.has(event.projectId))
    requireThat(me.role === 'Owner' || !!event.projectId)
    requireThat(me.role !== 'Member' || ['Tugas', 'Bukti'].includes(event.kind))
    event.at = Date.now()
  }
}

function checkTasks(old, next, me) {
  const previous = byId(old.tasks)
  const tasks = byId(next.tasks)
  const projects = byId(next.projects)
  const users = byId(next.users)
  const proofs = byId(next.evidence)
  const oldProofs = byId(old.evidence)
  if (me.role === 'Member') {
    requireThat(same(old.projects, next.projects) && same(old.cancelled, next.cancelled))
    requireThat(next.tasks.length === old.tasks.length)
  }
  for (const t of next.tasks) {
    const prev = previous.get(t.id)
    if (same(t, prev)) continue
    const project = projects.get(t.projectId)
    requireThat(!prev || t.projectId === prev.projectId)
    requireThat(project && project.members.includes(t.assignee) && project.members.includes(t.reviewer))
    requireThat(
      users.has(t.assignee) && ['Project Manager', 'Owner'].includes(users.get(t.reviewer)?.role),
    )
    requireThat(!t.required || t.assignee !== t.reviewer)
    requireThat(t.progress >= 0 && t.progress <= 100 && t.hours > 0 && t.start <= t.due)
    const originals = prev?.comments ?? []
    requireThat(same(t.comments.slice(0, originals.length), originals))
    for (const comment of t.comments.slice(originals.length))
      requireThat(
        comment.userId === me.id && typeof comment.text === 'string' && Number.isFinite(comment.at),
      )
    if (me.role === 'Member') {
      requireThat(
        prev?.assignee === me.id && prev.status !== 'Terverifikasi' && prev.status !== 'Ditinjau',
      )
      requireThat(project.status !== 'Selesai' && project.status !== 'Diarsipkan')
      const allowed = [
        'progress',
        'status',
        'updated',
        'blocker',
        'comments',
        'verifiedAt',
        'revisionPending',
      ]
      requireThat(same(without(t, allowed), without(prev, allowed)))
    }
    if (t.status === 'Ditinjau')
      requireThat(next.evidence.some((e) => e.taskId === t.id && e.status === 'Menunggu'))
    if (t.status === 'Terverifikasi' && t.required)
      requireThat(next.evidence.some((e) => e.taskId === t.id && e.status === 'Diterima'))
    if (t.status === 'Terverifikasi')
      requireThat(t.progress === 100 && t.deps.every((id) => tasks.get(id)?.status === 'Terverifikasi'))
    if (prev?.revisionPending || prev?.status === 'Perlu revisi') requireThat(t.required)
  }
  for (const proof of old.evidence) {
    const updated = proofs.get(proof.id)
    if (same(updated, proof)) continue
    const t = previous.get(proof.taskId)
    requireThat(
      updated &&
        me.role !== 'Member' &&
        proof.status === 'Menunggu' &&
        t?.reviewer === me.id &&
        proof.userId !== me.id &&
        t.assignee !== me.id,
    )
    const fields = ['status', 'reviewer', 'note', 'reviewedAt']
    requireThat(same(without(updated, fields), without(proof, fields)))
    requireThat(updated.reviewer === me.id && ['Diterima', 'Perlu revisi'].includes(updated.status))
    requireThat(
      tasks.get(t.id)?.status === (updated.status === 'Diterima' ? 'Terverifikasi' : 'Perlu revisi'),
    )
  }
  for (const proof of next.evidence) {
    requireThat(tasks.has(proof.taskId))
    if (oldProofs.has(proof.id)) continue
    const task = previous.get(proof.taskId)
    requireThat(task?.assignee === me.id && proof.userId === me.id && proof.status === 'Menunggu')
    requireThat(
      !['Terhambat', 'Terverifikasi', 'Ditinjau'].includes(task.status) &&
        tasks.get(task.id).status === 'Ditinjau',
    )
    requireThat(task.deps.every((id) => previous.get(id)?.status === 'Terverifikasi'))
    requireThat((!proof.url && proof.attachment) || /^https:\/\//i.test(proof.url))
  }
}

function mergeVisible(all, previous, submitted) {
  const seen = byId(previous)
  const hidden = all.filter((item) => !seen.has(item.id))
  const hiddenIds = byId(hidden)
  requireThat(!submitted.some((item) => hiddenIds.has(item.id)))
  return [...submitted, ...hidden]
}

export function applyWorkspace(db, me, submitted, accountIds) {
  const old = view(db, me)
  const next = structuredClone(submitted)
  try {
    validateSpace(next)
  } catch {
    throw new RequestError(400, 'Periksa struktur data ruang kerja.')
  }
  requireThat(next.id === db.id)
  const fixed = ['name', 'description', 'type', 'users', 'formerUsers', 'archived']
  if (me.role !== 'Owner') for (const key of fixed) requireThat(same(old[key], next[key]))
  if (old.archived) {
    requireThat(same(without(old, ['archived', 'events']), without(next, ['archived', 'events'])))
  }
  const owners = next.users.filter((u) => u.role === 'Owner')
  requireThat(
    owners.length === 1 && accountIds.has(owners[0].id),
    'Aktifkan akun pemilik baru sebelum mengalihkan kepemilikan.',
  )
  const users = byId(next.users)
  for (const u of db.users) requireThat(!users.has(u.id) || users.get(u.id).email === u.email)
  requireThat(new Set(next.users.map((u) => u.email.toLowerCase())).size === next.users.length)
  const projectIds = new Set(next.projects.map((p) => p.id))
  for (const p of old.projects) requireThat(projectIds.has(p.id))
  for (const p of next.projects) {
    requireThat(p.members.every((id) => users.has(id)) && p.members.includes(p.manager))
    if (!['Diarsipkan', 'Selesai'].includes(p.status))
      requireThat(users.get(p.manager).role !== 'Member')
    if (!old.projects.some((item) => item.id === p.id)) requireThat(scope(p, me))
  }
  checkLogs(old, next, me, projectIds)
  checkTasks(old, next, me)
  const hiddenRisks = Object.entries(db.risks).filter(([id]) => !Object.hasOwn(old.risks, id))
  const accepted = me.role === 'Member' ? old.risks : next.risks
  for (const [id, risk] of Object.entries(accepted)) {
    requireThat(
      /^[\w-]+$/.test(id) &&
        projectIds.has(risk.projectId) &&
        !hiddenRisks.some(([hidden]) => hidden === id),
    )
  }
  const full = { ...db }
  for (const key of fixed) if (Object.hasOwn(next, key)) full[key] = next[key]
  for (const key of ['projects', 'tasks', 'evidence', 'events'])
    full[key] = mergeVisible(db[key], old[key], next[key])
  const previousCancellations = new Set((old.cancelled ?? []).map((item) => item.task.id))
  const removed = (db.cancelled ?? []).filter((c) => !previousCancellations.has(c.task.id))
  for (const c of next.cancelled ?? []) requireThat(projectIds.has(c.task.projectId))
  full.cancelled = [...(next.cancelled ?? []), ...removed]
  full.risks = Object.fromEntries([...hiddenRisks, ...Object.entries(accepted)])
  validateSpace(full)
  syncRisks(full)
  return full
}

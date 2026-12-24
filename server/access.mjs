import { recordAccess } from '../src/records.ts'
import { isDeepStrictEqual as same } from 'node:util'

import { correctionIssue, correctionPrefix } from '../src/work/correction.ts'
import { effectiveReviewer, today, canManageProject, canCreateProject } from '../src/model.ts'
import { requestChange, closeDepartures, canSeeRequestEvent } from '../src/community/requests.ts'
import { validateSpace } from '../src/validation.ts'
import { profileIssue, rosterFields } from '../src/community/profileFields.ts'

import { syncRisks, hiddenWorkload, workloadWeeks } from '../src/insights/engine.ts'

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
  const result = {
    ...db,
    users: db.users.map((user) => (user.id === me.id ? user : without(user, ['notifications']))),
    hiddenLoad: hiddenWorkload(db, ids),
    projects,
    tasks,
    evidence: db.evidence.filter((e) => taskIds.has(e.taskId)),
    events: db.events.filter((e) => (!e.projectId || visible(e)) && canSeeRequestEvent(e, db, me)),
    risks: Object.fromEntries(Object.entries(db.risks).filter(([, risk]) => visible(risk))),
  }
  // Archive comparisons must survive JSON serialization, which drops undefined fields.
  if (db.formerUsers) result.formerUsers = db.formerUsers.map((user) => without(user, ['notifications']))
  if (db.records) result.records = db.records.filter((r) => recordAccess(db, me, r))
  if (db.requests)
    result.requests = db.requests.filter((r) =>
      r.type === 'Cuti' ? r.by === me.id : ids.has(r.projectId),
    )
  if (db.cancelled) result.cancelled = db.cancelled.filter((c) => visible(c.task))
  return result
}

function checkLogs(old, next, me, projectIds) {
  const projects = byId(next.projects)
  const ids = byId(next.events)
  const previous = byId(old.events)
  for (const before of old.events) {
    const event = ids.get(before.id)
    requireThat(
      event &&
        same(
          without(event, ['readBy', 'snoozed', ...(before.recipients ? [] : ['recipients'])]),
          without(before, ['readBy', 'snoozed']),
        ),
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
    if (event.kind === 'Tim' && !same(old.requests, next.requests)) continue
    requireThat(me.role === 'Owner' || !!event.projectId)
    requireThat(
      canManageProject(me, projects.get(event.projectId)) || ['Tugas', 'Bukti'].includes(event.kind),
    )
    event.at = Date.now()
  }
}

function checkCorrection(old, next, me, task, proof, updated) {
  const issue = correctionIssue(old, me.id, task.id, proof.id)
  requireThat(!issue, issue)
  const revised = next.tasks.find((t) => t.id === task.id)
  const reason = updated.note?.startsWith(correctionPrefix)
    ? updated.note.slice(correctionPrefix.length).trim()
    : ''
  requireThat(updated.status === 'Perlu revisi' && reason && reason.length <= 400)
  requireThat(
    same(
      without(proof, ['status', 'note', 'correctedAt']),
      without(updated, ['status', 'note', 'correctedAt']),
    ),
  )
  const allowed = ['status', 'progress', 'verifiedAt', 'revisionPending', 'updated']
  requireThat(
    revised &&
      same(without(revised, allowed), without(task, allowed)) &&
      revised.status === 'Perlu revisi' &&
      revised.revisionPending === true &&
      revised.verifiedAt == null &&
      revised.progress === Math.max(0, Math.min(99, proof.priorProgress ?? 0)),
  )
  requireThat(
    next.events.some(
      (e) =>
        e.kind === 'Bukti' &&
        e.userId === me.id &&
        e.taskId === task.id &&
        e.evidenceId === proof.id &&
        e.projectId === task.projectId &&
        e.text.includes(reason) &&
        !old.events.some((o) => o.id === e.id),
    ),
  )
  const pending = {
    ...next,
    tasks: next.tasks.map((t) => (t.id === task.id ? task : t)),
    evidence: next.evidence.map((e) => (e.id === proof.id ? proof : e)),
  }
  requireThat(!correctionIssue(pending, me.id, task.id, proof.id))
}
function checkTasks(old, next, me, handover) {
  const previous = byId(old.tasks)
  const tasks = byId(next.tasks)
  const projects = byId(next.projects)
  const users = byId(next.users)
  const proofs = byId(next.evidence)
  const oldProofs = byId(old.evidence)
  const protectedCancellations = (space) =>
    (space.cancelled ?? []).filter((c) => !canManageProject(me, projects.get(c.task.projectId)))
  requireThat(same(protectedCancellations(old), protectedCancellations(next)))
  for (const t of next.tasks) {
    const prev = previous.get(t.id)
    if (same(t, prev)) continue
    const project = projects.get(t.projectId)
    requireThat(!prev || t.projectId === prev.projectId)
    const limited = !canManageProject(me, project)
    const commentOnly =
      prev &&
      t.comments.length > prev.comments.length &&
      same(without(t, ['comments', 'updated']), without(prev, ['comments', 'updated']))
    if (!commentOnly || t.status !== 'Terverifikasi') {
      requireThat(
        project && project.members.includes(t.assignee) && project.members.includes(t.reviewer),
      )
      requireThat(users.has(t.assignee) && canManageProject(users.get(t.reviewer), project))
    }
    requireThat(!t.required || t.assignee !== t.reviewer)
    requireThat(t.progress >= 0 && t.progress <= 100 && t.hours > 0 && t.start <= t.due)
    const restored =
      !prev && old.cancelled?.find((c) => c.task.id === t.id && c.task.projectId === t.projectId)
    const originals = prev?.comments ?? restored?.task.comments ?? []
    if (restored)
      requireThat(
        same(originals, t.comments) && !next.cancelled?.some((c) => c.task.id === t.id),
        'Riwayat tugas tidak cocok dengan pembatalan.',
      )
    requireThat(same(t.comments.slice(0, originals.length), originals))
    for (const comment of t.comments.slice(originals.length)) {
      if (comment.evidenceId) requireThat(oldProofs.get(comment.evidenceId)?.taskId === t.id)
      if (comment.kind === 'Keputusan') requireThat(!limited)
      if (comment.replyTo) {
        const root = originals.find(
          (c, index) => (c.id ?? 'legacy-' + c.at + '-' + index) === comment.replyTo,
        )
        requireThat(root && !root.replyTo)
        if (comment.kind === 'Terjawab')
          requireThat(root.kind === 'Pertanyaan' && (root.userId === me.id || !limited))
      } else requireThat(!['Balasan', 'Terjawab'].includes(comment.kind))
      requireThat(
        comment.userId === me.id && typeof comment.text === 'string' && Number.isFinite(comment.at),
      )
    }
    if (commentOnly) {
      requireThat(['Aktif', 'Perencanaan'].includes(project.status))
      if (limited && prev.assignee !== me.id)
        requireThat(
          t.comments
            .slice(originals.length)
            .every(
              (c) =>
                c.kind === 'Balasan' &&
                originals.some(
                  (row, i) =>
                    ((row.id ?? 'legacy-' + row.at + '-' + i) === c.replyTo ||
                      row.replyTo === c.replyTo) &&
                    row.mentions?.includes(me.id),
                ),
            ),
        )
      continue
    }
    if (handover?.has(t.id)) continue
    if (
      prev?.status === 'Ditinjau' &&
      t.status === 'Ditinjau' &&
      (!same(prev.delegation, t.delegation) ||
        prev.reviewer !== t.reviewer ||
        prev.reviewDue !== t.reviewDue)
    ) {
      const base = old.projects.find((p) => p.id === t.projectId)
      requireThat(
        base?.status === 'Aktif' &&
          canManageProject(me, base) &&
          prev.assignee !== me.id &&
          (me.role === 'Owner' || base.manager === me.id || prev.reviewer === me.id),
      )
      if (prev.reviewer !== t.reviewer) requireThat(t.reviewer !== me.id && t.reviewer !== t.assignee)
    }
    if (t.delegation && !same(prev?.delegation, t.delegation)) {
      const d = t.delegation,
        proof = oldProofs.get(d.evidenceId)
      requireThat(
        prev?.status === 'Ditinjau' &&
          t.status === 'Ditinjau' &&
          project.status === 'Aktif' &&
          prev.reviewer === t.reviewer,
      )
      requireThat(
        proof?.taskId === t.id &&
          proof.status === 'Menunggu' &&
          proof.userId !== me.id &&
          prev.assignee !== me.id,
      )
      requireThat(
        !limited &&
          [prev.reviewer, project.manager, ...(me.role === 'Owner' ? [me.id] : [])].includes(me.id),
      )
      requireThat(
        d.by === me.id &&
          d.until >= today() &&
          project.members.includes(d.to) &&
          users.has(d.to) &&
          canManageProject(users.get(d.to), project),
      )
      requireThat(![me.id, t.reviewer, t.assignee, proof.userId].includes(d.to))
    }
    if (limited) {
      requireThat(
        prev?.assignee === me.id &&
          (!['Terverifikasi', 'Ditinjau'].includes(prev.status) ||
            same(without(t, ['comments', 'updated']), without(prev, ['comments', 'updated']))),
      )
      requireThat(!['Selesai', 'Diarsipkan', 'Ditunda'].includes(project.status))
      const allowed = [
        'progress',
        'startedOn',
        'status',
        'updated',
        'blocker',
        'comments',
        'verifiedAt',
        'revisionPending',
        'revisionHours',
      ]
      requireThat(same(without(t, allowed), without(prev, allowed)))
    }
    if (t.status === 'Ditinjau')
      requireThat(next.evidence.some((e) => e.taskId === t.id && e.status === 'Menunggu'))
    if (t.status === 'Terverifikasi' && t.required)
      requireThat(next.evidence.some((e) => e.taskId === t.id && e.status === 'Diterima'))
    if (t.status === 'Terverifikasi') {
      requireThat(
        next.tasks.every((child) => child.parentId !== t.id || child.status === 'Terverifikasi'),
      )
      requireThat(t.progress === 100 && t.deps.every((id) => tasks.get(id)?.status === 'Terverifikasi'))
    }
    if (prev?.revisionPending || prev?.status === 'Perlu revisi') {
      requireThat(!prev.required || t.required)
      requireThat(t.status !== 'Terverifikasi')
    }
  }
  for (const proof of old.evidence) {
    const updated = proofs.get(proof.id)
    if (same(updated, proof)) continue
    const t = previous.get(proof.taskId)
    requireThat(
      updated &&
        t &&
        canManageProject(me, projects.get(t.projectId)) &&
        (proof.status === 'Menunggu' || proof.status === 'Diterima') &&
        effectiveReviewer(t, proof.id) === me.id &&
        proof.userId !== me.id &&
        t.assignee !== me.id,
    )
    if (proof.status === 'Diterima') {
      checkCorrection(old, next, me, t, proof, updated)
      continue
    }
    const fields = ['status', 'reviewer', 'note', 'reviewedAt', 'acceptedCriteria', 'criterionRefs']
    if (updated.acceptedCriteria)
      requireThat(
        Array.isArray(updated.acceptedCriteria) &&
          updated.acceptedCriteria.every((c) => proof.criteria?.includes(c)),
      )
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
  delete next.hiddenLoad
  for (const u of next.users ?? []) delete u.pending
  try {
    validateSpace(next)
  } catch (err) {
    throw new RequestError(
      400,
      err instanceof TypeError ? 'Periksa struktur data ruang kerja.' : err.message,
    )
  }
  requireThat(next.id === db.id)
  const current = next.users.find((user) => user.id === me.id)
  requireThat(
    current,
    me.role === 'Owner'
      ? 'Alihkan kepemilikan dahulu. Pemilik baru dapat melepas Anda dari ruang kerja.'
      : 'Hubungi pemilik untuk keluar dari ruang kerja.',
  )
  let handover
  const departures = old.users.filter((u) => !next.users.some((n) => n.id === u.id))
  if (departures.length) {
    requireThat(me.role === 'Owner')
    const expected = structuredClone(old)
    for (const user of departures) {
      const at = next.requests?.find(
        (r) =>
          r.result &&
          !old.requests?.find((p) => p.id === r.id)?.result &&
          (r.by === user.id || (r.type === 'Serah terima' && [r.from, r.to].includes(user.id))),
      )?.decidedAt
      closeDepartures(expected, user.id, at)
    }
    requireThat(same(expected.requests, next.requests), 'Tutup pengajuan anggota yang dilepas.')
  } else if (!same(old.requests, next.requests)) {
    const expected = structuredClone(old)
    const r = next.requests?.find(
      (r) =>
        !same(
          r,
          old.requests?.find((i) => i.id === r.id),
        ),
    )
    requireThat(r, 'Pengajuan tidak ditemukan.')
    if (r.type === 'Serah terima' && (!r.result || r.result === 'Disetujui'))
      requireThat(accountIds.has(r.to), 'Penerima belum aktif.')
    try {
      requestChange(expected, me, structuredClone(r))
    } catch (e) {
      throw new RequestError(409, e.message)
    }
    for (const key of ['users', 'requests', 'tasks', 'projects', 'evidence'])
      requireThat(same(expected[key], next[key]), 'Pengajuan berubah. Muat ulang data tim.')
    if (r.result === 'Disetujui') {
      handover = new Set(expected.tasks.filter((t, i) => !same(t, old.tasks[i])).map((t) => t.id))
      if (r.type === 'Serah terima')
        for (const [id, risk] of Object.entries(expected.risks)) {
          if (risk.reviewOwnerId !== old.risks[id]?.reviewOwnerId)
            requireThat(
              next.risks[id]?.reviewOwnerId === risk.reviewOwnerId,
              'Penanggung jawab risiko berubah.',
            )
        }
    }
  }
  const fixed = ['name', 'description', 'type', 'users', 'formerUsers', 'archived', 'defaultDailyHours']
  const issue = profileIssue(me, current)
  if (issue) throw new RequestError(400, issue.message)
  if (me.role !== 'Owner' || old.archived)
    requireThat(same(rosterFields(old.users, me.id), rosterFields(next.users, me.id)))
  if (me.role !== 'Owner')
    for (const key of fixed) if (key !== 'users') requireThat(same(old[key], next[key]))
  if (old.archived) {
    requireThat(
      same(
        without(old, ['archived', 'events', 'hiddenLoad', 'users']),
        without(next, ['archived', 'events', 'hiddenLoad', 'users']),
      ),
    )
  }
  const owners = next.users.filter((u) => u.role === 'Owner')
  requireThat(
    owners.length === 1 && accountIds.has(owners[0].id),
    'Aktifkan akun pemilik baru sebelum mengalihkan kepemilikan.',
  )
  const users = byId(next.users)
  const previousUsers = byId(db.users)
  for (const u of next.users)
    if (u.id !== me.id) {
      requireThat(u.bio === previousUsers.get(u.id)?.bio, 'Deskripsi hanya dapat diubah pemilik profil.')
      requireThat(u.photo === previousUsers.get(u.id)?.photo, 'Foto hanya dapat diubah pemilik profil.')
    }
  for (const u of db.users) requireThat(!users.has(u.id) || users.get(u.id).email === u.email)
  requireThat(new Set(next.users.map((u) => u.email.toLowerCase())).size === next.users.length)
  const projectIds = new Set(next.projects.map((p) => p.id))
  for (const p of old.projects) requireThat(projectIds.has(p.id))
  for (const p of next.projects) {
    const before = old.projects.find((x) => x.id === p.id)
    if (!before) {
      requireThat(
        canCreateProject(me, db) && canManageProject(me, p),
        'Buat proyek dengan akun Anda sebagai pengelola.',
      )
      requireThat(!p.createdBy || p.createdBy === me.id)
    } else {
      requireThat(p.createdBy === before.createdBy, 'Pembuat proyek tidak dapat diubah.')
      if (me.role === 'Member' && canManageProject(me, before)) requireThat(canManageProject(me, p))
    }
    if (before && !canManageProject(me, before)) {
      requireThat(same(before, p), 'Anda hanya menjadi anggota di proyek ini.')
      requireThat(
        old.tasks
          .filter((t) => t.projectId === p.id)
          .every((t) => next.tasks.some((i) => i.id === t.id)),
      )
    }
    if (before?.manager !== p.manager)
      requireThat(accountIds.has(p.manager), 'Pengelola proyek belum aktif.')
    if (before && me.role !== 'Owner')
      requireThat(
        same(
          (before.memberOnly ?? []).filter((id) => p.members.includes(id)),
          (p.memberOnly ?? []).filter((id) => p.members.includes(id)),
        ),
      )
    if (before?.status === 'Diarsipkan') {
      const allow = [
        'status',
        'previousStatus',
        'closedManager',
        'members',
        'memberRoles',
        'memberOnly',
        'manager',
        'archivedHealth',
        'archivedAt',
      ]
      requireThat(
        same(without(before, allow), without(p, allow)) &&
          (p.status === 'Diarsipkan' || p.status === (before.previousStatus ?? 'Aktif')),
        'Pulihkan proyek sebelum mengubahnya.',
      )
      requireThat(
        same(
          old.tasks.filter((t) => t.projectId === p.id),
          next.tasks.filter((t) => t.projectId === p.id),
        ),
      )
    }
    requireThat(p.members.every((id) => users.has(id)) && p.members.includes(p.manager))
    if (!['Diarsipkan', 'Selesai'].includes(p.status))
      requireThat(canManageProject(users.get(p.manager), p))
  }
  checkLogs(old, next, me, projectIds)
  checkTasks(old, next, me, handover)
  for (const task of next.tasks) {
    const prior = old.tasks.find((t) => t.id === task.id)
    if (
      prior?.assignee !== task.assignee ||
      prior?.reviewer !== task.reviewer ||
      prior?.delegation?.to !== task.delegation?.to
    ) {
      const changes = [
        prior?.assignee !== task.assignee ? task.assignee : undefined,
        prior?.reviewer !== task.reviewer ? task.reviewer : undefined,
        prior?.delegation?.to !== task.delegation?.to ? task.delegation?.to : undefined,
      ]
      for (const id of changes)
        if (id) requireThat(accountIds.has(id), 'Aktifkan akun pelaksana dan peninjau terlebih dahulu.')
    }
  }
  const hiddenRisks = Object.entries(db.risks).filter(([id]) => !Object.hasOwn(old.risks, id))
  const managed = new Set(next.projects.filter((p) => canManageProject(me, p)).map((p) => p.id))
  const accepted = Object.fromEntries([
    ...Object.entries(next.risks).filter(([, r]) => managed.has(r.projectId)),
    ...Object.entries(old.risks).filter(([, r]) => !managed.has(r.projectId)),
  ])
  for (const [id, risk] of Object.entries(accepted)) {
    requireThat(
      /^[\w-]+(?:~[1-9]\d*)?$/.test(id) &&
        projectIds.has(risk.projectId) &&
        !hiddenRisks.some(([hidden]) => hidden === id),
    )
  }
  for (const risk of Object.values(accepted)) {
    if (!risk.scheduledFor || risk.cleared || !risk.reviewOwnerId) continue
    const person = users.get(risk.reviewOwnerId),
      p = next.projects.find((p) => p.id === risk.projectId)
    if (!p || ['Selesai', 'Diarsipkan'].includes(p.status)) continue
    const prior = db.users.find((u) => u.id === risk.reviewOwnerId)
    if (
      prior &&
      canManageProject(
        prior,
        db.projects.find((b) => b.id === p.id),
      )
    )
      requireThat(person && canManageProject(person, p), 'Alihkan janji tinjauan risiko lebih dahulu.')
  }
  const full = { ...db }
  if (next.records !== undefined || old.records !== undefined) {
    requireThat(next.records !== undefined, 'Muat ulang halaman sebelum menyimpan catatan.', 409)
    const before = byId(old.records ?? []),
      after = byId(next.records)
    for (const r of old.records ?? []) {
      const changed = after.get(r.id)
      if (!same(r, changed)) requireThat(recordAccess(db, me, r, true))
      if (changed) requireThat(r.namespace === changed.namespace && r.projectId === changed.projectId)
    }
    for (const r of next.records)
      if (!same(before.get(r.id), r)) {
        requireThat(r.by === me.id && recordAccess(db, me, r, true))
        r.updatedAt = Date.now()
      }
    full.records = mergeVisible(db.records ?? [], old.records ?? [], next.records)
  }
  if (next.requests)
    full.requests = [
      ...next.requests,
      ...(db.requests ?? []).filter((r) => !old.requests?.some((i) => i.id === r.id)),
    ]
  if (me.role === 'Owner') {
    for (const key of fixed) if (Object.hasOwn(next, key)) full[key] = next[key]
  } else {
    // Keep private fields omitted from both the active and former member lists.
    full.users = db.users.map((user) => (user.id === me.id ? users.get(me.id) : user))
  }
  for (const key of ['projects', 'tasks', 'evidence', 'events'])
    full[key] = mergeVisible(db[key], old[key], next[key])
  const previousCancellations = new Set((old.cancelled ?? []).map((item) => item.task.id))
  const removed = (db.cancelled ?? []).filter((c) => !previousCancellations.has(c.task.id))
  for (const c of next.cancelled ?? []) requireThat(projectIds.has(c.task.projectId))
  full.cancelled = [...(next.cancelled ?? []), ...removed]
  full.risks = Object.fromEntries([...hiddenRisks, ...Object.entries(accepted)])
  validateSpace(full)
  for (const event of next.events.filter((e) => e.simulated && !old.events.some((o) => o.id === e.id))) {
    const task = full.tasks.find((t) => t.id === event.taskId)
    requireThat(task)
    const weeks = workloadWeeks(
      db,
      full,
      users.get(task.assignee),
      full.projects.find((p) => p.id === task.projectId),
      task,
    )
    requireThat(
      weeks.length &&
        weeks.every(
          (w) =>
            !w.share || (!w.shortfall && !w.unavailable && w.after.capacity > 0 && !w.after.overload),
        ),
      'Jadwal penerima tidak cukup hingga tenggat. Periksa kembali simulasi.',
      409,
    )
  }
  syncRisks(full)
  return full
}

import { validateRecords } from './records.ts'
import { encodedLimit, privateAttachmentLimit } from './limits.ts'
import { invalidPlanMessage, validPlanning } from './insights/planValidation.ts'
import { validQuietHours } from './community/personal.ts'
import { validRevisionHours } from './work/revision.ts'
import { validBio, validPhoto } from './community/profileFields.ts'
import type { Data } from './store'
import type { Evidence, Space, Task } from './model'
import { canManageProject, effectiveReviewer } from './model.ts'

export type Part = { key: string; proof?: string }
export type Manifest = { revision: string; segments: Part[][] }

export function isManifest(data: Data | Manifest): data is Manifest {
  return 'segments' in data && Array.isArray(data.segments)
}
export function parts(file: Manifest) {
  return file.segments.flat().map(({ key }) => {
    if (!/^teamour\.part\.[\w-]+$/.test(key)) throw Error('Referensi data tidak valid.')
    return key
  })
}
export function unpack(raw: string, storage: Pick<Storage, 'getItem'>): Data {
  const file: Data | Manifest = JSON.parse(raw)
  if (!isManifest(file)) return file
  parts(file)
  const spaces = file.segments.map((list) => {
    const sections = list.map(({ key }) => {
      const value = storage.getItem(key)
      if (!value) throw Error('Data lokal tidak lengkap.')
      return JSON.parse(value)
    })
    const [base, ...rows] = sections
    for (const { field, items } of rows) {
      if (!['tasks', 'evidence', 'events'].includes(field) || !Array.isArray(items))
        throw Error('Data tidak valid.')
      base[field].push(...items)
    }
    return base
  })
  return { revision: file.revision, spaces }
}

const listOf = (value: unknown, test: (txt: string) => boolean) =>
  Array.isArray(value) && value.every((x) => typeof x === 'string' && test(x))
const key = (id: string) =>
  typeof id === 'string' &&
  /^[\w-]{1,140}$/.test(id) &&
  !['__proto__', 'constructor', 'prototype'].includes(id)
const text = (s: string) => typeof s === 'string' && s.trim().length > 0
const date = (d: string) =>
  typeof d === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  new Date(d).toISOString().slice(0, 10) === d
const unique = (items: { id: string }[]) =>
  Array.isArray(items) &&
  items.every((i) => key(i.id)) &&
  new Set(items.map((i) => i.id)).size === items.length

function taskIssue(t: Space['tasks'][number], project?: Space['projects'][number]) {
  if (
    !t ||
    !key(t.id) ||
    !text(t.title) ||
    typeof t.description !== 'string' ||
    !key(t.assignee) ||
    !key(t.reviewer) ||
    typeof t.required !== 'boolean' ||
    !Number.isFinite(t.updated) ||
    (t.milestone != null && typeof t.milestone !== 'string') ||
    !['Rendah', 'Sedang', 'Tinggi', 'Kritis'].includes(t.priority) ||
    !['Belum mulai', 'Dikerjakan', 'Terhambat', 'Ditinjau', 'Perlu revisi', 'Terverifikasi'].includes(
      t.status,
    ) ||
    !Number.isFinite(t.progress) ||
    t.progress < 0 ||
    t.progress > 100
  )
    return 'Data tugas tidak lengkap.'
  if (
    !date(t.start) ||
    !date(t.due) ||
    t.start > t.due ||
    (t.startedOn != null && !date(t.startedOn)) ||
    (t.reviewDue != null && (!date(t.reviewDue) || t.reviewDue < t.start)) ||
    (project &&
      (t.start < project.start || t.due > project.due || (t.reviewDue && t.reviewDue > project.due)))
  )
    return 'Periksa tanggal mulai dan tenggat.'
  if (
    !Number.isFinite(t.hours) ||
    t.hours < 0.01 ||
    Math.abs(t.hours * 100 - Math.round(t.hours * 100)) > 1e-7
  )
    return 'Estimasi minimal 0,01 jam dengan maksimal dua angka desimal.'
  if (
    t.revisionHours !== undefined &&
    (!validRevisionHours(t.revisionHours) ||
      !(t.status === 'Perlu revisi' || (t.status === 'Terhambat' && t.revisionPending === true)))
  )
    return 'Estimasi sisa revisi tidak sesuai dengan status atau jumlah jam.'
  if (t.required && (t.assignee === t.reviewer || t.assignee === effectiveReviewer(t)))
    return 'Pilih peninjau selain pelaksana untuk tugas wajib bukti.'
  if (Array.isArray(t.deps) && t.deps.includes(t.id))
    return 'Ketergantungan melingkar. Hapus tugas ini dari daftar prasyaratnya sendiri.'
  if (
    !listOf(t.deps, key) ||
    new Set(t.deps).size !== t.deps.length ||
    (t.parentId != null && !key(t.parentId)) ||
    (t.criteria != null && !listOf(t.criteria, text)) ||
    (t.seriesId != null && !key(t.seriesId)) ||
    (t.seriesExcept != null && !listOf(t.seriesExcept, date)) ||
    (t.repeat != null && !['Mingguan', 'Bulanan'].includes(t.repeat))
  )
    return 'Periksa prasyarat dan pengulangan.'
  if (
    !Array.isArray(t.comments) ||
    t.comments.some(
      (c) =>
        !c ||
        !key(c.userId) ||
        !text(c.text) ||
        !Number.isFinite(c.at) ||
        (c.id != null && !key(c.id)) ||
        (c.replyTo != null && !key(c.replyTo)) ||
        (c.kind != null && !['Pertanyaan', 'Balasan', 'Terjawab', 'Keputusan'].includes(c.kind)) ||
        (c.mentions != null && !listOf(c.mentions, key)),
    )
  )
    return 'Periksa data diskusi tugas.'
}

export function validateSpace(s: Space) {
  validateRecords(s)
  if (
    !key(s.id) ||
    typeof s.description !== 'string' ||
    (s.type !== undefined && !['Usaha', 'Organisasi', 'Pendidikan', 'Umum'].includes(s.type)) ||
    !text(s.name) ||
    !unique(s.users) ||
    s.users.filter((u) => u.role === 'Owner').length !== 1 ||
    !unique(s.tasks) ||
    !unique(s.projects) ||
    !unique(s.evidence) ||
    !unique(s.events) ||
    !s.risks ||
    typeof s.risks !== 'object' ||
    Array.isArray(s.risks)
  )
    throw Error('Struktur ruang kerja tidak lengkap.')
  const pattern = s.defaultDailyHours
  if (
    pattern !== undefined &&
    (!Array.isArray(pattern) ||
      pattern.length !== 7 ||
      pattern.some((n) => !Number.isFinite(n) || n < 0 || n > 24 || !Number.isInteger(n * 10)) ||
      !pattern.some((n) => n > 0))
  )
    throw Error('Pola jam kerja awal tidak valid.')
  for (const u of [...s.users, ...(s.formerUsers ?? [])]) {
    if (u.bio !== undefined && !validBio(u.bio)) throw Error('Deskripsi profil tidak valid.')
    if (u.photo !== undefined && !validPhoto(u.photo))
      throw Error('Foto profil dalam ruang kerja tidak valid.')
    if (
      !text(u.name) ||
      (u.division != null && typeof u.division !== 'string') ||
      (u.skills != null && !listOf(u.skills, text)) ||
      (u.hoursByDate != null &&
        (typeof u.hoursByDate !== 'object' ||
          Array.isArray(u.hoursByDate) ||
          Object.entries(u.hoursByDate).some(
            ([d, h]) => !date(d) || !Number.isFinite(h) || h < 0 || h > 24,
          ))) ||
      (u.dailyHours != null &&
        (!Array.isArray(u.dailyHours) ||
          u.dailyHours.length !== 7 ||
          u.dailyHours.some((n) => !Number.isFinite(n) || n < 0 || n > 24))) ||
      !validQuietHours(u.notifications) ||
      (u.notifications?.muted != null && !listOf(u.notifications.muted, text)) ||
      (u.notifications?.readDue != null && !listOf(u.notifications.readDue, text)) ||
      !text(u.email) ||
      !Number.isFinite(u.capacity) ||
      u.capacity < 0 ||
      u.capacity > 168 ||
      !['Owner', 'Project Manager', 'Member'].includes(u.role) ||
      (u.unavailable && !u.unavailable.every(date))
    )
      throw Error('Periksa data anggota.')
  }
  const projects = new Set(s.projects.map((p) => p.id))
  const roster = new Map(s.users.map((u) => [u.id, u]))
  const team = new Map(s.projects.map((p) => [p.id, p]))
  for (const p of s.projects) {
    if (!validPlanning(p)) throw Error(invalidPlanMessage(p))
    if (
      !text(p.name) ||
      typeof p.description !== 'string' ||
      !['Rendah', 'Sedang', 'Tinggi', 'Kritis'].includes(p.priority) ||
      !date(p.start) ||
      !date(p.due) ||
      p.due < p.start ||
      !Array.isArray(p.members) ||
      !Array.isArray(p.milestones) ||
      !p.milestones.every((m) => typeof m === 'string') ||
      !p.members.every(key) ||
      (p.memberRoles != null &&
        (typeof p.memberRoles !== 'object' ||
          Array.isArray(p.memberRoles) ||
          Object.entries(p.memberRoles).some(
            ([id, label]) => !key(id) || !text(label) || label.length > 120,
          ))) ||
      !['Perencanaan', 'Aktif', 'Ditunda', 'Selesai', 'Diarsipkan'].includes(p.status)
    )
      throw Error('Periksa data proyek.')
    if (
      !p.members.every((id) => roster.has(id)) ||
      !p.members.includes(p.manager) ||
      (p.memberOnly != null && !listOf(p.memberOnly, key)) ||
      (!['Diarsipkan', 'Selesai'].includes(p.status) && !canManageProject(roster.get(p.manager)!, p))
    )
      throw Error('Periksa pengelola dan anggota proyek ' + p.name + '.')
  }
  const tasks = new Map(s.tasks.map((t) => [t.id, t]))
  const cancelled = new Set<string>()
  if (s.cancelled !== undefined && !Array.isArray(s.cancelled))
    throw Error('Daftar pembatalan tidak valid.')
  for (const [index, entry] of (s.cancelled ?? []).entries()) {
    const t = entry?.task
    if (
      !entry ||
      !key(entry.by) ||
      !Number.isFinite(entry.at) ||
      !text(entry.reason) ||
      (entry.batchId != null && !key(entry.batchId)) ||
      !t ||
      taskIssue(t) ||
      !projects.has(t.projectId) ||
      tasks.has(t.id) ||
      cancelled.has(t.id) ||
      t.status === 'Ditinjau' ||
      t.status === 'Terverifikasi' ||
      t.comments.some((c) => c.evidenceId)
    )
      throw Error('Periksa data pembatalan tugas nomor ' + (index + 1) + '.')
    cancelled.add(t.id)
  }
  const pending = new Map<string, number>()
  for (const e of s.evidence)
    if (e.status === 'Menunggu') pending.set(e.taskId, (pending.get(e.taskId) ?? 0) + 1)
  const issues = s.tasks.flatMap((t) => {
    const issue = taskIssue(t, team.get(t.projectId))
    if (issue) return [String(t.title || t.id) + '. ' + issue]
    if ((pending.get(t.id) ?? 0) !== (t.status === 'Ditinjau' ? 1 : 0))
      return [t.title + '. Hanya tugas Ditinjau yang harus memiliki tepat satu bukti Menunggu.']
    return []
  })
  if (issues.length) throw Error(issues.join(' '))
  const children = new Map<string, string[]>()
  for (const t of s.tasks)
    if (t.parentId) children.set(t.parentId, [...(children.get(t.parentId) ?? []), t.id])
  const seen = new Set<string>(),
    visiting = new Set<string>()
  function visit(id: string) {
    if (seen.has(id)) return
    if (visiting.has(id)) throw Error('Tugas memiliki ketergantungan melingkar.')
    const t = tasks.get(id)
    if (
      !t ||
      !projects.has(t.projectId) ||
      (t.parentId != null &&
        (t.parentId === t.id ||
          tasks.get(t.parentId)?.projectId !== t.projectId ||
          tasks.get(t.parentId)?.parentId)) ||
      (t.delegation != null &&
        (!date(t.delegation.until) ||
          !key(t.delegation.by) ||
          !key(t.delegation.to) ||
          !key(t.delegation.evidenceId) ||
          !text(t.delegation.reason))) ||
      t.comments.some(
        (c) =>
          c.evidenceId != null && !s.evidence.some((e) => e.id === c.evidenceId && e.taskId === t.id),
      )
    )
      throw Error('Periksa data tugas ' + (t?.title ?? id) + '.')
    if (t.status !== 'Terverifikasi') {
      const project = team.get(t.projectId)!
      if (
        ![t.assignee, t.reviewer, effectiveReviewer(t)].every((id) => project.members.includes(id)) ||
        ![t.reviewer, effectiveReviewer(t)].every((id) => canManageProject(roster.get(id)!, project))
      )
        throw Error('Periksa pelaksana dan peninjau tugas ' + t.title + ' di ' + project.name + '.')
    }
    visiting.add(id)
    for (const dep of [...t.deps, ...(children.get(t.id) ?? [])]) {
      if (tasks.get(dep)?.projectId !== t.projectId)
        throw Error('Prasyarat tidak ditemukan dalam proyek.')
      visit(dep)
    }
    visiting.delete(id)
    seen.add(id)
  }
  for (const t of s.tasks) visit(t.id)
  for (const e of s.evidence) {
    const localDoc =
      typeof document !== 'undefined' &&
      /^[-\w]+$/.test(e.taskId) &&
      e.url === new URL('bukti/' + e.taskId + '.html', document.baseURI).href
    if (!tasks.has(e.taskId) || !Number.isFinite(e.at) || !key(e.userId))
      throw Error('Data rujukan bukti tidak sesuai.')
    if (
      e.criterionRefs !== undefined &&
      (e.status === 'Menunggu' ||
        !Array.isArray(e.criterionRefs) ||
        e.criterionRefs.length !== e.criteria?.length ||
        !e.criterionRefs.every((value) => text(value) && value.length <= 160))
    )
      throw Error('Acuan per syarat tidak sesuai dengan bukti.')
    if (e.criteria != null && !listOf(e.criteria, text)) throw Error('Kriteria bukti tidak valid.')
    if (
      e.attachments != null &&
      (!Array.isArray(e.attachments) || e.attachments.length > 2 || !e.attachment)
    )
      throw Error('Jumlah lampiran tidak sesuai.')
    if (e.attachment) {
      const files = [e.attachment, ...(e.attachments ?? [])]
      if (files.reduce((n, f) => n + f.size, 0) > privateAttachmentLimit)
        throw Error('Total lampiran melebihi 2 MB.')
      for (const file of files) {
        if (
          !text(file.name) ||
          !Number.isFinite(file.size) ||
          file.size <= 0 ||
          file.size > privateAttachmentLimit ||
          typeof file.data !== 'string' ||
          file.data.length > encodedLimit(file.size) ||
          !/^data:(image\/(png|jpeg|webp)|application\/pdf);base64,[\w+/=]+$/.test(file.data)
        )
          throw Error('Jenis lampiran tidak didukung.')
      }
    } else if (!localDoc && !/^https:\/\//i.test(e.url)) throw Error('Alamat bukti tidak valid.')
    if (
      !['Menunggu', 'Diterima', 'Perlu revisi'].includes(e.status) ||
      typeof e.description !== 'string'
    )
      throw Error('Data bukti tidak valid.')
  }
  if (
    s.events.some(
      (e) =>
        !Array.isArray(e.readBy) ||
        !text(e.text) ||
        !Number.isFinite(e.at) ||
        (e.mentions != null && !listOf(e.mentions, key)) ||
        (e.recipients != null && !listOf(e.recipients, key)) ||
        (e.changes != null && !listOf(e.changes, text)) ||
        (e.requestId != null && !key(e.requestId)) ||
        (e.commentId != null && !key(e.commentId)) ||
        (e.target &&
          !/^[a-z-]+(?:\/[\w-]+)?$/i.test(e.target) &&
          !/^risks\/[\w-]+~[1-9]\d*$/.test(e.target)),
    )
  )
    throw Error('Data aktivitas tidak sesuai.')
  if (s.requests !== undefined) {
    if (!unique(s.requests)) throw Error('Nomor pengajuan tim tidak valid atau berulang.')
    const requestById = new Map(s.requests.map((item) => [item.id, item]))
    const known = new Set([...s.users, ...(s.formerUsers ?? [])].map((u) => u.id))
    for (const [index, r] of s.requests.entries()) {
      function reject(issue: string): never {
        throw Error('Pengajuan ' + (index + 1) + ' (' + r.id + '): ' + issue + '.')
      }
      const person = (id: string) => key(id) && known.has(id)
      if (!person(r.by)) reject('pemohon tidak dikenal')
      if (!date(r.start)) reject('tanggal mulai tidak valid')
      if (
        r.replaces !== undefined &&
        (r.type !== 'Cuti' ||
          r.result !== 'Disetujui' ||
          !listOf(r.replaces, (id) => {
            const prior = requestById.get(id)
            return (
              prior?.type === 'Cuti' &&
              prior.id !== r.id &&
              prior.by === r.by &&
              prior.result === 'Disetujui' &&
              prior.start <= r.end &&
              prior.end >= r.start
            )
          }) ||
          new Set(r.replaces).size !== r.replaces.length)
      )
        reject('rujukan jadwal lama tidak sesuai')
      if (r.result === undefined) {
        if (
          [r.reason, r.decidedAt, r.decidedBy, r.assignments, r.skippedDates, r.retainRiskIds].some(
            (v) => v !== undefined,
          )
        )
          reject('ada rincian keputusan tanpa status')
        if (!roster.has(r.by)) reject('pemohon sudah keluar')
      } else {
        if (!['Disetujui', 'Ditolak', 'Ditarik'].includes(r.result))
          reject('status keputusan tidak dikenal')
        if (
          !r.decidedBy ||
          !person(r.decidedBy) ||
          !Number.isSafeInteger(r.decidedAt) ||
          r.decidedAt! <= 0
        )
          reject('penanggung jawab atau waktu keputusan tidak valid')
        if (r.result === 'Ditarik' && r.decidedBy !== r.by) reject('penarikan harus oleh pemohon')
        if (r.reason !== undefined && (!text(r.reason) || r.reason.length > 400))
          reject('alasan tidak valid')
        if (r.result !== 'Disetujui' && (r.assignments || r.skippedDates || r.retainRiskIds))
          reject('rincian pengalihan tanpa persetujuan')
        if (
          r.assignments !== undefined &&
          (!Array.isArray(r.assignments) ||
            r.assignments.some(
              (a) =>
                !a ||
                !key(a.taskId) ||
                (a.assignee !== undefined && !person(a.assignee)) ||
                (a.reviewer !== undefined && !person(a.reviewer)),
            ) ||
            new Set(r.assignments.map((a) => a.taskId)).size !== r.assignments.length)
        )
          reject('penugasan pengganti tidak valid')
      }
      if (r.type === 'Cuti') {
        const span = (Date.parse(r.end) - Date.parse(r.start)) / 86400000
        if (!date(r.end) || span < 0 || span > 365) reject('rentang cuti harus 1 sampai 366 hari')
        if (!Number.isFinite(r.hours) || r.hours < 0 || r.hours > 24 || !Number.isInteger(r.hours * 10))
          reject('jam cuti tidak valid')
        const inRange = (d: string) => date(d) && d >= r.start && d <= r.end
        if (
          r.schedule !== undefined &&
          (!r.schedule ||
            typeof r.schedule !== 'object' ||
            Array.isArray(r.schedule) ||
            Object.keys(r.schedule).length !== span + 1 ||
            Object.entries(r.schedule).some(
              ([d, n]) => !inRange(d) || !Number.isFinite(n) || n < 0 || n > 24,
            ))
        )
          reject('jadwal awal tidak valid')
        if (
          (r.skippedDates !== undefined && !listOf(r.skippedDates, inRange)) ||
          (r.excludedDates !== undefined &&
            (!listOf(r.excludedDates, inRange) ||
              r.excludedDates.length > span ||
              new Set(r.excludedDates).size !== r.excludedDates.length)) ||
          r.retainRiskIds !== undefined
        )
          reject('pengecualian jadwal tidak valid')
      } else {
        if (
          r.type !== 'Serah terima' ||
          !projects.has(r.projectId) ||
          !person(r.from) ||
          !person(r.to) ||
          r.from === r.to ||
          !listOf(r.work, text) ||
          r.skippedDates ||
          r.schedule
        )
          reject('proyek, pengelola atau daftar pekerjaan tidak valid')
        if (!r.result && (!roster.has(r.to) || !roster.has(r.from)))
          reject('penerima atau pengelola sudah keluar')
        if (r.result === 'Disetujui' && r.decidedBy !== r.to) reject('penerima harus menyetujui sendiri')
        if (
          r.retainRiskIds !== undefined &&
          !listOf(r.retainRiskIds, (id) => /^[\w-]+(?:~[1-9]\d*)?$/.test(id))
        )
          reject('daftar risiko tidak valid')
      }
    }
  }
  for (const r of Object.values(s.risks))
    if (
      !r ||
      !text(r.title) ||
      !projects.has(r.projectId) ||
      (r.related && !Array.isArray(r.related)) ||
      (r.history && !Array.isArray(r.history))
    )
      throw Error('Riwayat risiko tidak lengkap.')
}

const validMoment = (time: number) => Number.isSafeInteger(time) && time >= 0 && time <= 8.64e15
type ArchiveDecision = { reviewer?: string; revised?: boolean; corrected?: boolean }
function archiveIssue(
  task: Task,
  history: Evidence[],
  users: Set<string>,
  decisions: Map<string, ArchiveDecision>,
) {
  if (task.progress !== 100) return 'Progres tugas terverifikasi harus 100%.'
  if (task.revisionPending || task.delegation) return 'Revisi atau delegasi masih aktif.'
  if (task.verifiedAt !== undefined && !validMoment(task.verifiedAt))
    return 'Waktu verifikasi tidak valid.'
  // Submissions are prepended. A stable descending sort keeps their order within one millisecond.
  history.sort((a, b) => b.at - a.at)
  const latest = history[0]
  if (!latest) {
    if (task.required || task.criteria?.length) return 'Bukti yang diterima tidak ditemukan di cadangan.'
    return
  }
  const decision = decisions.get(latest.id)
  if (
    latest.status !== 'Diterima' ||
    latest.correctedAt !== undefined ||
    decision?.corrected ||
    decision?.revised
  )
    return 'Bukti terbaru belum disetujui atau sudah dikoreksi.'
  if (latest.userId !== task.assignee) return 'Pengirim bukti terbaru berbeda dari pelaksana.'
  if ((task.criteria ?? []).some((criterion) => !latest.criteria?.includes(criterion)))
    return 'Syarat tugas belum tercantum pada bukti terbaru.'
  let nextSubmission = task.verifiedAt ?? Infinity
  for (const proof of history) {
    if (proof !== latest && proof.status !== 'Perlu revisi')
      return 'Ada lebih dari satu persetujuan aktif untuk tugas ini.'
    const review = proof.reviewedAt
    const correction = proof.correctedAt
    if (
      !validMoment(proof.at) ||
      proof.at > nextSubmission ||
      (review !== undefined && (!validMoment(review) || review < proof.at || review > nextSubmission)) ||
      (correction !== undefined &&
        (!validMoment(correction) || correction < (review ?? proof.at) || correction > nextSubmission))
    )
      return 'Urutan waktu pengiriman, tinjauan, koreksi, dan verifikasi tidak sesuai.'
    nextSubmission = proof.at
    // Older archives omit decision metadata. Delegates may have left the project since approval.
    const recorded = decisions.get(proof.id)?.reviewer
    const reviewer = proof.reviewer ?? recorded ?? (proof === latest ? task.reviewer : undefined)
    if (
      !users.has(proof.userId) ||
      (reviewer !== undefined && (!users.has(reviewer) || reviewer === proof.userId)) ||
      (recorded && reviewer !== recorded) ||
      (proof === latest && reviewer !== task.reviewer && !recorded)
    )
      return 'Periksa pengirim dan peninjau pada riwayat bukti.'
    const checked = proof.acceptedCriteria
    if (
      (checked !== undefined &&
        (!listOf(checked, text) || checked.some((c) => !proof.criteria?.includes(c)))) ||
      (proof === latest && proof.criteria?.some((c) => !checked?.includes(c)))
    )
      return 'Persetujuan syarat bukti tidak lengkap.'
  }
}

export function validateArchiveSpace(space: Space) {
  validateSpace(space)
  const history = new Map<string, Evidence[]>()
  for (const proof of space.evidence) {
    const entries = history.get(proof.taskId) ?? []
    entries.push(proof)
    history.set(proof.taskId, entries)
  }
  const users = new Set([...space.users, ...(space.formerUsers ?? [])].map((u) => u.id))
  const decisions = new Map<string, ArchiveDecision>()
  for (const event of space.events) {
    if (event.kind !== 'Bukti' || !event.evidenceId) continue
    const record = decisions.get(event.evidenceId) ?? {}
    if (event.text.startsWith('mengoreksi persetujuan')) record.corrected = true
    else if (event.text.startsWith('meminta revisi ')) {
      record.revised = true
      record.reviewer = event.userId
    } else if (event.text.startsWith('menyetujui bukti ')) record.reviewer = event.userId
    else continue
    decisions.set(event.evidenceId, record)
  }
  for (const task of space.tasks) {
    if (task.status !== 'Terverifikasi') continue
    const issue = archiveIssue(task, history.get(task.id) ?? [], users, decisions)
    if (issue) throw Error(task.title + '. ' + issue)
  }
}

export function readArchive(input: string, source?: Pick<Storage, 'getItem'>) {
  const payload = JSON.parse(input)
  const file = payload.index ?? payload
  const spaces: Space[] = []
  const errors: string[] = []
  const storage = source ?? { getItem: (id: string) => payload.parts?.[id] ?? null }
  const attempted = new Set<string>()
  function accept(space: Space) {
    validateArchiveSpace(space)
    if (attempted.has(space.id)) throw Error('ID ruang duplikat.')
    attempted.add(space.id)
    spaces.push(space)
  }
  if (file.format === 'TeamOur/1' && file.space) accept(file.space)
  else if (Array.isArray(file.segments) || Array.isArray(file.spaces)) {
    const blocks = file.segments ?? file.spaces
    for (let i = 0; i < blocks.length; i++) {
      try {
        accept(
          file.segments
            ? unpack(JSON.stringify({ segments: [blocks[i]], revision: file.revision }), storage)
                .spaces[0]
            : blocks[i],
        )
      } catch (error) {
        errors.push(
          'Ruang ' +
            (i + 1) +
            ' gagal dibaca. ' +
            (error instanceof Error ? error.message : 'Periksa berkas.'),
        )
      }
    }
  } else throw Error('Gunakan berkas JSON cadangan TeamOur.')
  if (!spaces.length) throw Error(errors[0] ?? 'Tidak ada ruang yang bisa dipulihkan.')
  return { spaces, errors }
}

export function parseBackup(input: string) {
  const { spaces } = readArchive(input)
  if (spaces.length > 1) throw Error('Pilih satu ruang dari cadangan ini.')
  return spaces[0]
}

export function copyWorkspace(s: Space, name: string, projectId: string) {
  const copy = structuredClone(s)
  delete copy.hiddenLoad
  for (const user of copy.users) delete user.pending
  copy.name = name.trim()
  copy.archived = false
  if (projectId) {
    const p = copy.projects.find((p) => p.id === projectId)
    if (!p) throw Error('Proyek tidak ditemukan.')
    copy.projects = [p]
    copy.records = copy.records?.filter((r) => r.projectId === projectId)
    copy.requests = copy.requests?.filter((r) => r.type === 'Serah terima' && r.projectId === projectId)
    copy.cancelled = copy.cancelled?.filter((c) => c.task.projectId === projectId)
    copy.tasks = copy.tasks.filter((t) => t.projectId === projectId)
    const ids = new Set(copy.tasks.map((t) => t.id))
    copy.evidence = copy.evidence.filter((e) => ids.has(e.taskId))
    copy.events = copy.events.filter((e) => e.projectId === projectId)
    const users = copy.users
    copy.users = copy.users.filter(
      (u) => u.role === 'Owner' || p.members.includes(u.id) || p.manager === u.id,
    )
    copy.risks = Object.fromEntries(
      Object.entries(copy.risks).filter(([, r]) => r.projectId === projectId),
    )
    const participants = new Set([
      ...(copy.cancelled ?? []).flatMap(({ task, by }) => [
        by,
        task.createdBy,
        task.assignee,
        task.reviewer,
        ...task.comments.map((c) => c.userId),
      ]),
      ...(copy.requests ?? []).flatMap((r) => [
        r.by,
        r.decidedBy,
        ...(r.assignments ?? []).flatMap((a) => [a.assignee, a.reviewer]),
        ...(r.type === 'Serah terima' ? [r.from, r.to] : []),
      ]),
      ...copy.events.map((e) => e.userId),
      ...copy.tasks.flatMap((t) => [t.reviewer, t.assignee, ...t.comments.map((c) => c.userId)]),
      ...copy.evidence.flatMap((e) => [e.userId, e.reviewer]),
      ...Object.values(copy.risks).flatMap((r) => [r.userId, ...(r.history ?? []).map((h) => h.userId)]),
      p.closedManager,
      p.review?.by,
      ...(p.plans ?? []).map((x) => x.by),
      ...(p.handovers ?? []).flatMap((h) => [h.sentBy, ...(h.receivedBy ? [h.receivedBy] : [])]),
    ])
    const active = new Set(copy.users.map((u) => u.id))
    copy.formerUsers = [...users, ...(copy.formerUsers ?? [])].filter(
      (u) => participants.has(u.id) && !active.has(u.id),
    )
  }
  validateSpace(copy)
  return copy
}

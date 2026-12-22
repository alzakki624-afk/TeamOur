import {
  available,
  pendingRevision,
  remaining,
  scheduledHours,
  workloadWeeks,
} from '../insights/engine.ts'
import {
  effectiveReviewer,
  formatHours,
  today,
  canManageProject,
  type Space,
  type User,
  type EventLog,
  type TeamRequest,
  type Task,
} from '../model.ts'

export const suggestedHours = (type?: string) =>
  type === 'Organisasi' ? 8 : type === 'Pendidikan' ? 12 : 40
export function canSeeRequestEvent(e: EventLog, db: Space, me: User) {
  if (e.requestId) {
    const r = db.requests?.find((i) => i.id === e.requestId)
    return (
      me.role === 'Owner' ||
      r?.by === me.id ||
      (r?.type === 'Serah terima' &&
        db.projects.some((p) => p.id === r.projectId && p.members.includes(me.id)))
    )
  }
  if (
    e.kind === 'Tim' &&
    e.target === 'workspace' &&
    e.mentions?.length &&
    /cuti|jadwal|jam kerja/i.test(e.text)
  )
    return me.role === 'Owner' || e.mentions.includes(me.id)
  return true
}

export function handoverTasks(db: Space, id: string, from: string) {
  return db.tasks.filter(
    (t) =>
      t.projectId === id &&
      t.status !== 'Terverifikasi' &&
      (t.reviewer === from || t.assignee === from || t.delegation?.to === from),
  )
}
export function handoverRisks(db: Space, id: string, from: string) {
  return Object.entries(db.risks).filter(
    ([, r]) => r.projectId === id && r.scheduledFor && r.reviewOwnerId === from && !r.cleared,
  )
}

export function signature(db: Space, id: string, from: string) {
  const tasks = handoverTasks(db, id, from).map((t) =>
    JSON.stringify([
      t.id,
      t.reviewer,
      t.assignee,
      t.status,
      t.delegation,
      t.start,
      t.due,
      t.reviewDue,
      t.hours,
      t.progress,
      t.required,
      t.deps,
    ]),
  )
  return [
    ...tasks,
    ...handoverRisks(db, id, from).map(([key, r]) =>
      JSON.stringify(['risk', key, r.scheduledFor, r.reviewOwnerId]),
    ),
  ].sort()
}
export type Leave = Extract<TeamRequest, { type: 'Cuti' }>
export function requestDue(r: TeamRequest, me: User) {
  return !r.result && (r.type === 'Cuti' ? me.role === 'Owner' : r.to === me.id && r.start <= today())
}
export const lastLeaveDay = (start: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(start) && Number.isFinite(Date.parse(start))
    ? new Date(Date.parse(start) + 365 * 86_400_000).toISOString().slice(0, 10)
    : ''

export function daysOf(r: Leave) {
  const days = (Date.parse(r.end) - Date.parse(r.start)) / 86400000
  if (
    !Number.isInteger(days) ||
    days < 0 ||
    days > 365 ||
    r.hours < 0 ||
    r.hours > 24 ||
    !Number.isInteger(r.hours * 10)
  )
    throw Error('Pilih rentang hingga 366 hari dan jam yang valid.')
  const dates = Array.from({ length: days + 1 }, (_, i) =>
    new Date(Date.parse(r.start) + i * 86400000).toISOString().slice(0, 10),
  )
  const excluded = r.excludedDates ?? []
  const allowed = new Set(dates)
  if (excluded.length >= dates.length || excluded.some((day) => !allowed.delete(day)))
    throw Error('Pilih setidaknya satu hari dalam rentang pengajuan.')
  return dates
}
export function overlapDays(a: Leave, b: Leave) {
  if (a.start > b.end || a.end < b.start) return false
  const excluded = new Set([...(a.excludedDates ?? []), ...(b.excludedDates ?? [])])
  return daysOf(a).some((d) => d >= b.start && d <= b.end && !excluded.has(d))
}
export function leavePreview(user: User, r: Leave) {
  const excluded = new Set(r.excludedDates)
  return daysOf(r).map((day) => {
    const current = available(user, day, day),
      before = r.schedule?.[day]
    return {
      day,
      current,
      before,
      skip: excluded.has(day)
        ? 'Tidak diajukan'
        : day < today()
          ? 'Sudah lewat'
          : before === undefined
            ? 'Jadwal awal tidak tercatat'
            : before !== current
              ? 'Jadwal berubah'
              : '',
    }
  })
}

// Called on the simulated decision, after reassignments and calendar changes.
export function leaveConflicts(after: Space, r: Leave) {
  const user = active(after, r.by)
  const current = today()
  const actual = daysOf(r).filter(
    (day) => day >= current && !r.excludedDates?.includes(day) && !r.skippedDates?.includes(day),
  )
  const conflicts: {
    taskId: string
    title: string
    shortfall: number
    review: boolean
    unestimated?: boolean
  }[] = []
  const projects = new Set(
    after.projects.filter((p) => ['Aktif', 'Perencanaan'].includes(p.status)).map((p) => p.id),
  )
  for (const task of after.tasks) {
    if (!projects.has(task.projectId) || task.status === 'Terverifikasi') continue
    const review = task.status === 'Ditinjau' && effectiveReviewer(task) === user.id
    if (!review && task.assignee !== user.id) continue
    const start = review ? current : [current, task.startedOn ?? task.start].sort()[1]
    const end = [start, review ? (task.reviewDue ?? task.due) : task.due].sort()[1]
    if (!actual.some((day) => day >= start && day <= end)) continue
    if (!review && !remaining(task)) {
      if (pendingRevision(after, task))
        conflicts.push({ taskId: task.id, title: task.title, shortfall: 0, review, unestimated: true })
      continue
    }
    const budget = available(user, start, end)
    const shortfall = review ? 0 : scheduledHours(after, user, start, end) - budget
    if ((review && !budget) || shortfall > 1e-6)
      conflicts.push({ taskId: task.id, title: task.title, shortfall, review })
  }
  return conflicts
}
export function leaveReplacements(db: Space, user: User, r: Leave) {
  const prior = (db.requests ?? [])
    .filter(
      (row): row is Leave =>
        row.id !== r.id &&
        row.type === 'Cuti' &&
        row.by === r.by &&
        row.result === 'Disetujui' &&
        row.start <= r.end &&
        row.end >= r.start,
    )
    .sort((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0))
  return leavePreview(user, r).flatMap(({ day, current, skip }) => {
    if (skip || current === r.hours) return []
    const old = prior.find((i) => i.start <= day && i.end >= day && !i.skippedDates?.includes(day))
    return old && old.hours === current ? [{ day, current, old }] : []
  })
}

export function delegatedLeave(t: Task, r: TeamRequest, user: User) {
  if (
    r.type !== 'Cuti' ||
    r.hours ||
    t.status !== 'Ditinjau' ||
    !t.delegation ||
    t.delegation.to !== r.by ||
    t.delegation.until < today()
  )
    return false
  const due = t.reviewDue ?? t.due
  const end = due < today() ? today() : due
  return leavePreview(user, r).some(({ day, skip }) => !skip && day <= end && day <= t.delegation!.until)
}

export function impacted(db: Space, r: TeamRequest) {
  if (r.type === 'Serah terima') return handoverTasks(db, r.projectId, r.from)
  const excluded = new Set([...(r.excludedDates ?? []), ...(r.skippedDates ?? [])])
  const dates = daysOf(r).filter((day) => day >= today() && !excluded.has(day))
  const active = new Set(
    db.projects.filter((p) => ['Aktif', 'Perencanaan'].includes(p.status)).map((p) => p.id),
  )
  return db.tasks.filter(
    (t) =>
      active.has(t.projectId) &&
      t.status !== 'Terverifikasi' &&
      (t.assignee === r.by || t.reviewer === r.by || t.delegation?.to === r.by) &&
      dates.some((day) => {
        const start = t.status === 'Ditinjau' ? today() : (t.startedOn ?? t.start)
        const due = t.status === 'Ditinjau' ? (t.reviewDue ?? t.due) : t.due
        return day >= start && day <= (due < today() ? today() : due)
      }),
  )
}
export function closeDepartures(db: Space, id: string, at: number) {
  for (const r of db.requests ?? [])
    if (!r.result && (r.by === id || (r.type === 'Serah terima' && [r.from, r.to].includes(id)))) {
      r.result = 'Ditolak'
      r.reason = 'Keanggotaan berakhir. Buat pengajuan baru jika diperlukan.'
      r.decidedBy = db.users.find((u) => u.role === 'Owner')!.id
      r.decidedAt = at
    }
}
function active(db: Space, id: string) {
  const user = db.users.find((u) => u.id === id && !u.pending)
  if (!user) throw Error('Anggota sudah tidak aktif.')
  return user
}
function check(db: Space, r: TeamRequest) {
  active(db, r.by)
  if (r.type === 'Cuti') {
    daysOf(r)
    return
  }
  const p = db.projects.find((i) => i.id === r.projectId),
    to = active(db, r.to)
  if (
    !p ||
    !['Aktif', 'Perencanaan'].includes(p.status) ||
    p.manager !== r.from ||
    !p.members.includes(to.id) ||
    !canManageProject(to, p) ||
    r.from === r.to
  )
    throw Error('Periksa pengelola, penerima dan status proyek.')
  if (JSON.stringify(r.work) !== JSON.stringify(signature(db, p.id, r.from)))
    throw Error('Tanggung jawab berubah. Tolak pengajuan ini dan minta usulan baru.')
}
function transfer(db: Space, r: TeamRequest) {
  const hand = r.type === 'Serah terima',
    from = hand ? r.from : r.by
  const people = impacted(db, r)
  const edits = new Map(r.assignments?.map((a) => [a.taskId, a]))
  if (
    edits.size !== (r.assignments?.length ?? 0) ||
    [...edits.keys()].some((id) => !people.some((t) => t.id === id))
  )
    throw Error('Daftar tugas terdampak telah berubah.')
  const changed = people.flatMap((t) => {
    const edit = edits.get(t.id)
    if (!hand && delegatedLeave(t, r, active(db, from))) {
      if (edit?.reviewer !== t.reviewer || edit.assignee)
        throw Error('Kembalikan delegasi ' + t.title + ' sebelum menyetujui cuti.')
      const reviewer = active(db, t.reviewer)
      const p = db.projects.find((project) => project.id === t.projectId)
      const deadline = [today(), t.reviewDue ?? t.due].sort()[1]
      if (
        !p?.members.includes(reviewer.id) ||
        !canManageProject(reviewer, p) ||
        reviewer.id === t.assignee ||
        reviewer.id === r.by ||
        !available(reviewer, today(), deadline) ||
        db.evidence.some((e) => e.taskId === t.id && e.status === 'Menunggu' && e.userId === reviewer.id)
      )
        throw Error('Peninjau asal ' + t.title + ' tidak tersedia. Alihkan tinjauan di Pusat bukti.')
      const { delegation, ...rest } = t
      return [{ ...rest, updated: r.decidedAt! }]
    }
    const next = (field: 'reviewer' | 'assignee') => {
      const value = edit?.[field]
      if (value && t[field] !== from) throw Error('Hanya peran yang terdampak dapat dialihkan.')
      const id = value || (hand && t[field] === from ? r.to : t[field])
      if (id === t[field]) return id
      const p = db.projects.find((p) => p.id === t.projectId)!,
        u = active(db, id)
      if (!p.members.includes(id) || (field === 'reviewer' && !canManageProject(u, p)))
        throw Error('Periksa akses pengganti untuk ' + t.title + '.')
      return id
    }
    const assignee = next('assignee'),
      reviewer = next('reviewer')
    if (
      t.status === 'Ditinjau' &&
      t.delegation &&
      t.delegation.until >= today() &&
      (hand || reviewer !== t.reviewer)
    )
      throw Error('Selesaikan atau kembalikan delegasi ' + t.title + ' lebih dulu.')
    if (t.assignee === assignee && t.reviewer === reviewer) return []
    if (t.status === 'Ditinjau' && t.assignee !== assignee)
      throw Error('Tuntaskan tinjauan hasil ' + t.title + ' sebelum mengganti pelaksana.')
    if (
      (t.required && assignee === reviewer) ||
      db.evidence.some((e) => e.taskId === t.id && e.status === 'Menunggu' && e.userId === reviewer)
    )
      throw Error('Pisahkan peninjau dan pelaksana ' + t.title + '.')
    return [{ ...t, assignee, reviewer, updated: r.decidedAt! }]
  })
  const lookup = new Map(changed.map((t) => [t.id, t]))
  const after = { ...db, tasks: db.tasks.map((t) => lookup.get(t.id) ?? t) }
  for (const task of changed) {
    const project = db.projects.find((p) => p.id === task.projectId)!
    if (task.assignee !== people.find((t) => t.id === task.id)?.assignee) {
      const user = active(db, task.assignee)
      const weeks = workloadWeeks(db, after, user, project, task)
      if (!weeks.length) throw Error('Periksa rentang kerja ' + task.title + '.')
      const bad = weeks.find(
        (w) => w.share > 0 && (w.shortfall || w.unavailable || w.after.overload || !w.after.capacity),
      )
      if (bad)
        throw Error(
          task.title +
            ' kekurangan ' +
            formatHours(bad.shortfall || bad.after.hours - bad.after.capacity) +
            ' jam. Pilih pelaksana lain atau ubah jadwal tugas.',
        )
    }
    if (
      task.status === 'Ditinjau' &&
      task.reviewer !== people.find((t) => t.id === task.id)?.reviewer &&
      !available(active(db, task.reviewer), today(), [today(), task.reviewDue ?? task.due].sort()[1])
    )
      throw Error('Peninjau ' + task.title + ' tidak tersedia. Pilih peninjau lain.')
  }
  if (hand) {
    const risks = handoverRisks(db, r.projectId, r.from)
    if (r.retainRiskIds?.some((id) => !risks.some(([key]) => key === id)))
      throw Error('Daftar risiko berubah.')
    for (const [id, risk] of risks) if (!r.retainRiskIds?.includes(id)) risk.reviewOwnerId = r.to
    db.projects.find((p) => p.id === r.projectId)!.manager = r.to
  }
  db.tasks = after.tasks
}
function identity(r: TeamRequest) {
  const {
    result,
    decidedBy,
    decidedAt,
    reason,
    assignments,
    retainRiskIds,
    skippedDates,
    replaces,
    ...original
  } = r
  return JSON.stringify(original)
}
export function requestChange(db: Space, me: User, r: TeamRequest) {
  if (db.archived) throw Error('Ruang diarsipkan.')
  const previous = db.requests?.find((i) => i.id === r.id)
  if (!previous) {
    if (
      r.by !== me.id ||
      r.result ||
      r.start < today() ||
      r.decidedBy ||
      r.decidedAt ||
      r.assignments ||
      r.skippedDates ||
      r.replaces ||
      r.retainRiskIds ||
      r.reason ||
      (r.type === 'Serah terima' && me.role !== 'Owner' && r.from !== me.id)
    )
      throw Error('Periksa tanggal dan pemohon.')
    check(db, r)
    if (
      db.requests?.some(
        (i) =>
          !i.result &&
          (r.type === 'Cuti'
            ? i.type === 'Cuti' && i.by === r.by && overlapDays(i, r)
            : i.type === 'Serah terima' && i.projectId === r.projectId),
      )
    )
      throw Error('Masih ada pengajuan yang sama. Periksa pengajuan sebelumnya.')
    if (r.type === 'Cuti') {
      const user = active(db, r.by)
      r.schedule = Object.fromEntries(daysOf(r).map((d) => [d, available(user, d, d)]))
    }
    ;(db.requests ??= []).unshift(r)
    return
  }
  if (
    previous.result ||
    !r.result ||
    (r.replaces !== undefined && (r.type !== 'Cuti' || r.result !== 'Disetujui')) ||
    !['Disetujui', 'Ditolak', 'Ditarik'].includes(r.result) ||
    r.decidedBy !== me.id ||
    !Number.isFinite(r.decidedAt) ||
    identity(previous) !== identity(r) ||
    (r.result === 'Ditarik'
      ? r.by !== me.id
      : r.type === 'Cuti'
        ? me.role !== 'Owner'
        : me.id !== r.to && !(r.result === 'Ditolak' && me.role === 'Owner'))
  )
    throw Error('Pengajuan tidak dapat diputuskan.')
  if (r.result === 'Ditolak' && !r.reason?.trim()) throw Error('Berikan alasan penolakan.')
  if (r.result === 'Disetujui') {
    check(db, previous)
    if (r.type === 'Cuti') {
      const user = active(db, r.by)
      const dates = leavePreview(user, r)
      r.skippedDates = dates.filter((d) => d.skip).map((d) => d.day)
      if (r.skippedDates.length === dates.length)
        throw Error('Semua tanggal sudah lewat atau berubah. Minta pengajuan baru.')
      const expected = [...new Set(leaveReplacements(db, user, r).map((a) => a.old.id))]
      if (JSON.stringify(expected) !== JSON.stringify(r.replaces ?? []))
        throw Error('Periksa dan konfirmasikan penggantian jadwal yang sudah disetujui.')
      transfer(db, r)
      const leave = new Set(user.unavailable)
      user.hoursByDate ??= {}
      for (const { day, skip } of dates)
        if (!skip) {
          leave.delete(day)
          delete user.hoursByDate[day]
          if (r.hours) user.hoursByDate[day] = r.hours
          else leave.add(day)
        }
      user.unavailable = [...leave].sort()
    } else {
      if (r.start > today()) throw Error('Persetujuan tersedia mulai tanggal efektif.')
      transfer(db, r)
    }
  }
  Object.assign(previous, r)
}

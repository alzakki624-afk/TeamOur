import { canManageProject, effectiveReviewer, formatHours, today } from '../model.ts'
import type { Priority, Project, RiskCategory, RiskState, Space, Task, User } from '../model'
import { remaining } from '../work/revision.ts'

const day = 86_400_000
const percentage = (value: number) => Math.max(0, Math.min(100, Math.round(value)))
export const daysBetween = (start: string, end: string) =>
  Math.round((Date.parse(end) - Date.parse(start)) / day)
const isActive = (task: Task) => task.status !== 'Terverifikasi'
export { remaining }
const recent = (task: Task) => Date.now() - task.updated <= day * 7
export const priority: Record<Priority, number> = { Rendah: 1, Sedang: 2, Tinggi: 3, Kritis: 4 }

const rounded = (n: number) => (n > 0 && n < 0.1 ? n : Math.round(n * 10) / 10)
const epsilon = 1e-6

export function available(user: User, start: string, end: string) {
  if (end < start) return 0
  const pattern = user.dailyHours?.length === 7 ? user.dailyHours : null
  const daily = (day: number) => pattern?.[day] ?? user.capacity / 7
  const days = daysBetween(start, end) + 1
  const weekday = new Date(start).getUTCDay()
  const weekly = pattern?.reduce((sum, hours) => sum + hours, 0) ?? user.capacity
  let total = Math.floor(days / 7) * weekly
  for (let index = 0; index < days % 7; index++) total += daily((weekday + index) % 7)
  const unavailable = new Set(user.unavailable)
  for (const date of new Set([...unavailable, ...Object.keys(user.hoursByDate ?? {})])) {
    if (date < start || date > end) continue
    const replacement = unavailable.has(date) ? 0 : user.hoursByDate?.[date]
    if (replacement !== undefined) total += replacement - daily(new Date(date).getUTCDay())
  }
  return Math.max(0, Math.round(total * 1e6) / 1e6)
}

function scheduledProjects(db: Space) {
  return new Set(db.projects.filter((p) => ['Perencanaan', 'Aktif'].includes(p.status)).map((p) => p.id))
}

// Distribute work by available hours, including overrides. If the entire interval
// is unavailable, retain the demand so the conflict stays visible.
function portion(user: User, from: string, to: string, hours: number, start: string, end: string) {
  if (from > end || to < start || end < start) return 0
  if (from >= start && to <= end) return hours
  const left = from < start ? start : from
  const right = to > end ? end : to
  const budget = available(user, from, to)
  return (
    hours *
    (budget
      ? available(user, left, right) / budget
      : (daysBetween(left, right) + 1) / (daysBetween(from, to) + 1))
  )
}

function bounds(task: Task, now: string) {
  const start = task.startedOn ?? task.start
  const from = start > now ? start : now
  return [from, task.due < from ? from : task.due] as const
}

// Only aggregate hours leave the server, never hidden task, project or risk IDs.
// Group equal work windows. Expanding them into dates would inflate long projects.
export function hiddenWorkload(db: Space, visible: Set<string>): NonNullable<Space['hiddenLoad']> {
  const totals: NonNullable<Space['hiddenLoad']> = Object.create(null)
  const users = new Map(db.users.map((u) => [u.id, u]))
  const scheduled = scheduledProjects(db)
  const now = today()
  for (const task of db.tasks) {
    if (
      visible.has(task.projectId) ||
      !scheduled.has(task.projectId) ||
      !isActive(task) ||
      !remaining(task)
    )
      continue
    const user = users.get(task.assignee)
    if (!user) continue
    const row = (totals[user.id] ??= Object.create(null))
    const [from, to] = bounds(task, now)
    const key = from === to ? from : from + '/' + to
    row[key] = (row[key] ?? 0) + remaining(task)
  }
  return totals
}

function hiddenHours(db: Space, user: User, start: string, end: string) {
  let total = 0
  const now = today()
  for (const [range, hours] of Object.entries(db.hiddenLoad?.[user.id] ?? {})) {
    const [a, b = a] = range.split('/')
    const from = a < now ? now : a
    total += portion(user, from, b < from ? from : b, hours, start, end)
  }
  return total
}

export function scheduledHours(db: Space, user: User, start: string, end: string) {
  const active = scheduledProjects(db)
  const now = today()
  let total = hiddenHours(db, user, start, end)
  for (const task of db.tasks) {
    if (task.assignee !== user.id || !active.has(task.projectId) || !isActive(task)) continue
    total += portion(user, ...bounds(task, now), remaining(task), start, end)
  }
  return total
}

export function dailyLoad(db: Space, user: User, date: string) {
  return scheduledHours(db, user, date, date)
}

export function load(db: Space, user: User, project?: Project, week = 0) {
  const now = today()
  const start = today(week * 7)
  const end = today(week * 7 + 6)
  const rawCapacity = available(user, start, end)
  const capacity = rounded(rawCapacity) || rawCapacity
  const scheduled = scheduledProjects(db)
  const allocations: { task: Task; hours: number }[] = []
  const unestimated: Task[] = []
  let total = hiddenHours(db, user, start, end)
  let inProject = project ? 0 : total
  for (const task of db.tasks) {
    if (task.assignee !== user.id || !scheduled.has(task.projectId) || !isActive(task)) continue
    if (!remaining(task)) {
      const [from, to] = bounds(task, now)
      if (from <= end && to >= start && pendingRevision(db, task)) unestimated.push(task)
      continue
    }
    const share = portion(user, ...bounds(task, now), remaining(task), start, end)
    if (!share) continue
    allocations.push({ task, hours: rounded(share) })
    total += share
    if (!project || project.id === task.projectId) inProject += share
  }
  const overload = (user.capacity > 0 || rawCapacity > 0) && total > rawCapacity + epsilon
  const hours = overload && rounded(total) <= capacity ? total : rounded(total)
  const percent =
    rawCapacity > 0 ? Math.max(overload ? 101 : 0, Math.round((total / rawCapacity) * 100)) : 0
  const label =
    user.capacity <= 0 && capacity <= 0
      ? 'Belum diatur'
      : capacity <= 0
        ? 'Tidak tersedia'
        : overload
          ? 'Berlebih'
          : percent > 90
            ? 'Hampir penuh'
            : percent >= 50
              ? 'Seimbang'
              : 'Longgar'
  return {
    hours,
    rawHours: total,
    rawCapacity,
    projectHours: rounded(inProject),
    rawProjectHours: inProject,
    percent,
    capacity,
    overload,
    start,
    end,
    allocations,
    unestimated,
    label,
  } as const
}

export function workloadWeeks(before: Space, after: Space, user: User, project: Project, task: Task) {
  const first = Math.max(0, Math.floor(daysBetween(today(), task.startedOn ?? task.start) / 7))
  const last = Math.max(first, Math.floor(daysBetween(today(), task.due) / 7))
  if (!Number.isFinite(last) || last - first > 520) return []
  const [from, to] = bounds(task, today())
  const budget = available(user, from, to)
  const demand = scheduledHours(after, user, from, to)
  const shortfall = demand > budget + epsilon ? demand - budget : 0
  return Array.from({ length: last - first + 1 }, (_, offset) => {
    const week = first + offset
    const next = load(after, user, project, week)
    const share = portion(user, from, to, remaining(task), next.start, next.end)
    return {
      week,
      before: load(before, user, project, week),
      after: next,
      unavailable: user.capacity > 0 && budget === 0 && share > 0,
      share,
      shortfall: share ? shortfall : 0,
      budget,
      demand,
    }
  })
}

export function affected(tasks: Task[], id: string, includeClosure = false): Task[] {
  const visited = new Set([id])
  const successors: Task[] = []
  const edges = new Map<string, Task[]>()
  const byId = new Map(tasks.map((t) => [t.id, t]))
  for (const task of tasks) {
    const parent = includeClosure && task.parentId && byId.get(task.parentId)
    if (parent) {
      if (!edges.has(task.id)) edges.set(task.id, [])
      edges.get(task.id)!.push(parent)
    }
    for (const dep of task.deps) {
      if (!edges.has(dep)) edges.set(dep, [])
      edges.get(dep)!.push(task)
    }
  }
  for (const node of visited) {
    for (const child of edges.get(node) ?? []) {
      if (visited.has(child.id)) continue
      successors.push(child)
      visited.add(child.id)
    }
  }
  return successors
}

export const actionDue = (task: Task) =>
  task.status === 'Ditinjau' ? (task.reviewDue ?? task.due) : task.due
export const timeLeft = (task: Task) => daysBetween(today(), actionDue(task))
export function delaying(task: Task) {
  return isActive(task) && (task.status === 'Terhambat' || timeLeft(task) < 0)
}
export function impactedTasks(tasks: Task[]) {
  const active = tasks.filter(isActive)
  return [...new Set(active.filter(delaying).flatMap((source) => affected(active, source.id, true)))]
}

export function latestEvidence(db: Space, id: string) {
  return db.evidence.filter((e) => e.taskId === id).sort((a, b) => b.at - a.at)[0]
}
export function pendingRevision(db: Space, task: Task) {
  return (
    task.status === 'Perlu revisi' ||
    !!task.revisionPending ||
    (task.required && isActive(task) && latestEvidence(db, task.id)?.status === 'Perlu revisi')
  )
}
export function revisionDate(db: Space, task: Task) {
  if (!pendingRevision(db, task)) return undefined
  const proof = latestEvidence(db, task.id)
  if (!proof) return undefined
  return (
    proof.correctedAt ??
    db.events.find(
      (e) =>
        e.evidenceId === proof.id && e.taskId === task.id && e.text.startsWith('mengoreksi persetujuan'),
    )?.at ??
    proof.reviewedAt
  )
}
export function verificationDate(db: Space, task: Task) {
  if (isActive(task)) return undefined
  const proof = latestEvidence(db, task.id)
  return task.verifiedAt ?? (proof?.status === 'Diterima' ? proof.reviewedAt : undefined)
}

export function dueLabel(task: Task) {
  const n = timeLeft(task)
  return n < 0 ? 'terlewat ' + Math.abs(n) + ' hari' : n > 0 ? n + ' hari lagi' : 'hari ini'
}

function timingPressure(db: Space, task: Task, now: string) {
  const owner = db.users.find((u) => u.id === task.assignee)
  const [from] = bounds(task, now)
  if (!owner?.capacity || task.status === 'Ditinjau' || task.due < from || !remaining(task)) return 0
  const gap = scheduledHours(db, owner, from, task.due) - available(owner, from, task.due)
  return gap > epsilon ? gap : 0
}

export const durationLabel = (hours: number) =>
  hours > 0 && hours < 1 ? formatHours(hours * 60) + ' menit' : formatHours(hours) + ' jam'

const severityCost = (task: Task) =>
  Math.min(3, priority[task.priority]) * 4 +
  Math.min(8, Math.ceil(task.hours)) +
  (task.status === 'Terhambat' ? 8 : 0)
function deadlinePenalty(db: Space, task: Task, now = today(), frozen = false) {
  const left = daysBetween(now, actionDue(task))
  if (left >= 0 && task.status === 'Ditinjau') return 0
  const deficit = !frozen && timingPressure(db, task, now) > 0
  if (left > 2 && !deficit) return 0

  if (frozen || (!deficit && remaining(task) <= 24 * (left + 1))) {
    if (left > 0 && remaining(task) <= 2 && task.status === 'Belum mulai') return 0
    if (left >= 0 && task.status !== 'Terhambat' && task.progress >= 70) return 0
  }
  return severityCost(task) + (left < 0 ? 10 : 0)
}

export function deadlineAtRisk(db: Space, task: Task) {
  return isActive(task) && deadlinePenalty(db, task) > 0
}

interface Trigger {
  id: string
  title: string
  category: RiskCategory
  severity: Priority
  cause: string
  source: string
  related: string[]
  detectedAt: number
}

export type Risk = Trigger & RiskState & { active: boolean }

function detect(db: Space, project: Project): Trigger[] {
  if (project.status === 'Diarsipkan' || project.status === 'Selesai') return []
  const tasks = db.tasks.filter((t) => t.projectId === project.id)
  const active = tasks.filter(isActive)
  const held = new Set(impactedTasks(active).map((t) => t.id))
  const triggers: Trigger[] = []
  const flag = (
    category: RiskCategory,
    source: Task,
    title: string,
    cause: string,
    severity: Priority,
    related = [source],
    entity = source.id,
  ) => {
    const id = [project.id, category.replace(' ', ''), entity].join('_')
    triggers.push({
      id,
      title,
      category,
      severity,
      cause,
      source: source.id,
      related: related.map((t) => t.id),
      detectedAt: Date.now(),
    })
  }

  for (const task of active) {
    const behind = timeLeft(task) < 0
    const blocked = task.status === 'Terhambat'
    const critical = task.priority === 'Kritis' || behind
    const urgent = priority[task.priority] >= 3
    const children = delaying(task) ? affected(active, task.id, true) : []
    if ((blocked || behind) && children.length) {
      const cause = blocked ? (task.blocker ?? 'Masih ada hambatan.') : 'Tenggat tugas sudah terlewat.'
      const gaps = children.flatMap((child) => {
        const short = timingPressure(db, child, today())
        return short > 0 && timeLeft(child) > 2 ? [child.title + ' kurang ' + durationLabel(short)] : []
      })
      flag(
        'Ketergantungan',
        task,
        children[0].title + ' tertahan ' + task.title,
        task.title +
          ' harus selesai sebelum ' +
          children[0].title +
          (task.parentId === children[0].id ? ' bisa ditutup. ' : ' bisa dimulai. ') +
          cause +
          (gaps.length ? ' Kekurangan waktu pada tugas lanjutan. ' + gaps.join(', ') + '.' : ''),
        critical ||
          children.some((child) => child.priority === 'Kritis' && timingPressure(db, child, today()) > 0)
          ? 'Kritis'
          : 'Tinggi',
        children,
      )
    } else if (blocked) {
      flag(
        'Hambatan',
        task,
        task.title + ' terhambat',
        task.blocker ?? 'Periksa hambatan dengan penanggung jawab tugas.',
        task.priority,
      )
    }
    const weeklyWindow = timeLeft(task) === 6 && bounds(task, today())[0] === today()
    if (!weeklyWindow && (!held.has(task.id) || timeLeft(task) <= 2) && deadlinePenalty(db, task)) {
      const reviewing = task.status === 'Ditinjau'
      const gap = timingPressure(db, task, today())
      const reviewer =
        reviewing &&
        db.users.find((u) => u.id === effectiveReviewer(task, latestEvidence(db, task.id)?.id))
      flag(
        'Tenggat',
        task,
        (reviewing ? 'Tenggat tinjauan ' : 'Tenggat ') + task.title + ' ' + dueLabel(task),
        reviewing
          ? 'Bukti menunggu keputusan ' +
              (reviewer ? reviewer.name : 'peninjau') +
              '. Periksa tenggat tinjauan.'
          : (gap
              ? 'Kekurangan ' +
                durationLabel(gap) +
                ' untuk seluruh pekerjaan pelaksana sampai tenggat. '
              : '') +
              'Progres ' +
              task.progress +
              '%. Masih ada sekitar ' +
              durationLabel(remaining(task)) +
              ' kerja. ' +
              (blocked
                ? 'Tim masih menunggu hambatan ini teratasi.'
                : 'Periksa kembali jadwal penyelesaian.'),
        critical ? 'Kritis' : urgent || timeLeft(task) === 0 ? 'Tinggi' : 'Sedang',
      )
    }
    if (
      (task.startedOn ?? task.start) <= today() &&
      !recent(task) &&
      ['Dikerjakan', 'Perlu revisi'].includes(task.status) &&
      !active.some((t) => task.deps.includes(t.id))
    ) {
      flag(
        'Aktivitas',
        task,
        task.title + ' belum diperbarui',
        'Tidak ada pembaruan selama tujuh hari terakhir.',
        urgent ? 'Tinggi' : 'Sedang',
      )
    }
    if (
      task.required &&
      task.status !== 'Perlu revisi' &&
      (task.status === 'Ditinjau' || task.progress === 100) &&
      !db.evidence.some((e) => e.taskId === task.id && e.status !== 'Perlu revisi')
    ) {
      flag(
        'Bukti',
        task,
        'Bukti ' + task.title + ' belum ada',
        'Tugas ini memerlukan bukti untuk diverifikasi.',
        'Sedang',
      )
    }
    if (urgent && !project.members.includes(task.assignee)) {
      flag(
        'Penugasan',
        task,
        task.title + ' belum ditugaskan',
        'Belum ada anggota proyek yang bertanggung jawab.',
        task.priority,
      )
    }
  }
  for (const user of db.users.filter((u) => project.members.includes(u.id))) {
    const { hours, capacity, percent, overload, allocations, rawHours, rawCapacity } = load(
      db,
      user,
      project,
    )
    if (!overload) continue
    const assigned = allocations
      .filter((a) => a.task.projectId === project.id)
      .sort(
        (a, b) =>
          b.hours - a.hours ||
          a.task.due.localeCompare(b.task.due) ||
          a.task.id.localeCompare(b.task.id),
      )
      .map((a) => a.task)
    if (!assigned.length) continue
    flag(
      'Beban kerja',
      assigned[0],
      capacity ? 'Beban ' + user.name + ' ' + percent + '%' : user.name + ' tidak tersedia',
      user.name +
        ' membutuhkan ' +
        formatHours(hours) +
        ' jam lintas proyek dalam 7 hari ke depan. Kapasitas tersedia ' +
        formatHours(capacity) +
        ' jam. Kekurangan ' +
        durationLabel(rawHours - rawCapacity) +
        '.',
      percent > 150 || !capacity ? 'Tinggi' : 'Sedang',
      assigned,
      user.id,
    )
  }
  return triggers
}

// Keep each episode under a permanent ID so old decision links never change targets.
export function risksFor(db: Space, project: Project): Risk[] {
  const records = new Map<string, Risk>()
  const episodes = new Map<string, string[]>()
  const previous = Object.entries(db.risks).filter(([, r]) => r.projectId === project.id)
  if (project.status === 'Diarsipkan' || project.status === 'Ditunda') {
    return previous.map(([id, r]) => ({
      ...r,
      id,
      active: !r.cleared,
      detectedAt: r.detectedAt ?? r.at,
      source: r.source ?? '',
      related: r.related ?? [],
      category: r.category ?? 'Hambatan',
      severity: r.severity ?? 'Sedang',
      cause: r.cause ?? '',
    }))
  }
  for (const [id, state] of previous) {
    const key = state.triggerId ?? id
    if (!episodes.has(key)) episodes.set(key, [])
    episodes.get(key)!.push(id)
  }
  for (const trigger of detect(db, project)) {
    // Changing the set of successors changes the description of an existing
    // blocker. Preserve the open episode, its decisions and permanent links.
    const prior =
      trigger.category === 'Ketergantungan' || trigger.category === 'Hambatan'
        ? previous.find(
            ([, r]) =>
              !r.cleared &&
              r.source === trigger.source &&
              (r.category === 'Ketergantungan' || r.category === 'Hambatan'),
          )
        : undefined
    const key = prior ? (prior[1].triggerId ?? prior[0]) : trigger.id
    const series = episodes.get(key) ?? []
    const id =
      series.find((key) => !db.risks[key].cleared) ??
      (series.length ? trigger.id + '~' + (series.length + 1) : trigger.id)
    const stored = db.risks[id]
    const detectedAt = stored?.detectedAt ?? trigger.detectedAt
    const rec: Risk = {
      ...stored,
      ...trigger,
      initialCause: stored?.initialCause ?? stored?.cause ?? trigger.cause,
      source:
        trigger.category === 'Beban kerja' && stored?.source && trigger.related.includes(stored.source)
          ? stored.source
          : trigger.source,
      at: stored?.at ?? detectedAt,
      userId: stored?.userId ?? '',
      status: stored?.status ?? 'Terbuka',
      detectedAt,
      id,
      triggerId: key,
      projectId: project.id,
      active: true,
      cleared: false,
    }
    if (rec.status === 'Diabaikan' && rec.reviewOn) {
      rec.reviewOwnerId ??= rec.userId
      rec.scheduledFor ??= rec.reviewOn
    }
    if (
      rec.scheduledFor &&
      !db.users.some((u) => u.id === rec.reviewOwnerId && !u.pending && canManageProject(u, project))
    ) {
      const fallback =
        db.users.find((u) => !u.pending && u.id === project.manager && canManageProject(u, project)) ??
        db.users.find((u) => !u.pending && u.role === 'Owner')
      if (fallback) {
        rec.reviewOwnerId = fallback.id
        rec.history = [
          ...(rec.history ?? []),
          {
            at: Date.now(),
            userId: '',
            text: 'Peninjau lama tidak lagi aktif. Jadwal dialihkan ke ' + fallback.name + '.',
          },
        ]
      }
    }
    if (
      stored?.cause &&
      stored.cause !== trigger.cause &&
      ['Ketergantungan', 'Hambatan'].includes(rec.category)
    ) {
      rec.history = [
        ...(rec.history ?? []),
        { at: Date.now(), userId: '', text: 'Penyebab diperbarui. ' + trigger.cause },
      ]
    }
    if (
      rec.status === 'Selesai' ||
      (rec.status === 'Diabaikan' && (!rec.reviewOn || rec.reviewOn <= today()))
    ) {
      rec.status = rec.taskId ? 'Tindakan direncanakan' : 'Terbuka'
      rec.at = rec.reviewOn ? Date.parse(rec.reviewOn + 'T00:00:00') : Date.now()
      rec.userId = ''
      rec.reason = undefined
      rec.reviewOn = undefined
      rec.history = [
        ...(rec.history ?? []),
        { at: rec.at, userId: '', text: 'Pemicu masih aktif. Risiko perlu ditinjau kembali.' },
      ]
    }
    if (rec.history?.length) rec.history = [...rec.history].sort((a, b) => a.at - b.at)
    records.set(id, rec)
  }
  for (const [id, state] of previous) {
    if (records.has(id)) continue
    const rec: Risk = {
      ...state,
      id,
      status: 'Selesai',
      reviewOn: undefined,
      scheduledFor: undefined,
      reviewOwnerId: undefined,
      active: false,
      cleared: true,
      detectedAt: state.detectedAt ?? state.at,
      source: state.source ?? '',
      related: state.related ?? [],
      category: state.category ?? 'Hambatan',
      severity: state.severity ?? 'Sedang',
      cause: state.cause ?? '',
    }
    if (!state.cleared) {
      rec.at = Date.now()
      rec.history = [
        ...(rec.history ?? []),
        { at: rec.at, userId: '', text: 'Selesai otomatis. Pemicu tidak lagi terdeteksi.' },
      ]
    }
    records.set(id, rec)
  }
  for (const rec of records.values()) {
    if (!rec.taskId) continue
    const plan = db.tasks.find((t) => t.id === rec.taskId && t.projectId === project.id)
    if (plan && (!rec.active || isActive(plan))) continue
    const removed = db.cancelled?.find((c) => c.task.id === rec.taskId)
    rec.at = plan
      ? Math.max(rec.at, verificationDate(db, plan) ?? Date.now())
      : (removed?.at ?? Date.now())
    if (rec.status !== 'Diabaikan') rec.userId = removed?.by ?? ''
    const text = plan
      ? 'Tindak lanjut ' + plan.title + ' terverifikasi. Pemicu masih aktif, pilih tindakan berikutnya.'
      : 'Tindak lanjut dibatalkan. ' + (removed?.reason ?? rec.decision ?? 'Tugas tidak tersedia.')
    rec.history = [
      ...(rec.history ?? []),
      { at: rec.at, userId: removed?.by ?? '', taskId: rec.taskId, text },
    ]
    rec.taskId = undefined
    rec.decision = undefined
    if (rec.active && rec.status !== 'Diabaikan') {
      rec.status = 'Dikonfirmasi'
      rec.reviewOn = undefined
    }
  }
  return [...records.values()].sort(
    (a, b) => Number(b.active) - Number(a.active) || priority[b.severity] - priority[a.severity],
  )
}
export function syncRisks(db: Space) {
  for (const project of db.projects) {
    if (project.status === 'Diarsipkan' || project.status === 'Ditunda') continue
    for (const { id, active: _active, ...risk } of risksFor(db, project)) db.risks[id] = risk
  }
}

// A verified parent represents the deliverable. Its subtasks have their own count and labor.
export function completion(tasks: Task[]) {
  const main = tasks.filter((task) => !task.parentId)
  const subtasks = tasks.filter((task) => task.parentId)
  const total = main.length
  const verified = main.filter((task) => !isActive(task)).length
  const sum = (items: Task[]) => items.reduce((hours, t) => hours + t.hours, 0)
  return {
    total,
    verified,
    progress: total ? percentage((verified / total) * 100) : 0,
    subtaskTotal: subtasks.length,
    subtaskVerified: subtasks.filter((task) => !isActive(task)).length,
    mainHours: sum(main),
    subtaskHours: sum(subtasks),
  }
}

export function stats(db: Space, project: Project) {
  const archived = project.status === 'Diarsipkan'
  const frozen = archived ? project.archivedHealth : undefined
  const at =
    project.archivedAt ??
    db.events.find((e) => e.projectId === project.id && e.text.startsWith('mengarsipkan '))?.at
  const captured = at != null && Number.isFinite(at) ? new Date(at) : undefined
  const now = archived
    ? captured
      ? [
          captured.getFullYear(),
          String(captured.getMonth() + 1).padStart(2, '0'),
          String(captured.getDate()).padStart(2, '0'),
        ].join('-')
      : project.due
    : today()
  const tasks = db.tasks.filter((t) => t.projectId === project.id)
  const active = tasks.filter(isActive)
  const totals = completion(tasks)
  const duration = daysBetween(project.start, project.due)
  const elapsed = daysBetween(project.start, now)
  const elapsedPercent = duration > 0 ? percentage((elapsed / duration) * 100) : elapsed >= 0 ? 100 : 0
  const targets = tasks.filter((t) => !t.parentId && t.due <= now)
  const plan = totals.total ? percentage((targets.length / totals.total) * 100) : 0
  const reached = targets.filter((t) => !isActive(t)).length
  const risks = risksFor(db, project).filter((r) => r.active)
  const serious = risks.some((r) => priority[r.severity] >= 3)
  const paused = ['Ditunda', 'Diarsipkan'].includes(project.status)
  const deadline = active.filter((t) => deadlinePenalty(db, t, now, archived) > 0)
  const blockedPaths = risks.filter(
    (r) => r.category === 'Ketergantungan' && !deadline.some((t) => t.id === r.source),
  )
  const delayedCount = new Set(blockedPaths.flatMap((r) => r.related)).size
  // A blocker entering the immediate deadline window must never lose more
  // points of impact than the deadline replaces, even on overlapping paths.
  const counted = new Set<string>()
  const impactPenalty = blockedPaths.reduce((sum, path) => {
    const source = active.find((t) => t.id === path.source)
    if (!source) return sum
    const n = counted.size
    for (const id of path.related) counted.add(id)
    return sum + Math.min((100 * (counted.size - n)) / Math.max(tasks.length, 1), severityCost(source))
  }, 0)
  const crew = db.users.filter((u) => project.members.includes(u.id) && u.capacity > 0)
  const overload = crew.map((u) => {
    const allocation = load(db, u, project)
    if (!allocation.overload || !allocation.projectHours) return 0
    return allocation.capacity ? Math.max(1, allocation.percent - 100) : 100
  })
  const required = tasks.filter(
    (t) => t.required && (['Ditinjau', 'Terverifikasi'].includes(t.status) || pendingRevision(db, t)),
  )
  const accepted = required.filter((t) => !isActive(t)).length
  const pending = new Set(active.map((t) => t.id))
  const actionable = active.filter(
    (t) =>
      !paused &&
      (t.startedOn ?? t.start) <= today() &&
      !['Terhambat', 'Ditinjau'].includes(t.status) &&
      !t.deps.some((id) => pending.has(id)),
  )
  const stalled =
    !paused &&
    active.some((t) => t.status === 'Terhambat') &&
    active.every((t) => t.status === 'Terhambat' || t.deps.some((id) => pending.has(id)))
  const fresh = actionable.filter(recent).length
  const factors = [
    {
      label: 'Pencapaian target',
      weight: 30,
      value: targets.length ? percentage((100 * reached) / targets.length) : null,
      reason: targets.length
        ? reached +
          ' dari ' +
          targets.length +
          ' target jatuh tempo tercapai. ' +
          totals.verified +
          ' dari ' +
          totals.total +
          ' tugas utama selesai secara keseluruhan.'
        : 'Belum ada target jatuh tempo.',
    },
    {
      label: 'Tenggat',
      weight: 25,
      value: tasks.length
        ? percentage(
            100 -
              deadline.reduce((sum, t) => sum + deadlinePenalty(db, t, now, archived), 0) -
              impactPenalty,
          )
        : null,
      reason:
        [
          deadline.length ? deadline.length + ' tugas berisiko melewati tenggat atau terlambat.' : '',
          delayedCount ? delayedCount + ' tugas menunggu prasyarat yang terhambat.' : '',
        ]
          .filter(Boolean)
          .join(' ') || 'Belum ada tenggat yang berisiko.',
    },
    {
      label: 'Beban kerja',
      weight: 20,
      value:
        !paused && crew.length && tasks.length
          ? percentage(100 - overload.reduce((sum, excess) => sum + 2 * excess, 0) / crew.length)
          : null,
      reason: paused
        ? 'Alokasi dijeda selama proyek tidak aktif.'
        : !crew.length
          ? 'Kapasitas belum diatur.'
          : overload.some(Boolean)
            ? overload.filter(Boolean).length + ' anggota melebihi kapasitas.'
            : 'Beban masih dalam kapasitas tim.',
    },
    {
      label: 'Bukti',
      weight: 15,
      value: required.length ? percentage((accepted / required.length) * 100) : null,
      reason: required.length
        ? accepted + ' dari ' + required.length + ' tugas sudah lolos tinjauan.'
        : 'Belum ada bukti untuk dinilai.',
    },
    {
      label: 'Aktivitas',
      weight: 10,
      value: stalled ? 0 : actionable.length ? percentage((fresh / actionable.length) * 100) : null,
      reason: stalled
        ? 'Tidak ada pekerjaan siap. Atasi hambatan pada tugas sumber.'
        : actionable.length
          ? fresh + ' dari ' + actionable.length + ' tugas yang bisa dikerjakan diperbarui dalam 7 hari.'
          : 'Belum ada tugas yang bisa dikerjakan.',
    },
  ]
  const weight = factors.reduce((sum, factor) => (factor.value === null ? sum : sum + factor.weight), 0)
  const health = weight
    ? percentage(factors.reduce((sum, factor) => sum + (factor.value ?? 0) * factor.weight, 0) / weight)
    : 0
  const healthLabel = stalled
    ? 'Perlu perhatian'
    : !weight
      ? 'Data belum cukup'
      : health >= 80 &&
          !serious &&
          !active.some(
            (t) => (t.status === 'Terhambat' || actionDue(t) < now) && priority[t.priority] >= 3,
          )
        ? 'Sehat'
        : health >= 60
          ? 'Perlu perhatian'
          : 'Kritis'
  return {
    stalled,
    health: frozen?.health ?? health,
    asOf: frozen?.asOf ?? now,
    healthLabel: frozen?.healthLabel ?? healthLabel,
    factors: frozen?.factors ?? factors,
    ...totals,
    plan: frozen?.plan ?? plan,
    elapsed: frozen?.elapsed ?? elapsedPercent,
    blocked: active.filter((t) => t.status === 'Terhambat').length,
    pending: active.filter((t) => t.status === 'Ditinjau').length,
    revision: active.filter((t) => pendingRevision(db, t)).length,
    risks: risks.length,
    serious,
  }
}

import { today } from '../model'
import type { Priority, Project, RiskCategory, RiskState, Space, Task, User } from '../model'

const day = 86_400_000
const percentage = (value: number) => Math.max(0, Math.min(100, Math.round(value)))
export const daysBetween = (start: string, end: string) =>
  Math.round((Date.parse(end) - Date.parse(start)) / day)
const isActive = (task: Task) => task.status !== 'Terverifikasi'
const remaining = (task: Task) => (task.hours * (100 - percentage(task.progress))) / 100
const recent = (task: Task) => Date.now() - task.updated <= day * 7
const priority: Record<Priority, number> = { Rendah: 1, Sedang: 2, Tinggi: 3, Kritis: 4 }

const rounded = (n: number) => Math.round(n * 10) / 10

// Count only the part of unfinished work that overlaps this seven-day window.
export function load(db: Space, user: User, project?: Project, week = 0) {
  const now = today()
  const start = today(week * 7)
  const end = today(week * 7 + 6)
  const busy = new Set((user.unavailable ?? []).filter((d) => d >= start && d <= end))
  const capacity = rounded((user.capacity * Math.max(0, 7 - busy.size)) / 7)
  const scheduled = new Set(
    db.projects.filter((p) => ['Perencanaan', 'Aktif'].includes(p.status)).map((p) => p.id),
  )
  const allocations: { task: Task; hours: number }[] = []
  let total = 0
  let inProject = 0
  for (const task of db.tasks) {
    if (
      task.assignee !== user.id ||
      !scheduled.has(task.projectId) ||
      !isActive(task) ||
      !remaining(task)
    )
      continue
    const from = task.start > now ? task.start : now
    const to = task.due < from ? from : task.due
    if (from > end || to < start) continue
    const span = daysBetween(from, to) + 1
    const overlap = daysBetween(from < start ? start : from, to > end ? end : to) + 1
    const share = (remaining(task) * overlap) / span
    allocations.push({ task, hours: rounded(share) })
    total += share
    if (!project || project.id === task.projectId) inProject += share
  }
  const hours = rounded(total)
  const percent = capacity > 0 ? Math.round((hours / capacity) * 100) : 0
  const overload = user.capacity > 0 && hours > capacity
  const label =
    user.capacity <= 0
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
    projectHours: rounded(inProject),
    percent,
    capacity,
    overload,
    start,
    end,
    allocations,
    label,
  } as const
}

export function affected(tasks: Task[], id: string): Task[] {
  const visited = new Set([id])
  const successors: Task[] = []
  const edges = new Map<string, Task[]>()
  for (const task of tasks) {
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

export const timeLeft = (task: Task) => daysBetween(today(), task.due)
export function delaying(task: Task) {
  return isActive(task) && (task.status === 'Terhambat' || timeLeft(task) < 0)
}
export function impactedTasks(tasks: Task[]) {
  const active = tasks.filter(isActive)
  return [...new Set(active.filter(delaying).flatMap((source) => affected(active, source.id)))]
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
export function verificationDate(db: Space, task: Task) {
  if (isActive(task)) return undefined
  const proof = latestEvidence(db, task.id)
  return task.verifiedAt ?? (proof?.status === 'Diterima' ? proof.reviewedAt : undefined)
}

export function dueLabel(task: Task) {
  const n = timeLeft(task)
  return n < 0 ? 'terlewat ' + Math.abs(n) + ' hari' : n > 0 ? n + ' hari lagi' : 'hari ini'
}

function deadlinePenalty(task: Task) {
  const left = timeLeft(task)
  if (left > 0 && remaining(task) <= 2 && task.status === 'Belum mulai') return 0
  if (left > 2 || (left >= 0 && task.status === 'Ditinjau')) return 0
  if (left >= 0 && task.status !== 'Terhambat' && task.progress >= 70) return 0
  const weight = Math.min(3, priority[task.priority]) * 4 + Math.min(8, Math.ceil(task.hours))
  const blocked = task.status === 'Terhambat' ? 8 : 0
  return weight + blocked + (left < 0 ? 10 : 0)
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
    const children = delaying(task) ? affected(active, task.id) : []
    if ((blocked || behind) && children.length) {
      const cause = blocked ? (task.blocker ?? 'Masih ada hambatan.') : 'Tenggat tugas sudah terlewat.'
      flag(
        'Ketergantungan',
        task,
        children[0].title + ' tertahan ' + task.title,
        task.title + ' harus selesai sebelum ' + children[0].title + ' bisa dimulai. ' + cause,
        critical ? 'Kritis' : 'Tinggi',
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
    if (deadlinePenalty(task)) {
      flag(
        'Tenggat',
        task,
        'Tenggat ' + task.title + ' ' + dueLabel(task),
        'Progres ' +
          task.progress +
          '%. Masih ada sekitar ' +
          Math.ceil(remaining(task)) +
          ' jam kerja. ' +
          (blocked
            ? 'Tim masih menunggu hambatan ini teratasi.'
            : 'Periksa kembali jadwal penyelesaian.'),
        critical ? 'Kritis' : urgent || timeLeft(task) === 0 ? 'Tinggi' : 'Sedang',
      )
    }
    if (
      task.start <= today() &&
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
    const { hours, capacity, percent, overload, allocations } = load(db, user, project)
    if (!overload) continue
    const assigned = allocations.map((a) => a.task).filter((t) => t.projectId === project.id)
    if (!assigned.length) continue
    flag(
      'Beban kerja',
      assigned[0],
      capacity ? 'Beban ' + user.name + ' ' + percent + '%' : user.name + ' tidak tersedia',
      user.name +
        ' membutuhkan ' +
        hours +
        ' jam lintas proyek dalam 7 hari ke depan. Kapasitas tersedia ' +
        capacity +
        ' jam.',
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
  for (const [id, state] of previous) {
    const key = state.triggerId ?? id
    if (!episodes.has(key)) episodes.set(key, [])
    episodes.get(key)!.push(id)
  }
  for (const trigger of detect(db, project)) {
    const series = episodes.get(trigger.id) ?? []
    const id =
      series.find((key) => !db.risks[key].cleared) ??
      (series.length ? trigger.id + '~' + (series.length + 1) : trigger.id)
    const stored = db.risks[id]
    const detectedAt = stored?.detectedAt ?? trigger.detectedAt
    const rec: Risk = {
      ...stored,
      ...trigger,
      at: stored?.at ?? detectedAt,
      userId: stored?.userId ?? '',
      status: stored?.status ?? 'Terbuka',
      detectedAt,
      id,
      triggerId: trigger.id,
      projectId: project.id,
      active: true,
      cleared: false,
    }
    if (
      rec.status === 'Selesai' ||
      (rec.status === 'Diabaikan' && (!rec.reviewOn || rec.reviewOn <= today()))
    ) {
      rec.status = rec.taskId ? 'Tindakan direncanakan' : 'Terbuka'
      rec.reviewOn = undefined
      rec.history = [
        ...(rec.history ?? []),
        { at: Date.now(), userId: '', text: 'Pemicu masih aktif. Risiko perlu ditinjau kembali.' },
      ]
    }
    records.set(id, rec)
  }
  for (const [id, state] of previous) {
    if (records.has(id)) continue
    const rec: Risk = {
      ...state,
      id,
      status: 'Selesai',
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
    if (!rec.taskId || db.tasks.some((t) => t.id === rec.taskId)) continue
    const removed = db.cancelled?.find((c) => c.task.id === rec.taskId)
    rec.at = removed?.at ?? Date.now()
    const text =
      'Tindak lanjut dibatalkan. ' + (removed?.reason ?? rec.decision ?? 'Tugas tidak tersedia.')
    rec.history = [
      ...(rec.history ?? []),
      { at: rec.at, userId: removed?.by ?? '', taskId: rec.taskId, text },
    ]
    rec.taskId = undefined
    rec.decision = undefined
    if (rec.active) {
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
    for (const { id, active: _active, ...risk } of risksFor(db, project)) db.risks[id] = risk
  }
}

export function stats(db: Space, project: Project) {
  const tasks = db.tasks.filter((t) => t.projectId === project.id)
  const active = tasks.filter(isActive)
  const verified = tasks.length - active.length
  const progress = tasks.length ? percentage((verified / tasks.length) * 100) : 0
  const duration = daysBetween(project.start, project.due)
  const elapsed = daysBetween(project.start, today())
  const elapsedPercent = duration > 0 ? percentage((elapsed / duration) * 100) : elapsed >= 0 ? 100 : 0
  const plan = tasks.length
    ? percentage((tasks.filter((t) => t.due <= today()).length / tasks.length) * 100)
    : 0
  const gap = Math.max(0, plan - progress)
  const deadline = active.filter((t) => deadlinePenalty(t) > 0)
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
    (t) => t.start <= today() && t.status !== 'Terhambat' && !t.deps.some((id) => pending.has(id)),
  )
  const fresh = actionable.filter(recent).length
  const factors = [
    {
      label: 'Progres',
      weight: 30,
      value: tasks.length ? percentage(100 - gap * 2) : null,
      reason: tasks.length
        ? progress + '% selesai. Target ' + plan + '% berdasarkan tenggat tugas sampai hari ini.'
        : 'Belum ada tugas.',
    },
    {
      label: 'Tenggat',
      weight: 25,
      value: tasks.length
        ? percentage(100 - deadline.reduce((sum, t) => sum + deadlinePenalty(t), 0))
        : null,
      reason: deadline.length
        ? deadline.length + ' tugas mendekati atau melewati tenggat.'
        : 'Belum ada tenggat yang berisiko.',
    },
    {
      label: 'Beban kerja',
      weight: 20,
      value:
        crew.length && tasks.length
          ? percentage(100 - overload.reduce((sum, excess) => sum + 2 * excess, 0) / crew.length)
          : null,
      reason: !crew.length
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
      value: actionable.length ? percentage((fresh / actionable.length) * 100) : null,
      reason: actionable.length
        ? fresh + ' dari ' + actionable.length + ' tugas yang bisa dikerjakan diperbarui dalam 7 hari.'
        : 'Belum ada tugas yang bisa dikerjakan.',
    },
  ]
  const weight = factors.reduce((sum, factor) => (factor.value === null ? sum : sum + factor.weight), 0)
  const health = weight
    ? percentage(factors.reduce((sum, factor) => sum + (factor.value ?? 0) * factor.weight, 0) / weight)
    : 0
  const healthLabel = !weight
    ? 'Data belum cukup'
    : health >= 80 && !active.some((t) => delaying(t) && priority[t.priority] >= 3)
      ? 'Sehat'
      : health >= 60
        ? 'Perlu perhatian'
        : 'Kritis'
  return {
    health,
    healthLabel,
    factors,
    progress,
    plan,
    elapsed: elapsedPercent,
    verified,
    blocked: active.filter((t) => t.status === 'Terhambat').length,
    pending: active.filter((t) => t.status === 'Ditinjau').length,
    revision: active.filter((t) => pendingRevision(db, t)).length,
    risks: risksFor(db, project).filter((r) => r.active).length,
  }
}

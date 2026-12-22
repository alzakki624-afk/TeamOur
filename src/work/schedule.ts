import { today, dateLabel, formatHours, type Space, type Task, type Project, type User } from '../model'
import { actionDue, available, daysBetween, load, scheduledHours } from '../insights/engine'
import { isLocked, isWritable, needsRevision, validateTask, waitingOn } from './workflow'
import { remaining as remainingHours } from './revision'

const day = 86_400_000
export const byActionDate = (a: Task, b: Task) => actionDue(a).localeCompare(actionDue(b))
export const pastActionDate = (task: Task, date: string) =>
  task.status !== 'Terverifikasi' && actionDue(task) < date
export const timelineStart = (task: Task) =>
  task.startedOn && task.startedOn < task.start ? task.startedOn : task.start

export function timelineTargets(tasks: Task[], date: string) {
  const active = tasks.filter((t) => t.status !== 'Terverifikasi').sort(byActionDate)
  return {
    current: active.find((t) => timelineStart(t) <= date && actionDue(t) >= date),
    nearest: active[0],
  }
}

export function shiftDate(date: string, days: number) {
  const ms = Date.parse(date) + day * days
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : date
}

export function shiftSeries(tasks: Task[], original: Task, changed: Task) {
  const start = daysBetween(original.start, changed.start)
  const due = daysBetween(original.due, changed.due)
  if (!original.seriesId || (!start && !due) || !Number.isFinite(start + due)) return []
  const taken = new Set([changed.start, ...(original.seriesExcept ?? [])])
  return tasks
    .filter(
      (t) =>
        t.id !== original.id &&
        t.seriesId === original.seriesId &&
        t.projectId === original.projectId &&
        t.start > original.start &&
        t.start >= today() &&
        t.status === 'Belum mulai' &&
        !t.progress,
    )
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((t) => {
      let shifted = shiftDate(t.start, start)
      while (taken.has(shifted)) {
        if (t.repeat === 'Bulanan') {
          const d = new Date(shifted)
          const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0)).getUTCDate()
          shifted = new Date(
            Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, Math.min(d.getUTCDate(), end)),
          )
            .toISOString()
            .slice(0, 10)
        } else shifted = shiftDate(shifted, 7)
      }
      taken.add(shifted)
      const offset = due + daysBetween(shiftDate(t.start, start), shifted)
      return {
        ...t,
        start: shifted,
        due: shiftDate(t.due, offset),
        reviewDue: t.reviewDue ? shiftDate(t.reviewDue, offset) : undefined,
      }
    })
}

export function scheduleWarnings(tasks: Task[], incoming: Task[]) {
  const previous = new Map(tasks.map((t) => [t.id, t]))
  const changed = new Set<string>()
  for (const t of incoming) {
    const before = previous.get(t.id)
    if (
      !before ||
      before.start !== t.start ||
      before.due !== t.due ||
      before.assignee !== t.assignee ||
      before.parentId !== t.parentId ||
      t.deps.some((id) => !before.deps.includes(id))
    )
      changed.add(t.id)
  }
  if (!changed.size) return []
  const combined = new Map([...tasks, ...incoming].map((t) => [t.id, t]))
  const messages = new Set<string>()
  const slots = new Map<string, Task>()
  for (const t of combined.values()) {
    if (!t.seriesId) continue
    const slot = [t.projectId, t.seriesId, t.start, t.assignee].join('/')
    const other = slots.get(slot)
    if (other && (changed.has(t.id) || changed.has(other.id)))
      messages.add(
        t.title + ' · Dua kejadian seri untuk pelaksana yang sama pada ' + dateLabel(t.start) + '.',
      )
    slots.set(slot, t)
  }
  for (const t of combined.values()) {
    if (isLocked(t)) continue
    for (const id of t.deps) {
      const before = combined.get(id)
      if (!before || before.status === 'Terverifikasi' || !(changed.has(id) || changed.has(t.id)))
        continue
      if (before.start > t.due || before.due > t.due)
        messages.add(
          t.title +
            ' jatuh tempo ' +
            dateLabel(t.due) +
            '. Prasyarat ' +
            before.title +
            ' baru berakhir ' +
            dateLabel(before.due) +
            '.',
        )
    }
    const parent = t.parentId ? combined.get(t.parentId) : undefined
    if (parent && (changed.has(parent.id) || changed.has(t.id)) && t.due > parent.due)
      messages.add(
        t.title +
          ' selesai ' +
          dateLabel(t.due) +
          ', sesudah tenggat induk ' +
          parent.title +
          ' pada ' +
          dateLabel(parent.due) +
          '.',
      )
  }
  return [...messages]
}

// Prasyarat dapat selesai lebih awal. Gunakan kalender nyata, tanpa mengubah janji yang tersimpan.
function sequence(db: Space, project: Project) {
  const tasks = db.tasks.filter((t) => t.projectId === project.id && t.status !== 'Terverifikasi')
  const team = new Map(db.users.map((u) => [u.id, u]))
  const planned = new Map<string, Task>()
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const prior = new Set(tasks.flatMap((t) => t.deps))
  const seen = new Set<string>()
  function schedule(t: Task): Task {
    const known = planned.get(t.id)
    if (known) return known
    if (seen.has(t.id)) return t
    seen.add(t.id)
    let start = (t.startedOn ?? t.start) > today() ? (t.startedOn ?? t.start) : today()
    for (const id of t.deps) {
      const parent = byId.get(id)
      if (!parent) continue
      const dep = schedule(parent)
      const next = shiftDate(dep.reviewDue || dep.due, 1)
      if (next > start) start = next
    }
    const u = team.get(t.assignee)
    let due = t.due
    if (
      u &&
      !isLocked(t) &&
      prior.has(t.id) &&
      start < due &&
      available(u, start, due) >= remainingHours(t)
    ) {
      let low = 0,
        high = daysBetween(start, due)
      while (high > low) {
        const mid = Math.floor((low + high) / 2)
        if (available(u, start, shiftDate(start, mid)) + 1e-6 >= remainingHours(t)) high = mid
        else low = mid + 1
      }
      due = shiftDate(start, low)
    }
    const result = { ...t, start, due, startedOn: undefined }
    planned.set(t.id, result)
    return result
  }
  for (const t of tasks) if (t.deps.length) schedule(t)
  return planned
}

export function checkAllocation(db: Space, project: Project, changes: Task[]) {
  const active = changes.filter(
    (t) => t.start && t.due && t.start <= t.due && t.hours > 0 && !isLocked(t),
  )
  const byId = new Map(db.tasks.map((t) => [t.id, t]))
  const updates = active.filter((t) => {
    const before = byId.get(t.id)
    return (
      !before ||
      before.start !== t.start ||
      before.due !== t.due ||
      before.hours !== t.hours ||
      before.deps.join() !== t.deps.join() ||
      before.reviewDue !== t.reviewDue ||
      before.assignee !== t.assignee
    )
  })
  const ids = new Set(active.map((t) => t.id))
  const after = {
    ...db,
    projects: [...db.projects.filter((p) => p.id !== project.id), project],
    tasks: [...db.tasks.filter((t) => !ids.has(t.id)), ...active],
  }
  const planned = sequence(after, project)
  const projection = { ...after, tasks: after.tasks.map((t) => planned.get(t.id) ?? t) }
  if (updates.some((u) => byId.has(u.id)) && planned.size) {
    const before = sequence(db, project)
    for (const t of after.tasks) {
      if (ids.has(t.id) || isLocked(t) || !t.deps.length) continue
      const next = planned.get(t.id)
      if (next && next.start > (before.get(t.id)?.start ?? t.start)) {
        active.push(t)
        updates.push(t)
      }
    }
  }
  const warnings = new Set<string>()
  const overview: string[] = []
  for (const user of db.users.filter((u) => active.some((t) => t.assignee === u.id))) {
    const warningCount = warnings.size
    const weeks = new Set<number>()
    const checked = new Set<number>()
    for (const t of active.filter((t) => t.assignee === user.id)) {
      const first = Math.max(0, Math.floor(daysBetween(today(), t.start) / 7))
      const last = Math.max(first, Math.floor(daysBetween(today(), t.due) / 7))
      if (!Number.isFinite(last) || last - first > 520) {
        warnings.add('Jadwal terlalu panjang untuk diperiksa. Batasi hingga 10 tahun.')
        continue
      }
      for (let w = first; w <= last; w++) {
        weeks.add(w)
        if (updates.includes(t)) checked.add(w)
      }
      const from = planned.get(t.id)?.start ?? t.startedOn ?? t.start
      const start = from > today() ? from : today()
      if (updates.includes(t) && t.due >= today() && isWritable(project)) {
        const hours = available(user, start, t.due)
        const left = remainingHours(t)
        const demand = scheduledHours(projection, user, start, t.due)
        if (t.deps.length && start > t.start && start > today()) {
          overview.push(
            (t.title || 'Tugas ini') + ' · Perkiraan mulai setelah prasyarat ' + dateLabel(start),
          )
        }
        if (left > hours + 1e-6)
          warnings.add(
            user.name +
              ' membutuhkan ' +
              formatHours(left) +
              ' jam untuk ' +
              (t.title || 'tugas ini') +
              ' hingga ' +
              dateLabel(t.due) +
              '. Tersedia ' +
              formatHours(hours) +
              ' jam. Kurang ' +
              formatHours(left - hours) +
              ' jam.',
          )
        else if (demand > hours + 1e-6 && demand > scheduledHours(db, user, start, t.due) + 1e-6)
          warnings.add(
            user.name +
              ' membutuhkan ' +
              formatHours(demand) +
              ' jam untuk seluruh tugas pada ' +
              dateLabel(start) +
              ' - ' +
              dateLabel(t.due) +
              '. Tersedia ' +
              formatHours(hours) +
              ' jam.',
          )
      }
    }
    if (!isWritable(project)) continue
    const peak = [...weeks]
      .map((w) => {
        const current = load(projection, user, project, w)
        if (
          current.overload &&
          checked.has(w) &&
          current.rawHours > load(db, user, project, w).rawHours + 1e-6
        )
          warnings.add(
            user.name +
              ' kelebihan beban pada pekan ' +
              dateLabel(current.start) +
              ' · ' +
              formatHours(current.hours) +
              ' dari ' +
              formatHours(current.capacity) +
              ' jam.',
          )
        return current
      })
      .sort(
        (a, b) =>
          Number(b.overload) - Number(a.overload) || b.hours - b.capacity - (a.hours - a.capacity),
      )[0]
    if (peak)
      overview.push(
        user.name +
          ' · ' +
          (weeks.size > 1 ? 'Pekan terpadat ' : 'Pekan ') +
          dateLabel(peak.start) +
          ' · ' +
          formatHours(peak.hours) +
          ' dari ' +
          formatHours(peak.capacity) +
          ' jam · ' +
          (warnings.size > warningCount && !peak.overload ? 'Periksa tanggal tugas' : peak.label),
      )
  }
  return { overview, warnings: [...warnings] }
}

export function bulkChange(
  task: Task,
  assignee: string,
  priority: Task['priority'] | '',
  project: Project,
  db: Space,
) {
  const next = {
    ...task,
    assignee: assignee || task.assignee,
    priority: priority || task.priority,
    required: task.required || needsRevision(task),
  }
  const reason = isLocked(task)
    ? 'Tugas dikunci'
    : next.priority === task.priority && next.assignee === task.assignee
      ? 'Tidak berubah'
      : validateTask(next, project, db.users, db.tasks)?.message
  return { task, next, reason }
}

export function readyToday(task: Task, tasks: Task[], project?: Project) {
  return (
    !!project &&
    isWritable(project) &&
    (task.startedOn ?? task.start) <= today() &&
    !isLocked(task) &&
    task.status !== 'Terhambat' &&
    !waitingOn(tasks, task).length &&
    !tasks.some((t) => t.parentId === task.id && t.status !== 'Terverifikasi')
  )
}
export { remainingHours }

export function personalHours(task: Task, estimate?: number) {
  return isLocked(task) ? 0 : (estimate ?? remainingHours(task))
}

export function personalGroup(task: Task, tasks: Task[], project?: Project) {
  if (task.status === 'Terverifikasi') return 'Selesai'
  if (project?.status === 'Ditunda') return 'Proyek ditunda'
  if (task.status === 'Terhambat') return 'Terhambat'
  if (task.status === 'Ditinjau') return 'Menunggu tinjauan'
  if (
    waitingOn(tasks, task).length ||
    tasks.some((t) => t.parentId === task.id && t.status !== 'Terverifikasi')
  )
    return 'Menunggu tugas lain'
  if (task.status === 'Belum mulai') return task.start > today() ? 'Terjadwal' : 'Siap dimulai'
  return 'Tugas berjalan'
}

export function personLabel(user: User, people: User[]) {
  return people.some(
    (p) => p.id !== user.id && p.name.toLocaleLowerCase('id') === user.name.toLocaleLowerCase('id'),
  )
    ? user.name + ' · ' + user.email
    : user.name
}

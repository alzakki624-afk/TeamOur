import { available, scheduledHours } from '../insights/engine'
import { validReviewer } from './workflow'
import { uid, type Space, type Project, type Task, type WorkspaceType } from '../model'
type TemplateId = WorkspaceType | 'pesanan-mingguan' | 'sif-relawan' | 'serah-terima'
export const templates: Record<
  TemplateId,
  { category: WorkspaceType; name: string; stages: string[]; tasks: string[] }
> = {
  Usaha: {
    category: 'Usaha',
    name: 'Peluncuran produk',
    stages: ['Riset', 'Persiapan', 'Peluncuran'],
    tasks: ['Rangkum kebutuhan pelanggan', 'Siapkan bahan promosi', 'Evaluasi hasil peluncuran'],
  },
  Organisasi: {
    category: 'Organisasi',
    name: 'Kegiatan organisasi',
    stages: ['Persiapan', 'Pelaksanaan', 'Evaluasi'],
    tasks: ['Sepakati sasaran dan anggaran', 'Koordinasikan pelaksanaan', 'Susun laporan kegiatan'],
  },
  Pendidikan: {
    category: 'Pendidikan',
    name: 'Proyek pembelajaran',
    stages: ['Perencanaan', 'Pengerjaan', 'Presentasi'],
    tasks: ['Susun tujuan pembelajaran', 'Siapkan hasil kerja kelompok', 'Presentasikan hasil'],
  },
  Umum: {
    category: 'Umum',
    name: 'Rencana kerja tim',
    stages: ['Perencanaan', 'Pelaksanaan', 'Evaluasi'],
    tasks: ['Sepakati ruang lingkup', 'Kerjakan hasil utama', 'Tinjau hasil akhir'],
  },
  'pesanan-mingguan': {
    category: 'Usaha',
    name: 'Pesanan mingguan',
    stages: ['Pesanan', 'Produksi', 'Pengiriman'],
    tasks: ['Konfirmasi pesanan dan bahan', 'Siapkan dan periksa pesanan', 'Kirim pesanan ke pelanggan'],
  },
  'sif-relawan': {
    category: 'Organisasi',
    name: 'Giliran relawan',
    stages: ['Ketersediaan', 'Pembagian sif', 'Konfirmasi'],
    tasks: [
      'Catat waktu tersedia relawan',
      'Susun giliran dan pengganti',
      'Konfirmasi kehadiran tiap sif',
    ],
  },
  'serah-terima': {
    category: 'Organisasi',
    name: 'Serah terima kegiatan',
    stages: ['Inventaris', 'Peralihan', 'Penerimaan'],
    tasks: [
      'Catat perlengkapan dan tugas terbuka',
      'Alihkan tanggung jawab ke koordinator baru',
      'Konfirmasi penerimaan dan catatan rapat',
    ],
  },
}
export const templateKeys = Object.keys(templates) as TemplateId[]
const day = 86400000
const dateAt = (time: number) => new Date(time).toISOString().slice(0, 10)

function prerequisites(task: Task, source: Task[]) {
  // An unfinished child blocks delivery of its parent, even if they can start together.
  return [...task.deps, ...source.filter((t) => t.parentId === task.id).map((t) => t.id)]
}
export function scheduleOrder(source: Task[]) {
  const done = new Set<string>(),
    all = new Set(source.map((t) => t.id))
  const ordered: Task[] = []
  let rest = [...source].sort((a, b) => a.start.localeCompare(b.start))
  while (rest.length) {
    const ready = rest.filter((t) =>
      prerequisites(t, source).every((id) => done.has(id) || !all.has(id)),
    )
    if (!ready.length) return []
    for (const t of ready) {
      done.add(t.id)
      ordered.push(t)
    }
    rest = rest.filter((t) => !done.has(t.id))
  }
  return ordered
}

export function prepareTasks(
  project: Project,
  creator: string,
  source: Task[] = [],
  choices: Record<string, string> = {},
  loads: Record<string, number> = {},
  options: { db?: Space; copySchedule?: boolean } = {},
): Task[] {
  const selected = templateKeys.find((key) => key === project.template)
  if (!project.template) return []
  const ordered = selected ? [] : scheduleOrder(source)
  const start = Date.parse(project.start),
    span = Date.parse(project.due) - start
  if (!Number.isFinite(span) || span < 0) return []
  const days = span / day + 1
  const weekly = selected === 'pesanan-mingguan'
  const cycles = weekly ? Math.min(12, Math.max(1, Math.floor(days / 7))) : 1
  const cycleLength = selected ? templates[selected].tasks.length : 0
  const items = selected
    ? Array.from({ length: cycles }, (_, week) =>
        templates[selected].tasks.map((title, i) => ({
          title: cycles > 1 ? title + ' · Pekan ' + (week + 1) : title,
          milestone: templates[selected].stages[i],
        })),
      ).flat()
    : ordered
  const team = project.members.filter((id) => id !== project.manager)
  const totals = { ...loads }
  const db = options.db
  const series = new Map<string, string>()
  const origin = Math.min(...ordered.map((t) => Date.parse(t.start)))
  const offset = start - origin
  const mapped = (date: string) => dateAt(Date.parse(date) + offset)
  const assigned: Task[] = []
  const ids = items.map(() => uid())
  const copied = new Map(ordered.map((t, i) => [t.id, ids[i]]))
  const at = Date.now()
  const level = new Map<string, number>()
  const levels = items.map((_, i) => {
    const old = ordered[i]
    if (!old) return i
    const depth = 1 + Math.max(-1, ...prerequisites(old, ordered).map((d) => level.get(d) ?? -1))
    level.set(old.id, depth)
    return depth
  })
  const slots = 1 + Math.max(0, ...levels)
  items.forEach(({ title, milestone }, i) => {
    const old = ordered[i]
    const chosen = choices[old?.id ?? i]
    const preserve = options.copySchedule !== false && old
    const hours = old?.hours ?? 4
    const spanDays = weekly ? Math.min(7, days) : days
    const periods = weekly ? cycleLength : slots
    const phase = weekly ? i % cycleLength : levels[i]
    const startDay = weekly ? Math.floor(i / cycleLength) * 7 : 0
    const from = startDay + Math.floor((spanDays * phase) / periods)
    const to = Math.max(from, startDay + Math.floor((spanDays * (phase + 1)) / periods) - 1)
    const begin = preserve && old.seriesId ? mapped(old.start) : dateAt(start + day * from)
    const end = preserve && (old.seriesId || old.reviewDue) ? mapped(old.due) : dateAt(start + day * to)
    const actualStart = preserve && old.reviewDue ? mapped(old.start) : begin
    const budget = new Map(
      team.map((id) => {
        const u = db?.users.find((u) => u.id === id)
        if (!u || !db) return [id, 0]
        const view = { ...db, projects: [...db.projects, project], tasks: [...db.tasks, ...assigned] }
        return [id, available(u, actualStart, end) - scheduledHours(view, u, actualStart, end)]
      }),
    )
    const ranked = [...team].sort(
      (a, b) => (budget.get(b) ?? 0) - (budget.get(a) ?? 0) || (totals[a] ?? 0) - (totals[b] ?? 0),
    )
    const assignee = project.members.includes(chosen)
      ? chosen
      : team.includes(old?.assignee) && (!db || (budget.get(old.assignee) ?? 0) >= hours)
        ? old.assignee
        : (ranked[0] ?? project.manager)
    const reviewer =
      assignee !== project.manager
        ? project.manager
        : (db?.users.find((u) => u.id !== assignee && validReviewer(u, project))?.id ?? project.manager)
    totals[assignee] = (totals[assignee] ?? 0) + hours
    if (preserve && old.seriesId && !series.has(old.seriesId)) series.set(old.seriesId, uid())
    const deps = old
      ? old.deps.flatMap((id) => (copied.has(id) ? [copied.get(id)!] : []))
      : i && (!weekly || phase !== 0)
        ? [ids[i - 1]]
        : []
    assigned.push({
      title,
      milestone: project.milestones.includes(milestone) ? milestone : '',
      assignee,
      reviewer,
      ...(weekly && cycles > 1 ? { seriesId: ids[phase], repeat: 'Mingguan' as const } : {}),
      ...(preserve
        ? {
            seriesId: old.seriesId ? series.get(old.seriesId) : undefined,
            repeat: old.repeat,
            seriesExcept: old.seriesExcept?.map(mapped),
            reviewDue: old.reviewDue ? mapped(old.reviewDue) : undefined,
          }
        : {}),
      id: ids[i],
      projectId: project.id,
      status: 'Belum mulai',
      hours,
      required: old?.required ?? !!team.length,
      criteria: old?.criteria,
      parentId: old?.parentId ? copied.get(old.parentId) : undefined,
      progress: 0,
      description: old?.description ?? '',
      priority: old?.priority ?? project.priority,
      deps,
      start: actualStart,
      due: end,
      createdBy: creator,
      createdAt: at,
      updated: at,
      comments: [],
    })
  })
  return assigned
}

export function occurrences(task: Task, until: string, except: string[] = []): Task[] {
  if (!task.repeat || !task.start || !task.due || !until) return [task]
  const firstTask = {
    ...task,
    seriesExcept: except.filter((d) => d !== task.start),
    seriesId: task.seriesId ?? task.id,
  }
  const list: Task[] = [firstTask]
  const start = Date.parse(task.start),
    duration = Date.parse(task.due) - start
  if (!Number.isFinite(duration) || duration < 0) return list
  const first = new Date(start)
  for (let step = 1; step <= 52; step++) {
    const next =
      task.repeat === 'Mingguan'
        ? start + step * day * 7
        : Date.UTC(
            first.getUTCFullYear(),
            first.getUTCMonth() + step,
            Math.min(
              first.getUTCDate(),
              new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + step + 1, 0)).getUTCDate(),
            ),
          )
    if (dateAt(next + duration) > until) break
    if (!except.includes(dateAt(next)))
      list.push({
        ...firstTask,
        id: uid(),
        start: dateAt(next),
        due: dateAt(next + duration),
        reviewDue: task.reviewDue ? dateAt(next + Date.parse(task.reviewDue) - start) : undefined,
        comments: [],
      })
  }
  return list
}

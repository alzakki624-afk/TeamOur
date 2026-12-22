import { uid, type Project, type Task, type WorkspaceType } from '../model'
export const templates: Record<WorkspaceType, { name: string; stages: string[]; tasks: string[] }> = {
  Usaha: {
    name: 'Peluncuran produk',
    stages: ['Riset', 'Persiapan', 'Peluncuran'],
    tasks: ['Rangkum kebutuhan pelanggan', 'Siapkan bahan promosi', 'Evaluasi hasil peluncuran'],
  },
  Organisasi: {
    name: 'Kegiatan organisasi',
    stages: ['Persiapan', 'Pelaksanaan', 'Evaluasi'],
    tasks: ['Sepakati sasaran dan anggaran', 'Koordinasikan pelaksanaan', 'Susun laporan kegiatan'],
  },
  Pendidikan: {
    name: 'Proyek pembelajaran',
    stages: ['Perencanaan', 'Pengerjaan', 'Presentasi'],
    tasks: ['Susun tujuan pembelajaran', 'Siapkan hasil kerja kelompok', 'Presentasikan hasil'],
  },
  Umum: {
    name: 'Rencana kerja tim',
    stages: ['Perencanaan', 'Pelaksanaan', 'Evaluasi'],
    tasks: ['Sepakati ruang lingkup', 'Kerjakan hasil utama', 'Tinjau hasil akhir'],
  },
}
export const templateKeys = Object.keys(templates) as WorkspaceType[]
const day = 86400000
const dateAt = (time: number) => new Date(time).toISOString().slice(0, 10)

export function prepareTasks(project: Project, creator: string, source: Task[] = []): Task[] {
  const selected = templateKeys.find((key) => key === project.template)
  if (!project.template) return []
  const items = selected
    ? templates[selected].tasks.map((title, i) => ({ title, milestone: templates[selected].stages[i] }))
    : source
  const start = Date.parse(project.start)
  const span = Date.parse(project.due) - start
  if (!Number.isFinite(span) || span < 0) return []
  const member = project.members.find((id) => id !== project.manager)
  const ids = items.map(() => uid())
  const at = Date.now()
  return items.map(({ title, milestone }, i) => {
    const old = selected ? undefined : source[i]
    const assignee =
      old && project.members.includes(old.assignee) && old.assignee !== project.manager
        ? old.assignee
        : (member ?? project.manager)
    const deps = old
      ? old.deps.map((dep) => ids[source.findIndex((t) => t.id === dep)]).filter(Boolean)
      : i
        ? [ids[i - 1]]
        : []
    const steps = span / day + 1
    const from = Math.floor((steps * i) / items.length)
    const to = Math.max(from, Math.floor((steps * (i + 1)) / items.length) - 1)
    return {
      title,
      milestone: project.milestones.includes(milestone) ? milestone : '',
      assignee,
      reviewer: project.manager,
      id: ids[i],
      projectId: project.id,
      status: 'Belum mulai',
      hours: old?.hours ?? 4,
      required: !!member && (old?.required ?? true),
      progress: 0,
      description: old?.description ?? '',
      priority: old?.priority ?? project.priority,
      deps,
      start: dateAt(start + day * from),
      due: dateAt(start + day * to),
      createdBy: creator,
      createdAt: at,
      updated: at,
      comments: [],
    }
  })
}

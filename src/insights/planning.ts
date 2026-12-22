import { canManageProject, today, uid, type Task, type Space, type Project, type User } from '../model'
import { visibleProjects } from '../store'
import { daysBetween } from './engine'
import { csvRows, timestamp } from './reporting'

type TaskPlan = Pick<
  Task,
  | 'id'
  | 'title'
  | 'start'
  | 'due'
  | 'hours'
  | 'assignee'
  | 'milestone'
  | 'deps'
  | 'required'
  | 'parentId'
> &
  Partial<Pick<Task, 'priority' | 'reviewDue' | 'criteria' | 'reviewer' | 'description'>>
export interface ProjectPlan {
  at: number
  by: string
  reason: string
  start: string
  due: string
  tasks: TaskPlan[]
}
export interface ProjectReview {
  at: number
  by: string
  results: string
  lessons: string
  next: string
  template?: ProjectPlan & { milestones: string[] }
}

export function snapshot(project: Project, tasks: Task[], by: string, reason: string): ProjectPlan {
  return {
    at: Date.now(),
    by,
    reason: reason.trim(),
    start: project.start,
    due: project.due,
    tasks: tasks
      .filter((t) => t.projectId === project.id)
      .map(
        ({
          id,
          title,
          start,
          due,
          hours,
          assignee,
          milestone,
          deps,
          required,
          parentId,
          priority,
          reviewDue,
          criteria,
          reviewer,
          description,
        }) => ({
          id,
          title,
          start,
          due,
          hours,
          assignee,
          milestone,
          deps: [...deps].sort(),
          priority,
          reviewDue,
          reviewer,
          criteria: criteria ? [...criteria] : undefined,
          description,
          required,
          parentId,
        }),
      )
      .sort((a, b) => a.id.localeCompare(b.id)),
  }
}

export function difference(base: ProjectPlan, current: ProjectPlan) {
  const rows: { id: string; title: string; field: string; oldValue: string; newValue: string }[] = []
  const add = (id: string, title: string, field: string, oldValue: string, newValue: string) => {
    if (oldValue !== newValue) rows.push({ id, title, field, oldValue, newValue })
  }
  add('', 'Proyek', 'Mulai', base.start, current.start)
  add('', 'Proyek', 'Tenggat', base.due, current.due)
  const oldTasks = new Map(base.tasks.map((t) => [t.id, t]))
  const newTasks = new Map(current.tasks.map((t) => [t.id, t]))
  const fields: [keyof TaskPlan, string][] = [
    ['title', 'Judul'],
    ['milestone', 'Tahap'],
    ['start', 'Mulai'],
    ['due', 'Tenggat'],
    ['hours', 'Estimasi jam'],
    ['assignee', 'Pelaksana'],
    ['required', 'Wajib bukti'],
    ['deps', 'Prasyarat'],
    ['parentId', 'Tugas induk'],
    ['reviewDue', 'Tenggat tinjauan'],
    ['priority', 'Prioritas'],
    ['reviewer', 'Peninjau'],
    ['criteria', 'Syarat penerimaan'],
    ['description', 'Deskripsi'],
  ]
  for (const id of new Set([...oldTasks.keys(), ...newTasks.keys()])) {
    const a = oldTasks.get(id),
      b = newTasks.get(id)
    const title = b?.title ?? a!.title
    if (!a || !b) add(id, title, 'Lingkup tugas', a ? 'Ada' : 'Belum ada', b ? 'Ditambahkan' : 'Dihapus')
    function value(t: TaskPlan | undefined, k: keyof TaskPlan) {
      if (!t) return ''
      if (!t.priority && ['priority', 'reviewDue', 'criteria', 'reviewer', 'description'].includes(k))
        return 'Belum dicatat'
      const x = t[k]
      if (typeof x === 'boolean') return x ? 'Ya' : 'Tidak'
      if (Array.isArray(x)) return k === 'deps' ? [...x].sort().join(', ') : x.join('\n')
      return String(x ?? '')
    }
    for (const [key, label] of fields) add(id, title, label, value(a, key), value(b, key))
  }
  return rows
}

export function savePlan(db: Space, id: string, actor: User, reason: string) {
  const project = visibleProjects(db, actor).find((p) => p.id === id)
  if (
    !project ||
    db.archived ||
    !canManageProject(actor, project) ||
    !['Aktif', 'Perencanaan'].includes(project.status)
  )
    throw Error('Rencana hanya dapat dicatat pengelola proyek yang masih berjalan.')
  const version = snapshot(project, db.tasks, actor.id, reason)
  if (!version.reason) throw Error('Tulis alasan pencatatan rencana.')
  const last = project.plans?.at(-1)
  if (last && !difference(last, version).length) throw Error('Belum ada perubahan sejak versi terakhir.')
  project.plans = [...(project.plans ?? []), version]
}

export function portfolioCSV(db: Space, user: User, period: number) {
  const start = period ? Date.parse(today(1 - period) + 'T00:00:00') : 0
  const rows = [
    [
      'Proyek',
      'ID proyek',
      'Tanggal versi',
      'Versi',
      'Alasan',
      'Dicatat oleh',
      'ID tugas',
      'Tugas',
      'Perubahan',
      'Rencana awal',
      'Versi terpilih',
    ],
  ]
  const names = new Map([...db.users, ...(db.formerUsers ?? [])].map((u) => [u.id, u.name]))
  for (const project of visibleProjects(db, user)) {
    const plans = project.plans ?? []
    if (!plans.length) continue
    for (const [i, version] of plans.entries()) {
      if (version.at < start) continue
      const meta = [
        project.name,
        project.id,
        timestamp(version.at),
        String(i + 1),
        version.reason,
        names.get(version.by) ?? 'Anggota sebelumnya',
      ]
      const delta = difference(plans[0], version)
      if (!delta.length)
        rows.push([
          ...meta,
          '',
          'Proyek',
          i ? 'Kembali ke rencana awal' : 'Rencana awal',
          plans[0].due,
          version.due,
        ])
      for (const row of delta) {
        const value = (v: string) =>
          ['Pelaksana', 'Peninjau'].includes(row.field) ? (names.get(v) ?? v) : v
        rows.push([...meta, row.id, row.title, row.field, value(row.oldValue), value(row.newValue)])
      }
    }
  }
  return csvRows(rows)
}

export function repeatProject(
  db: Space,
  sourceId: string,
  actor: User,
  projectId: string,
  name: string,
  start: string,
  members: string[],
) {
  const source = visibleProjects(db, actor).find((p) => p.id === sourceId)
  const plan = source?.review?.template
  if (!source || !plan || db.archived || !canManageProject(actor, source))
    throw Error('Templat tidak tersedia untuk akun ini.')
  if (!name.trim() || db.projects.some((p) => p.name.toLowerCase() === name.trim().toLowerCase()))
    throw Error('Beri nama yang berbeda untuk proyek baru.')
  if (!Number.isFinite(Date.parse(start))) throw Error('Pilih tanggal mulai proyek.')
  const team = [
    ...new Set(
      members.filter((id) => id !== actor.id && db.users.some((u) => !u.pending && u.id === id)),
    ),
  ]
  if (team.length !== new Set(members).size)
    throw Error('Periksa anggota aktif untuk menjalankan templat.')
  if (plan.tasks.some((t) => t.required) && !team.length)
    throw Error('Pilih pelaksana lain untuk tugas yang wajib ditinjau.')
  const at = Date.now()
  const shift = (offset: number) =>
    new Date(Date.parse(start) + offset * 86400000).toISOString().slice(0, 10)
  const project: Project = {
    id: projectId,
    name: name.trim(),
    description: '',
    start,
    due: shift(daysBetween(plan.start, plan.due)),
    createdBy: actor.id,
    createdAt: at,
    manager: actor.id,
    members: [actor.id, ...team],
    priority: source.priority,
    status: 'Perencanaan',
    milestones: [...plan.milestones],
    category: source.category,
  }
  const ids = new Map(plan.tasks.map((t) => [t.id, uid()]))
  const work: Task[] = []
  const ends = new Map<string, number>()
  const pending = new Set(plan.tasks)
  while (pending.size) {
    const count = pending.size
    for (const t of pending) {
      const children = plan.tasks.filter((c) => c.parentId === t.id)
      if (t.deps.some((d) => !ends.has(d)) || children.some((c) => !ends.has(c.id))) continue
      const offset = Math.max(
        0,
        daysBetween(plan.start, t.start),
        ...t.deps.map((d) => ends.get(d)! + 1),
      )
      const end = Math.max(
        offset + Math.max(0, daysBetween(t.start, t.due)),
        ...children.map((c) => ends.get(c.id)!),
      )
      ends.set(t.id, end)
      const due = shift(end)
      if (due > project.due) project.due = due
      work.push({
        id: ids.get(t.id)!,
        projectId,
        createdBy: actor.id,
        createdAt: at,
        title: t.title,
        description: t.description ?? '',
        priority: t.priority ?? project.priority,
        criteria: t.criteria ? [...t.criteria] : undefined,
        reviewDue: t.reviewDue ? shift(offset + daysBetween(t.start, t.reviewDue)) : undefined,
        progress: 0,
        updated: at,
        milestone: t.milestone,
        assignee: team.length ? team[work.length % team.length] : actor.id,
        reviewer: actor.id,
        required: t.required,
        hours: t.hours,
        start: shift(offset),
        due,
        parentId: t.parentId ? ids.get(t.parentId) : undefined,
        deps: t.deps.map((d) => ids.get(d)!),
        status: 'Belum mulai',
        comments: [],
      })
      const reviewDue = work.at(-1)?.reviewDue
      if (reviewDue && project.due < reviewDue) project.due = reviewDue
      pending.delete(t)
    }
    if (count === pending.size) throw Error('Periksa prasyarat tugas pada templat.')
  }
  db.projects.unshift(project)
  db.tasks.unshift(...work)
}

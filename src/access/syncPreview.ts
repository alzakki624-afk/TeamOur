import { canManageProject, today, uid, type Task, type Space } from '../model'
import { requestLimit, type Snapshot } from '../shared'
import { sameSession, taskFields as fields, type Unsent } from '../community/pending'
import { updateSpace } from '../store'
import { checkAllocation, personLabel, scheduleWarnings } from '../work/schedule'
import { validRevisionHours } from '../work/revision'
import {
  isLocked,
  isWritable,
  needsRevision,
  priorities,
  transitionError,
  validateTask,
} from '../work/workflow'

type Field = keyof typeof fields
export type TaskSelection = { revision: string; taskId: string; keys: Field[] }
type Difference = {
  taskId: string
  task: string
  key: Field
  field: string
  local: string
  current: string
  original?: string
  conflict: boolean
  editable: boolean
}

export const spaceLimit = requestLimit - 32768
export function workspaceSize(db: Space) {
  const { hiddenLoad: _, ...space } = db
  return new Blob([JSON.stringify(space)]).size
}

export function taskDifferences(copy: Unsent, current: Snapshot): Difference[] {
  if (!sameSession(current, copy) || copy.update) return []
  const space = current.data.spaces[0]
  const tasks = new Map(space.tasks.map((t) => [t.id, t]))
  const people = new Map(space.users.map((u) => [u.id, personLabel(u, space.users)]))
  const me = space.users.find((u) => u.id === current.userId && !u.pending)
  const projects = new Map(space.projects.map((p) => [p.id, p]))
  const bases = copy.taskBases && new Map(copy.taskBases.map((row) => [row.id, row]))
  const render = (field: Field, value: Task[Field] | null) => {
    if (typeof value !== 'string' && typeof value !== 'number') return 'Kosong'
    if (field === 'assignee' || field === 'reviewer')
      return people.get(String(value)) ?? 'Tidak tercantum'
    if (field === 'progress') return value + '%'
    if (field === 'hours' || field === 'revisionHours') return value + ' jam'
    return String(value) || 'Kosong'
  }
  const rows: Difference[] = []
  for (const task of copy.data.spaces[0].tasks) {
    const server = task && tasks.get(task.id)
    if (!server || task.projectId !== server.projectId) continue
    const base = bases?.get(task.id)
    if (bases && base?.projectId !== server.projectId) continue
    const project = projects.get(server.projectId)
    const writable = !!me && !!project && !space.archived && isWritable(project) && !isLocked(server)
    const manage = writable && canManageProject(me, project)
    for (const key of Object.keys(fields) as Field[]) {
      if (task[key] === server[key]) continue
      // A server-only edit is not a local change to restore.
      if (base && (!Object.hasOwn(base.values, key) || base.values[key] === (task[key] ?? null)))
        continue
      const work = key === 'progress' || key === 'status' || key === 'blocker' || key === 'revisionHours'
      const editable =
        (key !== 'revisionHours' || needsRevision(server)) &&
        (manage || (writable && work && server.assignee === current.userId)) &&
        (key !== 'status' || ['Belum mulai', 'Dikerjakan', 'Terhambat'].includes(task.status))
      rows.push({
        taskId: server.id,
        task: server.title,
        key,
        field: fields[key],
        local: render(key, task[key]),
        current: render(key, server[key]),
        original: base ? render(key, base.values[key]) : undefined,
        conflict: !!base && base.values[key] !== (server[key] ?? null),
        editable,
      })
    }
  }
  return rows
}

// Always rebuild from the reviewed server revision. A downloaded copy is untrusted and may
// contain unrelated changes, stale permissions or multiple records for the same task.
export function prepareTaskMerge(copy: Unsent, current: Snapshot, selection: TaskSelection) {
  if (
    !sameSession(current, copy) ||
    copy.update ||
    current.data.spaces.length !== 1 ||
    copy.data.spaces.length !== 1 ||
    selection.revision !== current.data.revision
  )
    throw Error('Versi atau sesi berubah. Bandingkan kembali sebelum mengirim.')
  const space = current.data.spaces[0]
  const me = space.users.find((u) => u.id === current.userId && !u.pending)
  const server = space.tasks.find((t) => t.id === selection.taskId)
  const project = space.projects.find((p) => p.id === server?.projectId)
  const local = copy.data.spaces[0].tasks.filter((t) => t?.id === selection.taskId)
  if (!me || !server || !project || local.length !== 1 || local[0].projectId !== project.id)
    throw Error('Tugas, proyek, atau akun tidak tersedia.')
  const rows = taskDifferences(copy, current).filter(
    (row) => row.taskId === server.id && row.editable && selection.keys.includes(row.key),
  )
  if (!rows.length || rows.length !== selection.keys.length)
    throw Error('Pilih hanya bidang yang berbeda dan dapat Anda ubah.')
  const task = structuredClone(server)
  task.updated = Date.now()
  for (const { key } of rows) {
    const value = local[0][key]
    if (value === undefined && (key === 'reviewDue' || key === 'blocker' || key === 'revisionHours')) {
      delete task[key]
      continue
    }
    if (
      key === 'hours' || key === 'progress' || key === 'revisionHours'
        ? !Number.isFinite(value)
        : typeof value !== 'string'
    )
      throw Error('Nilai ' + fields[key] + ' dalam salinan tidak valid.')
    Object.assign(task, { [key]: value })
  }
  if (task.progress < 0 || task.progress > 100)
    throw Error('Progres dalam salinan harus antara 0 dan 100%.')
  if (!priorities.includes(task.priority)) throw Error('Prioritas dalam salinan tidak dikenal.')
  if (task.revisionHours !== undefined && !validRevisionHours(task.revisionHours))
    throw Error('Sisa revisi harus 0,01 sampai 9.999,99 jam dengan maksimal dua angka desimal.')
  if (task.status !== server.status) {
    const error = transitionError(space.tasks, { ...server, progress: task.progress }, task.status)
    if (error) throw Error(error)
    if (needsRevision(server) && task.status === 'Dikerjakan')
      throw Error('Lanjutkan revisi melalui formulir tugas.')
    task.revisionPending = needsRevision(server)
    if (task.status === 'Belum mulai') delete task.startedOn
    if (task.status === 'Dikerjakan') task.startedOn ??= today()
  }
  if (task.status === 'Terhambat' ? !task.blocker?.trim() : !!task.blocker)
    throw Error('Pilih status dan keterangan hambatan yang sesuai.')
  if (task.progress !== server.progress) {
    if (task.status === 'Belum mulai') throw Error('Pilih juga status tugas yang sudah dimulai.')
    const status = task.status === 'Terhambat' ? task.status : 'Dikerjakan'
    const error = transitionError(space.tasks, server, status, true)
    if (error) throw Error(error)
    task.startedOn ??= today()
  }
  const issue = validateTask(task, project, space.users, space.tasks)
  if (issue) throw Error(issue.message)
  const merged = updateSpace(
    space,
    me,
    (draft) => {
      draft.tasks = draft.tasks.map((t) => (t.id === task.id ? task : t))
    },
    {
      kind: 'Tugas',
      projectId: project.id,
      taskId: task.id,
      text: 'memulihkan ' + rows.map((row) => row.field).join(', ') + ' pada ' + task.title,
    },
  )
  return {
    data: { revision: uid(), spaces: [merged] },
    warnings: [
      ...scheduleWarnings(space.tasks, [task]),
      ...checkAllocation(space, project, [task]).warnings,
    ],
  }
}

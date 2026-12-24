import type { Data } from '../store'
import type { Snapshot } from '../shared'
import type { personalUpdate } from './personal'
import type { Space, Task } from '../model'

export const taskFields = {
  title: 'Judul',
  description: 'Keterangan',
  status: 'Status',
  priority: 'Prioritas',
  start: 'Mulai',
  due: 'Tenggat',
  reviewDue: 'Tenggat tinjauan',
  assignee: 'Pelaksana',
  reviewer: 'Peninjau',
  progress: 'Progres',
  hours: 'Estimasi',
  revisionHours: 'Sisa revisi',
  blocker: 'Hambatan',
} as const satisfies Partial<Record<keyof Task, string>>

type TaskBase = {
  id: string
  projectId: string
  values: Partial<Record<keyof typeof taskFields, string | number | null>>
}

// Keep the old values of edited fields only. Null represents an absent optional field in JSON.
function changedFields(before: Space, after: Space): TaskBase[] {
  const tasks = new Map(before.tasks.map((task) => [task.id, task]))
  const fields = Object.keys(taskFields) as (keyof typeof taskFields)[]
  const changes: TaskBase[] = []
  for (const task of after.tasks) {
    const base = tasks.get(task.id)
    if (!base || base.projectId !== task.projectId) continue
    const values: TaskBase['values'] = {}
    for (const key of fields) {
      if (task[key] !== base[key]) values[key] = base[key] ?? null
    }
    if (Object.keys(values).length) changes.push({ id: task.id, projectId: task.projectId, values })
  }
  return changes
}

function validBases(rows: unknown): rows is TaskBase[] {
  if (!Array.isArray(rows)) return false
  const seen = new Set<string>()
  for (const row of rows) {
    if (
      typeof row?.id !== 'string' ||
      seen.has(row.id) ||
      typeof row.projectId !== 'string' ||
      !row.values ||
      typeof row.values !== 'object' ||
      Array.isArray(row.values) ||
      Object.entries(row.values).some(
        ([key, value]) =>
          !Object.hasOwn(taskFields, key) ||
          (value !== null && typeof value !== 'string' && !Number.isFinite(value)),
      )
    )
      return false
    seen.add(row.id)
  }
  return true
}

export type Unsent = {
  update?: ReturnType<typeof personalUpdate>
  taskBases?: TaskBase[]
  data: Data
  userId: string
  revision: string
  label: string
  at: number
  reason: string
  tooLarge: boolean
}

export function rememberChange(
  base: Snapshot,
  data: Data,
  reason: string,
  tooLarge = false,
  update?: Unsent['update'],
): Unsent {
  const before = base.data.spaces[0]
  const after = data.spaces[0]
  const saved = new Set(before.events.map((event) => event.id))
  const event = after.events.find((entry) => !saved.has(entry.id) && entry.userId === base.userId)
  const user = (space: typeof before) => space.users.find((u) => u.id === base.userId)
  const changedProfile =
    user(before)?.name !== user(after)?.name ||
    user(before)?.bio !== user(after)?.bio ||
    user(before)?.photo !== user(after)?.photo ||
    JSON.stringify(user(before)?.skills) !== JSON.stringify(user(after)?.skills)
  const label = event
    ? event.kind + ' · ' + event.text
    : changedProfile
      ? 'Profil pribadi'
      : JSON.stringify(user(before)?.notifications) !== JSON.stringify(user(after)?.notifications)
        ? 'Pengaturan dan pengingat pribadi'
        : 'Status baca atau penundaan notifikasi'
  return {
    data,
    userId: base.userId,
    revision: base.data.revision,
    label,
    at: Date.now(),
    reason,
    tooLarge,
    update,
    taskBases: update ? undefined : changedFields(before, after),
  }
}

export function sameSession(current: Snapshot | null | undefined, prior: Snapshot | Unsent) {
  return (
    !!current &&
    current.userId === prior.userId &&
    current.data.spaces[0]?.id === prior.data.spaces[0]?.id
  )
}

export function mayRetry(item: Unsent, current: Snapshot) {
  return (
    !item.tooLarge &&
    sameSession(current, item) &&
    (!!item.update || current.data.revision === item.revision)
  )
}

export function enqueue(changes: Unsent[], item: Unsent) {
  return [item, ...changes.filter((entry) => entry.data.revision !== item.data.revision)]
}

const fileFormat = 'TeamOur/unsent/1'

export function saveUnsent(item: Unsent) {
  return JSON.stringify({ format: fileFormat, item })
}

export function openUnsent(raw: string, session: Snapshot): Unsent {
  const file = JSON.parse(raw)
  const item = file?.item
  const space = item?.data?.spaces?.[0]
  if (
    file?.format !== fileFormat ||
    !space ||
    !Array.isArray(item.data.spaces) ||
    item.data.spaces.length !== 1 ||
    !Array.isArray(space.users) ||
    !Array.isArray(space.projects) ||
    !Array.isArray(space.tasks) ||
    space.tasks.some((t: Task) => typeof t?.id !== 'string' || typeof t.projectId !== 'string') ||
    (item.taskBases !== undefined && !validBases(item.taskBases)) ||
    !Array.isArray(space.events) ||
    typeof space.name !== 'string' ||
    typeof item.label !== 'string' ||
    typeof item.revision !== 'string' ||
    typeof item.data.revision !== 'string' ||
    !item.data.revision ||
    !Number.isFinite(item.at) ||
    typeof item.tooLarge !== 'boolean' ||
    (item.update &&
      !['changes', 'prefs', 'add', 'remove', 'due'].every((key) => Array.isArray(item.update[key])))
  )
    throw Error('Pilih file dari tombol Unduh perubahan.')
  if (!sameSession(session, item))
    throw Error('Salinan berasal dari akun atau ruang lain. Masuk dengan akun asal.')
  return { ...item, reason: 'Dibuka dari berkas pribadi. Periksa isinya sebelum mencoba lagi.' }
}

export type LocalDraft = {
  key: string
  purpose: string
  at: number
  name: string
}

export function draftsInTab(
  storage: Pick<Storage, 'length' | 'key' | 'getItem'>,
  spaceId: string,
  userId: string,
) {
  const prefix = ['teamour', 'draft', spaceId, userId, ''].join('.')
  const entries: LocalDraft[] = []
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (!key?.startsWith(prefix)) continue
    try {
      const raw = storage.getItem(key)
      if (!raw) continue
      const draft = JSON.parse(raw)
      const at = draft?.updated ?? draft?.savedAt
      if (!draft?.base || !draft.value || !Number.isFinite(at) || at <= 0) continue
      const name = draft.value.title ?? draft.value.name
      entries.push({
        key,
        purpose: key.slice(prefix.length),
        at,
        name: typeof name === 'string' ? name.trim() : '',
      })
    } catch {
      continue
    }
  }
  return entries.sort((a, b) => b.at - a.at)
}

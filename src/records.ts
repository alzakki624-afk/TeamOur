import { canManageProject, type Space, type User } from './model.ts'

export const namespaces = [
  'operations',
  'operations-response',
  'knowledge',
  'analysis',
  'baseline',
  'criteria',
  'alerts',
] as const
export interface WorkspaceRecord<T = unknown> {
  id: string
  by: string
  namespace: (typeof namespaces)[number]
  projectId?: string
  updatedAt: number
  value: T
}

function audience(item: WorkspaceRecord) {
  return ['knowledge', 'operations'].includes(item.namespace)
    ? (item.value as { audience?: string })?.audience
    : undefined
}

export function recordAccess(space: Space, me: User, item: WorkspaceRecord, write = false) {
  if (me.pending || (write && space.archived)) return false
  const project = item.projectId ? space.projects.find((p) => p.id === item.projectId) : undefined
  if (item.projectId && (!project || (write && project.status === 'Diarsipkan'))) return false
  if (item.namespace === 'knowledge') {
    const value = item.value as { kind?: string; body?: string }
    if (value?.kind === 'alias') {
      const target = space.projects.find((p) => p.id === value.body)
      if (!target || (me.role !== 'Owner' && !target.members.includes(me.id))) return false
      if (write && !canManageProject(me, target)) return false
    }
  }
  const manager = canManageProject(me, project)
  if (project && !manager && !project.members.includes(me.id)) return false
  if (item.namespace === 'operations-response')
    return !!project && (item.by === me.id || (!write && manager))
  if (audience(item) === 'owner') return me.role === 'Owner'
  if (audience(item) === 'managers') return manager
  return !write || manager
}

function safeJson(value: unknown, depth = 0): boolean {
  if (depth > 14) return false
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every((x) => safeJson(x, depth + 1))
  return (
    typeof value === 'object' &&
    Object.entries(value).every(
      ([key, v]) => !['__proto__', 'prototype', 'constructor'].includes(key) && safeJson(v, depth + 1),
    )
  )
}
function validMeasurement(item: WorkspaceRecord) {
  if (!['analysis', 'alerts', 'baseline'].includes(item.namespace)) return true
  if (!item.projectId) return false
  const entry = item.value as Record<string, unknown>
  if (item.namespace === 'analysis') {
    return (
      typeof entry.task === 'string' &&
      typeof entry.weight === 'number' &&
      entry.weight > 0 &&
      entry.weight <= 10000 &&
      (entry.hours === undefined || (typeof entry.hours === 'number' && entry.hours >= 0)) &&
      (entry.kind === undefined || typeof entry.kind === 'string')
    )
  }
  if (item.namespace === 'alerts')
    return (
      typeof entry.signature === 'string' &&
      ['Tepat', 'Diabaikan', 'Keliru'].includes(String(entry.assessment))
    )
  const metrics = entry.metrics as Record<string, unknown>
  return (
    typeof entry.note === 'string' &&
    typeof entry.scope === 'string' &&
    metrics &&
    ['tasks', 'done', 'overdue', 'waiting', 'changes'].every((key) =>
      Number.isSafeInteger(metrics[key]),
    ) &&
    (metrics.reviewMinutes === null || typeof metrics.reviewMinutes === 'number')
  )
}
export function validateRecords(space: Space) {
  const { records } = space
  if (records === undefined) return
  const ids = new Set<string>(),
    projects = new Set(space.projects.map((p) => p.id))
  const valid = (v: string) => typeof v === 'string' && /^[\w-]{1,140}$/.test(v)
  if (!Array.isArray(records) || records.length > 5000)
    throw Error('Terlalu banyak catatan. Arsipkan catatan lama.')
  for (const item of records) {
    if (
      !item ||
      !valid(item.id) ||
      ids.has(item.id) ||
      !valid(item.by) ||
      !namespaces.includes(item.namespace) ||
      !Number.isSafeInteger(item.updatedAt) ||
      item.updatedAt < 1 ||
      (item.projectId !== undefined && !projects.has(item.projectId)) ||
      (item.namespace === 'operations-response' && !item.projectId) ||
      (audience(item) !== undefined && !['owner', 'managers', 'all'].includes(audience(item)!)) ||
      !item.value ||
      typeof item.value !== 'object' ||
      !safeJson(item.value) ||
      !validMeasurement(item) ||
      JSON.stringify(item.value).length > 32768
    )
      throw Error('Catatan tidak valid, terlalu panjang, atau berada di luar proyek.')
    ids.add(item.id)
  }
}

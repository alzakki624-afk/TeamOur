import type { Task } from '../model'

export type Row = Record<string, string>
export type Data = Record<string, string | Row[]>
export type Log = { key: string; title: string; data: Data; at: number }
export type Case = {
  kind: string
  title: string
  input: Data
  log: Log[]
  taskId?: string
  audience?: 'managers'
}
export type Answer = { caseId: string; key: string; data: Data; label?: string }
export type Entry = { id: string; value: Case }
export type Reply = { id: string; value: Answer; by: string; updatedAt: number }
export type Context = {
  id: string
  item: Case
  input: Data
  log: Log[]
  other: Case[]
  replies: Reply[]
  actor: string
  manager: boolean
  tasks: Task[]
}
type Base = { key: string; label: string }
export type Cell = Base & {
  type: 'text' | 'amount' | 'number' | 'date' | 'time' | 'select'
  hint?: string
  min?: number
  max?: number
  options?: string[]
}
export type Field = Cell | (Base & { type: 'rows'; fields: Cell[]; min: number; max: number })
export type Action = Base & { fields: Field[]; private?: boolean; prepare?: (data: Data) => Data | void }
export type Outcome = { headline: string; notes: string[]; actions: Action[] }
export type Tool = {
  id: string
  name: string
  purpose: string
  fields: Field[]
  run: (ctx: Context) => Outcome
}
export const managerOnly = new Set([
  'change',
  'batch',
  'stock',
  'lot',
  'warranty',
  'wait',
  'funding',
  'loan',
])

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function isData(value: unknown) {
  return (
    isObject(value) &&
    Object.values(value).every(
      (x) =>
        typeof x === 'string' ||
        (Array.isArray(x) &&
          x.every((r) => isObject(r) && Object.values(r).every((v) => typeof v === 'string'))),
    )
  )
}
export function validCase(value: unknown): value is Case {
  return (
    isObject(value) &&
    typeof value.kind === 'string' &&
    typeof value.title === 'string' &&
    isData(value.input) &&
    Array.isArray(value.log) &&
    value.log.every(
      (row) =>
        isObject(row) &&
        typeof row.key === 'string' &&
        typeof row.title === 'string' &&
        Number.isFinite(row.at) &&
        isData(row.data),
    )
  )
}
export function validAnswer(value: unknown): value is Answer {
  return (
    isObject(value) &&
    typeof value.key === 'string' &&
    typeof value.caseId === 'string' &&
    isData(value.data)
  )
}
export function canStartFollowUp(item: Case) {
  switch (item.kind) {
    case 'change':
      return logs(item, 'approval')[0]?.decision === 'Tambahan disetujui'
    case 'quorum':
      return logs(item, 'decision')[0]?.choice === 'Lanjutkan'
    case 'budget':
      return logs(item, 'publish').length > 0
    case 'room':
      return logs(item, 'reserve').length > 0
    case 'intake':
      return logs(item, 'route').length > 0
    case 'pilot':
      return logs(item, 'decision')[0]?.choice === 'Teruskan'
    default:
      return true
  }
}

export const t = (key: string, label: string, hint?: string): Cell => ({
  key,
  label,
  type: 'text',
  hint,
})
export const n = (key: string, label: string, min = 1, max = 1000000000): Cell => ({
  key,
  label,
  type: 'number',
  min,
  max,
})
export const qty = (key: string, label: string, min = 0): Cell => ({
  key,
  label,
  type: 'amount',
  min,
  max: 100000000,
})
export const d = (key: string, label: string): Cell => ({ key, label, type: 'date' })
export const time = (key: string, label: string): Cell => ({ key, label, type: 'time' })
export const pick = (key: string, label: string, options: string[]): Cell => ({
  key,
  label,
  type: 'select',
  options,
})
export const grid = (key: string, label: string, fields: Cell[], min = 1, max = 16): Field => ({
  key,
  label,
  type: 'rows',
  fields,
  min,
  max,
})
export const step = (
  key: string,
  label: string,
  fields: Field[] = [],
  prepare?: Action['prepare'],
): Action => ({ key, label, fields, prepare })
export const reply = (
  key: string,
  label: string,
  fields: Field[],
  prepare?: Action['prepare'],
): Action => ({ ...step(key, label, fields, prepare), private: true })
export const result = (headline: string, notes: string[] = [], ...actions: Action[]): Outcome => ({
  headline,
  notes,
  actions,
})
export const text = (data: Data, key: string) => (typeof data[key] === 'string' ? data[key].trim() : '')
export const num = (data: Data, key: string) => Number(text(data, key))
export function rows(data: Data, key = 'list'): Row[] {
  const list = data[key]
  return Array.isArray(list) ? list : []
}
export const sum = (list: Row[], key: string) => list.reduce((total, row) => total + num(row, key), 0)
export const logs = (item: Case, key: string) =>
  item.log.filter((row) => row.key === key).map((row) => row.data)
export const answers = (c: Context, key: string) =>
  c.replies.filter((row) => row.value.key === key).map((row) => row.value.data)
export const hasAnswered = (c: Context, key: string) =>
  c.replies.some((row) => row.by === c.actor && row.value.key === key)
export const fmt = (value: number) => value.toLocaleString('id-ID', { maximumFractionDigits: 3 })
export const rp = (value: number) => 'Rp' + fmt(value)
export const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
export const clock = (m: number) =>
  [Math.floor(m / 60), m % 60].map((n) => String(n).padStart(2, '0')).join('.')
export const norm = (s: string) => s.trim().toLocaleLowerCase('id-ID')
export function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}
export function unique(list: Row[], key = 'name') {
  requireThat(
    new Set(list.map((item) => norm(item[key]))).size === list.length,
    'Gunakan nama atau kode berbeda untuk setiap baris.',
  )
}
export function defaults(fields: Field[]): Data {
  return Object.fromEntries(
    fields.map((field) => [
      field.key,
      field.type === 'rows'
        ? Array.from({ length: field.min }, () => defaults(field.fields) as Row)
        : '',
    ]),
  )
}
export function validate(fields: Field[], data: Data) {
  for (const field of fields) {
    if (field.type === 'rows') {
      const list = rows(data, field.key)
      requireThat(
        list.length >= field.min && list.length <= field.max,
        'Periksa jumlah baris ' + field.label + '.',
      )
      list.forEach((row, i) => {
        try {
          validate(field.fields, row)
        } catch (error) {
          throw new Error('Baris ' + (i + 1) + '. ' + (error as Error).message)
        }
      })
      continue
    }
    const value = text(data, field.key)
    requireThat(
      value.length > 0 && value.length <= 180,
      'Isi ' + field.label.toLowerCase() + ' hingga 180 karakter.',
    )
    if (field.type === 'number' || field.type === 'amount') {
      requireThat(
        (field.type === 'number' ? /^\d+$/ : /^\d+(\.\d{1,3})?$/).test(value) &&
          Number(value) >= field.min! &&
          Number(value) <= field.max!,
        field.label +
          ' harus ' +
          (field.type === 'number' ? 'bilangan bulat ' : 'angka hingga 3 desimal ') +
          'antara ' +
          fmt(field.min!) +
          ' dan ' +
          fmt(field.max!) +
          '.',
      )
    }
    if (field.type === 'date') {
      const date = new Date(value + 'T12:00Z')
      requireThat(
        !isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value,
        'Periksa tanggal ' + field.label + '.',
      )
    }
    if (field.type === 'time')
      requireThat(/^([01]\d|2[0-3]):[0-5]\d$/.test(value), 'Periksa waktu ' + field.label + '.')
    if (field.type === 'select')
      requireThat(field.options?.includes(value), 'Pilih ' + field.label.toLowerCase() + '.')
  }
}
export function run(tool: Tool, c: Context) {
  validate(tool.fields, c.input)
  return tool.run(c)
}
export function apply(action: Action, data: Data) {
  validate(action.fields, data)
  return action.prepare?.(data) ?? data
}
export function median(list: number[]) {
  requireThat(list.length, 'Belum ada data.')
  const sorted = [...list].sort((a, b) => a - b)
  return (sorted[Math.floor(sorted.length / 2)] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2
}
export const stop = (label: string, decision: string[]) =>
  step('decision', label, [pick('choice', 'Keputusan', decision), t('why', 'Alasan')])
export function decision(c: Context) {
  const x = logs(c.item, 'decision')[0]
  return x && text(x, 'choice') + ' · ' + text(x, 'why')
}

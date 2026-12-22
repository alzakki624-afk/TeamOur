import type { Project } from '../model'
import type { ProjectPlan } from './planning'

const text = (value: unknown) => typeof value === 'string'
const date = (value: string) =>
  text(value) &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value
const list = (value: unknown) => Array.isArray(value) && value.every(text)
function validFields(plan: ProjectPlan) {
  return (
    !!plan &&
    text(plan.by) &&
    text(plan.reason) &&
    Number.isFinite(plan.at) &&
    date(plan.start) &&
    date(plan.due) &&
    plan.due >= plan.start &&
    Array.isArray(plan.tasks) &&
    plan.tasks.every(
      (t) =>
        t &&
        text(t.id) &&
        text(t.title) &&
        text(t.assignee) &&
        text(t.milestone) &&
        t.id.trim() &&
        t.title.trim() &&
        t.assignee.trim() &&
        Number.isFinite(t.hours) &&
        t.hours > 0 &&
        (t.priority === undefined || ['Rendah', 'Sedang', 'Tinggi', 'Kritis'].includes(t.priority)) &&
        (t.description === undefined || text(t.description)) &&
        (t.reviewer === undefined || (text(t.reviewer) && t.reviewer.trim())) &&
        (t.reviewDue === undefined ||
          (date(t.reviewDue) && t.reviewDue >= t.start && t.reviewDue <= plan.due)) &&
        (t.criteria === undefined ||
          (list(t.criteria) &&
            t.criteria.length <= 12 &&
            (!t.criteria.length || t.required) &&
            t.criteria.every((c) => c.trim() && c.length <= 180) &&
            new Set(t.criteria).size === t.criteria.length)) &&
        t.start >= plan.start &&
        t.due >= t.start &&
        t.due <= plan.due &&
        date(t.start) &&
        date(t.due) &&
        list(t.deps) &&
        typeof t.required === 'boolean' &&
        (t.parentId === undefined || text(t.parentId)),
    )
  )
}

function validPlan(plan: ProjectPlan) {
  if (!validFields(plan)) return false
  const tasks = new Map(plan.tasks.map((t) => [t.id, t]))
  if (tasks.size !== plan.tasks.length) return false
  const before = new Map(plan.tasks.map((t) => [t.id, new Set(t.deps)]))
  for (const task of plan.tasks) {
    if (task.deps.some((id) => !tasks.has(id)) || new Set(task.deps).size !== task.deps.length)
      return false
    if (task.parentId !== undefined) {
      const parent = tasks.get(task.parentId)
      if (!parent || parent.parentId || parent.id === task.id) return false
      before.get(parent.id)!.add(task.id)
    }
  }
  const successors = new Map<string, string[]>()
  const queue: string[] = []
  for (const [id, depends] of before) {
    if (!depends.size) queue.push(id)
    for (const dep of depends) {
      if (!successors.has(dep)) successors.set(dep, [])
      successors.get(dep)!.push(id)
    }
  }
  for (const id of queue) {
    for (const successor of successors.get(id) ?? []) {
      const deps = before.get(successor)!
      deps.delete(id)
      if (!deps.size) queue.push(successor)
    }
  }
  return queue.length === tasks.size
}

export function validHandovers(items: Project['handovers']): boolean {
  if (items === undefined) return true
  const stamp = (t: unknown) => typeof t === 'number' && Number.isSafeInteger(t) && t > 0 && t <= 8.64e15
  const label = (x: unknown) => typeof x === 'string' && !!x.trim()
  return (
    Array.isArray(items) &&
    items.every(
      (entry) =>
        !!entry &&
        label(entry.id) &&
        stamp(entry.sentAt) &&
        label(entry.sentBy) &&
        (entry.receivedAt === undefined
          ? entry.receivedBy === undefined && entry.note === undefined
          : stamp(entry.receivedAt) &&
            entry.receivedAt >= entry.sentAt &&
            label(entry.receivedBy) &&
            (entry.note === undefined ||
              (typeof entry.note === 'string' && entry.note.length <= 300))) &&
        Array.isArray(entry.items) &&
        entry.items.length > 0 &&
        entry.items.every(
          (i) =>
            !!i && label(i.id) && label(i.title) && Number.isSafeInteger(i.version) && i.version > 0,
        ) &&
        new Set(entry.items.map((i) => i.id)).size === entry.items.length,
    ) &&
    new Set(items.map((x) => x.id)).size === items.length
  )
}

export function invalidPlanMessage(p: Project) {
  if (!validHandovers(p.handovers))
    return 'Periksa versi hasil dan riwayat serah terima pada ' + (p.name || 'proyek') + '.'
  const versions = Array.isArray(p.plans) ? p.plans : []
  const all = [...versions, ...(p.review?.template ? [p.review.template] : [])]
  const index = all.findIndex((plan) => !validPlan(plan))
  const plan = all[index]
  const task = Array.isArray(plan?.tasks)
    ? plan.tasks.find(
        (t) =>
          t &&
          (!(t.hours > 0) ||
            t.due < t.start ||
            t.start < plan.start ||
            t.due > plan.due ||
            (Array.isArray(t.deps) && t.deps.some((id) => !plan.tasks.some((t) => t?.id === id)))),
      )
    : undefined
  return (
    'Periksa rencana ' +
    (p.name || 'proyek') +
    (index >= 0 ? ' · versi ' + (index + 1) : '') +
    (task?.title ? ' · ' + task.title : '') +
    '. Jadwal, jam atau hubungan tugas tidak valid.'
  )
}

export function validPlanning(p: Project): boolean {
  if (!validHandovers(p.handovers)) return false
  const captured = p.archivedHealth
  if (p.archivedAt !== undefined && !Number.isFinite(p.archivedAt)) return false
  if (
    captured !== undefined &&
    (!captured ||
      !date(captured.asOf) ||
      !text(captured.healthLabel) ||
      ![captured.plan, captured.health, captured.elapsed].every(
        (n) => Number.isFinite(n) && n >= 0 && n <= 100,
      ) ||
      !Array.isArray(captured.factors) ||
      !captured.factors.every(
        (f) =>
          f &&
          text(f.label) &&
          text(f.reason) &&
          Number.isFinite(f.weight) &&
          (f.value === null || Number.isFinite(f.value)),
      ))
  )
    return false
  if (p.plans !== undefined && (!Array.isArray(p.plans) || !p.plans.every(validPlan))) return false
  const review = p.review
  if (review === undefined) return true
  return (
    !!review &&
    Number.isFinite(review.at) &&
    text(review.by) &&
    text(review.results) &&
    text(review.lessons) &&
    text(review.next) &&
    (review.template === undefined || (validPlan(review.template) && list(review.template.milestones)))
  )
}

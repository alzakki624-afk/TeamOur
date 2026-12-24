import { canManageProject, type Project, type Space, type Task, type User } from '../model'
import { type load, workloadWeeks } from '../insights/engine'
import { isLocked, validateTask } from '../work/workflow'

export type Allocation = { user: User; work: Task[]; usage: ReturnType<typeof load> }

export function fitsSchedule(weeks: ReturnType<typeof workloadWeeks>) {
  return (
    weeks.length > 0 &&
    weeks.every(
      (w) => !w.share || (!w.shortfall && !w.unavailable && !w.after.overload && w.after.capacity > 0),
    )
  )
}

export function validMinimum(value: string) {
  const n = Number(value)
  return value === '' || (n >= 0 && n <= 168 && Number.isInteger(n * 10))
}

export function spareHours(usage: Allocation['usage']) {
  const remaining = usage.rawCapacity - usage.rawHours
  return Math.abs(remaining) <= 1e-6 ? 0 : remaining
}

export function filterCapacity({ user, usage }: Allocation, filter: string, minimum: string) {
  if (user.pending) return !minimum && (!filter || filter === 'pending')
  const spare = spareHours(usage)
  if (minimum && (!validMinimum(minimum) || spare + 1e-6 < Number(minimum))) return false
  switch (filter) {
    case 'pending':
      return false
    case 'free':
      return spare > 0
    case 'over':
      return usage.overload
    case 'away':
      return usage.capacity <= 0
    default:
      return true
  }
}

export function projectRole(user: User, project?: Project) {
  if (user.role === 'Member' && canManageProject(user, project)) return 'Project Manager'
  return user.role === 'Project Manager' && project?.memberOnly?.includes(user.id) ? 'Member' : user.role
}

export function suggestMove(
  db: Space,
  me: User,
  projects: Project[],
  members: Allocation[],
  team: Allocation[],
) {
  const available = team
    .filter((m) => filterCapacity(m, 'free', ''))
    .sort((a, b) => spareHours(b.usage) - spareHours(a.usage))
  if (!available.length) return
  const targets = new Map(projects.filter((p) => canManageProject(me, p)).map((p) => [p.id, p]))
  for (const overloaded of members) {
    if (!overloaded.usage.overload || overloaded.user.pending) continue
    for (const task of overloaded.work) {
      const target = targets.get(task.projectId)
      if (!target || isLocked(task) || task.assignee !== overloaded.user.id) continue
      for (const spare of available) {
        const { user } = spare
        if (!target.members.includes(user.id) || (task.required && task.reviewer === user.id)) continue
        const change = { ...task, assignee: user.id }
        if (validateTask(change, target, db.users, db.tasks)) continue
        const scenario = { ...db, tasks: db.tasks.map((t) => (t.id === task.id ? change : t)) }
        if (fitsSchedule(workloadWeeks(db, scenario, user, target, change)))
          return { overloaded, task, spare }
      }
    }
  }
}

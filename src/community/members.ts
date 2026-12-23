import { roleLabel } from '../labels'
import { closeDepartures } from './requests'
import { effectiveReviewer, type Space, type User } from '../model'

export const validHours = (n: number, daily = false) =>
  Number.isFinite(n) && n >= (daily ? 0 : 0.1) && n <= (daily ? 24 : 168) && Number.isInteger(10 * n)

export function spreadHours(hours: number) {
  const total = Math.round(hours * 10)
  return Array.from(
    { length: 7 },
    (_, i) => (Math.floor(total / 7) + Number((i + 6) % 7 < total % 7)) / 10,
  )
}

export function accountLabel(user: Pick<User, 'email'>) {
  return user.email.toLowerCase().endsWith('@demo.invalid') ? 'Akun lokal' : user.email
}

export function matchesMember(user: User, query: string, projectFunction?: string) {
  const text = [
    user.name,
    accountLabel(user),
    user.role,
    roleLabel(user.role),
    user.division,
    user.bio,
    projectFunction,
    ...(user.skills ?? []),
  ]
    .join(' ')
    .toLocaleLowerCase('id')
  return query
    .trim()
    .toLocaleLowerCase('id')
    .split(/\s+/)
    .every((term) => text.includes(term))
}

export function leaveDays(days: string[], day: string) {
  return Array.from(new Set([...days, ...(day ? [day] : [])])).sort()
}

type Schedule = Pick<User, 'unavailable' | 'hoursByDate'>

export function setException(record: Schedule, date: string, hours?: number) {
  const hoursByDate = { ...record.hoursByDate }
  let unavailable = record.unavailable ?? []
  if (date) {
    unavailable = unavailable.filter((d) => d !== date)
    delete hoursByDate[date]
    if (hours === 0) unavailable = leaveDays(unavailable, date)
    else if (hours !== undefined) hoursByDate[date] = hours
  }
  return { unavailable, hoursByDate }
}

function exceptions(record: Schedule): Record<string, number> {
  const hours = { ...record.hoursByDate }
  for (const day of record.unavailable ?? []) hours[day] = 0
  return hours
}

export function responsibilities(db: Space, id: string) {
  const projects = db.projects.filter(
    (p) => p.manager === id && !['Selesai', 'Diarsipkan'].includes(p.status),
  )
  const tasks = db.tasks.filter(
    (t) =>
      t.status !== 'Terverifikasi' &&
      (t.assignee === id || t.reviewer === id || effectiveReviewer(t) === id),
  )
  const risks = Object.values(db.risks).filter(
    (r) => r.reviewOwnerId === id && r.scheduledFor && !r.cleared,
  )
  return {
    projects,
    tasks,
    risks,
    lockRole:
      risks.length > 0 ||
      projects.length > 0 ||
      tasks.some((t) => t.reviewer === id || effectiveReviewer(t) === id),
  }
}

export function mergeMember(
  base: User,
  values: Pick<
    User,
    'capacity' | 'role' | 'unavailable' | 'hoursByDate' | 'dailyHours' | 'division' | 'skills'
  > & {
    name?: string
  },
  current: User,
) {
  const result = { ...current }
  const roleChanged = base.role !== values.role
  const capacityChanged =
    base.capacity !== values.capacity || String(base.dailyHours) !== String(values.dailyHours)
  const conflicts: string[] = []
  if (roleChanged && current.role !== base.role && current.role !== values.role) conflicts.push('peran')
  const hoursKey = (u: Pick<User, 'dailyHours' | 'capacity'>) =>
    JSON.stringify([u.capacity, u.dailyHours])
  if (capacityChanged && hoursKey(current) !== hoursKey(base) && hoursKey(current) !== hoursKey(values))
    conflicts.push('kapasitas')
  if (roleChanged) result.role = values.role
  if (capacityChanged) {
    result.capacity = values.capacity
    result.dailyHours = values.dailyHours
  }
  for (const [key, label] of [
    ['name', 'nama'],
    ['division', 'divisi'],
    ['skills', 'keterampilan'],
  ] as const) {
    if (!(key in values) || JSON.stringify(base[key]) === JSON.stringify(values[key])) continue
    if (
      JSON.stringify(base[key]) !== JSON.stringify(current[key]) &&
      JSON.stringify(current[key]) !== JSON.stringify(values[key])
    )
      conflicts.push(label)
    Object.assign(result, { [key]: values[key] })
  }

  const before = exceptions(base)
  const edited = exceptions(values)
  const days = exceptions(current)
  for (const day of new Set([...Object.keys(before), ...Object.keys(edited)])) {
    if (edited[day] === before[day]) continue
    if (days[day] !== before[day] && days[day] !== edited[day]) {
      conflicts.push('jadwal ' + day)
      continue
    }
    Object.assign(result, setException(result, day, edited[day]))
  }
  return { result, conflicts }
}

export function removeMember(space: Space, id: string) {
  const member = space.users.find((u) => u.id === id)
  if (!member || member.role === 'Owner')
    throw Error('Pemilik tidak dapat dilepas. Alihkan kepemilikan lebih dulu.')
  const { projects, tasks, risks } = responsibilities(space, id)
  if (risks.length) throw Error('Alihkan janji tinjauan risiko sebelum melepas anggota.')
  if (projects.length || tasks.length) throw Error('Alihkan pekerjaan aktif terlebih dahulu.')
  closeDepartures(space, id, Date.now())
  space.users = space.users.filter((u) => u.id !== id)
  space.formerUsers = [...(space.formerUsers ?? []).filter((u) => u.id !== id), member]
  for (const project of space.projects) {
    project.members = project.members.filter((memberId) => memberId !== id)
    if (project.memberOnly) project.memberOnly = project.memberOnly.filter((memberId) => memberId !== id)
    if (project.memberRoles) delete project.memberRoles[id]
    if (project.manager === id) {
      const owner = space.users.find((u) => u.role === 'Owner')
      if (owner) {
        project.closedManager ??= id
        project.manager = owner.id
        if (!project.members.includes(owner.id)) project.members.push(owner.id)
      }
    }
  }
}

export function reassignClosedProjects(space: Space, id: string) {
  const owner = space.users.find((u) => u.role === 'Owner')!
  for (const project of space.projects) {
    if (!['Selesai', 'Diarsipkan'].includes(project.status) || project.manager !== id) continue
    project.closedManager ??= id
    project.manager = owner.id
    if (!project.members.includes(owner.id)) project.members.push(owner.id)
  }
}

export function transferOwner(space: Space, owner: string, next: string) {
  const current = space.users.find((u) => u.id === owner && u.role === 'Owner')
  const chosen = space.users.find((u) => u.id === next && u.role !== 'Owner')
  if (!current || !chosen) throw Error('Peran anggota sudah berubah. Periksa pemilik saat ini.')
  if (chosen.pending) throw Error('Tunggu aktivasi akun sebelum mengalihkan kepemilikan.')
  chosen.role = 'Owner'
  current.role = 'Project Manager'
}

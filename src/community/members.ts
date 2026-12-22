import type { Space, User } from '../model'

export function responsibilities(db: Space, id: string) {
  const projects = db.projects.filter(
    (p) => p.manager === id && !['Selesai', 'Diarsipkan'].includes(p.status),
  )
  const tasks = db.tasks.filter(
    (t) => t.status !== 'Terverifikasi' && (t.assignee === id || t.reviewer === id),
  )
  return { projects, tasks, lockRole: projects.length > 0 || tasks.some((t) => t.reviewer === id) }
}

export function mergeMember(
  base: User,
  values: Pick<User, 'capacity' | 'role' | 'unavailable'>,
  current: User,
) {
  const result = { ...current }
  const roleChanged = base.role !== values.role
  const capacityChanged = base.capacity !== values.capacity
  const conflicts: string[] = []
  if (roleChanged && current.role !== base.role && current.role !== values.role) conflicts.push('peran')
  if (capacityChanged && current.capacity !== base.capacity && current.capacity !== values.capacity)
    conflicts.push('kapasitas')
  if (roleChanged) result.role = values.role
  if (capacityChanged) result.capacity = values.capacity

  // Merge leave changes day by day so independent edits in other tabs survive.
  const before = new Set(base.unavailable)
  const edited = new Set(values.unavailable)
  const days = new Set(current.unavailable)
  for (const day of before) if (!edited.has(day)) days.delete(day)
  for (const day of edited) if (!before.has(day)) days.add(day)
  if (days.size || current.unavailable) result.unavailable = [...days].sort()
  return { result, conflicts }
}

export function removeMember(space: Space, id: string) {
  const member = space.users.find((u) => u.id === id)
  if (!member || member.role === 'Owner')
    throw Error('Pemilik tidak dapat dilepas. Alihkan kepemilikan lebih dulu.')
  const { projects, tasks } = responsibilities(space, id)
  if (projects.length || tasks.length) throw Error('Alihkan pekerjaan aktif terlebih dahulu.')
  space.users = space.users.filter((u) => u.id !== id)
  space.formerUsers = [...(space.formerUsers ?? []).filter((u) => u.id !== id), member]
  for (const project of space.projects) {
    project.members = project.members.filter((memberId) => memberId !== id)
    if (project.manager === id) {
      const owner = space.users.find((u) => u.role === 'Owner')
      if (owner) {
        project.manager = owner.id
        if (!project.members.includes(owner.id)) project.members.push(owner.id)
      }
    }
  }
}

export function transferOwner(space: Space, owner: string, next: string) {
  const current = space.users.find((u) => u.id === owner && u.role === 'Owner')
  const chosen = space.users.find((u) => u.id === next && u.role !== 'Owner')
  if (!current || !chosen) throw Error('Peran anggota sudah berubah. Periksa pemilik saat ini.')
  chosen.role = 'Owner'
  current.role = 'Project Manager'
}

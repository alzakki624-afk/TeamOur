import type { User } from './model'

export function roleLabel(role: string) {
  return role === 'Owner'
    ? 'Pemilik'
    : role === 'Project Manager'
      ? 'Pengelola proyek'
      : role === 'Member'
        ? 'Anggota'
        : role
}

export function displayName(person: User, people: User[]) {
  const duplicates = people.some(
    (u) => u.id !== person.id && u.name.trim().toLowerCase() === person.name.trim().toLowerCase(),
  )
  return duplicates ? person.name + ' (' + person.email + ')' : person.name
}

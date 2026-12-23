import type { User } from '../model'

type Identity = Pick<User, 'name' | 'skills' | 'photo' | 'bio'>
export const photoSize = 144
const jpeg = 'data:image/jpeg;base64,'

// Only small, square JPEG thumbnails can enter a workspace, including through a backup.
export function validPhoto(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > jpeg.length + 32768 || !value.startsWith(jpeg))
    return false
  const encoded = value.slice(jpeg.length)
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4 !== 0) return false
  const data = atob(encoded)
  const word = (i: number) => data.charCodeAt(i) * 256 + data.charCodeAt(i + 1)
  if (word(0) !== 0xffd8 || word(data.length - 2) !== 0xffd9) return false
  let square = false
  for (let i = 2; i + 4 < data.length;) {
    const marker = word(i)
    const length = word(i + 2)
    if (marker < 0xff00 || length < 2 || i + 2 + length >= data.length - 2) return false
    if (marker === 0xffda) return square
    if (marker === 0xffc0 || marker === 0xffc2) {
      if (square || length < 11 || word(i + 5) !== photoSize || word(i + 7) !== photoSize) return false
      square = true
    }
    i += 2 + length
  }
  return false
}
const printable = (value: string) =>
  value === value.trim() &&
  /[\p{L}\p{N}]/u.test(value) &&
  !/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/u.test(value)

export function validBio(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 160 && printable(value.replace(/\n/g, ' '))
}

export function profileIssue(before: Identity, next: Identity) {
  if (next.photo !== undefined && next.photo !== before.photo && !validPhoto(next.photo))
    return { field: 'photo', message: 'Foto tidak valid. Pilih gambar lain.' }
  if (next.name !== before.name && (!printable(next.name) || next.name.length > 60))
    return { field: 'name', message: 'Masukkan nama yang terbaca, maksimal 60 karakter.' }
  if (next.bio !== undefined && !validBio(next.bio))
    return { field: 'bio', message: 'Tuliskan deskripsi yang terbaca, maksimal 160 karakter.' }
  const items = next.skills ?? []
  if (
    JSON.stringify(items) !== JSON.stringify(before.skills ?? []) &&
    (items.length > 12 ||
      items.some((item) => item.length > 40 || !printable(item) || item.includes(',')))
  )
    return {
      field: 'skills',
      message: 'Isi hingga 12 keterampilan, masing-masing maksimal 40 karakter.',
    }
}

// Only the signed-in user's personal fields are exempt from roster permission checks.
export function rosterFields(users: User[], id: string) {
  return users.map((user) => {
    if (user.id !== id) return user
    const { name, skills, photo, bio, notifications, ...rest } = user
    return rest
  })
}

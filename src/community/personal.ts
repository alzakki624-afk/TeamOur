import type { Space, User } from '../model'
type Prefs = NonNullable<User['notifications']>
export function validQuietHours(prefs?: Prefs) {
  const a = prefs?.quietStart,
    b = prefs?.quietEnd
  return (
    (a === undefined && b === undefined) ||
    (a !== undefined &&
      b !== undefined &&
      a !== b &&
      [a, b].every((h) => Number.isInteger(h) && h >= 0 && h < 24))
  )
}
const prefKeys = ['muted', 'digest', 'quietStart', 'quietEnd'] as const
export function personalUpdate(before: Space, after: Space, id: string) {
  if (
    before.events.length !== after.events.length ||
    before.events.some((e, i) => e.id !== after.events[i].id)
  )
    return
  const prev = before.users.find((u) => u.id === id)?.notifications ?? {}
  const next = after.users.find((u) => u.id === id)?.notifications ?? {}
  const changes = after.events.flatMap((e, i) => {
    const old = before.events[i]
    const read = e.readBy.includes(id),
      until = e.snoozed?.[id]
    const readChanged = read !== old.readBy.includes(id)
    const timeChanged = until !== old.snoozed?.[id]
    return readChanged || timeChanged
      ? [
          {
            id: e.id,
            read: readChanged ? read : undefined,
            until: timeChanged ? (until ?? 0) : undefined,
          },
        ]
      : []
  })
  const delta = (a: string[] = [], b: string[] = []) => a.filter((x) => !b.includes(x))
  const add = delta(next.readDue, prev.readDue),
    remove = delta(prev.readDue, next.readDue)
  const due = Array.from(
    new Set([...Object.keys(prev.snoozedDue ?? {}), ...Object.keys(next.snoozedDue ?? {})]),
  )
    .filter((k) => prev.snoozedDue?.[k] !== next.snoozedDue?.[k])
    .map((k) => ({ key: k, until: next.snoozedDue?.[k] ?? 0 }))
  const timeChanged = prev.quietStart !== next.quietStart || prev.quietEnd !== next.quietEnd
  const prefs = prefKeys
    .filter((k) =>
      k === 'quietStart' || k === 'quietEnd'
        ? timeChanged
        : JSON.stringify(prev[k]) !== JSON.stringify(next[k]),
    )
    .map((k) => ({ key: k, before: prev[k], value: next[k] }))
  if (changes.length || prefs.length || due.length || add.length || remove.length)
    return { changes, prefs, due, add, remove }
}
export function applyPersonal(
  space: Space,
  me: User,
  update: NonNullable<ReturnType<typeof personalUpdate>>,
) {
  const prefs: Prefs = { ...me.notifications }
  const keys = update.prefs.map((p) => p.key)
  if (keys.includes('quietStart') !== keys.includes('quietEnd'))
    throw Error('Ubah kedua batas jam tenang bersamaan.')
  for (const { key, before, value } of update.prefs) {
    if (!prefKeys.includes(key)) throw Error('Pengaturan tidak dikenali.')
    if (
      JSON.stringify(prefs[key]) !== JSON.stringify(before) &&
      JSON.stringify(prefs[key]) !== JSON.stringify(value)
    )
      throw Error('Pengaturan ini telah diubah di perangkat lain. Periksa pilihan terbaru.')
    Object.assign(prefs, { [key]: value })
  }
  if (!validQuietHours(prefs)) throw Error('Periksa jam mulai dan akhir jam tenang.')
  me.notifications = prefs
  const byId = new Map(space.events.map((e) => [e.id, e]))
  for (const { id, read, until } of update.changes) {
    const event = byId.get(id)
    if (!event) continue
    if (typeof read === 'boolean') {
      event.readBy = event.readBy.filter((i) => i !== me.id)
      if (read) event.readBy.push(me.id)
    }
    if (until !== undefined) {
      event.snoozed ??= {}
      if (until) event.snoozed[me.id] = until
      else delete event.snoozed[me.id]
    }
  }
  if (update.remove.length || update.add.length)
    prefs.readDue = Array.from(
      new Set([...(prefs.readDue ?? []).filter((k) => !update.remove.includes(k)), ...update.add]),
    )
  for (const { key, until } of update.due) {
    if (!key.startsWith('due:')) throw Error('Pengingat tidak valid.')
    prefs.snoozedDue ??= {}
    if (until) prefs.snoozedDue[key] = until
    else delete prefs.snoozedDue[key]
  }
}

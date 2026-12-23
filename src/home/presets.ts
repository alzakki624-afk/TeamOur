import { useEffect, useState } from 'react'
import { read, remember } from '../store'

export type Preset = {
  label: string
  q: string
  project: string
  member: string
  state: string
  archives: boolean
}
type Update = { before?: Preset; after?: Preset; position: number }
const nameOf = (name: string) =>
  name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('id')
const find = (list: Preset[], label: string) => list.findIndex((p) => nameOf(p.label) === nameOf(label))
function load(key: string): Preset[] {
  const raw = read(key)
  if (!raw) return []
  const arr = JSON.parse(raw)
  if (
    !Array.isArray(arr) ||
    arr.some(
      (p) => !['label', 'q', 'project', 'member', 'state'].every((k) => typeof p?.[k] === 'string'),
    )
  )
    throw Error('Format tidak dikenal')
  return arr
}
export function applyPreset(list: Preset[], { before, after, position }: Update) {
  const index = find(list, (before ?? after)!.label)
  if (JSON.stringify(list[index]) !== JSON.stringify(before)) return null
  const next = list.slice()
  if (index !== -1) next.splice(index, 1)
  if (after) next.splice(index === -1 ? Math.min(position, next.length) : index, 0, after)
  return next
}
export function usePresets(key: string) {
  const [presets, set] = useState<Preset[]>([])
  const [undo, saveUndo] = useState<Update>()
  const [message, announce] = useState('')
  const [dirty, mark] = useState(false)
  const [busy, setBusy] = useState(false)
  const fail = () => announce('Pilihan belum tersimpan. Periksa penyimpanan perangkat.')
  useEffect(() => {
    function sync(event?: StorageEvent) {
      if (event?.key && event.key !== key) return
      try {
        set(load(key))
        if (event) {
          mark(true)
          announce('Tampilan di tab lain berubah. Periksa nama sebelum menyimpan.')
        }
      } catch {
        fail()
      }
    }
    sync()
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key])
  async function commit(change: Update, back = false) {
    if (busy) return false
    const write = () => {
      const raw = read(key)
      const latest = load(key)
      const next = applyPreset(latest, change)
      if (!next || raw !== read(key)) {
        set(load(key))
        mark(true)
        announce('Tampilan berubah di tab lain. Periksa kembali sebelum menyimpan.')
        return false
      }
      if (!remember(key, JSON.stringify(next))) {
        fail()
        return false
      }
      const { before, after } = change
      set(next)
      mark(false)
      saveUndo(back ? undefined : { after: before, before: after, position: change.position })
      announce(
        back
          ? 'Perubahan dibatalkan.'
          : !after
            ? 'Tampilan ' + before?.label + ' dihapus.'
            : before
              ? 'Tampilan diperbarui.'
              : 'Tampilan disimpan.',
      )
      return true
    }
    try {
      setBusy(true)
      return await (navigator.locks?.request(key, write) ?? write())
    } catch {
      fail()
      return false
    } finally {
      setBusy(false)
    }
  }
  const existing = (label: string) => presets[find(presets, label)]
  return {
    presets,
    existing,
    undo,
    message,
    announce,
    busy,
    remove: (before: Preset) => commit({ before, position: presets.indexOf(before) }),
    async savePreset(after: Preset) {
      const before = existing(after.label)
      if (dirty && before) {
        mark(false)
        announce('Nama juga diubah di tab lain. Tekan Perbarui lagi untuk mengganti versi terbaru.')
        return false
      }
      return commit({ before, after, position: before ? presets.indexOf(before) : presets.length })
    },
    revert: () => undo && commit(undo, true),
  }
}

import { useRef, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { useApp } from '../app'
import { read, remember } from '../store'

type Snapshot<T> = { base: T; value: T; updated: number }

const unsaved = new Map<string, string>()
function warn(e: BeforeUnloadEvent) {
  e.preventDefault()
  e.returnValue = true
}
function keep(key: string, data?: string) {
  if (data) unsaved.set(key, data)
  else unsaved.delete(key)
  if (unsaved.size) window.addEventListener('beforeunload', warn)
  else window.removeEventListener('beforeunload', warn)
}
export function sameValue(a: unknown, b: unknown) {
  return typeof a === 'string' && typeof b === 'string'
    ? a.trim() === b.trim()
    : JSON.stringify(a) === JSON.stringify(b)
}

export function rebaseDraft<T extends object>(base: T, value: T, latest: T) {
  const result = { ...latest }
  for (const key of Object.keys(latest) as (keyof T)[]) {
    if (sameValue(value[key], base[key])) continue
    if (sameValue(base[key], latest[key])) result[key] = value[key]
  }
  return result
}

export function useDraft<T extends object>(key: string, initial: T) {
  const { db, me } = useApp()
  const storageKey = ['teamour.draft', db.id, me.id, key].join('.')
  const [state, setState] = useState<Snapshot<T>>(() => {
    try {
      const saved = JSON.parse(unsaved.get(storageKey) ?? read(storageKey, true))
      if (saved?.updated && saved.value && saved.base)
        return {
          ...saved,
          value: { ...initial, ...saved.value },
          base: { ...initial, ...saved.base },
        }
    } catch {
      /* A new draft is safe if the previous version could not be read. */
    }
    return { value: initial, base: initial, updated: 0 }
  })
  const [stored, setStored] = useState(!unsaved.has(storageKey))
  const last = useRef(state)
  const [restored, setRestored] = useState(!!state.updated)
  const clear = () => {
    remember(storageKey, '', true)
    keep(storageKey)
    last.current = { value: initial, base: initial, updated: 0 }
    setState(last.current)
    setRestored(false)
  }
  const save = (base: T, value: T) => {
    const dirty = (Object.keys(base) as (keyof T)[]).some((key) => !sameValue(value[key], base[key]))
    const snapshot = { base, value, updated: dirty ? Date.now() : 0 }
    setRestored(false)
    setState(snapshot)
    last.current = snapshot
    const raw = dirty ? JSON.stringify(snapshot) : ''
    const ok = remember(storageKey, raw, true)
    keep(storageKey, !ok && dirty ? raw : undefined)
    setStored(ok)
  }
  const resolve = (baseline: Partial<T>, patch: Partial<T>) =>
    save({ ...state.base, ...baseline }, { ...state.value, ...patch })
  const change = (patch: Partial<T>) => save(state.base, { ...state.value, ...patch })
  const rebase = (overrides: Partial<T> = {}) =>
    save(initial, { ...rebaseDraft(state.base, state.value, initial), ...overrides })
  const note = state.updated ? (
    <div className="cm-draft">
      <span className="small muted" role="status">
        {stored
          ? (restored ? 'Draf dipulihkan' : 'Tersimpan di tab ini') +
            ' · ' +
            new Date(state.updated).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
          : 'Draf hanya ada di memori. Jangan muat ulang tab.'}
      </span>
      {!stored && (
        <>
          <button type="button" className="btn" onClick={() => save(state.base, state.value)}>
            Coba lagi
          </button>
          <a
            className="btn"
            download="draf-tim.json"
            href={
              'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(state.value))
            }
          >
            Unduh isian
          </a>
        </>
      )}
      <button type="button" className="btn ghost" onClick={clear}>
        <RotateCcw size={16} />
        Buang draf
      </button>
    </div>
  ) : null
  const finish = (close: () => void) => {
    if (last.current !== state && state.updated) return
    const other = unsaved.get(storageKey) ?? read(storageKey, true)
    try {
      if (other && state.updated && JSON.parse(other)?.updated !== state.updated) return
    } catch {
      return
    }
    clear()
    close()
  }
  return {
    value: state.value,
    base: state.base,
    note,
    clear,
    change,
    resolve,
    rebase,
    finish,
    dirty: !!state.updated,
  }
}

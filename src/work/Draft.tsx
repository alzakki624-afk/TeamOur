import { useState } from 'react'
import { CloudCheck, RotateCcw } from 'lucide-react'
import { useApp } from '../app'

type Draft<T> = { base: T; value: T; savedAt: number }
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function reconcile<T extends object>(original: T, mine: T, latest: T) {
  const combined = { ...latest }
  const conflicts: (keyof T)[] = []
  for (const key of Object.keys(mine) as (keyof T)[]) {
    if (equal(original[key], mine[key])) continue
    if (!equal(original[key], latest[key]) && !equal(mine[key], latest[key])) conflicts.push(key)
    combined[key] = mine[key]
  }
  return { combined, conflicts }
}

function restore<T>(key: string): Draft<T> | null {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (data?.value && data.base && data.savedAt && typeof data.value === 'object') return data
  } catch {
    /* Keep the form usable when storage is disabled. */
  }
  return null
}

export function useDraft<T extends object>(purpose: string, initial: () => T, latest?: T) {
  const { db, me } = useApp()
  const key = ['teamour', 'draft', db.id, me.id, purpose].join('.')
  const [empty] = useState(initial)
  const [saved, setSaved] = useState(() => restore<T>(key))
  const [failed, setFailed] = useState(false)
  const current = latest ?? saved?.base ?? empty
  const base = saved?.base ?? current
  const { combined, conflicts } = reconcile(base, saved?.value ?? current, current)
  const clear = () => {
    try {
      sessionStorage.removeItem(key)
    } catch {}
    setSaved(null)
    setFailed(false)
  }
  const write = (value: T, baseline = base) => {
    if (equal(value, current)) return clear()
    const item = { value, base: baseline, savedAt: Date.now() }
    setSaved(item)
    try {
      sessionStorage.setItem(key, JSON.stringify(item))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }
  const patch = (fields: Partial<T>) => write({ ...(saved?.value ?? current), ...fields })
  const resolve = (keep: boolean) => {
    const next = { ...combined }
    if (!keep) for (const k of conflicts) next[k] = current[k]
    write(next, current)
  }
  const banner = saved && (
    <div className="wk-draft">
      {conflicts.length ? (
        <div role="alert">
          <strong>Isian yang sama diubah di tab lain</strong>
          <p>Periksa isian yang berbeda sebelum menyimpan.</p>
          {conflicts.map((k) => (
            <p key={String(k)}>
              Isian Anda <b>{String(combined[k] ?? '-')}</b> · Tersimpan{' '}
              <b>{String(current[k] ?? '-')}</b>
            </p>
          ))}
          <div className="wk-wrap">
            <button className="btn" type="button" onClick={() => resolve(false)}>
              Gunakan yang tersimpan
            </button>
            <button className="btn" type="button" onClick={() => resolve(true)}>
              Pakai isian saya
            </button>
          </div>
        </div>
      ) : (
        <div className="wk-between">
          <span className="row small">
            <CloudCheck size={18} />
            {failed
              ? 'Draf tidak tersimpan. Jangan tutup panel.'
              : 'Draf di tab ini · ' +
                new Date(saved.savedAt).toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
          </span>
          <button className="btn ghost" type="button" onClick={clear}>
            <RotateCcw size={16} />
            Buang draf
          </button>
        </div>
      )}
    </div>
  )
  return { draft: combined, patch, clear, banner, dirty: !!saved, conflicted: conflicts.length > 0 }
}

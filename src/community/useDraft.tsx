import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { useApp } from '../app'
import { read, remember } from '../store'

type Snapshot<T> = { base: T; value: T; updated: number }

export function useDraft<T extends object>(key: string, initial: T) {
  const { db, me } = useApp()
  const storageKey = ['teamour.draft', db.id, me.id, key].join('.')
  const [state, setState] = useState<Snapshot<T>>(() => {
    try {
      const saved = JSON.parse(read(storageKey, true))
      if (saved?.updated && saved.value && saved.base) return saved
    } catch {
      /* A new draft is safe if the previous version could not be read. */
    }
    return { value: initial, base: initial, updated: 0 }
  })
  const [stored, setStored] = useState(true)
  const [restored, setRestored] = useState(!!state.updated)
  const clear = () => {
    remember(storageKey, '', true)
    setState({ value: initial, base: initial, updated: 0 })
    setRestored(false)
  }
  const change = (patch: Partial<T>) => {
    const snapshot = { ...state, value: { ...state.value, ...patch }, updated: Date.now() }
    setRestored(false)
    setState(snapshot)
    setStored(remember(storageKey, JSON.stringify(snapshot), true))
  }
  const note = state.updated ? (
    <div className="cm-draft">
      <span className="small muted" role="status">
        {stored
          ? (restored ? 'Draf dipulihkan' : 'Tersimpan di tab ini') +
            ' · ' +
            new Date(state.updated).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
          : 'Gagal menyimpan draf di tab ini.'}
      </span>
      <button type="button" className="btn ghost" onClick={clear}>
        <RotateCcw size={16} />
        Buang draf
      </button>
    </div>
  ) : null
  return { value: state.value, base: state.base, note, clear, change, dirty: !!state.updated }
}

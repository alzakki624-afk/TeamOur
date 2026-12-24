import { useEffect, useState } from 'react'
import { read, remember } from '../store'
import { parseSound, playSound, soundKey, stopSound, tones, type Sound } from './sound'

export function useSoundSettings(space: string, user: string) {
  const key = soundKey(space, user)
  const [saved, setSaved] = useState(() => parseSound(read(key)))
  const [draft, setDraft] = useState(saved)
  const changed = saved.tone !== draft.tone || saved.volume !== draft.volume

  function begin() {
    const current = parseSound(read(key))
    setSaved(current)
    setDraft(current)
  }
  function save() {
    if (!changed) return true
    if (!remember(key, JSON.stringify(draft))) return false
    setSaved(draft)
    return true
  }
  return {
    begin,
    changed,
    save,
    summary:
      saved.tone === 'off' || !saved.volume ? tones.off : tones[saved.tone] + ' ' + saved.volume + '%',
    controls: <SoundControls value={draft} onChange={setDraft} />,
  }
}

function SoundControls({ value, onChange }: { value: Sound; onChange: (next: Sound) => void }) {
  const [error, setError] = useState(false)
  useEffect(() => () => stopSound(), [])
  function update(next: Sound) {
    stopSound()
    setError(false)
    onChange(next)
  }
  return (
    <section className="cm-inset stack" aria-label="Suara notifikasi">
      <label className="field">
        Suara notifikasi
        <select
          value={value.tone}
          onChange={(event) => update({ ...value, tone: event.target.value as Sound['tone'] })}
        >
          {Object.entries(tones).map(([tone, label]) => (
            <option key={tone} value={tone}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <p className="small muted">
        Hanya untuk Anda di peramban ini. Suara terdengar setelah Anda berinteraksi di tab aktif. Jam
        tenang dan jenis informasi yang dibisukan tetap berlaku.
      </p>
      {value.tone !== 'off' && (
        <>
          <label className="field">
            <span>Volume · {value.volume}%</span>
            <input
              type="range"
              aria-label="Volume notifikasi"
              aria-valuetext={value.volume + '%'}
              min={0}
              max={100}
              step={5}
              value={value.volume}
              onChange={(event) => update({ ...value, volume: event.target.valueAsNumber })}
            />
          </label>
          <button
            type="button"
            className="btn"
            disabled={!value.volume}
            onClick={async () => setError(!(await playSound(value)))}
          >
            Coba suara
          </button>
          {error && (
            <p role="status" className="small error">
              Suara belum dapat diputar. Periksa izin suara dan koneksi peramban.
            </p>
          )}
        </>
      )}
    </section>
  )
}

import { Monitor, Moon, Sun } from 'lucide-react'
import { useDisplay } from '../app'
import type { Mode } from '../model'
import '../styles/welcome.css'

export const spaceNameLimit = 60
export const capacityLimits = { min: 0.1, max: 168, step: 0.1 }

export function AppearanceButton({
  mode,
  compact,
  onOpen,
}: {
  mode: Mode
  compact?: boolean
  onOpen: () => void
}) {
  const label = mode === 'system' ? 'Otomatis' : mode === 'tinted' ? 'Tinted' : 'Clear'
  const Icon = mode === 'system' ? Monitor : mode === 'tinted' ? Moon : Sun
  return (
    <button
      className={compact ? 'icon-btn' : 'btn theme-button'}
      type="button"
      aria-haspopup="dialog"
      aria-label={compact ? 'Ubah tema, saat ini ' + label : label + ', Ubah tema dan tampilan'}
      onClick={onOpen}
    >
      <Icon size={18} />
      {!compact && label}
    </button>
  )
}
export function ThemeButton({ compact = false }: { compact?: boolean }) {
  const { open, mode } = useDisplay()
  return <AppearanceButton mode={mode} compact={compact} onOpen={() => open('theme')} />
}
export function Splash() {
  return (
    <main className="splash">
      <div>
        <img src="./mark.svg" width="84" height="84" alt="" className="emblem" />
        <h1>TeamOur</h1>
        <p>Satu ruang untuk kerja tim.</p>
        <span role="status" aria-label="Menyiapkan ruang kerja" className="loading-track" />
      </div>
    </main>
  )
}

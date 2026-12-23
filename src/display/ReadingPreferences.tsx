import { WorkspaceTerms, menuIcons } from './WorkspaceTerms'
import { useContext, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import {
  Blend,
  CaseSensitive,
  CircleDashed,
  Cloud,
  Contrast,
  Droplets,
  Eclipse,
  Eye,
  Keyboard,
  GripVertical,
  List,
  Monitor,
  Moon,
  MoveVertical,
  PanelBottom,
  PanelLeft,
  PanelRight,
  RotateCcw,
  Smartphone,
  Sun,
  SunMedium,
  Type,
  Waves,
  ZapOff,
  type LucideIcon,
} from 'lucide-react'
import { fontNames, glassControls, menuLabels, type GlassControl } from '../appearance'
import { AppContext } from '../app'
import {
  isTemporary,
  parseAdaptive,
  previewGlass,
  updateAdaptive,
  useAdaptive,
  useAppearanceSync,
  useMenuLabels,
  setAppearanceSync,
  type Adaptive,
} from './adaptive'
import { shared } from '../shared'
import '../styles/adaptive.css'

const sizes = {
  regular: 'Standar (80%)',
  small: 'Nyaman (90%)',
  medium: 'Sedang (100%)',
  large: 'Besar (112,5%)',
}
const rails = { auto: 'Otomatis', expanded: 'Ikon dan label', icons: 'Ikon saja' }
const tones = [
  { value: 'auto', label: 'Ikuti tema', icon: Eclipse },
  { value: 'light', label: 'Terang', icon: Sun },
  { value: 'dark', label: 'Gelap', icon: Moon },
] as const
const positions = [
  { value: 'bottom', label: 'Bawah', icon: PanelBottom },
  { value: 'left', label: 'Kiri', icon: PanelLeft },
  { value: 'right', label: 'Kanan', icon: PanelRight },
] as const
const sidebarOptions = [
  { value: 'auto', label: 'Otomatis', icon: Monitor },
  { value: 'left', label: 'Kiri', icon: PanelLeft },
  { value: 'right', label: 'Kanan', icon: PanelRight },
] as const
const railOptions = [
  { value: 'auto', label: rails.auto, icon: Monitor },
  { value: 'expanded', label: rails.expanded, icon: List },
  { value: 'icons', label: rails.icons, icon: GripVertical },
] as const

// Match the dock and automatic icon rail in shell.css, including short landscape screens.
const dock = matchMedia('(max-width: 767px), (max-width: 1023px) and (max-height: 510px)')
const narrow = matchMedia('(max-width: 1149px)')
const readLayout = () => (dock.matches ? 'mobile' : narrow.matches ? 'narrow' : 'wide')
function subscribeLayout(refresh: () => void) {
  dock.addEventListener('change', refresh)
  narrow.addEventListener('change', refresh)
  return () => {
    dock.removeEventListener('change', refresh)
    narrow.removeEventListener('change', refresh)
  }
}

function VisualChoices<K extends 'mobileMenu' | 'glassTone' | 'sidebar' | 'rail'>({
  field,
  title,
  choices,
}: {
  field: K
  title: string
  choices: readonly { value: Adaptive[K]; label: string; icon: LucideIcon }[]
}) {
  const name = useId()
  const current = useAdaptive()
  return (
    <fieldset className="visual-choices">
      <legend>{title}</legend>
      <div>
        {choices.map(({ value, label, icon: Icon }) => (
          <label key={value}>
            <input
              type="radio"
              name={name}
              value={value}
              checked={current[field] === value}
              onChange={() => updateAdaptive({ [field]: value })}
            />
            <Icon size={21} aria-hidden />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function GlassSlider({
  field,
  title,
  icon: Icon,
}: {
  field: GlassControl
  title: string
  icon: LucideIcon
}) {
  const { min, max, unit } = glassControls[field]
  const saved = useAdaptive()[field]
  const dragging = useRef(false)
  const [draft, setDraft] = useState<number>()
  const value = draft ?? saved

  // Preview every frame on the device and sync just the final value to the account.
  function commit(next: number) {
    dragging.current = false
    setDraft(undefined)
    if (next !== saved) updateAdaptive({ [field]: next })
  }
  return (
    <label className="glass-slider">
      <span>
        <Icon size={17} aria-hidden />
        {title}
      </span>
      <span aria-hidden>
        {value}
        {unit}
      </span>
      <input
        type="range"
        aria-label={title}
        aria-valuetext={value + unit}
        min={min}
        max={max}
        value={value}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          dragging.current = true
        }}
        onChange={(event) => {
          const next = event.currentTarget.valueAsNumber
          if (!dragging.current) return commit(next)
          setDraft(next)
          previewGlass(field, next)
        }}
        onLostPointerCapture={(event) => commit(event.currentTarget.valueAsNumber)}
        onBlur={(event) => {
          if (dragging.current) commit(event.currentTarget.valueAsNumber)
        }}
      />
    </label>
  )
}

function FrameSampler({ solid }: { solid: boolean }) {
  const [active, run] = useState(false)
  const [note, report] = useState('')
  const [samples, set] = useState<{ glass?: number; solid?: number }>({})
  useEffect(() => {
    if (!active) return
    let id = 0,
      last = 0,
      start = 0
    const frames: number[] = []
    function next(timestamp: number) {
      if (document.hidden) {
        report('Pengukuran dibatalkan karena tab tidak aktif.')
        run(false)
        return
      }
      if (last) frames.push(timestamp - last)
      else start = timestamp
      last = timestamp
      if (timestamp - start < 3000) {
        id = requestAnimationFrame(next)
        return
      }
      frames.sort((a, b) => a - b)
      if (frames.length > 0) {
        const sample = frames[Math.ceil(0.95 * frames.length) - 1]
        set((prev) => ({ ...prev, [solid ? 'solid' : 'glass']: sample }))
        report('Selesai. ' + frames.length + ' interval bingkai diukur.')
      }
      run(false)
    }
    id = requestAnimationFrame(next)
    return () => cancelAnimationFrame(id)
  }, [active, solid])
  return (
    <details className="frame-sampler">
      <summary>Periksa kelancaran tampilan</summary>
      <p className="small muted">
        Gulir panel selama tiga detik. Ulangi setelah mengganti efek untuk membandingkan waktu bingkai
        P95 pada perangkat ini. Angka lebih kecil berarti jeda lebih singkat.
      </p>
      <button type="button" className="btn" disabled={active} onClick={() => run(true)}>
        {active ? 'Gulir panel sekarang...' : 'Ukur selama 3 detik'}
      </button>
      <div role="status" className="small">
        {!active && note}
        {samples.glass !== undefined && <p>Kaca · {samples.glass.toFixed(1)} ms</p>}
        {samples.solid !== undefined && <p>Ringan · {samples.solid.toFixed(1)} ms</p>}
      </div>
    </details>
  )
}
function GlassPreferences({ group }: { group: string }) {
  const value = useAdaptive()
  return (
    <details className="reading-prefs" name={group}>
      <summary>
        <span>
          <Droplets size={19} aria-hidden />
          Kaca cair
        </span>
        <small className="muted">
          {value.solid
            ? 'Transparansi dikurangi'
            : tones.find((option) => option.value === value.glassTone)?.label +
              ' · Blur ' +
              value.blur +
              ' px'}
        </small>
      </summary>
      <div className="stack">
        <p className="system-glass-note small muted">
          Perangkat Anda mengurangi transparansi. Efek kaca tersimpan dan akan terlihat saat pengaturan
          itu dimatikan.
        </p>
        {!value.solid && (
          <button type="button" className="btn" onClick={() => updateAdaptive({ solid: true })}>
            <ZapOff size={17} />
            Gunakan tampilan ringan
          </button>
        )}
        {value.solid && (
          <button type="button" className="btn" onClick={() => updateAdaptive({ solid: false })}>
            <Blend size={17} aria-hidden />
            Aktifkan efek kaca
          </button>
        )}
        <fieldset className="glass-tuning" disabled={value.solid}>
          <legend className="sr-only">Efek kaca</legend>
          <VisualChoices field="glassTone" title="Warna kaca" choices={tones} />
          <p className="small muted">Warna kartu dan navigasi berubah tanpa mengganti latar.</p>
          <div className="glass-preview" aria-hidden>
            <div className="glass">
              <Eye size={18} />
              Pratinjau
            </div>
          </div>
          <GlassSlider field="blur" title="Blur" icon={Waves} />
          <GlassSlider field="light" title="Pencahayaan" icon={SunMedium} />
          <GlassSlider field="contrast" title="Kontras" icon={Contrast} />
          <GlassSlider field="opacity" title="Kepekatan" icon={CircleDashed} />
        </fieldset>
        <FrameSampler solid={value.solid} />
      </div>
    </details>
  )
}

function FontNotice({ face }: { face: Adaptive['face'] }) {
  const [message, setMessage] = useState('')
  const font = fontNames[face]
  useEffect(() => {
    if (typeof FontFace === 'undefined') return
    let active = true
    const source =
      face === 'helvetica' ? 'local("Helvetica"), local("Helvetica Neue")' : `local("${font}")`
    new FontFace('LocalPreview', source).load().then(
      () => {
        if (active) setMessage(`${font} tersedia di perangkat ini.`)
      },
      () => {
        if (active) setMessage(`${font} tidak tersedia di peramban ini. Teks menggunakan Inter.`)
      },
    )
    return () => {
      active = false
    }
  }, [face, font])
  return (
    <p className="small muted" role="status">
      {message || `Jika ${font} tidak tersedia, teks menggunakan Inter.`}
    </p>
  )
}

function AppearanceSync() {
  const { phase, available } = useAppearanceSync()
  const help = useId()
  return (
    <div className="adaptive-sync">
      <label className="row">
        <input
          type="checkbox"
          checked={phase !== 'local'}
          disabled={phase === 'saving'}
          aria-describedby={help}
          onChange={(e) => setAppearanceSync(e.target.checked ? 'account' : 'device')}
        />
        <Cloud size={17} aria-hidden />
        Sinkronkan tampilan antarperangkat
      </label>
      <p id={help} className="small muted" role="status">
        {phase === 'saving'
          ? 'Menyimpan tampilan ke akun...'
          : phase === 'linked'
            ? 'Tema, teks, jarak dan menu mengikuti akun. Matikan untuk mengatur perangkat ini saja.'
            : phase === 'failed'
              ? 'Perubahan masih di perangkat ini. Periksa koneksi atau pilih tampilan yang ingin digunakan.'
              : available
                ? 'Aktifkan untuk memuat tampilan dari akun Anda.'
                : 'Aktifkan untuk menyimpan tema, teks, jarak dan menu ke akun Anda.'}
      </p>
      {phase === 'failed' && (
        <div className="row">
          {available && (
            <button className="btn" type="button" onClick={() => setAppearanceSync('account')}>
              Muat dari akun
            </button>
          )}
          <button className="btn" type="button" onClick={() => setAppearanceSync('upload')}>
            Simpan pilihan ini ke akun
          </button>
        </div>
      )}
    </div>
  )
}

function Choice<K extends 'size' | 'face' | 'favorite'>({
  field,
  title,
  labels,
  icon: Icon,
}: {
  field: K
  title: string
  labels: Record<NonNullable<Adaptive[K]>, string>
  icon: LucideIcon
}) {
  const value = useAdaptive()
  return (
    <label className="field">
      <span>
        <Icon aria-hidden size={16} />
        {title}
      </span>
      <select
        aria-label={title}
        value={value[field]}
        onChange={(e) => updateAdaptive({ [field]: e.target.value })}
      >
        {Object.entries<string>(labels).map(([key, label]) => (
          <option key={key} value={key} data-face={field === 'face' ? key : undefined}>
            {label}
          </option>
        ))}
      </select>
    </label>
  )
}

function NavigationPreferences({
  group,
  layout,
}: {
  group: string
  layout: ReturnType<typeof readLayout>
}) {
  const { sidebar, rail, mobileMenu, favorite = 'my-tasks' } = useAdaptive()
  const {
    dashboard: _dashboard,
    projects: _projects,
    ...shortcuts
  } = { ...menuLabels, ...useMenuLabels() }
  const mobile = layout === 'mobile'
  const right = sidebar === 'right' || (sidebar === 'auto' && document.documentElement.dir === 'rtl')
  const compact = rail === 'icons' || (rail === 'auto' && layout === 'narrow')
  const position = positions.find((choice) => choice.value === mobileMenu)!.label
  const MenuIcon = mobile ? Smartphone : right ? PanelRight : PanelLeft
  return (
    <details className="reading-prefs" name={group}>
      <summary>
        <span>
          <MenuIcon size={19} aria-hidden />
          {mobile ? 'Menu ponsel' : 'Menu samping'}
        </span>
        <small className="muted">
          {mobile
            ? `${position} · ${shortcuts[favorite]}`
            : `${right ? 'Kanan' : 'Kiri'} · ${compact ? rails.icons : rails.expanded}`}
        </small>
      </summary>
      {mobile ? (
        <div key="mobile" className="stack">
          <VisualChoices field="mobileMenu" title="Buka menu ponsel dari" choices={positions} />
          <Choice
            title="Pintasan ketiga di menu ponsel"
            field="favorite"
            labels={shortcuts}
            icon={menuIcons[favorite]}
          />
          <p className="muted small">Ketuk Lainnya di bagian atas untuk membuka menu.</p>
        </div>
      ) : (
        <div key="desktop" className="stack" data-rail={compact ? 'icons' : 'expanded'}>
          <VisualChoices field="sidebar" title="Posisi menu" choices={sidebarOptions} />
          <VisualChoices field="rail" title="Tampilan menu" choices={railOptions} />
          <div className="layout-preview" aria-hidden>
            <span>
              <Monitor size={16} />
              {right ? 'Kanan' : 'Kiri'} · {compact ? rails.icons : rails.expanded}
            </span>
            <div>
              <i />
              <i />
              <i />
            </div>
          </div>
        </div>
      )}
    </details>
  )
}

export function ReadingPreferences({ onResetMode }: { onResetMode?: () => void }) {
  const value = useAdaptive()
  const layout = useSyncExternalStore(subscribeLayout, readLayout)
  const app = useContext(AppContext)
  const personal = location.hash.startsWith('#/app/') ? app : null
  const group = useId()
  function restore() {
    const { sidebar, rail, mobileMenu, favorite } = value
    updateAdaptive({
      ...parseAdaptive(''),
      ...(layout === 'mobile' ? { sidebar, rail } : { mobileMenu, favorite }),
    })
    if (onResetMode) onResetMode()
    else app?.setMode('system')
  }
  return (
    <div className="adaptive-options">
      {personal && shared ? (
        <AppearanceSync />
      ) : (
        <p className="small muted">
          {personal
            ? 'Khusus akun dan ruang ini di peramban ini.'
            : 'Pilihan awal untuk akun yang baru masuk di peramban ini.'}
        </p>
      )}
      <details className="reading-prefs" name={group}>
        <summary>
          <span>
            <Type size={19} aria-hidden />
            Keterbacaan dan jarak
          </span>
          <small className="muted">
            {sizes[value.size]} · {value.compact ? 'Ringkas' : 'Normal'} ·{' '}
            {value.solid ? 'Solid' : 'Kaca'}
          </small>
        </summary>
        <div className="stack">
          <div className="adaptive-fields">
            <Choice title="Jenis huruf" field="face" labels={fontNames} icon={CaseSensitive} />
            <Choice title="Ukuran teks" field="size" labels={sizes} icon={Type} />
          </div>
          <div className="reading-sample glass" data-face={value.face}>
            <strong>Tinjau hasil kerja</strong>
            <span>{fontNames[value.face]} · Aa Bb 0123</span>
            <span className="muted">Rapat tim · Hari ini</span>
          </div>
          {!['jakarta', 'system', 'inter', 'serif'].includes(value.face) && (
            <div className="font-comparison">
              <FontNotice key={value.face} face={value.face} />
              <span data-face="inter">Cadangan Inter · Aa Bb 0123</span>
            </div>
          )}
          <div className="adaptive-toggles">
            <label className="row">
              <input
                type="checkbox"
                checked={value.compact}
                onChange={(e) => updateAdaptive({ compact: e.target.checked })}
              />
              <MoveVertical size={17} aria-hidden />
              Rapatkan jarak antarkartu
            </label>
            <label className="row">
              <input
                type="checkbox"
                checked={value.solid}
                onChange={(e) => updateAdaptive({ solid: e.target.checked })}
              />
              <Blend size={17} aria-hidden />
              Kurangi transparansi
            </label>
            <label className="row">
              <input
                type="checkbox"
                checked={value.reduced}
                onChange={(e) => updateAdaptive({ reduced: e.target.checked })}
              />
              <ZapOff size={17} aria-hidden />
              Kurangi animasi
            </label>
            <label className="row">
              <input
                type="checkbox"
                checked={!!value.disableHelp}
                onChange={(e) => updateAdaptive({ disableHelp: e.target.checked })}
              />
              <Keyboard size={17} aria-hidden />
              Nonaktifkan pintasan tanda tanya
            </label>
          </div>
        </div>
      </details>
      <GlassPreferences group={group} />
      <NavigationPreferences group={group} layout={layout} />
      {personal && <WorkspaceTerms group={group} key={personal.db.id + '.' + personal.me.id} />}
      <button type="button" className="btn ghost adaptive-reset" onClick={restore}>
        <RotateCcw size={16} /> Pulihkan tampilan awal
      </button>
      {isTemporary() && (
        <p role="alert" className="error">
          Perubahan berlaku sementara. Periksa penyimpanan peramban.
        </p>
      )}
    </div>
  )
}

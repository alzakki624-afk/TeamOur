import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  CircleAlert,
  CircleHelp,
  Eye,
  EyeOff,
  FileCheck2,
  Circle,
  CircleCheck,
  LockKeyhole,
  Mail,
  Monitor,
  Moon,
  Route,
  Sun,
  UsersRound,
  Workflow,
} from 'lucide-react'
import { roleLabel, displayName } from './labels'
import { useApp } from './app'
import { suggestedHours } from './community/requests'
import { Practice } from './Practice'
import { demoCode } from './seed'
import { read, remember } from './store'
import type { Mode, Space, WorkspaceType } from './model'
import { Avatar, Brand, Search, Sheet, useSwipe } from './ui'
import './styles/welcome.css'

type PublicProps = { navigate: (route: string) => void }
type LoginProps = PublicProps & { signIn: (user: string, space: string) => void; spaces: Space[] }
export const spaceNameLimit = 60
export const capacityLimits = { min: 0.1, max: 168, step: 0.1 }
const normalizeEmail = (value: string) => value.trim().toLowerCase()
const slides = [
  {
    name: 'Penugasan',
    title: 'Lihat siapa mengerjakan apa',
    body: 'Bagi tugas dan cek kapasitas tiap anggota sebelum menentukan tenggat.',
    icon: UsersRound,
  },
  {
    name: 'Deteksi',
    title: 'Kenali hambatan lebih awal',
    body: 'Telusuri tugas yang saling menunggu dan lihat dampaknya pada jadwal tim.',
    icon: Workflow,
  },
  {
    name: 'Pemulihan',
    title: 'Pilih langkah pemulihan',
    body: 'Bandingkan opsi yang tersedia. Keputusan tetap di tangan Anda.',
    icon: Route,
  },
]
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
  const { open, mode } = useApp()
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
function SlideDots({ index, change }: { index: number; change: (i: number) => void }) {
  return (
    <div className="slide-dots">
      {slides.map((s, i) => (
        <button
          key={s.name}
          aria-label={'Tampilkan ' + s.name}
          className={i === index ? 'chosen' : ''}
          aria-pressed={i === index}
          onClick={() => change(i)}
        >
          <span />
          <b>{s.name}</b>
        </button>
      ))}
    </div>
  )
}
function Cover({ navigate, db, compact }: PublicProps & { db: Space; compact: boolean }) {
  const [index, change] = useState(0)
  const next = () => change((index + 1) % 3),
    prev = () => change((index + 2) % 3)
  const swipe = useSwipe(next, prev)
  const sample = db.id === 'lab' ? 'Project Aurora' : db.name
  const specialty =
    db.type === 'Usaha'
      ? ['Pesanan pelanggan', 'Konfirmasi bahan', 'Periksa jadwal pengiriman']
      : db.type === 'Organisasi'
        ? ['Pembagian sif', 'Kesiapan relawan', 'Tentukan pengganti']
        : db.type === 'Pendidikan'
          ? ['Rencana riset', 'Pemeriksaan sumber', 'Atur jadwal tinjauan']
          : ['Pekerjaan tim', 'Periksa prasyarat', 'Sesuaikan jadwal']
  const task =
    db.id === 'lab' ? db.tasks.find((t) => t.id === ['shell', 'api', 'integration'][index]) : undefined
  const person = task && db.users.find((u) => u.id === task.assignee)
  const Icon = slides[index].icon
  return (
    <section
      className="cover"
      aria-label={compact ? sample : 'Sorotan ' + sample}
      aria-roledescription={compact ? undefined : 'karusel'}
      {...(compact ? {} : swipe)}
    >
      <div className="cover-links">
        <strong>{sample}</strong>
        <div className="row">
          <button className="cover-home" onClick={() => navigate('beranda')}>
            Beranda
          </button>
          <button className="tour-link" onClick={() => navigate('panduan')}>
            Panduan demo
          </button>
        </div>
      </div>
      {!compact && (
        <div className="cover-focus" aria-hidden="true">
          {task ? (
            <>
              <div className="cover-progress">
                <svg viewBox="0 0 120 120" fill="none" strokeWidth="5">
                  <circle cx="60" cy="60" r="54" stroke="#e6f3ff2a" />
                  <circle
                    cx="60"
                    cy="60"
                    r="54"
                    pathLength="100"
                    strokeDasharray={task.progress + ' 100'}
                    strokeLinecap="round"
                    transform="rotate(-90 60 60)"
                    stroke={task.progress ? '#bfe4ff' : 'transparent'}
                  />
                </svg>
                <b>{task.progress}%</b>
              </div>
              <strong>{task.title}</strong>
            </>
          ) : (
            <>
              <Icon />
              <strong>{specialty[index]}</strong>
            </>
          )}
        </div>
      )}
      {!compact && (
        <div className="cover-bottom">
          <div className="slide-copy" aria-live="polite" aria-atomic="true">
            <span>0{index + 1} / 03</span>
            <b>
              <Icon size={18} /> {slides[index].name}
            </b>
            <p>{db.id === 'lab' ? slides[index].title : specialty[index]}</p>
            {task && person && (
              <div className="slide-task">
                <Avatar user={person} size={34} />
                <div>
                  <strong>{task.title}</strong>
                  <small>
                    {person.name} · {task.status} · {task.progress}%
                  </small>
                </div>
              </div>
            )}
          </div>
          <div className="row">
            <button className="icon-btn" aria-label="Sorotan sebelumnya" onClick={prev}>
              <ArrowLeft size={18} />
            </button>
            <button className="icon-btn" aria-label="Sorotan berikutnya" onClick={next}>
              <ArrowRight size={18} />
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
export function Login({ navigate, signIn, spaces }: LoginProps) {
  const { startSpace } = useApp()
  const [mobile, setMobile] = useState(() => matchMedia('(max-width: 767px)').matches)
  useEffect(() => {
    const query = matchMedia('(max-width: 767px)')
    const sync = () => setMobile(query.matches)
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])
  const [create, setCreate] = useState(false)
  const [workspace, selectWorkspace] = useState(() => read('teamour.lastSpace') || spaces[0].id)
  const [manual, manualMode] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const active = spaces.find((s) => s.id === workspace) ?? spaces[0]
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false),
    [help, setHelp] = useState(false)
  const [errors, setErrors] = useState({ email: '', password: '' })
  const users = active.users
  const address = normalizeEmail(email)
  const chosen = users.find((u) => normalizeEmail(u.email) === address)
  const guidance = {
    Owner: 'Kelola anggota dan ruang kerja.',
    'Project Manager': 'Atur proyek dan tinjau hasil.',
    Member: 'Kerjakan tugas dan kirim bukti.',
  }
  const accounts = [
    users.find((u) => u.role === 'Owner'),
    users.find((u) => u.role === 'Project Manager'),
    users.find((u) => u.id === 'citra' && u.role === 'Member') ?? users.find((u) => u.role === 'Member'),
  ]
    .filter(Boolean)
    .map((u) => (chosen && chosen.role === u?.role ? chosen : u))
  function select(value: string) {
    setVisible(false)
    setEmail(value)
    setPassword(demoCode)
    setErrors({ email: '', password: '' })
    setHelp(false)
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!manual && !chosen) {
      document.querySelector<HTMLInputElement>('.roles input')?.focus()
      return
    }
    if (chosen && password === demoCode) {
      signIn(chosen.id, active.id)
      return
    }
    const invalid = !address
      ? 'Email wajib diisi.'
      : !/^\S+@\S+\.\S+$/.test(address)
        ? 'Periksa kembali format email.'
        : !chosen
          ? 'Akun belum tersedia. Pilih akun demo di bawah.'
          : ''
    setErrors({
      email: invalid,
      password: !password
        ? 'Pilih Isi otomatis untuk mengisi kode demo.'
        : password !== demoCode
          ? 'Kode demo berganti saat halaman dimuat ulang. Pilih Isi otomatis.'
          : '',
    })
    document.getElementById(invalid ? 'email' : 'password')?.focus()
  }
  useEffect(() => {
    document.title = 'Masuk demo | TeamOur'
    heading.current?.focus({ preventScroll: true })
  }, [])
  return (
    <main className="welcome" data-kind={active.id === 'lab' ? 'Aurora' : active.type}>
      {!mobile && <Cover key={active.id} navigate={navigate} db={active} compact={false} />}
      <section className="auth">
        <header>
          <button onClick={() => navigate('beranda')} aria-label="Beranda TeamOur">
            <Brand />
          </button>
          <ThemeButton />
        </header>
        {mobile && <Cover navigate={navigate} db={active} compact />}
        <form onSubmit={submit} noValidate>
          <div className="auth-intro">
            <h1 ref={heading} tabIndex={-1}>
              Masuk ke demo
            </h1>
            <p id="access-help" className="muted" aria-live="polite">
              {manual
                ? 'Gunakan email dan kode akun demo.'
                : chosen
                  ? guidance[chosen.role]
                  : 'Pilih peran untuk masuk.'}
            </p>
          </div>
          {spaces.length > 1 && (
            <label className="field space-field">
              Ruang kerja
              <select
                value={active.id}
                onChange={(e) => {
                  setVisible(false)
                  selectWorkspace(e.target.value)
                  remember('teamour.lastSpace', e.target.value)
                  setEmail('')
                  setPassword('')
                  setErrors({ email: '', password: '' })
                }}
              >
                {spaces.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="login-method" role="group" aria-label="Cara masuk">
            <button
              type="button"
              aria-pressed={!manual}
              onClick={() => {
                if (!manual) return
                manualMode(false)
                setVisible(false)
                setErrors({ email: '', password: '' })
                if (!chosen || password !== demoCode) {
                  setEmail('')
                  setPassword('')
                }
              }}
            >
              Pilih peran
            </button>
            <button
              type="button"
              aria-pressed={manual}
              onClick={() => {
                if (manual) return
                setVisible(false)
                manualMode(true)
              }}
            >
              Email demo
            </button>
          </div>
          {manual ? (
            <div id="credentials">
              <button
                type="button"
                className="text-link auto-account"
                onClick={() => (chosen ? select(chosen.email) : setHelp(true))}
              >
                Isi otomatis{chosen ? ' untuk ' + chosen.name : ''}
              </button>
              <div className="field">
                <label htmlFor="email">Email</label>
                <div className="auth-control">
                  <Mail />
                  <input
                    type="email"
                    id="email"
                    placeholder="Email akun demo"
                    autoComplete="off"
                    value={email}
                    aria-invalid={!!errors.email}
                    aria-describedby={errors.email ? 'err-email' : undefined}
                    onChange={(e) => {
                      setEmail(e.target.value)
                      setVisible(false)
                      setPassword('')
                      setErrors({ email: '', password: '' })
                    }}
                  />
                </div>
                {errors.email && (
                  <p className="error" id="err-email" role="alert">
                    <CircleAlert size={16} /> {errors.email}
                  </p>
                )}
              </div>
              <div className="field">
                <label htmlFor="password">Kode demo</label>
                <div className="auth-control">
                  <LockKeyhole />
                  <input
                    autoComplete="off"
                    id="password"
                    type={visible ? 'text' : 'password'}
                    placeholder="Pilih Isi otomatis"
                    value={password}
                    aria-invalid={!!errors.password}
                    aria-describedby={errors.password ? 'err-password' : undefined}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      setErrors({ ...errors, password: '' })
                    }}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={(visible ? 'Sembunyikan' : 'Tampilkan') + ' kode demo'}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff /> : <Eye />}
                  </button>
                </div>
                {errors.password && (
                  <p className="error" id="err-password" role="alert">
                    <CircleAlert size={16} /> {errors.password}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <fieldset>
              <legend className="sr-only">Isi otomatis dengan akun demo</legend>
              <div className="roles">
                {accounts.map((u) => {
                  if (!u) return null
                  const checked = u.id === chosen?.id && password === demoCode
                  return (
                    <label key={u.id}>
                      <input
                        type="radio"
                        name="role"
                        checked={checked}
                        onChange={() => select(u.email)}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter' || checked) return
                          event.preventDefault()
                          select(u.email)
                        }}
                      />
                      <span className="role-title">{roleLabel(u.role)}</span>
                      <span className="role-name">{displayName(u, users)}</span>
                      {checked ? <CircleCheck className="picked" /> : <Circle className="unpicked" />}
                    </label>
                  )
                })}
              </div>
            </fieldset>
          )}
          <button
            disabled={!manual && !chosen}
            aria-describedby="access-help"
            type="submit"
            className="btn primary login-cta"
          >
            Masuk
          </button>
          <div className="entry-links">
            <button type="button" onClick={() => setHelp(true)} className="login-help">
              Lihat semua akun
            </button>
            <button type="button" className="create-space-link" onClick={() => setCreate(true)}>
              Buat ruang kerja sendiri
            </button>
          </div>
        </form>
        <footer>
          <button type="button" onClick={() => navigate('login')}>
            Kembali ke halaman masuk
          </button>
        </footer>
      </section>
      {create && startSpace && <StartSpace close={() => setCreate(false)} create={startSpace} />}
      {help && (
        <DemoAccounts users={users} select={select} close={() => setHelp(false)} navigate={navigate} />
      )}
    </main>
  )
}
function DemoAccounts({
  users,
  select,
  close,
  navigate,
}: PublicProps & {
  users: Space['users']
  select: (email: string) => void
  close: () => void
}) {
  const [query, search] = useState('')
  const keyword = query.trim().toLowerCase()
  const matches = users.filter((u) =>
    [u.name, u.email, roleLabel(u.role)].some((text) => text.toLowerCase().includes(keyword)),
  )
  return (
    <Sheet title="Bantuan akun demo" onClose={close}>
      <p>Pilih akun contoh, lalu tekan Masuk. Email dan kode demo terisi otomatis.</p>
      <Search value={query} onChange={search} placeholder="Cari nama, email atau peran" />
      <p className="muted small" role="status">
        {matches.length ? matches.length + ' akun' : 'Akun tidak ditemukan. Coba nama atau email lain.'}
      </p>
      {(['Owner', 'Project Manager', 'Member'] as const).map((role) => {
        const group = matches.filter((u) => u.role === role)
        if (!group.length) return null
        return (
          <section key={role} className="demo-group" aria-label={roleLabel(role)}>
            <h3>{roleLabel(role)}</h3>
            {group.map((u) => (
              <button key={u.id} className="demo-account" onClick={() => select(u.email)}>
                <Avatar user={u} />
                <span>
                  <b>{u.name}</b>
                  <small>{u.email}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </section>
        )
      })}
      <button className="btn" onClick={() => navigate('panduan')}>
        <CircleHelp /> Lihat panduan demo
      </button>
    </Sheet>
  )
}
const types: WorkspaceType[] = ['Usaha', 'Organisasi', 'Pendidikan', 'Umum']
const example: Record<WorkspaceType, string> = {
  Usaha: 'Studio Selaras',
  Organisasi: 'Komunitas Berbagi',
  Pendidikan: 'Tim Riset',
  Umum: 'Tim Kreatif',
}
function StartSpace({
  create,
  close,
}: {
  create: (n: string, o: string, t: WorkspaceType, capacity?: number) => boolean
  close: () => void
}) {
  const key = 'teamour.start'
  const [saved] = useState(() => read(key, true).split('\n'))
  const [name, setName] = useState(saved[1] || ''),
    [owner, setOwner] = useState(saved[2] || '')
  const [type, setType] = useState<WorkspaceType>(types.find((t) => t === saved[0]) ?? 'Usaha')
  const [capacity, setCapacity] = useState(saved[3] || '40')
  const [custom, setCustom] = useState(saved[4] === '1' || (!!saved[3] && saved[4] === undefined))
  const [dropped, stash] = useState<string[]>()
  const suggested = (kind: string) => String(suggestedHours(kind))
  useEffect(() => {
    remember(key, [type, name, owner, capacity, custom ? '1' : '0'].join('\n'), true)
  }, [name, owner, type, capacity, custom])
  const [error, fail] = useState('')
  return (
    <Sheet
      title="Buat ruang kerja"
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            {name || owner || custom ? 'Simpan untuk nanti' : 'Batal'}
          </button>
          <button className="btn primary" form="new-space">
            Buat ruang kerja
          </button>
        </>
      }
    >
      <p>
        Gunakan nama contoh. Siapa pun yang memakai peramban ini bisa berganti akun. Anda menjadi pemilik
        ruang kerja.
      </p>
      <form
        className="stack"
        id="new-space"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim() || !owner.trim()) return fail('Isi nama ruang kerja dan nama Anda.')
          if ([name, owner].some((s) => s.length > spaceNameLimit))
            return fail(
              'Nama ruang kerja dan nama Anda masing-masing maksimal ' + spaceNameLimit + ' karakter.',
            )
          fail('')
          if (create(name, owner, type, Number(capacity))) remember(key, '', true)
        }}
      >
        <label className="field">
          Jenis ruang kerja
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value as WorkspaceType)
              if (!custom) setCapacity(suggested(e.target.value))
            }}
          >
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Nama ruang kerja
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={spaceNameLimit}
            placeholder={example[type]}
          />
        </label>
        <label className="field">
          Nama Anda
          <input
            required
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            maxLength={spaceNameLimit}
            placeholder="Nama panggilan"
          />
        </label>
        <label className="field">
          Jam tersedia per minggu
          <input
            type="number"
            value={capacity}
            {...capacityLimits}
            required
            onChange={(e) => {
              setCustom(true)
              setCapacity(e.target.value)
            }}
          />
          <span className="muted small">
            {type === 'Organisasi'
              ? 'Sesuaikan dengan waktu yang Anda sisihkan untuk kegiatan.'
              : type === 'Usaha'
                ? 'Masukkan waktu kerja yang tersedia untuk proyek.'
                : 'Bisa diperbarui melalui pengaturan anggota.'}
          </span>
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {custom && capacity !== suggested(type) && (
          <button
            type="button"
            className="text-link"
            onClick={() => {
              setCapacity(suggested(type))
              setCustom(false)
            }}
          >
            Gunakan saran {suggested(type)} jam
          </button>
        )}
        {dropped && !(name || owner || custom) ? (
          <button
            type="button"
            className="text-link"
            onClick={() => {
              setName(dropped[0])
              setOwner(dropped[1])
              setCapacity(dropped[2])
              setCustom(dropped[3] === '1')
              stash(undefined)
            }}
          >
            Urungkan penghapusan draf
          </button>
        ) : (
          (name || owner || custom) && (
            <button
              type="button"
              className="text-link clear-draft"
              onClick={() => {
                stash([name, owner, capacity, custom ? '1' : '0'])
                setName('')
                setOwner('')
                setCapacity(suggested(type))
                setCustom(false)
              }}
            >
              Buang draf
            </button>
          )
        )}
      </form>
    </Sheet>
  )
}

export function Onboarding({ navigate }: PublicProps) {
  const [practice, setPractice] = useState(false)
  const { theme } = useApp()
  const [preview, zoom] = useState(false)
  const raw = location.hash.split('/')[2] ?? '0'
  const index = /^[0-2]$/.test(raw) ? Number(raw) : 0
  const change = (n: number) => navigate('panduan/' + n)
  const next = () => {
    if (index < 2) change(index + 1)
  }
  const swipe = useSwipe(next, () => {
    if (index > 0) change(index - 1)
  })
  const data = slides[index]
  return (
    <main className="tour" {...(practice || preview ? {} : swipe)}>
      <header>
        <Brand />
        <div className="row">
          <ThemeButton compact />
          <button className="btn ghost" onClick={() => navigate('login')}>
            Ke halaman masuk
          </button>
        </div>
      </header>
      <section className="glass tour-panel">
        <button className="tour-preview" aria-label="Perbesar contoh" onClick={() => zoom(true)}>
          <Preview name={'tour-' + index} theme={theme} alt={data.body} />
          <span>Perbesar contoh</span>
        </button>
        {preview && (
          <Sheet title={data.title} onClose={() => zoom(false)}>
            <div className="preview-scroll" tabIndex={0}>
              <Preview name={'tour-' + index} theme={theme} alt={data.body} />
            </div>
            <p>{data.body}</p>
          </Sheet>
        )}
        <div className="tour-content">
          <div aria-live="polite">
            <strong>
              {data.name} · {index + 1} dari 3
            </strong>
            <h1>{data.title}</h1>
            <p>{data.body}</p>
          </div>
          <SlideDots index={index} change={change} />
          <div className="tour-actions">
            {index > 0 && (
              <button className="btn" onClick={() => change(index - 1)}>
                Sebelumnya
              </button>
            )}
            <button className="btn primary" onClick={index === 2 ? () => navigate('demo') : next}>
              {index === 2 ? 'Pilih akun demo' : 'Lanjut ke ' + slides[index + 1].name.toLowerCase()}
              <ArrowRight />
            </button>
          </div>
          <button className="btn ghost" onClick={() => setPractice(true)}>
            Coba latihan interaktif
          </button>
          {practice && <Practice close={() => setPractice(false)} />}
        </div>
      </section>
    </main>
  )
}
function Preview({ name, theme, alt }: { name: string; theme: string; alt: string }) {
  const base = './' + name + '-' + theme
  return (
    <picture data-screen={name}>
      <source width="390" height="844" media="(max-width:767px)" srcSet={base + '-phone.webp'} />
      <img width="1440" height="910" src={base + '.webp'} alt={alt} />
    </picture>
  )
}
export function Landing({ navigate }: PublicProps) {
  const [preview, zoom] = useState(false)
  const featureList = useRef<HTMLElement>(null)
  const { theme } = useApp()
  const login = () => navigate('demo')
  const [practice, show] = useState(false)
  const features = [
    [FileCheck2, 'Progres terverifikasi', 'Periksa bukti sebelum menyetujui tugas.'],
    [Workflow, 'Deteksi risiko', 'Lihat tugas yang ikut tertunda.'],
    [Route, 'Rencana pemulihan', 'Bandingkan pilihan dan tunjuk pelaksana.'],
  ] as const
  return (
    <main className="landing">
      <header className="glass">
        <Brand />
        <nav className="row" aria-label="Menu beranda">
          <button
            aria-controls="fitur"
            onClick={() => {
              featureList.current?.focus({ preventScroll: true })
              featureList.current?.scrollIntoView({ block: 'start' })
            }}
          >
            Fitur
          </button>
          <button onClick={() => navigate('panduan')}>Cara kerja</button>
          <ThemeButton compact />
        </nav>
      </header>
      <section className="hero">
        <div>
          <h1>Kerja tim dalam satu ruang</h1>
          <p>Bagi tugas, periksa hasilnya, dan temukan pekerjaan yang tertunda.</p>
          <div className="row">
            <button className="btn primary" onClick={login}>
              Masuk demo <ArrowUpRight />
            </button>
            <button className="btn ghost" onClick={() => navigate('panduan')}>
              Lihat cara kerja
            </button>
          </div>
        </div>
        <button className="glass hero-demo" aria-haspopup="dialog" onClick={() => zoom(true)}>
          <span className="preview-label">Pratinjau beranda</span>
          <Preview name="demo" theme={theme} alt="Beranda Project Aurora" />
          <span>Perbesar contoh</span>
        </button>
        {preview && (
          <Sheet
            title="Beranda Project Aurora"
            onClose={() => zoom(false)}
            footer={
              <button className="btn primary" onClick={login}>
                Pilih akun demo
              </button>
            }
          >
            <div className="preview-scroll" tabIndex={0}>
              <Preview name="demo" theme={theme} alt="Ikhtisar proyek dan aktivitas tim" />
            </div>
          </Sheet>
        )}
      </section>
      <section
        className="landing-features"
        ref={featureList}
        id="fitur"
        tabIndex={-1}
        aria-label="Fitur TeamOur"
      >
        {features.map(([Icon, name, body], i) => (
          <button
            key={name}
            className="card stack"
            onClick={() => (i === 0 ? show(true) : navigate('panduan/' + i))}
          >
            <Icon size={22} />
            <h2>{name}</h2>
            <p>{body}</p>
          </button>
        ))}
      </section>
      {practice && <Practice close={() => show(false)} />}
      <footer>TeamOur - AXIS 2026</footer>
    </main>
  )
}

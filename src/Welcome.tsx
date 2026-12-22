import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleAlert,
  CircleHelp,
  Eye,
  EyeOff,
  FileCheck2,
  Flag,
  FolderKanban,
  LockKeyhole,
  Mail,
  Moon,
  Route,
  Sun,
  UserRound,
  UsersRound,
  Workflow,
} from 'lucide-react'
import { useApp } from './app'
import { Practice } from './Practice'
import { demoCode } from './seed'
import type { Space, WorkspaceType } from './model'
import { Avatar, Brand, Sheet, useSwipe } from './ui'
import './styles/welcome.css'

type PublicProps = { navigate: (route: string) => void }
type LoginProps = PublicProps & { signIn: (user: string, space: string) => void; spaces: Space[] }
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
export function ThemeButton({ compact = false }: { compact?: boolean }) {
  const { open, theme, mode } = useApp()
  const label = theme === 'tinted' ? 'Tinted' : 'Clear'
  return (
    <button
      className={compact ? 'icon-btn' : 'btn theme-button'}
      type="button"
      aria-label={'Ubah tema, saat ini ' + (mode === 'system' ? 'Otomatis, ' : '') + label}
      onClick={() => open('theme')}
    >
      {theme === 'tinted' ? <Moon size={18} /> : <Sun size={18} />}
      {!compact && (mode === 'system' ? 'Otomatis' : label)}
    </button>
  )
}
export function Splash() {
  return (
    <main className="splash">
      <div>
        <img src="./mark.svg" alt="" className="emblem" />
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
        </button>
      ))}
    </div>
  )
}
function Cover({ navigate, spaces }: Pick<LoginProps, 'spaces' | 'navigate'>) {
  const [index, change] = useState(0)
  const next = () => change((index + 1) % 3),
    prev = () => change((index + 2) % 3)
  const swipe = useSwipe(next, prev)
  const db = spaces[0]
  return (
    <section
      className="cover"
      aria-label="Sorotan Project Aurora"
      aria-roledescription="karusel"
      {...swipe}
    >
      <svg width="0" height="0" className="clip-def" aria-hidden="true">
        <clipPath id="slope" clipPathUnits="objectBoundingBox">
          <path d="M.035 0H.966Q1 0 .999 .031L.932 .969Q.93 1 .895 1H.035Q0 1 0 .969V.031Q0 0 .035 0Z" />
        </clipPath>
      </svg>
      <div className={'cover-image scene-' + index} />
      <div className="cover-links">
        <strong>Project Aurora</strong>
        <div className="row">
          <button className="cover-home" onClick={() => navigate('beranda')}>
            Beranda
          </button>
          <button className="tour-link" onClick={() => navigate('panduan')}>
            Panduan demo
          </button>
        </div>
      </div>
      <div className="cover-bottom">
        <div className="slide-copy" aria-live="polite">
          <div className="row">
            <span>{slides[index].name}</span>
            <i />0{index + 1} / 03
          </div>
          <h2>{slides[index].title}</h2>
        </div>
        <div className="cover-actions">
          <div className="row">
            <span className="cover-logo">
              <img alt="" src="./mark.svg" />
            </span>
            <div>
              <b>{db.name}</b>
              <div>
                {db.users.length} anggota, {db.tasks.filter((t) => t.projectId === 'aurora').length}{' '}
                tugas
              </div>
            </div>
          </div>
          <div className="row">
            <button className="icon-btn" aria-label="Sorotan sebelumnya" onClick={prev}>
              <ArrowLeft />
            </button>
            <button className="icon-btn" aria-label="Sorotan berikutnya" onClick={next}>
              <ArrowRight />
            </button>
          </div>
        </div>
        <div className="small-arrows">
          <button className="icon-btn" aria-label="Sorotan sebelumnya" onClick={prev}>
            <ArrowLeft />
          </button>
          <button className="icon-btn" aria-label="Sorotan berikutnya" onClick={next}>
            <ArrowRight />
          </button>
        </div>
      </div>
    </section>
  )
}
export function Login({ navigate, signIn, spaces }: LoginProps) {
  const { startSpace } = useApp()
  const [create, setCreate] = useState(false)
  const [workspace, selectWorkspace] = useState(spaces[0].id)
  const active = spaces.find((s) => s.id === workspace) ?? spaces[0]
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false),
    [help, setHelp] = useState(false)
  const [errors, setErrors] = useState({ email: '', password: '' })
  const users = active.users
  const accounts = [
    users.find((u) => u.role === 'Owner'),
    users.find((u) => u.role === 'Project Manager'),
    users.find((u) => u.id === 'citra' && u.role === 'Member') ?? users.find((u) => u.role === 'Member'),
  ].filter(Boolean)
  function select(value: string) {
    setEmail(value)
    setPassword(demoCode)
    setErrors({ email: '', password: '' })
    setHelp(false)
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    const address = email.trim().toLowerCase()
    const space = active
    const user = space?.users.find((u) => u.email.toLowerCase() === address)
    if (user && space && password === demoCode) {
      signIn(user.id, space.id)
      return
    }
    const invalid = !address
      ? 'Email wajib diisi.'
      : !/^\S+@\S+\.\S+$/.test(address)
        ? 'Periksa kembali format email.'
        : !user
          ? 'Akun belum tersedia. Pilih akun demo di bawah.'
          : ''
    setErrors({
      email: invalid,
      password: !password
        ? 'Kata sandi wajib diisi.'
        : password !== demoCode
          ? 'Kata sandi salah. Coba isi otomatis.'
          : '',
    })
    document.getElementById('credentials')?.classList.add('revealed')
    document.getElementById(invalid ? 'email' : 'password')?.focus()
  }
  useEffect(() => {
    document.title = 'Masuk | TeamOur'
  }, [])
  return (
    <main className="welcome">
      <Cover navigate={navigate} spaces={spaces} />
      <section className="auth">
        <header>
          <button onClick={() => navigate('beranda')} aria-label="Beranda TeamOur">
            <Brand />
          </button>
          <ThemeButton />
        </header>
        <form onSubmit={submit} noValidate>
          <div className="auth-intro">
            <h1>Halo, Tim</h1>
            <p className="muted">Pilih peran untuk mencoba ruang kerja demo.</p>
          </div>
          {spaces.length > 1 && (
            <label className="field space-field">
              Ruang kerja
              <select
                value={active.id}
                onChange={(e) => {
                  selectWorkspace(e.target.value)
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
          <div id="credentials">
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
                    setErrors({ ...errors, email: '' })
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
              <label htmlFor="password">Kata sandi</label>
              <div className="auth-control">
                <LockKeyhole />
                <input
                  autoComplete="off"
                  id="password"
                  type={visible ? 'text' : 'password'}
                  placeholder="Terisi saat memilih peran"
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
                  aria-label={(visible ? 'Sembunyikan' : 'Tampilkan') + ' kata sandi'}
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
          <button type="button" onClick={() => setHelp(true)} className="login-help">
            Lihat semua akun
          </button>
          <fieldset>
            <legend className="sr-only">Isi otomatis dengan akun demo</legend>
            <div className="divider">Pilih peran</div>
            <div className="roles">
              {accounts.map((u) => {
                if (!u) return null
                const Icon =
                  u.role === 'Owner' ? Flag : u.role === 'Project Manager' ? FolderKanban : UserRound
                const checked = u.email === email && password === demoCode
                return (
                  <label key={u.id}>
                    <input type="radio" name="role" checked={checked} onChange={() => select(u.email)} />
                    {checked ? <Check /> : <Icon />}
                    <span className="role-title">{u.role}</span>
                    <span aria-hidden="true" className="role-name">
                      {u.name}
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>
          <button type="submit" className="btn primary login-cta">
            Masuk <ArrowRight />
          </button>
          <button type="button" className="create-space-link" onClick={() => setCreate(true)}>
            Buat ruang kerja sendiri <ChevronRight size={17} />
          </button>
        </form>
        <footer>Data disimpan di browser ini</footer>
      </section>
      {create && startSpace && <StartSpace close={() => setCreate(false)} create={startSpace} />}
      {help && (
        <Sheet title="Bantuan akun demo" onClose={() => setHelp(false)}>
          <p>
            Pilih nama untuk mengisi email dan kata sandi, lalu tekan Masuk. Anda bisa berganti akun dari
            menu profil.
          </p>
          <div className="stack">
            {users.map((u) => (
              <button key={u.id} className="demo-account" onClick={() => select(u.email)}>
                <Avatar user={u} />
                <span>
                  <b>{u.name}</b>
                  <small>{u.role}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
          <p className="muted small">
            Gunakan akun contoh. Email dan kode demo terisi otomatis. Anda tidak perlu memasukkan kata
            sandi pribadi.
          </p>
          <button className="btn" onClick={() => navigate('panduan')}>
            <CircleHelp /> Lihat panduan demo
          </button>
        </Sheet>
      )}
    </main>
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
  create: (n: string, o: string, t: WorkspaceType) => boolean
  close: () => void
}) {
  const [name, setName] = useState(''),
    [owner, setOwner] = useState('')
  const [type, setType] = useState<WorkspaceType>('Usaha')
  const [error, fail] = useState('')
  return (
    <Sheet
      title="Buat ruang kerja"
      onClose={close}
      footer={
        <>
          <button onClick={close} className="btn">
            Batal
          </button>
          <button className="btn primary" form="new-space">
            Buat ruang kerja
          </button>
        </>
      }
    >
      <p>
        Mulai dengan tim Anda sendiri di browser ini. Pilihan jenis membantu menyesuaikan contoh proyek.
      </p>
      <form
        className="stack"
        id="new-space"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim() || !owner.trim()) return fail('Isi nama ruang kerja dan nama Anda.')
          fail('')
          create(name, owner, type)
        }}
      >
        <label className="field">
          Jenis ruang kerja
          <select value={type} onChange={(e) => setType(e.target.value as WorkspaceType)}>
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
            maxLength={70}
            placeholder={example[type]}
          />
        </label>
        <label className="field">
          Nama Anda
          <input
            required
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            maxLength={48}
            placeholder="Nama panggilan"
          />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <p className="muted small">
          Anda menjadi pemilik. Gunakan nama contoh karena siapa pun yang memakai browser ini bisa
          berganti akun.
        </p>
      </form>
    </Sheet>
  )
}

export function Onboarding({ navigate }: PublicProps) {
  const [practice, setPractice] = useState(false)
  const { theme } = useApp()
  const [index, change] = useState(Math.min(2, Math.max(0, Number(location.hash.split('/')[2]) || 0)))
  const next = () => (index === 2 ? navigate('login') : change(index + 1))
  const swipe = useSwipe(next, () => change(Math.max(0, index - 1)))
  const data = slides[index]
  return (
    <main className="tour" {...(practice ? {} : swipe)}>
      <header>
        <Brand />
        <div className="row">
          <ThemeButton compact />
          <button className="btn ghost" onClick={() => navigate('login')}>
            Lewati
          </button>
        </div>
      </header>
      <section className="glass tour-panel">
        <div className="tour-preview">
          <img
            src={'./tour-' + index + '-' + theme + '.webp'}
            alt={
              [
                'Penugasan di papan Aurora',
                'Peta ketergantungan Backend API',
                'Pilihan tindak lanjut proyek',
              ][index]
            }
          />
        </div>
        <div className="tour-content">
          <div aria-live="polite">
            <strong>{data.name}</strong>
            <h1>{data.title}</h1>
            <p>{data.body}</p>
          </div>
          <SlideDots index={index} change={change} />
          <button className="btn primary" onClick={next}>
            {index === 2 ? 'Pilih akun demo' : 'Lanjut'}
            <ArrowRight />
          </button>
          <button className="btn ghost" onClick={() => setPractice(true)}>
            Coba latihan interaktif
          </button>
          {practice && <Practice close={() => setPractice(false)} />}
        </div>
      </section>
    </main>
  )
}
export function Landing({ navigate }: PublicProps) {
  const { theme } = useApp()
  const login = () => navigate('login')
  const features = [
    [FileCheck2, 'Progres terverifikasi', 'Tinjau hasil kerja sebelum menandai tugas selesai.'],
    [Workflow, 'Deteksi risiko', 'Kenali tugas yang ikut tertunda saat satu pekerjaan terhambat.'],
    [Route, 'Rencana pemulihan', 'Bandingkan langkah yang tersedia dan tugaskan tindak lanjut.'],
  ] as const
  return (
    <main className="landing">
      <header className="glass">
        <Brand />
        <nav className="row">
          <button onClick={() => document.querySelector('.landing-features')?.scrollIntoView()}>
            Fitur
          </button>
          <button onClick={() => navigate('panduan')}>Cara kerja</button>
          <ThemeButton compact />
          <button className="btn" onClick={login}>
            Masuk
          </button>
        </nav>
      </header>
      <section className="hero">
        <div>
          <h1>Proyek tim tetap jalan saat ada hambatan</h1>
          <p>Bagi tugas, periksa hasil kerja, dan putuskan langkah berikutnya bersama tim Anda.</p>
          <div className="row">
            <button className="btn primary" onClick={login}>
              Pilih akun demo
              <ArrowUpRight />
            </button>
            <button className="btn ghost" onClick={() => navigate('panduan')}>
              Lihat cara kerja
            </button>
          </div>
        </div>
        <button className="glass hero-demo" onClick={login}>
          <img alt="Buka demo dasbor Project Aurora" src={'./demo-' + theme + '.webp'} />
        </button>
      </section>
      <section className="landing-features">
        {features.map(([Icon, name, body], i) => (
          <button key={name} className="card stack" onClick={() => navigate('panduan/' + i)}>
            <Icon size={30} />
            <h2>{name}</h2>
            <p>{body}</p>
          </button>
        ))}
      </section>
      <div className="flow">
        {['Proyek', 'Tugas', 'Bukti', 'Risiko', 'Pemulihan'].map((text, i) => (
          <span key={text}>
            {i > 0 && <ChevronRight />}
            {text}
          </span>
        ))}
      </div>
      <footer>TeamOur - AXIS 2026</footer>
    </main>
  )
}

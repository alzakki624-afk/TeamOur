import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  BriefcaseBusiness,
  Bell,
  ChevronRight,
  CircleCheck,
  CirclePause,
  Clock3,
  DatabaseBackup,
  Headphones,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  Server,
  ShieldCheck,
  Star,
  UsersRound,
  TriangleAlert,
} from 'lucide-react'
import { AccountTools } from './AccountTools'
import { SiteHelp, siteTime, siteError } from './SiteHelp'
import { useApp } from '../app'
import { api } from '../shared'
import { Brand, Sheet } from '../ui'
import { ThemeButton } from '../access/Welcome'
import { useSoundSettings } from '../notifications/SoundSettings'
import { playSound, parseSound, soundKey, stopSound } from '../notifications/sound'
import { isQuiet } from '../community/inbox'
import { read } from '../store'
import './site.css'

const sections = {
  overview: ['Ringkasan', LayoutDashboard],
  accounts: ['Pengguna', UsersRound],
  help: ['Bantuan', Headphones],
  ratings: ['Kepuasan', Star],
  services: ['Layanan', Server],
} as const
type Section = keyof typeof sections
type Support = {
  pending: number
  blocked: number
  closed: number
  rated: number
  average: number | null
  distribution: number[]
  oldestAt: number | null
  newestAt: number | null
  medianMinutes: number | null
  byCategory: { category: string; total: number; blocked: number }[]
}
type Report = {
  stats: {
    workspaces: number
    accounts: number
    verified: number
    suspended: number
    sessions: number
    openTickets: number
    siteTickets: number
    aiUsed: number
    backedUpToday: number
  }
  support: Support
  registration: { paused: boolean; canChange: boolean; revision: string; changedAt: number | null }
  services: {
    mail: boolean
    ai: boolean
    pooled: boolean
    scheduledBackup: boolean
    accountLimit: number
    serverLimit: number
    signupLimit: number
  }
  checkedAt: number
}

function duration(minutes: number | null) {
  if (minutes === null) return 'Belum ada jawaban'
  if (minutes < 1) return 'Di bawah 1 menit'
  const count = Math.round(minutes)
  if (count < 60) return count + ' menit'
  if (count >= 1440)
    return Math.floor(count / 1440) + ' hari ' + Math.floor((count % 1440) / 60) + ' jam'
  return Math.floor(count / 60) + ' jam ' + (count % 60) + ' menit'
}

function Satisfaction({ data, compact = false }: { data: Support; compact?: boolean }) {
  return (
    <section className="ops-card">
      <h2>Kepuasan atas bantuan</h2>
      <div className="ops-score">
        <Star />
        <b>
          {data.average === null
            ? 'Belum dinilai'
            : data.average.toLocaleString('id-ID', { maximumFractionDigits: 2 }) + ' / 5'}
        </b>
        <span>
          {data.rated} dari {data.closed} jawaban dinilai
        </span>
      </div>
      {data.rated || !compact ? (
        <div className="ops-bars">
          {[5, 4, 3, 2, 1].map((stars) => (
            <div key={stars}>
              <span>{stars} bintang</span>
              <progress
                aria-label={stars + ' bintang'}
                max={Math.max(1, data.rated)}
                value={data.distribution[stars - 1]}
              />
              <b>{data.distribution[stars - 1]}</b>
            </div>
          ))}
        </div>
      ) : (
        <p>Pengguna bisa memberi nilai setelah menerima jawaban. Hasilnya akan muncul di sini.</p>
      )}
      {!compact && (
        <p>Setiap laporan dapat dinilai sekali. Rata-rata hanya mencakup jawaban yang telah dinilai.</p>
      )}
    </section>
  )
}

function Queue({ data }: { data: Support }) {
  return (
    <section className="ops-card">
      <h2>Laporan yang masih terbuka</h2>
      {data.byCategory.map((group) => (
        <div className="ops-line" key={group.category}>
          <span>{group.category}</span>
          <span>
            {group.blocked > 0 && <strong>{group.blocked} terhambat · </strong>}
            {group.total} laporan
          </span>
        </div>
      ))}
    </section>
  )
}

function Usage({ report }: { report: Report }) {
  const { stats, services } = report
  return (
    <section className="ops-card">
      <h2>
        Penggunaan hari ini <small>UTC</small>
      </h2>
      {(
        [
          ['Ruang yang dicadangkan', stats.backedUpToday, stats.workspaces],
          ['Permintaan asisten', stats.aiUsed, services.serverLimit],
        ] as const
      ).map(([name, value, total]) => (
        <div className="ops-meter" key={name}>
          <div>
            {name}
            <strong>
              {value} / {total}
            </strong>
          </div>
          <progress aria-label={name} max={Math.max(1, total)} value={value} />
        </div>
      ))}
      <p>Permintaan dihitung saat diterima, termasuk ketika penyedia gagal menjawab.</p>
    </section>
  )
}

type Jump = (key: Section, filter?: string) => void
function Overview({ report, jump }: { report: Report; jump: Jump }) {
  const { support, stats, registration } = report
  const missing = Math.max(0, stats.workspaces - stats.backedUpToday)
  return (
    <>
      <div className="ops-tiles">
        {(
          [
            ['Pengguna', stats.accounts, stats.verified + ' terverifikasi', UsersRound, 'accounts'],
            [
              'Ruang kerja',
              stats.workspaces,
              stats.sessions + ' sesi aktif',
              BriefcaseBusiness,
              'services',
            ],
            ['Perlu jawaban', support.pending, support.closed + ' sudah dijawab', Headphones, 'help'],
            ['Terhambat', support.blocked, 'Laporan prioritas', TriangleAlert, 'help'],
          ] as const
        ).map(([title, count, hint, Icon, key]) => (
          <button
            key={title}
            className="ops-tile"
            onClick={() => jump(key, title === 'Terhambat' ? 'blocked' : '')}
          >
            <span>
              <Icon />
              {title}
            </span>
            <b>{count.toLocaleString('id-ID')}</b>
            <small>{hint}</small>
            <ArrowUpRight className="ops-link" />
          </button>
        ))}
      </div>
      <div className="ops-grid ops-home">
        <section className="ops-card">
          <h2>Antrean bantuan</h2>
          <h3>
            {support.blocked
              ? support.blocked + ' laporan menghambat pekerjaan'
              : support.pending
                ? 'Ada laporan menunggu jawaban'
                : 'Tidak ada laporan menunggu'}
          </h3>
          <p>
            {support.oldestAt
              ? 'Laporan terlama masuk pada ' + siteTime(support.oldestAt) + '.'
              : 'Laporan baru dari pengguna akan muncul di kotak masuk bantuan.'}
          </p>
          <button className="btn" onClick={() => jump('help', support.blocked ? 'blocked' : '')}>
            {support.blocked ? 'Tangani prioritas' : 'Buka kotak masuk'} <ArrowRight />
          </button>
        </section>
        <Satisfaction data={support} compact />
        <Usage report={report} />
        <section className="ops-card">
          <h2>Kondisi situs</h2>
          <div className="ops-line">
            Pendaftaran ruang{' '}
            <b>{!registration.canChange ? 'Dibatasi' : registration.paused ? 'Dijeda' : 'Terbuka'}</b>
          </div>
          <div className="ops-line">
            Akun ditangguhkan <b>{stats.suspended}</b>
          </div>
          <div className="ops-line">
            Cadangan hari ini <b>{missing ? missing + ' ruang belum tercakup' : 'Lengkap'}</b>
          </div>
          <button className="btn ghost" onClick={() => jump('services')}>
            Periksa layanan <ChevronRight />
          </button>
        </section>
      </div>
    </>
  )
}

function Services({ report, refresh }: { report: Report; refresh: () => void }) {
  const { me } = useApp()
  const { services, stats, registration } = report
  const [busy, save] = useState(false)
  const [error, fail] = useState('')
  const [message, say] = useState('')
  const [confirm, setConfirm] = useState('')
  const [action, choose] = useState<'backup' | 'registration'>()
  const word = action === 'backup' ? 'CADANGKAN' : registration.paused ? 'BUKA' : 'JEDA'
  const label = registration.paused ? 'Buka pendaftaran' : 'Jeda pendaftaran'
  const missing = Math.max(0, stats.workspaces - stats.backedUpToday)
  function start(next?: typeof action) {
    choose(next)
    setConfirm('')
    fail('')
    say('')
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !action || confirm !== word) return
    save(true)
    fail('')
    try {
      let result = ''
      if (action === 'backup') {
        const { saved } = await api<{ saved: number }>('site-maintenance', { userId: me.id, confirm })
        result = saved
          ? saved + ' ruang berhasil dicadangkan.'
          : 'Semua ruang sudah memiliki cadangan hari ini.'
      } else {
        await api('site-admin', {
          userId: me.id,
          paused: !registration.paused,
          revision: registration.revision,
          confirm,
        })
        result = registration.paused ? 'Pendaftaran kembali terbuka.' : 'Pendaftaran ruang baru dijeda.'
      }
      start()
      say(result)
      refresh()
    } catch (err) {
      fail(siteError(err))
      setConfirm('')
      refresh()
    } finally {
      save(false)
    }
  }
  const confirmation = (
    <form className="stack" onSubmit={submit}>
      <label className="field">
        Ketik {word} untuk melanjutkan
        <input
          autoFocus
          autoComplete="off"
          required
          value={confirm}
          disabled={busy}
          maxLength={word.length}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="ops-controls">
        <button className="btn" disabled={busy || confirm !== word}>
          {busy ? 'Memproses...' : action === 'backup' ? 'Jalankan pencadangan' : label}
        </button>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => start()}>
          Batal
        </button>
      </div>
    </form>
  )
  return (
    <>
      {message && (
        <p className="ops-success" role="status">
          {message}
        </p>
      )}
      <div className="ops-grid">
        <section className="ops-card">
          <h2>
            <DatabaseBackup /> Cadangan ruang kerja
          </h2>
          <h3>
            {missing ? missing + ' ruang belum dicadangkan hari ini' : 'Cadangan hari ini lengkap'}
          </h3>
          <p>
            Server menyimpan salinan data setiap tim untuk pemulihan. Lengkapi salinan yang belum ada
            untuk hari ini (UTC) tanpa menimpa salinan sebelumnya.
          </p>
          {action === 'backup' ? (
            confirmation
          ) : (
            <button className="btn" disabled={busy || !missing} onClick={() => start('backup')}>
              Lengkapi cadangan
            </button>
          )}
        </section>
        <section className="ops-card">
          <h2>
            <CirclePause /> Pendaftaran ruang baru
          </h2>
          <h3>
            {!registration.canChange
              ? 'Dibatasi oleh server'
              : registration.paused
                ? 'Dijeda'
                : 'Terbuka'}
          </h3>
          <p>
            Jeda jika ada lonjakan pendaftaran yang mencurigakan. Pengguna tetap bisa masuk dan menerima
            undangan ke ruang yang sudah ada.
          </p>
          {registration.changedAt && <small>Diubah {siteTime(registration.changedAt)}</small>}
          {registration.canChange &&
            (action === 'registration' ? (
              confirmation
            ) : (
              <button className="btn" disabled={busy} onClick={() => start('registration')}>
                {label}
              </button>
            ))}
        </section>
        <section className="ops-card">
          <h2>Koneksi dan konfigurasi</h2>
          {(
            [
              ['Database Neon', true],
              ['Koneksi bersama Neon', services.pooled],
              ['Email verifikasi', services.mail],
              ['Asisten daring', services.ai],
              ['Cadangan terjadwal', services.scheduledBackup],
            ] as const
          ).map(([label, ok], i) => (
            <div className="ops-line" key={label}>
              <span>{label}</span>
              <b className={ok ? 'ops-ok' : 'ops-warn'}>
                {ok ? <CircleCheck /> : <TriangleAlert />}
                {!i ? 'Terbaca' : ok ? 'Diatur' : 'Periksa'}
              </b>
            </div>
          ))}
          <p>
            Database terbaca saat pembaruan terakhir. Status diatur berarti pengaturan tersedia.
            Pengiriman email dan jawaban AI perlu diuji terpisah.
          </p>
        </section>
        <Usage report={report} />
        <section className="ops-card">
          <h2>Aturan server</h2>
          <p>
            Server menjalankan aturan TeamOur dan menyimpan perubahan agar bisa dibuka di perangkat lain.
          </p>
          <div className="ops-line">
            Permintaan asisten per akun per hari <b>{services.accountLimit}</b>
          </div>
          <div className="ops-line">
            Ruang baru per alamat IP per jam <b>{services.signupLimit}</b>
          </div>
        </section>
        <section className="ops-card">
          <h2>Ruang kerja</h2>
          <p>
            Setiap ruang berisi anggota dan pekerjaan satu tim. Panel ini hanya menampilkan jumlah
            keseluruhan.
          </p>
          <div className="ops-line">
            Laporan internal yang terbuka <b>{stats.openTickets}</b>
          </div>
          <p>
            Pengelola tim menjawab laporan internal. Admin situs menerima laporan yang dikirim ke Bantuan
            admin situs.
          </p>
        </section>
      </div>
    </>
  )
}

function AdminSounds({ close }: { close: () => void }) {
  const { me, db } = useApp()
  const sound = useSoundSettings(db.id, me.id)
  const [error, failed] = useState(false)
  return (
    <Sheet
      title="Suara laporan"
      onClose={close}
      footer={
        <>
          <button className="btn ghost" onClick={close}>
            Batal
          </button>
          <button
            className="btn"
            disabled={!sound.changed}
            onClick={() => {
              if (sound.save()) close()
              else failed(true)
            }}
          >
            Simpan
          </button>
        </>
      }
    >
      <p className="small">
        Saat pusat admin terbuka, bunyikan nada jika ada laporan baru pada pemeriksaan berikutnya.
        Pengaturan ini juga berlaku untuk notifikasi ruang kerja Anda.
      </p>
      {sound.controls}
      {error && <p role="alert">Periksa izin penyimpanan peramban.</p>}
    </Sheet>
  )
}

export default function SiteConsole({ onWorkspace }: { onWorkspace: () => void }) {
  const { me, go, param, logout, db } = useApp()
  const section: Section = Object.hasOwn(sections, param) ? (param as Section) : 'overview'
  const [title] = sections[section]
  const [report, update] = useState<Report>()
  const [loading, load] = useState(true)
  const [error, fail] = useState('')
  const [menu, show] = useState(false)
  const [version, reload] = useState(0)
  const [filter, setFilter] = useState('')
  const [sounds, editSounds] = useState(false)
  const [newTicket, setNewTicket] = useState(false)
  const [inboxVersion, refetchInbox] = useState(0)
  const latest = useRef<number | undefined>(undefined)
  const stamp = report?.support.newestAt
  useEffect(() => {
    if (!report) return
    if (stamp && latest.current !== undefined && stamp > latest.current) {
      setNewTicket(true)
      if (document.hasFocus() && document.visibilityState === 'visible' && !isQuiet(me, Date.now()))
        void playSound(parseSound(read(soundKey(db.id, me.id))))
    }
    latest.current = Math.max(latest.current ?? 0, stamp ?? 0)
    if (!report.support.pending) setNewTicket(false)
  }, [report, stamp, db.id, me])
  useEffect(() => () => stopSound(), [])
  const main = useRef<HTMLElement>(null)
  const refresh = () => reload((n) => n + 1)
  const jump: Jump = (key, id = '') => {
    show(false)
    if (key === 'help') setNewTicket(false)
    setFilter(id)
    go('admin', key === 'overview' ? undefined : key)
  }

  useEffect(() => {
    document.title = title + ' - Admin situs | TeamOur'
    main.current?.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
    show(false)
  }, [title])
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    fail('')
    load(true)
    api<Report>('site-admin', undefined, signal)
      .then((data) => {
        if (!signal.aborted) update(data)
      })
      .catch((err) => {
        if (!signal.aborted) {
          fail(siteError(err))
          update(undefined)
        }
      })
      .finally(() => {
        if (!signal.aborted) load(false)
      })
    return () => controller.abort()
  }, [me.id, version, section])
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, 60000)
    return () => window.clearInterval(timer)
  }, [])
  const navigation = (
    <>
      <nav aria-label="Navigasi admin">
        {(Object.keys(sections) as Section[]).map((key) => {
          const [label, Icon] = sections[key]
          return (
            <button
              key={key}
              aria-label={label}
              aria-current={section === key ? 'page' : undefined}
              onClick={() => jump(key)}
            >
              <Icon />
              {label}
              {key === 'help' && report?.support.pending ? <b>{report.support.pending}</b> : null}
            </button>
          )
        })}
      </nav>
      <div className="ops-personal">
        <strong>{me.name}</strong>
        <button onClick={onWorkspace}>
          <BriefcaseBusiness />
          Ruang kerja saya
        </button>
        <button onClick={logout}>
          <LogOut />
          Keluar
        </button>
      </div>
    </>
  )
  return (
    <div className="ops-root">
      <aside className="ops-nav">
        <Brand />
        <span className="ops-identity">
          <ShieldCheck /> Admin situs
        </span>
        {navigation}
      </aside>
      <div className="ops-frame">
        <header>
          <button
            className="icon-btn ops-menu"
            onClick={() => show(true)}
            aria-label="Menu admin"
            aria-haspopup="dialog"
          >
            <Menu />
          </button>
          <div>
            <small>Admin situs</small>
            <h1>{title}</h1>
          </div>
          <div className="ops-controls">
            {report && <small>Diperbarui {siteTime(report.checkedAt)}</small>}
            <button
              className="icon-btn"
              type="button"
              title="Perbarui ringkasan"
              aria-label="Perbarui ringkasan"
              onClick={refresh}
              disabled={loading}
            >
              <RefreshCw />
            </button>
            <button
              className="icon-btn"
              aria-label="Suara laporan"
              title="Suara laporan"
              onClick={() => editSounds(true)}
            >
              <Bell />
            </button>
            <ThemeButton compact />
          </div>
        </header>
        <main ref={main} tabIndex={-1} aria-label={title}>
          {newTicket && (
            <div className="ops-controls ops-success" role="status">
              <span>Ada laporan baru.</span>
              <button
                className="btn ghost"
                onClick={() => {
                  refetchInbox((v) => v + 1)
                  jump('help')
                }}
              >
                Muat kotak masuk
              </button>
              <button className="btn ghost" onClick={() => setNewTicket(false)}>
                Nanti
              </button>
            </div>
          )}
          {error && (
            <div role="alert" className="ops-card">
              <p>{error}</p>
              <button className="btn" onClick={refresh}>
                Coba lagi
              </button>
            </div>
          )}
          {!report && loading && <p role="status">Memuat data situs...</p>}
          {report && section === 'overview' && <Overview report={report} jump={jump} />}
          {section === 'accounts' && (
            <div className="ops-card">
              <AccountTools
                key={filter}
                initialQuery={filter === 'blocked' ? '' : filter}
                onChanged={refresh}
              />
            </div>
          )}
          {section === 'help' && (
            <div className="ops-card">
              <SiteHelp
                key={inboxVersion + filter}
                admin
                initialBlocked={filter === 'blocked'}
                onAccount={(id) => jump('accounts', id)}
                onChanged={refresh}
              />
            </div>
          )}
          {section === 'ratings' && report && (
            <div className="ops-grid">
              <Satisfaction data={report.support} />
              <section className="ops-card">
                <h2>
                  <Clock3 />
                  Waktu respons
                </h2>
                <h3>{duration(report.support.medianMinutes)}</h3>
                <p>
                  Median waktu dari laporan masuk hingga dijawab admin, berdasarkan{' '}
                  {report.support.closed} laporan yang sudah ditutup.
                </p>
                <div className="ops-line">
                  Jawaban belum dinilai <b>{report.support.closed - report.support.rated}</b>
                </div>
                <div className="ops-line">
                  Nilai 1 atau 2 bintang{' '}
                  <b>{report.support.distribution[0] + report.support.distribution[1]}</b>
                </div>
              </section>
              <Queue data={report.support} />
              <section className="ops-card">
                <h2>Prioritas bantuan</h2>
                <h3>{report.support.blocked} laporan terhambat</h3>
                <p>
                  Pengguna menandai kendala ini saat pekerjaan tidak bisa dilanjutkan. Nama hanya
                  dibagikan saat pengguna menandai laporan.
                </p>
                <button className="btn" onClick={() => jump('help', 'blocked')}>
                  Periksa laporan <ArrowRight />
                </button>
              </section>
            </div>
          )}
          {section === 'services' && report && <Services report={report} refresh={refresh} />}
        </main>
      </div>
      {sounds && <AdminSounds close={() => editSounds(false)} />}
      {menu && (
        <Sheet title="Admin situs" onClose={() => show(false)}>
          <div className="ops-drawer">{navigation}</div>
        </Sheet>
      )}
    </div>
  )
}

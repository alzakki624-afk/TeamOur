import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Bell,
  BriefcaseBusiness,
  ChevronDown,
  Headphones,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react'
import { AccountTools, type Drafts } from './AccountTools'
import { SiteHelp, siteTime, siteError } from './SiteHelp'
import { useApp } from '../app'
import { api, ApiError } from '../shared'
import { Avatar, Sheet } from '../ui'
import { AppNavigation } from '../display/AppNavigation'
import { playSound, parseSound, soundKey, stopSound } from '../notifications/sound'
import { isQuiet } from '../community/inbox'
import { read } from '../store'
import { sections, type Section, type Jump, type Report } from './siteReport'
import { Overview, Ratings } from './SiteOverview'
import { Services } from './SiteServices'
import { AdminSounds } from './AdminSounds'
import '../styles/briefing.css'
import './site.css'

const keys = Object.keys(sections) as Section[]
type Dialog = 'menu' | 'profile' | 'search' | 'sounds'
function AdminSearch({ jump, close }: { jump: Jump; close: () => void }) {
  const [text, input] = useState('')
  const q = text.trim()
  const results = keys.filter((key) => sections[key][0].toLowerCase().includes(q.toLowerCase()))
  return (
    <Sheet title="Cari di pusat admin" island onClose={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (q) jump('accounts', q)
        }}
      >
        <label className="field">
          Nama, email, atau ID akun
          <input
            type="search"
            value={text}
            maxLength={254}
            placeholder="Cari pengguna atau menu"
            autoComplete="off"
            autoFocus
            onChange={(e) => input(e.target.value)}
          />
        </label>
        {q && (
          <button className="btn primary">
            <Search size={16} />
            Cari pengguna
          </button>
        )}
        {results.map((key) => {
          const [label, Icon] = sections[key]
          return (
            <button type="button" className="nav-item" key={key} onClick={() => jump(key)}>
              <Icon />
              <span>{label}</span>
              <ArrowRight size={15} />
            </button>
          )
        })}
      </form>
    </Sheet>
  )
}

export default function SiteConsole({ onWorkspace }: { onWorkspace: () => void }) {
  const { me, db } = useApp()
  return <AdminSession key={JSON.stringify([me.id, db.id])} onWorkspace={onWorkspace} />
}

function AdminSession({ onWorkspace }: { onWorkspace: () => void }) {
  const { me, go, param, logout, db } = useApp()
  const section: Section = Object.hasOwn(sections, param) ? (param as Section) : 'overview'
  const [title] = sections[section]
  const [report, update] = useState<Report>()
  const [loading, load] = useState(true)
  const [error, fail] = useState('')
  const [dialog, show] = useState<Dialog>()
  const close = () => show(undefined)
  const [version, reload] = useState(0)
  const [manual, refetch] = useState(0)
  const [selection, resetSelection] = useState(0)
  const [query, search] = useState('')
  const [filter, setFilter] = useState('')
  const [newTicket, setNewTicket] = useState(false)
  const [answers] = useState(() => new Map<string, string>())
  const [reasons] = useState<Drafts>(() => new Map())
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

  const refreshAll = () => {
    refresh()
    refetch((v) => v + 1)
  }
  const jump: Jump = (key, value = '') => {
    close()
    if (key === 'help') {
      setNewTicket(false)
      setFilter(value)
    }
    if (key === 'accounts') search(value)
    if (key === section) {
      resetSelection((n) => n + 1)
      main.current?.scrollTo(0, 0)
    }
    go('admin', key === 'overview' ? undefined : key)
  }
  useEffect(() => {
    document.title = title + ' - Admin situs | TeamOur'
    main.current?.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
    if (section === 'help') setNewTicket(false)
    close()
  }, [title, section])
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    load(true)
    api<Report>('site-admin', undefined, signal)
      .then((data) => {
        if (!signal.aborted) {
          update(data)
          fail('')
        }
      })
      .catch((err) => {
        if (signal.aborted) return
        fail(siteError(err))
        if (err instanceof ApiError && [401, 403].includes(err.status)) {
          update(undefined)
          close()
          answers.clear()
          reasons.clear()
        }
      })
      .finally(() => {
        if (!signal.aborted) load(false)
      })
    return () => controller.abort()
  }, [version, section, answers, reasons])
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, 60000)
    const find = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        show('search')
      }
    }
    window.addEventListener('keydown', find)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('keydown', find)
    }
  }, [])
  const pending = report?.support.pending ?? 0
  const personal = (
    <div className="nav-personal">
      <button
        className="nav-item"
        title="Ruang kerja saya"
        aria-label="Ruang kerja saya"
        onClick={onWorkspace}
      >
        <BriefcaseBusiness />
        <span>Ruang kerja saya</span>
      </button>
      <button className="nav-item" title="Keluar" aria-label="Keluar" onClick={logout}>
        <LogOut />
        <span>Keluar</span>
      </button>
    </div>
  )
  const nav = (mobile = false) => (
    <nav className={'nav-list' + (mobile ? ' menu-list' : '')} aria-label="Navigasi admin">
      {keys.map((key) => {
        const [label, Icon] = sections[key]
        return (
          <button
            key={key}
            className={'nav-item' + (section === key ? ' current' : '')}
            title={label}
            aria-current={section === key ? 'page' : undefined}
            onClick={() => jump(key)}
          >
            <Icon />
            <span>{label}</span>{' '}
            {key === 'help' && pending > 0 && (
              <b>
                {pending > 99 ? '99+' : pending}
                <span className="sr-only"> laporan menunggu jawaban</span>
              </b>
            )}
          </button>
        )
      })}
      {personal}
    </nav>
  )
  const profile = (
    <button
      className="profile-name"
      onClick={() => show('profile')}
      title={'Akun ' + me.name}
      aria-haspopup="dialog"
    >
      <Avatar user={me} size={32} />
      <span>{me.name}</span>
      <ChevronDown size={16} />
      <span className="sr-only">Akun saya</span>
    </button>
  )
  return (
    <div className="shell ops-root">
      <a
        className="skip-nav"
        href="#konten"
        onClick={(e) => {
          e.preventDefault()
          main.current?.focus()
        }}
      >
        Lewati ke konten
      </a>
      <AppNavigation
        active={section}
        shortcuts={keys.slice(0, 3).map((key) => ({
          key,
          label: sections[key][0],
          Icon: sections[key][1],
          onClick: () => jump(key),
        }))}
        sidebar={
          <>
            <div className="workspace-select" title="Admin situs">
              <span>
                <ShieldCheck />
              </span>
              <b>Admin situs</b>
            </div>
            {nav()}
          </>
        }
        profile={profile}
        location="Admin situs"
        menuOpen={dialog === 'menu'}
        searchOpen={dialog === 'search'}
        menuLabel="Menu admin"
        searchLabel="Cari di pusat admin"
        homeLabel="Beranda admin TeamOur"
        onHome={() => jump('overview')}
        onSearch={() => show('search')}
        onMenu={() => show('menu')}
        actions={
          <>
            <button
              className="island-assistant"
              aria-label={'Buka laporan masuk, ' + (pending > 99 ? '99+' : pending) + ' menunggu'}
              title="Laporan masuk"
              onClick={() => {
                if (section === 'help') refreshAll()
                jump('help')
              }}
            >
              <Headphones size={17} />
              {pending > 0 && <span>{pending > 99 ? '99+' : pending}</span>}
            </button>
            <button
              className="island-bell"
              aria-label="Suara laporan"
              title="Suara laporan"
              aria-haspopup="dialog"
              onClick={() => show('sounds')}
            >
              <Bell size={17} />
            </button>
          </>
        }
      />
      <main ref={main} className="app-main" id="konten" tabIndex={-1} aria-label={title}>
        <div className="page ops-page">
          <header className="ops-between ops-heading">
            <h1>{title}</h1>
            <div className="ops-controls">
              {report && (
                <small title={siteTime(report.checkedAt)}>
                  Diperbarui{' '}
                  <time dateTime={new Date(report.checkedAt).toISOString()}>
                    {new Date(report.checkedAt).toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                </small>
              )}
              <button
                className="icon-btn"
                title="Perbarui ringkasan"
                aria-label="Perbarui ringkasan"
                onClick={refreshAll}
                disabled={loading}
              >
                <RefreshCw size={17} />
              </button>
            </div>
          </header>
          {newTicket && report && (
            <div className="ops-controls ops-success" role="status">
              <span>Ada laporan baru.</span>
              <button
                className="btn ghost"
                onClick={() => {
                  refetch((v) => v + 1)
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
            <div role="alert" className="card ops-controls">
              <p>
                {error} {report && 'Masih menampilkan data terakhir.'}
              </p>
              <button className="btn" onClick={refreshAll} disabled={loading}>
                Coba lagi
              </button>
            </div>
          )}
          {!report && loading && <p role="status">Memuat data situs...</p>}
          {report && (
            <>
              {section === 'overview' && <Overview report={report} jump={jump} />}
              {section === 'accounts' && (
                <div className="ops-directory">
                  <AccountTools
                    draftStore={reasons}
                    selection={selection}
                    initialQuery={query}
                    refreshVersion={manual}
                    onChanged={refresh}
                  />
                </div>
              )}
              {section === 'help' && (
                <div className="ops-directory">
                  <SiteHelp
                    draftStore={answers}
                    admin
                    selection={selection}
                    initialBlocked={filter === 'blocked'}
                    initialClosed={filter === 'closed'}
                    refreshVersion={manual}
                    onAccount={(id) => jump('accounts', id)}
                    onChanged={refresh}
                  />
                </div>
              )}
              {section === 'ratings' && <Ratings data={report.support} jump={jump} />}
              {section === 'services' && <Services report={report} refresh={refresh} />}
            </>
          )}
        </div>
      </main>
      {dialog === 'menu' && (
        <Sheet menu title="Admin situs" onClose={close}>
          {profile}
          {nav(true)}
        </Sheet>
      )}
      {dialog === 'profile' && (
        <Sheet title="Akun saya" onClose={close}>
          <div className="row">
            <Avatar user={me} size={40} />
            <strong>{me.name}</strong>
          </div>
          <div className="nav-list menu-list">{personal}</div>
        </Sheet>
      )}
      {dialog === 'search' && <AdminSearch jump={jump} close={close} />}
      {dialog === 'sounds' && <AdminSounds close={close} />}
    </div>
  )
}

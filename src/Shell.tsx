import './styles/workTools.css'
import { useTerms } from './display/WorkspaceTerms'
import { createPortal } from 'react-dom'
import { pendingProofs } from './home/dashboardActions'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  lazy,
  Suspense,
  Component,
  type ReactNode,
} from 'react'
import {
  Activity as Pulse,
  Bell,
  MessageCircle,
  ChartNoAxesCombined,
  Layers3,
  ChevronDown,
  Settings as SettingsIcon,
  ClipboardCheck,
  PanelLeftOpen,
  PanelLeftClose,
  FileChartColumn,
  Files,
  FolderKanban,
  House,
  LogOut,
  Menu,
  UserRound,
  Plus,
  Minus,
  Search,
  Settings2,
  ShieldCheck,
  LifeBuoy,
  ShieldAlert,
  Users,
  Building2,
  Check,
  type LucideIcon,
} from 'lucide-react'
import { roleLabel, displayName } from './labels'
import { effectiveReviewer, type Page, type Space } from './model'
import { useApp } from './app'
import { useAdaptive, updateAdaptive } from './display/adaptive'
import { Avatar, Brand, Empty, Sheet, ProjectPicker } from './ui'
import { ThemeButton } from './access/Welcome'
import { useServiceAccount } from './access/SharedAccess'

import { Settings, ProfilePage, Workspace, Team, Activity, Notifications } from './community'
import { Projects, ProjectDetail, MyTasks, EvidenceCenter, WorkSheet } from './work'
import { inboxFor } from './community/inbox'
import { useNoticeSound } from './notifications/useNoticeSound'
import { shared } from './shared'
import { useSyncCenter } from './access/SharedAccess'
import { localAccount } from './access/localAccounts'
import { stats } from './insights/engine'
import { Dashboard, GlobalSearch, ActivityPanel } from './home/Dashboard'
import './styles/shell.css'
import './styles/material.css'
import './styles/island.css'
import { useGlassSelection } from './display/useGlassSelection'
import './styles/controls.css'
import './styles/frame.css'

const Operations = lazy(() =>
  import('./operations/OperationsPanel').then((m) => ({ default: m.OperationsPanel })),
)
const Outcomes = lazy(() => import('./insights/Outcomes').then((m) => ({ default: m.Outcomes })))
const Assistant = lazy(() => import('./chat/Assistant').then((m) => ({ default: m.Assistant })))
const Intelligence = lazy(() => import('./insights').then((m) => ({ default: m.Intelligence })))
const Risks = lazy(() => import('./insights').then((m) => ({ default: m.Risks })))
const Reports = lazy(() => import('./insights').then((m) => ({ default: m.Reports })))

class PageGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <Empty
        title="Halaman belum bisa dibuka"
        description="Muat ulang untuk mengambil versi terbaru. Data yang sudah disimpan tetap ada."
        action={
          <button className="btn primary" onClick={() => location.reload()}>
            Muat ulang halaman
          </button>
        }
      />
    ) : (
      this.props.children
    )
  }
}
const screens = {
  dashboard: Dashboard,
  projects: Projects,
  project: ProjectDetail,
  board: ProjectDetail,
  members: ProjectDetail,
  timeline: ProjectDetail,
  'my-tasks': MyTasks,
  evidence: EvidenceCenter,
  workspace: Workspace,
  team: Team,
  activity: Activity,
  notifications: Dashboard,
  settings: Settings,
  profile: ProfilePage,
  intelligence: Intelligence,
  risks: Risks,
  reports: Reports,
}
type Item = [Page, string, LucideIcon, string?]
const first: Item[] = [
  ['dashboard', 'Beranda', House],
  ['projects', 'Proyek', FolderKanban],
  ['my-tasks', 'Tugas saya', ClipboardCheck],
  ['team', 'Beban tim', Users],
]
const analysis: Item[] = [
  ['intelligence', 'Pusat analisis', ChartNoAxesCombined, 'Analisis'],
  ['risks', 'Risiko', ShieldAlert],
  ['evidence', 'Bukti', Files],
]
const rest: Item[] = [
  ['activity', 'Aktivitas', Pulse],
  ['reports', 'Laporan', FileChartColumn],
]
const SiteConsole = lazy(() => import('./admin/SiteAdmin'))
const SiteHelp = lazy(() => import('./admin/SiteHelp').then((m) => ({ default: m.SiteHelp })))
const settingsItem: Item = ['settings', 'Pengaturan', Settings2]
const profileItem: Item = ['profile', 'Profil saya', UserRound]
const all = [...first, ...analysis, ...rest, profileItem, settingsItem]
type ShellProps = {
  notification?: import('react').ReactNode
  signIn: (id: string, ws: string) => void
  allSpaces: Space[]
  onAdmin?: () => void
}

function Navigation({ mobile = false }: { mobile?: boolean }) {
  const { page, param, go, db, me, project, tasks } = useApp()
  const latest = pendingProofs(db.evidence)
  const reviews =
    mobile && project && !db.archived && ['Aktif', 'Perencanaan'].includes(project.status)
      ? tasks.filter(
          (t) => t.status === 'Ditinjau' && effectiveReviewer(t, latest.get(t.id)?.id) === me.id,
        )
      : []

  const [expanded, setExpanded] = useState(true)
  const list = useRef<HTMLElement>(null)
  const { favorite, rail, size } = useAdaptive()
  const [hint, setHint] = useState<{ label: string; top: number; left: number; right: boolean }>()
  const { values: terms } = useTerms()
  const groupActive = analysis.some(([key]) => key === page)
  const reveal = (node: HTMLElement, label: string) => {
    if (mobile || node.clientWidth > 80) return
    const r = node.getBoundingClientRect()
    const right = r.left > innerWidth / 2
    setHint({ label, top: r.top + r.height / 2, left: right ? r.left - 18 : r.right + 18, right })
  }
  useLayoutEffect(() => {
    const nav = list.current
    if (!nav || mobile) return
    const ensureVisible = () => {
      const active = nav.querySelector<HTMLElement>('.nav-item.current')
      const anchor = active?.offsetHeight
        ? active
        : nav.querySelector<HTMLElement>('.group-toggle[aria-current]')
      if (!anchor || !anchor.offsetHeight) return
      const box = anchor.getBoundingClientRect(),
        port = nav.getBoundingClientRect()
      const scale = port.height / (nav.offsetHeight || 1) || 1
      if (box.top < port.top) nav.scrollTop += (box.top - port.top) / scale - 3
      else if (box.bottom > port.bottom) nav.scrollTop += (box.bottom - port.bottom) / scale + 3
    }
    const edges = () => {
      nav.toggleAttribute('data-above', nav.scrollTop > 2)
      nav.toggleAttribute('data-below', nav.scrollTop + nav.clientHeight < nav.scrollHeight - 2)
    }
    setHint(undefined)
    ensureVisible()
    edges()
    const observer = new ResizeObserver(() => {
      ensureVisible()
      edges()
    })
    observer.observe(nav)
    nav.addEventListener('scroll', edges, { passive: true })
    return () => {
      observer.disconnect()
      nav.removeEventListener('scroll', edges)
    }
  }, [page, param, expanded, mobile, rail, size, terms])
  const status = project ? stats(db, project) : undefined
  const counts: Partial<Record<Page, number>> = {
    risks: status?.risks,
    evidence: status?.pending,
  }
  const item = (entry: Item) => {
    const [key, defaultLabel, Icon] = entry
    const label = terms[key] || defaultLabel
    const active =
      page === key || (key === 'projects' && ['board', 'project', 'timeline', 'members'].includes(page))
    return (
      <button
        key={key}
        className={'nav-item' + (active ? ' current' : '')}
        onClick={() => go(key)}
        aria-current={active ? 'page' : undefined}
        title={terms[key] ? label + ' (' + defaultLabel + ')' : label}
        onFocus={(e) => reveal(e.currentTarget, label)}
        onBlur={() => setHint(undefined)}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') reveal(e.currentTarget, label)
        }}
        onPointerLeave={() => setHint(undefined)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setHint(undefined)
        }}
      >
        <Icon />
        <span>{label}</span> {!!counts[key] && <b>{counts[key]}</b>}
      </button>
    )
  }
  return (
    <>
      {mobile && <Profile />}
      {mobile && reviews.length > 0 && (
        <button className="btn" onClick={() => go('evidence', reviews[0].id)}>
          <Files size={17} /> Tinjau bukti ({reviews.length})
        </button>
      )}
      <button
        className="workspace-select"
        aria-current={page === 'workspace' ? 'page' : undefined}
        onClick={() => go('workspace')}
        title={db.name}
        aria-label={'Ruang kerja ' + db.name}
      >
        <span>
          <Building2 />
        </span>
        <b>{db.name}</b>
        <SettingsIcon size={17} />
      </button>
      <nav
        ref={list}
        onScroll={() => setHint(undefined)}
        className={'nav-list' + (mobile ? ' menu-list' : '')}
        aria-label="Navigasi utama"
      >
        {mobile
          ? [...first, analysis[2], analysis[1], analysis[0]]
              .filter(
                ([key]) => terms[key] || (key !== 'dashboard' && key !== 'projects' && key !== favorite),
              )
              .map(item)
          : first.map(item)}
        {!mobile && (
          <div className="group-nav">
            <button
              className="group-toggle"
              data-active={groupActive}
              aria-current={groupActive && !expanded ? 'page' : undefined}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              <Layers3 />
              <span>Analisis</span>
              {expanded ? <Minus size={16} /> : <Plus size={16} />}
            </button>
            <div className={expanded ? 'nav-sub' : 'nav-sub collapsed'}>{analysis.map(item)}</div>
          </div>
        )}
        {rest.filter(([key]) => !mobile || key !== favorite || terms[key]).map(item)}
        <div className="nav-personal">
          {item(profileItem)}
          {item(settingsItem)}
        </div>
      </nav>
      {hint &&
        createPortal(
          <div
            aria-hidden="true"
            className="rail-hint"
            style={{
              top: hint.top,
              left: hint.left,
              transform: hint.right ? 'translate(-100%,-50%)' : 'translateY(-50%)',
            }}
          >
            {hint.label}
          </div>,
          document.body,
        )}
    </>
  )
}
function Profile() {
  const { open, me } = useApp()
  return (
    <button
      className="profile-name"
      onClick={() => open('account')}
      aria-haspopup="dialog"
      title={'Akun dan profil ' + me.name}
    >
      <Avatar user={me} size={32} />
      <span>{me.name}</span>
      <ChevronDown size={16} />
      <span className="sr-only">Akun saya</span>
    </button>
  )
}

function AskProject() {
  const { open, sheet } = useApp()
  return (
    <button
      type="button"
      className="island-assistant"
      aria-haspopup="dialog"
      aria-expanded={sheet?.type === 'advice'}
      aria-label="Asisten TeamOur AI"
      title="Asisten TeamOur AI"
      onClick={() => open('advice')}
    >
      <MessageCircle size={17} />
      <span aria-hidden="true">AI</span>
    </button>
  )
}

function IslandAlerts({ unread }: { unread: number }) {
  const { open, sheet } = useApp()
  return (
    <button
      className="island-bell"
      aria-haspopup="dialog"
      aria-expanded={sheet?.type === 'notifications'}
      aria-label={unread + ' notifikasi belum dibaca'}
      title="Notifikasi"
      onClick={() => open('notifications')}
    >
      <Bell size={18} />
      {!!unread && <b aria-hidden="true">{unread > 99 ? '99+' : unread}</b>}
    </button>
  )
}

function useCompactHeader() {
  const [small, setSmall] = useState(false)
  useEffect(() => {
    const area = document.getElementById('konten')
    let last = false
    const update = () => {
      const offset = Math.max(window.scrollY, area?.scrollTop ?? 0)
      const next = last ? offset > 40 : offset > 96
      if (next !== last) {
        last = next
        setSmall(next)
      }
    }
    update()
    area?.addEventListener('scroll', update, { passive: true })
    window.addEventListener('scroll', update, { passive: true })
    return () => {
      area?.removeEventListener('scroll', update)
      window.removeEventListener('scroll', update)
    }
  }, [])
  return small
}

function SearchIsland({ unread, small }: { unread: number; small: boolean }) {
  const { open } = useApp()
  return (
    <div className="island" data-compact={small}>
      <button
        className="desk-search"
        aria-label="Cari di ruang kerja"
        aria-keyshortcuts="Control+k Meta+k"
        aria-haspopup="dialog"
        title="Cari di ruang kerja"
        onClick={() => open('search')}
      >
        <Search size={18} />
        <span>
          Cari<span className="island-detail"> di ruang kerja</span>
        </span>
        <kbd aria-hidden="true" data-keys={navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K'} />
      </button>
      <AskProject />
      <IslandAlerts unread={unread} />
    </div>
  )
}

function SideNav() {
  const { go, page, events, me, open, db, project, sheet } = useApp()
  const inbox = inboxFor(events, db, me)
  useNoticeSound(db, me, inbox)
  const unread = inbox.filter((e) => !e.readBy.includes(me.id)).length
  const small = useCompactHeader()
  const { values: terms } = useTerms()
  const header = useRef<HTMLElement>(null)
  const dock = useRef<HTMLElement>(null)
  const selection = useGlassSelection(page)
  const activeShortcut = ['project', 'members', 'timeline', 'board'].includes(page) ? 'projects' : page
  useLayoutEffect(() => {
    const style = document.documentElement.style
    const measure = () => {
      style.setProperty('--header-height', (header.current?.offsetHeight ?? 0) + 'px')
      style.setProperty('--dock-height', (dock.current?.offsetHeight ?? 0) + 'px')
    }
    const observer = new ResizeObserver(measure)
    if (header.current) observer.observe(header.current)
    if (dock.current) observer.observe(dock.current)
    measure()
    return () => {
      observer.disconnect()
      style.removeProperty('--header-height')
      style.removeProperty('--dock-height')
    }
  }, [])
  const { rail, favorite } = useAdaptive()
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 1149px)').matches)
  useEffect(() => {
    const query = matchMedia('(max-width: 1149px)')
    const sync = () => setNarrow(query.matches)
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])
  const compact = rail === 'icons' || (rail === 'auto' && narrow)
  const shortcuts = [first[0], first[1], all.find(([key]) => key === favorite) ?? first[2]]
  const toggle = () => updateAdaptive({ rail: compact ? 'expanded' : 'icons' })
  return (
    <>
      <header className="desk-bar" data-compact={small}>
        <div className="bar-leading">
          <div className="desk-mark">
            <button onClick={() => go('dashboard')} aria-label="Beranda TeamOur">
              <Brand />
            </button>
            <button
              className="icon-btn rail-toggle"
              onClick={toggle}
              aria-label="Ubah lebar sidebar"
              aria-expanded={!compact}
              title={compact ? 'Perluas sidebar' : 'Ringkas sidebar'}
            >
              {compact ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
            </button>
          </div>
          {page === 'dashboard' && project ? (
            <ProjectPicker />
          ) : compact ? (
            <span className="bar-location" title={db.name}>
              {db.name}
            </span>
          ) : null}
        </div>
        <SearchIsland unread={unread} small={small} />
        <div className="bar-trailing">
          <ThemeButton compact />
          <Profile />
        </div>
      </header>
      <aside className="app-sidebar glass">
        <Navigation />
      </aside>
      <header ref={header} className="mobile-header" data-compact={small}>
        <button onClick={() => go('dashboard')} aria-label="Beranda TeamOur">
          <Brand />
        </button>
        <div className="row">
          <div className="island" data-compact={small}>
            <AskProject />
            <IslandAlerts unread={unread} />
          </div>
          <ThemeButton compact />
          <button
            className="icon-btn menu-trigger"
            aria-label="Lainnya"
            title="Lainnya"
            aria-expanded={sheet?.type === 'menu'}
            aria-haspopup="dialog"
            data-current={
              !shortcuts.some(([key]) => key === page) &&
              !['project', 'members', 'timeline', 'board'].includes(page)
            }
            onClick={() => open('menu')}
          >
            <Menu size={21} />
          </button>
        </div>
      </header>
      <nav ref={dock} className="mobile-nav" data-compact={small} aria-label="Menu ponsel">
        <div className="mobile-links">
          {shortcuts.map(([key, label, Icon, short]) => (
            <button
              key={key}
              title={terms[key] || short || label}
              aria-current={key === activeShortcut ? 'page' : undefined}
              onClick={() => go(key)}
            >
              {key === activeShortcut && (
                <span className="glass-lens" aria-hidden="true" ref={selection} />
              )}
              <Icon size={19} />
              <span>{terms[key] || short || label}</span>
            </button>
          ))}
        </div>
        <button
          className="mobile-search"
          aria-expanded={sheet?.type === 'search'}
          aria-label="Cari di ruang kerja"
          aria-haspopup="dialog"
          onClick={() => open('search')}
        >
          <Search size={21} />
        </button>
      </nav>
    </>
  )
}
function Account({ signIn, allSpaces, onAdmin }: ShellProps) {
  const { db, me, logout, close, go, open } = useApp()
  const service = useServiceAccount()
  const personal = (
    <div className="account-actions">
      {onAdmin && (
        <button className="btn" onClick={onAdmin}>
          <ShieldCheck size={17} />
          Kembali ke pusat admin
        </button>
      )}
      <button className="btn" onClick={() => go('profile')}>
        <UserRound size={17} /> Profil saya
      </button>
      {service?.siteHelp && !service.siteAdmin && (
        <button className="btn" onClick={() => open('site-help')}>
          <LifeBuoy size={17} />
          Bantuan admin situs
        </button>
      )}
      <button className="btn" onClick={() => open('operations')}>
        <Settings2 size={17} /> Alat kerja
      </button>
      <button className="btn" onClick={() => go('settings')}>
        <Settings2 size={17} /> Pengaturan
      </button>
    </div>
  )
  const [id, select] = useState(db.id)
  if (shared || !localAccount || (allSpaces.length === 1 && db.users.length === 1))
    return (
      <Sheet title="Akun saya" onClose={close}>
        <h3>{me.name}</h3>
        <p>
          {roleLabel(me.role)} di {db.name}
        </p>
        {personal}
        <button className="btn" onClick={logout}>
          <LogOut /> Keluar
        </button>
      </Sheet>
    )
  const space = allSpaces.find((s) => s.id === id) ?? db
  return (
    <Sheet
      title="Akun saya"
      onClose={close}
      footer={
        <button className="btn ghost" onClick={logout}>
          <LogOut />
          Keluar
        </button>
      }
    >
      {allSpaces.length > 1 && (
        <label className="field">
          Ruang kerja
          <select value={space.id} onChange={(e) => select(e.target.value)}>
            {allSpaces.map((s) => (
              <option value={s.id} key={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {personal}
      <h3>Pilih profil lokal</h3>
      {space.users
        .filter((u) => !u.pending)
        .map((u) => (
          <button
            key={u.id}
            className="member-account"
            aria-current={me.id === u.id && db.id === space.id ? 'true' : undefined}
            onClick={() => signIn(u.id, space.id)}
          >
            <Avatar user={u} />
            <span>
              {displayName(u, space.users)}
              <small>{roleLabel(u.role)}</small>
            </span>
            {me.id === u.id && id === db.id && <Check aria-label="Akun aktif" />}
          </button>
        ))}
    </Sheet>
  )
}

function ShortcutGuide({ close }: { close: () => void }) {
  const { disableHelp } = useAdaptive()
  return (
    <Sheet title="Pintasan" onClose={close}>
      <div className="stack">
        <p>
          <kbd>{navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'} + K</kbd> Cari di ruang kerja
        </p>
        <p>
          <kbd>Tab</kbd> Beralih ke kontrol berikutnya
        </p>
        <p>
          <kbd>Shift + Tab</kbd> Kembali ke kontrol sebelumnya
        </p>
        <p>
          <kbd>Esc</kbd> Tutup panel
        </p>
        <label className="row">
          <input
            type="checkbox"
            checked={!disableHelp}
            onChange={(e) => updateAdaptive({ disableHelp: !e.target.checked })}
          />{' '}
          Buka panduan dengan tombol <kbd>?</kbd>
        </label>
      </div>
    </Sheet>
  )
}
export function Shell(props: ShellProps) {
  const admin = useServiceAccount()?.siteAdmin === true
  const { page, go, me } = useApp()
  const [workspace, setWorkspace] = useState(false)
  const consoleMode = admin && (page === 'admin' || !workspace)
  useEffect(() => {
    if (consoleMode && page !== 'admin') go('admin', undefined, true)
    if (!admin && page === 'admin') go('dashboard', undefined, true)
    if (!admin || page === 'admin') setWorkspace(false)
  }, [admin, page, consoleMode, go])
  if (consoleMode)
    return (
      <PageGuard key={me.id}>
        <Suspense fallback={<main role="status">Memuat pusat admin...</main>}>
          <SiteConsole
            onWorkspace={() => {
              setWorkspace(true)
              go('dashboard')
            }}
          />
        </Suspense>
        {props.notification}
      </PageGuard>
    )
  if (page === 'admin') return null
  return <WorkspaceShell {...props} onAdmin={admin ? () => go('admin') : undefined} />
}

function WorkspaceShell(props: ShellProps) {
  const service = useServiceAccount()
  const { sheet, page, param, db, me, project, open, close, go } = useApp()
  const { disableHelp } = useAdaptive()
  const [shortcuts, showShortcuts] = useState(false)
  const Screen = page !== 'admin' && Object.hasOwn(screens, page) ? screens[page] : null
  const routeSpace = new URLSearchParams(location.hash.split('?')[1]).get('space')
  const missing =
    ((['project', 'members', 'timeline', 'board'].includes(page) ||
      (page === 'reports' && !!param && !['review', 'plan'].includes(param))) &&
      !project) ||
    (page === 'board' && !!routeSpace && db.id !== routeSpace)
  const denied = missing && db.projects.some((p) => p.id === param)
  useEffect(() => {
    const sections: Partial<Record<Page, string>> = {
      board: 'Papan',
      project: 'Ringkasan',
      members: 'Anggota proyek',
      timeline: 'Linimasa',
    }
    document.title =
      (sections[page] && project
        ? sections[page] + ' - ' + project.name
        : (all.find((i) => i[0] === page)?.[1] ??
          (page === 'workspace' ? db.name : 'Halaman tidak ditemukan'))) + ' | TeamOur'
    const shortcut = (e: KeyboardEvent) => {
      if (
        e.key === '?' &&
        !disableHelp &&
        !e.repeat &&
        !e.isComposing &&
        !e.ctrlKey &&
        !e.metaKey &&
        !(e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]') &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        showShortcuts(true)
        return
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        open('search')
      }
    }
    const show = () => showShortcuts(true)
    addEventListener('teamour-shortcuts', show)
    addEventListener('keydown', shortcut)
    return () => {
      removeEventListener('keydown', shortcut)
      removeEventListener('teamour-shortcuts', show)
    }
  }, [page, project, db.name, disableHelp, open])
  return (
    <div className={'shell' + (page === 'dashboard' ? ' on-home' : '')}>
      <a
        href="#konten"
        className="skip-nav"
        onClick={(e) => {
          e.preventDefault()
          document.querySelector<HTMLElement>('#konten')?.focus()
        }}
      >
        Ke konten utama
      </a>
      <SideNav />
      {props.notification}
      <main className="app-main" id="konten" tabIndex={-1}>
        <SyncNotice />
        {db.archived && (
          <div className="archive-banner">
            Ruang kerja diarsipkan. Perubahan proyek dinonaktifkan.{' '}
            <button className="text-link" onClick={() => go('workspace')}>
              Lihat ruang kerja
            </button>
          </div>
        )}
        {Screen && !missing ? (
          <PageGuard key={page}>
            <Suspense
              fallback={
                <div className="route-loading" role="status">
                  Memuat halaman
                  <span className="loading-track" />
                </div>
              }
            >
              <Screen
                key={
                  db.id +
                  me.id +
                  page +
                  (['risks', 'team', 'workspace', 'evidence'].includes(page) ? '' : param)
                }
              />
            </Suspense>
          </PageGuard>
        ) : (
          <Empty
            title={denied ? 'Anda tidak punya akses ke halaman ini' : 'Halaman tidak ditemukan'}
            description={
              'Anda sedang membuka ' +
              db.name +
              ' sebagai ' +
              me.name +
              '. Periksa akun aktif atau minta akses kepada pengelola.'
            }
            action={
              <div className="daily-actions">
                <button className="btn primary" onClick={() => go('projects')}>
                  Lihat proyek saya
                </button>
                <button className="btn" onClick={() => open('account')}>
                  Periksa akun
                </button>
                <button className="btn ghost" onClick={() => go('dashboard')}>
                  Kembali ke beranda
                </button>
              </div>
            }
          />
        )}
      </main>
      {sheet?.type === 'menu' && (
        <Sheet title="Menu" menu onClose={close}>
          <Navigation mobile />
        </Sheet>
      )}
      {sheet?.type === 'site-help' && service?.siteHelp && (
        <Sheet title="Bantuan admin situs" onClose={close}>
          <Suspense fallback={<p role="status">Memuat bantuan...</p>}>
            <SiteHelp admin={false} key={me.id} />
          </Suspense>
        </Sheet>
      )}
      {(sheet?.type === 'operations' || sheet?.type === 'outcomes') && (
        <Sheet title={sheet.type === 'operations' ? 'Alat kerja' : 'Evaluasi proyek'} onClose={close}>
          <div className="tool-desk">
            <Suspense fallback={<p role="status">Memuat alat...</p>}>
              {sheet.type === 'operations' ? (
                <Operations key={db.id + me.id} />
              ) : (
                <Outcomes key={project?.id} />
              )}
            </Suspense>
          </div>
        </Sheet>
      )}
      {sheet?.type === 'advice' && (
        <PageGuard>
          <Suspense
            fallback={
              <div role="status" className="toast">
                Membuka asisten...
              </div>
            }
          >
            <Assistant key={db.id + '.' + me.id + '.' + project?.id} />
          </Suspense>
        </PageGuard>
      )}
      {sheet?.type === 'notifications' && <Notifications key={db.id + '.' + me.id} />}
      {sheet?.type === 'account' && <Account {...props} />}
      {sheet?.type === 'search' && <GlobalSearch />}
      {sheet?.type === 'activity' && (
        <Sheet title="Aktivitas tim" onClose={close}>
          <ActivityPanel compact />
        </Sheet>
      )}
      {shortcuts && <ShortcutGuide close={() => showShortcuts(false)} />}
      <WorkSheet />
    </div>
  )
}

function SyncNotice() {
  const sync = useSyncCenter()
  if (!sync || (!sync.count && !sync.issue)) return null
  return (
    <button className="unsaved-notice" onClick={sync.open}>
      {sync.count ? 'Perubahan belum tersimpan (' + sync.count + ')' : 'Sinkronisasi tertunda'}
      <strong>Periksa</strong>
    </button>
  )
}

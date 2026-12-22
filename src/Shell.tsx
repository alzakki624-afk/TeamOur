import { useEffect, useState } from 'react'
import {
  Activity as Pulse,
  ArrowLeftRight,
  Bell,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronsUpDown,
  ClipboardCheck,
  Ellipsis,
  FileChartColumn,
  Files,
  FolderKanban,
  House,
  LogOut,
  Menu,
  Search,
  Settings2,
  ShieldAlert,
  Users,
  Building2,
  Check,
  type LucideIcon,
} from 'lucide-react'
import { useApp } from './app'
import { Avatar, Brand, Empty, Sheet } from './ui'
import { ThemeButton } from './Welcome'
import { type Page, type Space } from './model'
import { Settings, Workspace, Team, Activity, Notifications } from './community'
import { Projects, ProjectDetail, MyTasks, EvidenceCenter, WorkSheet } from './work'
import { Intelligence, Risks, Reports } from './insights'
import { inboxFor } from './community/inbox'
import { shared } from './shared'
import { stats } from './insights/engine'
import { Dashboard, GlobalSearch, ActivityPanel } from './Dashboard'
import './styles/shell.css'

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
  notifications: Notifications,
  settings: Settings,
  intelligence: Intelligence,
  risks: Risks,
  reports: Reports,
}
type Item = [Page, string, LucideIcon, string?]
const first: Item[] = [
  ['dashboard', 'Dasbor', House],
  ['projects', 'Proyek', FolderKanban],
  ['my-tasks', 'Tugas saya', ClipboardCheck, 'Tugas'],
  ['team', 'Tim', Users],
]
const analysis: Item[] = [
  ['intelligence', 'Pusat analisis', ChartNoAxesCombined, 'Analisis'],
  ['risks', 'Risiko', ShieldAlert],
  ['evidence', 'Bukti', Files],
]
const rest: Item[] = [
  ['activity', 'Aktivitas', Pulse],
  ['reports', 'Laporan', FileChartColumn],
  ['notifications', 'Notifikasi', Bell, 'Notifikasi'],
  ['settings', 'Pengaturan', Settings2, 'Pengaturan'],
]
const all = [...first, ...analysis, ...rest]
type ShellProps = { signIn: (id: string, ws: string) => void; allSpaces: Space[] }

function Navigation({ mobile = false }: { mobile?: boolean }) {
  const { page, go, me, open, events, db, project } = useApp()
  const [expanded, setExpanded] = useState(true)
  const status = project ? stats(db, project) : undefined
  const counts: Partial<Record<Page, number>> = {
    notifications: inboxFor(events, db, me).filter((e) => !e.readBy.includes(me.id)).length,
    risks: status?.risks,
    evidence: status?.pending,
  }
  const item = ([key, label, Icon, short]: Item) => {
    const active =
      page === key || (key === 'projects' && ['board', 'project', 'timeline', 'members'].includes(page))
    return (
      <button
        key={key}
        className={'nav-item' + (active ? ' current' : '')}
        onClick={() => go(key)}
        aria-current={active ? 'page' : undefined}
        title={label}
      >
        <Icon />
        <span>{label}</span>
        <span className="rail-label">{short ?? label}</span>
        {!!counts[key] && <b>{counts[key]}</b>}
      </button>
    )
  }
  return (
    <>
      <button
        className="workspace-select"
        onClick={() => go('workspace')}
        title={db.name}
        aria-label={'Ruang kerja ' + db.name}
      >
        <span>
          <Building2 />
        </span>
        <b>{db.name}</b>
        <ChevronsUpDown size={17} />
      </button>
      <nav className={'nav-list' + (mobile ? ' menu-list' : '')} aria-label="Navigasi utama">
        {!mobile && page !== 'dashboard' && (
          <button
            className="nav-item search-shortcut"
            onClick={() => open('search')}
            title="Cari di ruang kerja (Ctrl+K)"
          >
            <Search />
            <span>Cari di ruang kerja</span>
            <span className="rail-label">Cari</span>
          </button>
        )}
        {first.map(item)}
        <div className="group-nav">
          <button
            className="group-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            Analisis <ChevronDown size={17} />
          </button>
          <div className={expanded ? 'nav-sub' : 'nav-sub collapsed'}>{analysis.map(item)}</div>
        </div>
        {rest.map(item)}
      </nav>
      <div className="nav-profile">
        <button
          className="profile-name row"
          onClick={() => open('account')}
          title={(shared ? 'Akun saya, ' : 'Ganti akun demo, saat ini ') + me.name}
        >
          <Avatar user={me} />
          <span>
            <strong>{me.name}</strong>
            <span>{me.role}</span>
          </span>
          <span className="sr-only">{shared ? 'Akun saya' : 'Ganti akun demo'}</span>
          <Ellipsis />
        </button>
        <button className="btn" onClick={() => open('account')}>
          <ArrowLeftRight size={17} />
          {shared ? 'Akun saya' : 'Ganti akun demo'}
        </button>
      </div>
    </>
  )
}
function SideNav() {
  const { go, page, events, me, open, db } = useApp()
  const unread = inboxFor(events, db, me).filter((e) => !e.readBy.includes(me.id)).length
  const shortcuts = [...first.slice(0, 3), analysis[1]]
  return (
    <>
      <aside className="app-sidebar glass">
        <header>
          <button onClick={() => go('dashboard')} aria-label="Dasbor TeamOur">
            <Brand />
          </button>
          <ThemeButton compact />
        </header>
        <Navigation />
      </aside>
      <header className="mobile-header">
        <button onClick={() => go('dashboard')} aria-label="Dasbor TeamOur">
          <Brand />
        </button>
        <div className="row">
          <button className="icon-btn" aria-label="Cari di ruang kerja" onClick={() => open('search')}>
            <Search />
          </button>
          <button
            className="icon-btn bell"
            aria-label={unread + ' notifikasi belum dibaca'}
            onClick={() => go('notifications')}
          >
            <Bell />
            {!!unread && <i />}
          </button>
          <ThemeButton compact />
        </div>
      </header>
      <nav className="mobile-nav" aria-label="Menu ponsel">
        {shortcuts.map(([key, label, Icon, short]) => (
          <button
            key={key}
            aria-current={
              key === page ||
              (key === 'projects' && ['project', 'members', 'timeline', 'board'].includes(page))
                ? 'page'
                : undefined
            }
            onClick={() => go(key)}
          >
            <Icon />
            {short || label}
          </button>
        ))}
        <button
          onClick={() => open('menu')}
          aria-current={
            !shortcuts.some((item) => item[0] === page) &&
            !['project', 'members', 'timeline', 'board'].includes(page)
              ? 'page'
              : undefined
          }
        >
          <Menu />
          Lainnya
        </button>
      </nav>
    </>
  )
}
function Account({ signIn, allSpaces }: ShellProps) {
  const { db, me, logout, close } = useApp()
  const [id, select] = useState(db.id)
  if (shared)
    return (
      <Sheet title="Akun saya" onClose={close}>
        <h3>{me.name}</h3>
        <p>
          {me.role} di {db.name}
        </p>
        <button className="btn" onClick={logout}>
          <LogOut /> Keluar
        </button>
      </Sheet>
    )
  const space = allSpaces.find((s) => s.id === id) ?? db
  return (
    <Sheet
      title="Ganti akun demo"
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
      <p>Pilih akun untuk mencoba peran lain. Perubahan di ruang kerja ini akan tetap tersimpan.</p>
      {space.users.map((u) => (
        <button key={u.id} className="demo-account" onClick={() => signIn(u.id, space.id)}>
          <Avatar user={u} />
          <span>
            {u.name}
            <small>{u.role}</small>
          </span>
          {me.id === u.id && id === db.id && <Check aria-label="Akun aktif" />}
        </button>
      ))}
    </Sheet>
  )
}

export function Shell(props: ShellProps) {
  const { sheet, page, param, db, me, project, open, close, go } = useApp()
  const Screen = Object.hasOwn(screens, page) ? screens[page] : null
  const missing = ['project', 'members', 'timeline', 'board'].includes(page) && !project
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
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        open('search')
      }
    }
    addEventListener('keydown', shortcut)
    return () => removeEventListener('keydown', shortcut)
  }, [page, project, db.name])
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
      <main className="app-main" id="konten" tabIndex={-1}>
        {db.archived && (
          <div className="archive-banner">
            Ruang kerja diarsipkan. Perubahan proyek dinonaktifkan.{' '}
            <button className="text-link" onClick={() => go('workspace')}>
              Lihat ruang kerja
            </button>
          </div>
        )}
        {Screen && !missing ? (
          <Screen key={db.id + me.id + page + (page === 'risks' ? '' : param)} />
        ) : (
          <Empty
            title={denied ? 'Anda tidak punya akses ke halaman ini' : 'Halaman tidak ditemukan'}
            action={
              <button className="btn primary" onClick={() => go('dashboard')}>
                Kembali ke dasbor
              </button>
            }
          />
        )}
      </main>
      {sheet?.type === 'menu' && (
        <Sheet title="Menu" onClose={close}>
          <Navigation mobile />
        </Sheet>
      )}
      {sheet?.type === 'account' && <Account {...props} />}
      {sheet?.type === 'search' && <GlobalSearch />}
      {sheet?.type === 'activity' && (
        <Sheet title="Aktivitas tim" onClose={close}>
          <ActivityPanel compact />
        </Sheet>
      )}
      <WorkSheet />
    </div>
  )
}

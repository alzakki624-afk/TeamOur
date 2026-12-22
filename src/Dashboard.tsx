import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ListFilter,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  FileCheck2,
  FileText,
  FolderKanban,
  History,
  Plus,
  Search as Magnifier,
  ShieldAlert,
  SlidersHorizontal,
  UsersRound,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useApp } from './app'
import { Avatar, Empty, ProjectPicker, Search, Sheet } from './ui'
import { ago, type Status } from './model'
import { load, stats, risksFor, affected, dueLabel, delaying, pendingRevision } from './insights/engine'
import { read, remember } from './store'
import './styles/dashboard.css'

export function ActivityPanel({ compact = false }: { compact?: boolean }) {
  const { db, events, go, showEvent, me, project } = useApp()
  const [query, search] = useState('')
  const user = (id: string) => [...db.users, ...(db.formerUsers ?? [])].find((u) => u.id === id)
  const filtered = events
    .filter((e) => !project || e.projectId === project.id)
    .filter((e) =>
      (user(e.userId)?.name + ' ' + e.text).toLowerCase().includes(query.trim().toLowerCase()),
    )
  return (
    <div className="recent">
      <div className="feed-title">
        {!compact && <h2>Aktivitas proyek</h2>}
        <button className="text-link" onClick={() => go('activity', project?.id)}>
          Lihat semua
        </button>
      </div>
      <Search value={query} onChange={search} placeholder="Cari aktivitas" />
      <div className="feed">
        {filtered.slice(0, query ? 12 : 4).map((event) => {
          const actor = user(event.userId)
          const file =
            event.kind === 'Bukti' && event.text.startsWith('mengirim')
              ? db.tasks.find((t) => t.id === event.taskId)
              : null
          return (
            <button className="feed-event" key={event.id} onClick={() => showEvent(event)}>
              <span className="feed-actor">
                <Avatar user={actor} size={34} />
                <b>{actor?.name}</b>
                <span>{ago(event.at)}</span>
                {!event.readBy.includes(me.id) && <i role="img" aria-label="Belum dibaca" />}
              </span>
              <span className="feed-desc">
                {event.text.charAt(0).toUpperCase() + event.text.slice(1)}
              </span>
              {file && (
                <span className="document-preview">
                  <span>
                    <FileText size={22} />
                    {db.evidence.find((e) => e.taskId === file.id && e.userId === event.userId)?.type ||
                      'Bukti'}{' '}
                    · {file.title}
                  </span>
                </span>
              )}
            </button>
          )
        })}
        {!filtered.length && (
          <Empty
            title={query ? 'Tidak ada hasil' : 'Belum ada aktivitas'}
            description={
              query ? 'Coba nama anggota atau tugas lain.' : 'Perubahan proyek Anda akan muncul di sini.'
            }
            action={
              query ? (
                <button className="btn" onClick={() => search('')}>
                  Hapus pencarian
                </button>
              ) : null
            }
          />
        )}
      </div>
    </div>
  )
}
function PrimaryAction() {
  const { project, canManage, open, go } = useApp()
  if (!canManage)
    return (
      <button className="btn primary" onClick={() => go('my-tasks')}>
        Lihat tugas saya <ArrowRight />
      </button>
    )
  if (!project)
    return (
      <button className="btn primary" onClick={() => open('create-project')}>
        <Plus />
        Buat proyek
      </button>
    )
  if (project.status === 'Selesai')
    return (
      <button className="btn primary" onClick={() => go('reports')}>
        <FileText />
        Lihat laporan
      </button>
    )
  return (
    <button className="btn primary" onClick={() => open('create-task', project.id)}>
      <Plus /> Buat tugas
    </button>
  )
}
function FocusCard({
  title,
  body,
  icon: Icon,
  onClick,
  variant,
}: {
  title: string
  body: string
  icon: LucideIcon
  onClick: () => void
  variant: string
}) {
  return (
    <button className="focus-card glass" onClick={onClick}>
      <span className={'focus-icon ' + variant}>
        <Icon size={26} />
      </span>
      <span className="focus-arrow">
        <ChevronRight size={18} />
      </span>
      <strong>{title}</strong>
      <span className="muted">{body}</span>
    </button>
  )
}
function Overview() {
  const { project, go, db, me, tasks, open, canManage } = useApp()
  if (!project)
    return (
      <Empty
        title="Belum ada proyek"
        description="Mulai dari proyek pertama di ruang kerja ini."
        action={
          canManage ? (
            <button className="btn" onClick={() => open('create-project')}>
              Buat proyek
            </button>
          ) : (
            <button className="btn" onClick={() => go('workspace')}>
              Lihat ruang kerja
            </button>
          )
        }
      />
    )
  const s = stats(db, project)
  const waiting = tasks.find((t) => t.status === 'Ditinjau' && t.reviewer === me.id)
  const mine = tasks
    .filter(
      (t) =>
        t.assignee === me.id &&
        !['Terverifikasi', 'Ditinjau', 'Terhambat'].includes(t.status) &&
        t.deps.every((id) => tasks.find((a) => a.id === id)?.status === 'Terverifikasi'),
    )
    .sort(
      (a, b) =>
        Number(pendingRevision(db, b)) - Number(pendingRevision(db, a)) || a.due.localeCompare(b.due),
    )[0]
  const source = tasks
    .filter(delaying)
    .map((task) => ({
      task,
      count: affected(
        tasks.filter((t) => t.status !== 'Terverifikasi'),
        task.id,
      ).length,
    }))
    .sort((a, b) => b.count - a.count)[0]
  const blocked = tasks.filter((t) => t.status === 'Terhambat')
  const overloaded = db.users
    .filter((u) => project.members.includes(u.id))
    .map((u) => ({ ...u, ...load(db, u, project) }))
    .filter((u) => u.overload && u.projectHours > 0)
    .sort((a, b) => Number(!b.capacity) - Number(!a.capacity) || b.percent - a.percent)[0]
  const completed = project.status === 'Selesai'
  const metric = (label: string, value: string, detail: string, action: () => void, tone = '') => (
    <button className={tone} onClick={action}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </button>
  )
  const summary = completed
    ? 'Proyek selesai. Laporan akhir sudah tersedia.'
    : !tasks.length
      ? 'Belum ada tugas di proyek ini.'
      : !canManage && mine
        ? mine.title + ' jatuh tempo ' + dueLabel(mine) + '.'
        : source
          ? source.task.title +
            (source.count ? ' menahan ' + source.count + '\u00a0tugas' : ' perlu diperiksa') +
            '. Tenggat ' +
            dueLabel(source.task) +
            '.'
          : waiting
            ? waiting.title + ' siap Anda tinjau.'
            : s.verified + ' dari ' + tasks.length + ' tugas terverifikasi.'
  const action = completed
    ? (['Lihat laporan', () => go('reports')] as const)
    : !tasks.length
      ? null
      : !canManage && mine
        ? ([
            pendingRevision(db, mine) ? 'Perbaiki hasil kerja' : 'Lanjutkan tugas',
            () => open('task', mine.id),
          ] as const)
        : source
          ? (['Lihat dampak', () => go('intelligence')] as const)
          : waiting
            ? (['Tinjau bukti', () => go('evidence', waiting.id)] as const)
            : (['Buka papan', () => go('board', project.id)] as const)
  return (
    <>
      <section className="salutation">
        <img className="emblem" src="./mark.svg" alt="" />
        <h1>
          Halo, <span>{me.name.split(' ')[0]}</span>
        </h1>
        <p className="today-summary">{summary}</p>
        <div className="daily-actions">
          {action && (
            <button className="btn primary" onClick={action[1]}>
              {action[0]} <ArrowRight size={17} />
            </button>
          )}
          {!completed && (
            <div className="compact-actions">
              <PrimaryAction />
            </div>
          )}
        </div>
      </section>
      {tasks.length > 0 ? (
        <>
          <section aria-label="Ringkasan proyek" className="metrics glass">
            {metric('Kesehatan', s.health + '/100', s.healthLabel, () => go('project', project.id))}
            {metric('Terverifikasi', s.progress + '%', 'Target ' + s.plan + '%', () => go('reports'))}
            {metric(
              'Terhambat',
              String(s.blocked),
              'Dari ' + tasks.length + ' tugas',
              () =>
                blocked.length === 1
                  ? open('task', blocked[0].id)
                  : blocked.length
                    ? open('search', 'blocked')
                    : go('board', project.id),
              s.blocked ? 'warn' : '',
            )}
            {metric(
              'Bukti masuk',
              String(s.pending),
              s.pending ? 'Menunggu tinjauan' : 'Tidak ada antrean',
              () => go('evidence'),
            )}
          </section>
          <section className="focus-grid" aria-label="Langkah berikutnya">
            {canManage ? (
              <FocusCard
                title={waiting ? 'Tinjau bukti' : 'Pusat bukti'}
                body={
                  waiting
                    ? waiting.title + ' menunggu keputusan'
                    : s.pending
                      ? s.pending + ' bukti dalam antrean'
                      : 'Lihat riwayat hasil kerja'
                }
                icon={FileCheck2}
                variant="proof"
                onClick={() => go('evidence', waiting?.id)}
              />
            ) : (
              <FocusCard
                title="Tugas saya"
                body={mine ? mine.title : 'Lihat tugas dan hasil kerja'}
                icon={FileCheck2}
                variant="proof"
                onClick={() => go('my-tasks')}
              />
            )}
            <FocusCard
              title="Cek risiko"
              body={
                s.risks
                  ? s.risks + ' risiko masih aktif'
                  : Object.values(db.risks).some((r) => r.projectId === project.id)
                    ? 'Semua risiko selesai'
                    : 'Tidak ada risiko terdeteksi'
              }
              icon={ShieldAlert}
              variant="risk"
              onClick={() => go('risks')}
            />
            <FocusCard
              title="Beban 7 hari"
              body={
                overloaded
                  ? overloaded.name +
                    (overloaded.capacity
                      ? ' memakai ' + overloaded.percent + '% kapasitas'
                      : ' sedang tidak tersedia')
                  : 'Lihat kapasitas tim'
              }
              icon={UsersRound}
              variant="team"
              onClick={() => go('team', overloaded?.id)}
            />
          </section>
        </>
      ) : (
        <section className="empty-project glass stack">
          <h2>Ringkasan belum tersedia</h2>
          <p className="muted">Progres dan risiko akan dihitung setelah ada tugas.</p>
          <button className="btn" onClick={() => go('project', project.id)}>
            Buka proyek <ChevronRight />
          </button>
        </section>
      )}
    </>
  )
}
const statuses: Status[] = [
  'Belum mulai',
  'Dikerjakan',
  'Ditinjau',
  'Perlu revisi',
  'Terhambat',
  'Terverifikasi',
]
function SearchBar() {
  const { open } = useApp()
  return (
    <div className="command glass">
      <button className="search-start" onClick={() => open('search')}>
        <Magnifier /> Cari di ruang kerja{' '}
        <kbd>{navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K'}</kbd>
      </button>
      <button className="btn ghost" onClick={() => open('search', 'project')}>
        <ListFilter size={18} /> Filter
      </button>
    </div>
  )
}
export function GlobalSearch() {
  const { db, projects, close, open, go, sheet, selectProject, me, project: current } = useApp()
  const key = 'teamour.search.' + db.id + '.' + me.id
  const saved = read(key, true).split('\n')
  const blocked = sheet?.id === 'blocked'
  const [q, change] = useState(blocked ? '' : saved[0] || '')
  const [project, choose] = useState(
    blocked ? current?.id || '' : projects.some((p) => p.id === saved[1]) ? saved[1] : '',
  )
  const [member, filter] = useState(!blocked && db.users.some((u) => u.id === saved[2]) ? saved[2] : '')
  const [state, status] = useState(blocked ? 'Terhambat' : saved[3] || '')
  const [filters, setFilters] = useState(!!sheet?.id || !!(project || member || state))
  const [limit, more] = useState(8)
  useEffect(() => {
    remember(key, [q, project, member, state].join('\n'), true)
  }, [key, q, project, member, state])
  const match = (value: string) => value.toLowerCase().includes(q.trim().toLowerCase())
  const scope = projects.filter((p) => p.status !== 'Diarsipkan' && (!project || p.id === project))
  const people = db.users.filter((u) => !project || scope.some((p) => p.members.includes(u.id)))
  const results: { id: string; title: string; meta: string; icon: LucideIcon; action: () => void }[] = []
  if (!state && !member) {
    for (const p of scope)
      if (match(p.name))
        results.push({
          id: p.id,
          title: p.name,
          meta: 'Proyek',
          icon: FolderKanban,
          action: () => go('project', p.id),
        })
    for (const u of people)
      if (match(u.name))
        results.push({
          id: u.id,
          title: u.name,
          meta: u.role,
          icon: UsersRound,
          action: () => {
            if (project) selectProject(project)
            go('team', u.id)
          },
        })
  }
  for (const p of scope) {
    for (const t of db.tasks.filter(
      (t) =>
        t.projectId === p.id &&
        (!member || t.assignee === member) &&
        (!state || t.status === state) &&
        match(t.title),
    ))
      results.push({
        id: t.id,
        title: t.title,
        meta: p.name + ' / ' + t.status,
        icon: CircleCheck,
        action: () => {
          open('task', t.id)
        },
      })
    if (!member && !state)
      for (const r of risksFor(db, p).filter((r) => r.active && match(r.title)))
        results.push({
          id: r.id,
          title: r.title,
          meta: 'Risiko / ' + p.name,
          icon: ShieldAlert,
          action: () => {
            selectProject(p.id)
            go('risks', r.id)
          },
        })
  }
  useEffect(() => {
    document
      .querySelector<HTMLElement>('.finder ' + (sheet?.id && !blocked ? '#filter-' + sheet.id : 'input'))
      ?.focus()
  }, [sheet?.id])
  return (
    <Sheet title="Cari di ruang kerja" onClose={close}>
      <div className="finder stack">
        <Search value={q} onChange={change} placeholder="Cari di ruang kerja" />
        <button className="btn" aria-expanded={filters} onClick={() => setFilters(!filters)}>
          <SlidersHorizontal /> Filter {[project, member, state].filter(Boolean).length || ''}
        </button>
        {filters && (
          <div className="filter-set">
            <label className="field">
              Proyek
              <select
                id="filter-project"
                value={project}
                onChange={(e) => {
                  choose(e.target.value)
                  filter('')
                }}
              >
                <option value="">Semua</option>
                {projects
                  .filter((p) => p.status !== 'Diarsipkan')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              Status
              <select id="filter-status" value={state} onChange={(e) => status(e.target.value)}>
                <option value="">Semua</option>
                {statuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Anggota
              <select id="filter-member" value={member} onChange={(e) => filter(e.target.value)}>
                <option value="">Semua</option>
                {people.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <div className="row">
          <b aria-live="polite">{results.length} hasil</b>
          {(q || project || state || member) && (
            <button
              className="btn ghost"
              onClick={() => {
                change('')
                choose('')
                status('')
                filter('')
              }}
            >
              <X size={16} />
              Hapus filter
            </button>
          )}
        </div>
        {results.slice(0, limit).map(({ id, title, icon: Icon, meta, action }) => (
          <button className="demo-account" key={id} onClick={action}>
            <Icon />
            <span>
              {title}
              <small>{meta}</small>
            </span>
            <ChevronRight />
          </button>
        ))}
        {limit < results.length && (
          <button className="btn" onClick={() => more(limit + 10)}>
            Tampilkan lainnya
          </button>
        )}
        {!results.length && (
          <Empty
            title="Belum ada yang cocok"
            description="Ubah kata kunci atau hapus filter untuk memperluas pencarian."
          />
        )}
      </div>
    </Sheet>
  )
}

export function Dashboard() {
  const { open } = useApp()
  return (
    <div className="home">
      <div className="home-body">
        <header className="home-bar">
          <ProjectPicker />
          <span className="row">
            <CalendarDays size={18} />
            {new Date().toLocaleDateString('id-ID', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </span>
          <button className="btn" onClick={() => open('activity')}>
            <History size={18} />
            Aktivitas
          </button>
        </header>
        <Overview />
        <SearchBar />
      </div>
      <aside className="activity-panel glass">
        <ActivityPanel />
        <PrimaryAction />
      </aside>
    </div>
  )
}

import {
  Activity,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  ClipboardList,
  Ellipsis,
  FileCheck2,
  Flag,
  FolderKanban,
  GanttChart,
  LayoutDashboard,
  PanelsTopLeft,
  Pause,
  Pencil,
  Plus,
  Rocket,
  Users,
} from 'lucide-react'
import { useState } from 'react'
import { useApp } from '../app'
import { dateLabel, type Project } from '../model'
import { Avatar, Badge, Empty, PageHeader, Search, Sheet } from '../ui'
import { affected, load, stats } from '../insights/engine'
import { Meter, StatusBadge, Tabs } from './Controls'
import { Board } from './Board'
import { Timeline } from './Timeline'
import { isWritable, phases } from './workflow'

const projectIcons = {
  Aktif: Rocket,
  Perencanaan: PanelsTopLeft,
  Ditunda: Pause,
  Selesai: FileCheck2,
  Diarsipkan: Archive,
}
const views = [
  { value: 'project', label: 'Ringkasan', icon: LayoutDashboard },
  { value: 'board', label: 'Papan', icon: FolderKanban },
  { value: 'timeline', label: 'Linimasa', icon: GanttChart },
  { value: 'members', label: 'Anggota', icon: Users },
] as const

function ProjectCard({ item }: { item: Project }) {
  const { db, go, canManage, open, save } = useApp()
  const [more, show] = useState(false)
  const members = db.users.filter((u) => item.members.includes(u.id))
  const manager = db.users.find((u) => u.id === item.manager)
  const metrics = stats(db, item)
  const tasks = db.tasks.filter((t) => t.projectId === item.id)
  const Icon = projectIcons[item.status]
  const archived = item.status === 'Diarsipkan'
  const archive = () => {
    if (!canManage) return
    if (
      save(
        (space) => {
          const source = space.projects.find((p) => p.id === item.id)!
          if (source.status === 'Diarsipkan') {
            source.status = source.previousStatus ?? 'Aktif'
            delete source.previousStatus
          } else {
            source.previousStatus = source.status
            source.status = 'Diarsipkan'
          }
        },
        {
          kind: 'Proyek',
          projectId: item.id,
          text: (archived ? 'memulihkan ' : 'mengarsipkan ') + item.name,
        },
        archived ? 'Proyek dipulihkan.' : 'Proyek dipindahkan ke arsip.',
      )
    )
      show(false)
  }
  return (
    <article className="card wk-project">
      <div className="wk-between">
        <span className="wk-project-icon">
          <Icon size={25} />
        </span>
        <div className="row">
          <StatusBadge status={item.status} />
          {canManage && (
            <button className="icon-btn" aria-label={'Opsi ' + item.name} onClick={() => show(true)}>
              <Ellipsis size={21} />
            </button>
          )}
        </div>
      </div>
      <div>
        <h2>
          <button onClick={() => go('project', item.id)}>
            {item.name}
            <ChevronRight size={19} />
          </button>
        </h2>
        <p className="muted small">{item.description || 'Dikelola oleh ' + manager?.name}</p>
      </div>
      <div className="wk-project-data">
        <span className="wk-wrap small">
          <span className="row">
            <CalendarDays size={17} />
            {dateLabel(item.due)}
          </span>
          <span className="row">
            <Flag size={16} />
            PM {manager?.name}
          </span>
          {item.category && <span>{item.category}</span>}
        </span>
        <div className="wk-between small">
          <span>
            {tasks.length
              ? metrics.verified + ' dari ' + tasks.length + ' tugas terverifikasi'
              : 'Belum ada tugas'}
          </span>
          {tasks.length > 0 && <strong>{metrics.progress}%</strong>}
        </div>
        <Meter label={'Progres ' + item.name} value={metrics.progress} />
      </div>
      <div className="wk-between">
        <div className="wk-faces" role="img" aria-label={members.length + ' anggota'}>
          {members.slice(0, 5).map((u) => (
            <Avatar key={u.id} user={u} size={34} />
          ))}
          {members.length > 5 && <strong>+{members.length - 5}</strong>}
        </div>
        <span className="small row">
          <Activity size={17} />
          {tasks.length ? 'Skor ' + metrics.health + '/100' : 'Belum dinilai'}
        </span>
      </div>
      {more && (
        <Sheet title={item.name} onClose={() => show(false)}>
          <p className="muted">
            {archived
              ? 'Status setelah dipulihkan adalah ' + (item.previousStatus ?? 'Aktif') + '.'
              : 'Proyek yang diarsipkan tetap bisa dibaca dan dipulihkan.'}
          </p>
          {!archived && (
            <button
              className="btn"
              onClick={() => {
                show(false)
                open('edit-project', item.id)
              }}
            >
              <Pencil size={17} />
              Ubah proyek
            </button>
          )}
          <button className="btn" onClick={archive}>
            {archived ? (
              <>
                <ArchiveRestore size={18} />
                Pulihkan proyek
              </>
            ) : (
              <>
                <Archive size={18} />
                Arsipkan proyek
              </>
            )}
          </button>
        </Sheet>
      )}
    </article>
  )
}

export function Projects() {
  const { projects, open, canManage, db } = useApp()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [filter, setFilter] = useState<Project['status'] | 'Semua'>('Semua')
  const visible = projects.filter(
    (p) =>
      (filter === 'Semua' ? p.status !== 'Diarsipkan' : p.status === filter) &&
      (!category || (p.category ?? db.type ?? 'Umum') === category) &&
      p.name.toLowerCase().includes(query.toLowerCase().trim()),
  )
  const create = canManage && (
    <button className="btn primary" onClick={() => open('create-project')}>
      <Plus size={19} />
      Buat proyek
    </button>
  )
  return (
    <div className="page wk">
      <PageHeader title="Proyek" subtitle={db.name} action={projects.length ? create : undefined} />
      {!!projects.length && (
        <div className="wk-toolbar">
          <Search placeholder="Cari proyek" value={query} onChange={setQuery} />
          {new Set(projects.map((p) => p.category ?? db.type ?? 'Umum')).size > 1 && (
            <select
              aria-label="Filter kategori proyek"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">Semua kategori</option>
              {[...new Set(projects.map((p) => p.category ?? db.type ?? 'Umum'))].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          )}
          <Tabs
            label="Status proyek"
            options={['Semua', ...phases, 'Diarsipkan']}
            value={filter}
            onChange={setFilter}
          />
        </div>
      )}
      {visible.length ? (
        <div className="wk-project-grid">
          {visible.map((p) => (
            <ProjectCard key={p.id} item={p} />
          ))}
        </div>
      ) : (
        <Empty
          title={!projects.length ? 'Belum ada proyek' : 'Tidak ada proyek yang sesuai'}
          description={
            projects.length ? 'Coba kata kunci atau status lain.' : 'Proyek tim akan muncul di sini.'
          }
          action={
            !projects.length ? (
              create
            ) : (
              <button
                className="btn"
                onClick={() => {
                  setQuery('')
                  setCategory('')
                  setFilter('Semua')
                }}
              >
                Hapus filter
              </button>
            )
          }
        />
      )}
    </div>
  )
}

function Overview({ project }: { project: Project }) {
  const { db, tasks, go, canManage, open, me } = useApp()
  const { health, healthLabel, factors, progress, plan } = stats(db, project)
  const stalled = tasks.find((t) => t.status === 'Terhambat')
  const waiting = tasks.find((t) => t.status === 'Ditinjau')
  const next = tasks.find((t) => t.status !== 'Terverifikasi')
  if (!tasks.length)
    return (
      <Empty
        title="Belum ada tugas"
        description={
          project.description ||
          (canManage && isWritable(project)
            ? 'Tambahkan tugas untuk mulai memantau progres.'
            : 'Tidak ada data pekerjaan yang dapat dinilai.')
        }
        action={
          <button className="btn" onClick={() => go('members', project.id)}>
            <Users size={17} />
            Lihat anggota
          </button>
        }
      />
    )
  return (
    <div className="wk-overview">
      <section className="card wk-health">
        <div className="wk-between">
          <div>
            <h2>Kesehatan proyek</h2>
            <Badge tone={healthLabel === 'Sehat' ? 'green' : healthLabel === 'Kritis' ? 'red' : 'amber'}>
              <Activity size={16} />
              {healthLabel}
            </Badge>
          </div>
          <div className="wk-score" aria-label={health + ' dari 100'}>
            <svg viewBox="0 0 100 100" aria-hidden>
              <circle cx="50" cy="50" r="44" />
              <circle cx="50" cy="50" r="44" pathLength="100" strokeDasharray={health + ' 100'} />
            </svg>
            <strong>{health}</strong>
            <small>dari 100</small>
          </div>
        </div>
        {factors.map((factor) => (
          <div className="wk-factor" key={factor.label}>
            <div className="wk-between">
              <strong>{factor.label}</strong>
              <strong>{factor.value ?? 'Belum dinilai'}</strong>
            </div>
            <Meter label={factor.label} value={factor.value ?? 0} />
            <p className="small muted">{factor.reason}</p>
          </div>
        ))}
      </section>
      <div className="wk-summary">
        <section className="card wk-stages">
          <div className="wk-between">
            <h2>Tahap proyek</h2>
            <button className="btn ghost" onClick={() => go('timeline', project.id)}>
              Linimasa
              <ChevronRight size={17} />
            </button>
          </div>
          {project.milestones.length > 0 ? (
            <ol>
              {project.milestones.map((name, index) => {
                const group = tasks.filter((t) => t.milestone === name)
                const done = group.filter((t) => t.status === 'Terverifikasi').length
                const complete = group.length > 0 && done === group.length
                return (
                  <li
                    key={name}
                    className={complete ? 'done' : next?.milestone === name ? 'in-progress' : ''}
                  >
                    <span>{complete ? <Check size={15} /> : index + 1}</span>
                    <strong>{name}</strong>
                    <small className="muted">
                      {done}/{group.length} tugas
                    </small>
                  </li>
                )
              })}
            </ol>
          ) : (
            <p>
              Progres terverifikasi {progress}%. Waktu berlalu {plan}%.
            </p>
          )}
        </section>
        {stalled && (
          <button className="card wk-summary-link" onClick={() => go('intelligence')}>
            <CircleAlert size={23} className="wk-overdue" />
            <span>
              <strong>{stalled.title} terhambat</strong>
              <span className="muted small">
                {affected(tasks, stalled.id).length} tugas ikut terdampak.
              </span>
              <span className="row">
                Lihat dampak <ArrowRight size={16} />
              </span>
            </span>
          </button>
        )}
        {waiting ? (
          <button className="card wk-summary-link" onClick={() => go('evidence', waiting.id)}>
            <ClipboardList size={23} />
            <span>
              <strong>{waiting.title}</strong>
              <span className="muted small">Menunggu keputusan peninjau.</span>
              <span className="row">
                {waiting.reviewer === me.id && canManage && isWritable(project)
                  ? 'Tinjau bukti'
                  : 'Lihat bukti'}
                <ArrowRight size={16} />
              </span>
            </span>
          </button>
        ) : (
          <button
            className="card wk-summary-link"
            onClick={() => (next ? open('task', next.id) : go('reports'))}
          >
            <CircleCheck size={23} />
            <span>
              <strong>{next ? next.title : 'Semua tugas terverifikasi'}</strong>
              <span className="row">
                {next ? 'Lihat tugas' : 'Buka laporan'}
                <ArrowRight size={16} />
              </span>
            </span>
          </button>
        )}
      </div>
    </div>
  )
}

function Members({ project }: { project: Project }) {
  const { db, go, tasks } = useApp()
  const members = db.users.filter((user) => project.members.includes(user.id))
  return (
    <section className="card wk-members">
      <h2>Anggota proyek ({members.length})</h2>
      {members.map((user) => {
        const { capacity, hours, label } = load(db, user, project)
        return (
          <button key={user.id} onClick={() => go('team', user.id)}>
            <Avatar user={user} size={44} />
            <span>
              <strong>{user.name}</strong>
              <small>{user.id === project.manager ? 'Project Manager' : user.role}</small>
            </span>
            <span>
              {tasks.filter((t) => t.assignee === user.id && t.status !== 'Terverifikasi').length} tugas
              aktif
            </span>
            <span>
              {hours} jam kerja<small>{capacity > 0 ? label : 'Kapasitas belum diatur'}</small>
            </span>
            <ChevronRight size={18} />
          </button>
        )
      })}
    </section>
  )
}

export function ProjectDetail() {
  const { project, db, go, page, canManage, open } = useApp()
  if (!project)
    return (
      <div className="page">
        <Empty
          title="Proyek tidak tersedia"
          action={
            <button className="btn" onClick={() => go('projects')}>
              Buka proyek
            </button>
          }
        />
      </div>
    )
  const current = views.find((v) => v.value === page)?.value ?? 'project'
  return (
    <div className={'page wk wk-detail wk-page-' + page} key={project.id}>
      <button className="btn ghost wk-back" onClick={() => go('projects')}>
        <ArrowLeft size={17} />
        Proyek
      </button>
      <PageHeader
        title={project.name}
        subtitle={
          <span className="wk-wrap">
            <StatusBadge status={project.status} />
            <span className="row">
              <CalendarDays size={16} />
              {dateLabel(project.due)}
            </span>
            <span className="wk-manager">PM {db.users.find((u) => u.id === project.manager)?.name}</span>
          </span>
        }
        action={
          canManage && project.status !== 'Diarsipkan' ? (
            <div className="wk-wrap">
              <button className="btn wk-edit-proj" onClick={() => open('edit-project', project.id)}>
                <Pencil size={17} />
                Ubah proyek
              </button>
              {isWritable(project) && (
                <button className="btn primary" onClick={() => open('create-task', project.id)}>
                  <Plus size={18} />
                  Buat tugas
                </button>
              )}
            </div>
          ) : undefined
        }
      />
      <Tabs
        label="Tampilan proyek"
        value={current}
        options={views}
        onChange={(value) => go(value, project.id)}
      />
      {page === 'board' ? (
        <Board project={project} />
      ) : page === 'timeline' ? (
        <Timeline project={project} />
      ) : page === 'members' ? (
        <Members project={project} />
      ) : (
        <Overview project={project} />
      )}
    </div>
  )
}

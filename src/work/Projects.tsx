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
  UserRoundCog,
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
import { CapacityBadge } from '../community/CapacityBadge'
import { afterSave, shared } from '../shared'
import { localMemberLabel } from '../access/localAccounts'
import { roleLabel } from '../labels'
import {
  canCreateProject,
  canManageProject,
  today,
  dateLabel,
  formatHours,
  effectiveReviewer,
  type Project,
} from '../model'
import { Avatar, Badge, Empty, PageHeader, Search, Sheet } from '../ui'
import { actionDue, affected, load, stats, completion } from '../insights/engine'
import { byActionDate } from './schedule'
import { Meter, StatusBadge, Tabs } from './Controls'
import { Board } from './Board'
import { projectMatch } from './find'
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

function ProjectCard({ item, snippet }: { item: Project; snippet?: string }) {
  const { db, go, me, canManage: managerAccess, open, save, selectProject } = useApp()
  const canManage = managerAccess && canManageProject(me, item)
  const [more, show] = useState(false)
  const members = db.users.filter((u) => item.members.includes(u.id))
  const manager = [...db.users, ...(db.formerUsers ?? [])].find(
    (u) => u.id === (item.closedManager ?? item.manager),
  )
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
            delete source.archivedAt
            delete source.archivedHealth
            if (
              source.status !== 'Selesai' &&
              !space.users.some(
                (u) => u.id === source.manager && !u.pending && canManageProject(u, source),
              )
            ) {
              const owner = space.users.find((u) => u.role === 'Owner')!
              source.manager = owner.id
              if (!source.members.includes(owner.id)) source.members.push(owner.id)
            }
            if (source.status !== 'Selesai') delete source.closedManager
          } else {
            source.archivedAt = Date.now()
            source.archivedHealth = metrics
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
      afterSave(() => show(false))
  }
  return (
    <article className="card wk-project">
      <div className="wk-between wk-project-title">
        <span className="wk-project-icon">
          <Icon size={25} />
        </span>
        <h2>
          <button onClick={() => go('project', item.id)}>
            {item.name}
            <ChevronRight size={19} />
          </button>
        </h2>
        <div className="row">
          <StatusBadge status={item.status} />
          {canManage && (
            <button className="icon-btn" aria-label={'Opsi ' + item.name} onClick={() => show(true)}>
              <Ellipsis size={21} />
            </button>
          )}
        </div>
      </div>
      <div className="wk-project-data">
        {snippet && <p className="muted small">{snippet}</p>}
        <span className="wk-wrap small">
          <span className="row">
            <CalendarDays size={17} />
            {dateLabel(item.due)}
          </span>
        </span>
        {tasks.length ? (
          <>
            <div className="wk-between small">
              <span>
                {metrics.verified} dari {metrics.total} tugas terverifikasi
              </span>
              <strong>{metrics.progress}%</strong>
            </div>
            <Meter label={'Progres ' + item.name} value={metrics.progress} />
          </>
        ) : canManage && !db.archived && isWritable(item) ? (
          <button className="btn" type="button" onClick={() => open('create-task', item.id)}>
            <Plus size={16} />
            Buat tugas pertama
          </button>
        ) : (
          <span className="muted small">Belum ada tugas</span>
        )}
        {metrics.subtaskTotal > 0 && (
          <small>
            {metrics.subtaskVerified} dari {metrics.subtaskTotal} subtugas selesai
          </small>
        )}
      </div>
      <details className="wk-extra wk-project-more">
        <summary>
          Rincian · {members.length} anggota{tasks.length ? ' · Skor ' + metrics.health + '/100' : ''}
        </summary>
        <div>
          <p className="muted small">{item.description || 'Dikelola oleh ' + manager?.name}</p>
        </div>

        <div className="wk-wrap small">
          {' '}
          <span className="row">
            <UserRoundCog size={16} />
            {item.closedManager ? 'Pengelola saat ditutup' : 'Pengelola'} {manager?.name}
          </span>
          {item.category && <span>{item.category}</span>}
          {item.closedManager && item.closedManager !== item.manager && (
            <span>Pengelola kini {db.users.find((u) => u.id === item.manager)?.name}</span>
          )}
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
      </details>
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
          {!archived && (
            <button
              className="btn"
              onClick={() => {
                show(false)
                selectProject(item.id)
                go('reports', 'review')
              }}
            >
              Lihat evaluasi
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
  const { projects, open, me, db } = useApp()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [filter, setFilter] = useState<Project['status'] | 'Semua'>('Semua')
  const matching = projects.flatMap((p) => {
    if (category && (p.category ?? db.type ?? 'Umum') !== category) return []
    const snippet = projectMatch(p, query)
    return snippet === undefined ? [] : [{ item: p, snippet }]
  })
  const visible = matching.filter(({ item }) => filter === 'Semua' || item.status === filter)
  const create = canCreateProject(me, db) && (
    <button className="btn primary" onClick={() => open('create-project')}>
      <Plus size={19} />
      Buat proyek
    </button>
  )
  return (
    <div className="page wk">
      <PageHeader
        title="Proyek"
        subtitle={
          projects.length
            ? projects.filter((p) => p.status === 'Aktif').length +
              ' aktif dari ' +
              projects.length +
              ' proyek'
            : db.name
        }
        action={
          projects.length ? (
            <div className="tool-launch">
              <button className="btn" onClick={() => open('operations')}>
                <ClipboardList size={17} />
                Alat kerja
              </button>
              {create}
            </div>
          ) : undefined
        }
      />
      {!!projects.length && (
        <div className="wk-toolbar wk-project-filter">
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
          <select
            aria-label="Status proyek"
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
          >
            {['Semua', ...phases, 'Diarsipkan'].map((status) => (
              <option key={status} value={status}>
                {status} (
                {matching.filter(({ item }) => status === 'Semua' || item.status === status).length})
              </option>
            ))}
          </select>
        </div>
      )}
      {visible.length ? (
        <div className="wk-project-grid">
          {visible.map(({ item, snippet }) => (
            <ProjectCard key={item.id} item={item} snippet={snippet} />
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
  const { db, tasks, go, canManage: managerAccess, open, me } = useApp()
  const canManage = managerAccess && canManageProject(me, project)
  const {
    health,
    healthLabel,
    factors,
    progress,
    elapsed,
    verified,
    serious,
    total,
    subtaskTotal,
    subtaskVerified,
    mainHours,
    subtaskHours,
  } = stats(db, project)
  const dueSoon = tasks.filter((t) => t.status !== 'Terverifikasi' && actionDue(t) <= today(2)).length
  const sequence = [...tasks].sort(byActionDate)
  const stalled = sequence
    .filter((t) => t.status === 'Terhambat')
    .sort((a, b) => Number(b.assignee === me.id) - Number(a.assignee === me.id))[0]
  const waiting = sequence
    .filter((t) => t.status === 'Ditinjau')
    .sort(
      (a, b) =>
        Number(effectiveReviewer(b) === me.id) - Number(effectiveReviewer(a) === me.id) ||
        byActionDate(a, b),
    )[0]
  const next = sequence.find((t) => t.status !== 'Terverifikasi')
  const milestones = [...new Set([...project.milestones, ...tasks.map((t) => t.milestone)])]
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
        <p className="wk-headline">
          {verified} dari {total} tugas utama selesai
          {isWritable(project) && dueSoon > 0
            ? ' · ' + dueSoon + ' tugas jatuh tempo paling lambat ' + dateLabel(today(2))
            : ''}
        </p>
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
        {serious && (
          <button className="text-link" onClick={() => go('risks')}>
            Tinjau risiko tinggi yang memengaruhi kesehatan proyek
          </button>
        )}
        <div className="wk-factor">
          <div className="wk-between">
            <strong>Progres terverifikasi</strong>
            <strong>{progress}%</strong>
          </div>
          <Meter label="Progres terverifikasi" value={progress} />
          <p className="small muted">
            {verified} dari {total} tugas utama · Waktu berlalu {elapsed}%
          </p>
          {subtaskTotal > 0 && (
            <p className="small muted">
              {subtaskVerified} dari {subtaskTotal} subtugas selesai · Estimasi {formatHours(mainHours)}{' '}
              jam utama dan {formatHours(subtaskHours)} jam subtugas.
            </p>
          )}
        </div>
        <details className="wk-extra">
          <summary>Rincian skor dan penyebabnya</summary>
          {factors.map((factor) => (
            <div className="wk-factor" key={factor.label}>
              <div className="wk-between">
                <strong>{factor.label}</strong>
                <strong>{factor.value == null ? 'Belum dinilai' : factor.value + ' / 100'}</strong>
              </div>
              {factor.value != null && <Meter label={factor.label} value={factor.value} />}
              <p className="small muted">{factor.reason}</p>
            </div>
          ))}
        </details>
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
          {milestones.length > 0 ? (
            <ol>
              {milestones.map((name, index) => {
                const group = tasks.filter((t) => t.milestone === name)
                const stage = completion(group)
                const complete =
                  group.length > 0 && stage.verified + stage.subtaskVerified === group.length
                return (
                  <li
                    key={name}
                    className={complete ? 'done' : next?.milestone === name ? 'in-progress' : ''}
                  >
                    <span>{complete ? <Check size={15} /> : index + 1}</span>
                    <strong>{name || 'Tanpa tahap'}</strong>
                    <small className="muted">
                      {stage.verified}/{stage.total} tugas
                      {stage.subtaskTotal > 0 && (
                        <>
                          {' '}
                          · {stage.subtaskVerified}/{stage.subtaskTotal} subtugas
                        </>
                      )}
                    </small>
                  </li>
                )
              })}
            </ol>
          ) : (
            <p>
              Progres terverifikasi {progress}%. Waktu berlalu {elapsed}%.
            </p>
          )}
        </section>
        {stalled && (
          <button className="card wk-summary-link" onClick={() => go('intelligence', stalled.id)}>
            <CircleAlert size={23} className="wk-overdue" />
            <span>
              <strong>{stalled.title} terhambat</strong>
              <span className="muted small">
                {affected(tasks, stalled.id, true).length} tugas ikut terdampak.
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
                {effectiveReviewer(waiting) === me.id && canManage && isWritable(project)
                  ? 'Tinjau bukti'
                  : 'Lihat bukti'}
                <ArrowRight size={16} />
              </span>
            </span>
          </button>
        ) : (
          <button
            className="card wk-summary-link"
            onClick={() => (next ? open('task', next.id) : go('reports', project.id))}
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
  const { db, go, tasks, me } = useApp()
  const members = db.users.filter((user) => project.members.includes(user.id))
  return (
    <section className="card wk-members">
      <h2>Anggota proyek ({members.length})</h2>
      {new URLSearchParams(location.hash.split('?')[1]).get('from') === 'handover' && (
        <button className="btn" onClick={() => go('workspace', 'handover-' + project.id)}>
          Kembali ke serah terima
        </button>
      )}
      <div className="wk-wrap wk-team-links">
        <button className="btn" onClick={() => go('team')}>
          Beban tim
        </button>
        <button className="btn" onClick={() => go('workspace')}>
          Anggota dan akses
        </button>
        {me.role === 'Owner' && !db.archived && (
          <button className="btn" onClick={() => go('workspace', '~invite')}>
            {shared ? 'Tambah anggota' : localMemberLabel}
          </button>
        )}
      </div>
      {members.map((user) => {
        const usage = load(db, user, project)
        return (
          <button key={user.id} onClick={() => go('team', user.id)}>
            <Avatar user={user} size={44} />
            <span>
              <strong>{user.name}</strong>
              <small>
                {user.pending
                  ? 'Belum aktif'
                  : project.memberOnly?.includes(user.id)
                    ? 'Anggota di proyek ini'
                    : user.id === project.manager
                      ? 'Pengelola proyek'
                      : roleLabel(user.role)}
              </small>
              {project.memberRoles?.[user.id] && <small>Fungsi · {project.memberRoles[user.id]}</small>}
            </span>
            <span>
              {tasks.filter((t) => t.assignee === user.id && t.status !== 'Terverifikasi').length} tugas
              aktif
            </span>
            <span className="wk-usage">
              {formatHours(usage.projectHours)} jam di proyek ini
              <small>{formatHours(usage.hours)} jam total · 7 hari</small>
              <CapacityBadge usage={usage} />
            </span>
            <ChevronRight size={18} />
          </button>
        )
      })}
    </section>
  )
}

export function ProjectDetail() {
  const { project, db, go, page, canManage: managerAccess, open, me } = useApp()
  const canManage = managerAccess && canManageProject(me, project)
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
      <div className="wk-project-heading">
        <button
          className="btn ghost wk-back"
          aria-label="Proyek"
          title="Kembali ke proyek"
          onClick={() => go('projects')}
        >
          <ArrowLeft size={19} />
          <span>Proyek</span>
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
              <span className="wk-manager">
                {project.closedManager ? 'Pengelola saat ditutup' : 'Pengelola'}{' '}
                {
                  [...db.users, ...(db.formerUsers ?? [])].find(
                    (u) => u.id === (project.closedManager ?? project.manager),
                  )?.name
                }
              </span>
            </span>
          }
          action={
            canManage && project.status !== 'Diarsipkan' ? (
              <div className="wk-wrap">
                <button
                  aria-label="Ubah proyek"
                  title="Ubah proyek"
                  className="btn wk-edit-proj"
                  onClick={() => open('edit-project', project.id)}
                >
                  <Pencil size={17} />
                  <span>Ubah proyek</span>
                </button>
                {isWritable(project) && (
                  <button className="btn primary" onClick={() => open('create-task', project.id)}>
                    <Plus size={18} />
                    <span>Buat tugas</span>
                  </button>
                )}
              </div>
            ) : undefined
          }
        />
      </div>
      {project.status === 'Ditunda' && (
        <p className="wk-note">
          Proyek ditunda. Tugas hanya bisa dibaca.
          {canManage ? ' Ubah status proyek menjadi Aktif untuk melanjutkan.' : ''}
        </p>
      )}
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

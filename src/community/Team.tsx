import { useState } from 'react'
import {
  ArrowLeftRight,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Clock3,
  Gauge,
  Hourglass,
  Scale,
  TriangleAlert,
  UserRoundCog,
  UsersRound,
} from 'lucide-react'
import { useApp } from '../app'
import { load } from '../insights/engine'
import { dateLabel, today, type User, type Task } from '../model'
import { Avatar, Badge, Empty, PageHeader, ProjectPicker, Sheet } from '../ui'
import { isLocked, validateTask } from '../work/workflow'

type Allocation = { user: User; work: Task[]; usage: ReturnType<typeof load> }
const status = {
  Seimbang: { icon: CheckCircle2, tone: 'green' },
  Longgar: { icon: Hourglass, tone: 'blue' },
  'Hampir penuh': { icon: Gauge, tone: 'amber' },
  Berlebih: { icon: TriangleAlert, tone: 'red' },
  'Belum diatur': { icon: CircleDashed, tone: 'neutral' },
  'Tidak tersedia': { icon: CircleDashed, tone: 'amber' },
} as const
const number = (value: number) => value.toLocaleString('id-ID', { maximumFractionDigits: 1 })
const weekLabel = (week: number) => dateLabel(today(week * 7)) + ' - ' + dateLabel(today(week * 7 + 6))

function Usage({ usage, scale }: { usage: Allocation['usage']; scale: number }) {
  const { label, hours, capacity, percent, overload } = usage
  const { icon: Icon, tone } = status[label]
  return (
    <span className="cm-usage">
      <span className="cm-between">
        <span>
          <b>{number(hours)}</b> dari {number(capacity)} jam
        </span>
        {capacity > 0 && <strong>{number(percent)}%</strong>}
      </span>
      <span className="cm-meter" aria-hidden="true">
        <span
          className={'cm-fill cm-' + (overload ? 'red' : tone)}
          style={{
            width: (capacity ? Math.min(100, (percent * 100) / scale) : overload ? 100 : 0) + '%',
          }}
        />
        <span className="cm-limit" style={{ left: 10000 / scale + '%' }} />
      </span>
      <span className="cm-between cm-caption">
        <Badge tone={overload ? 'red' : tone}>
          <Icon size={16} />
          {label}
        </Badge>
        <span className="small muted">
          {overload ? 'Lebih ' : 'Sisa '}
          {number(Math.abs(hours - capacity))} jam
        </span>
      </span>
    </span>
  )
}

function Simulation({ source, week, close }: { source: User; week: number; close: () => void }) {
  const { db, projects, canManage, save } = useApp()
  const eligible = projects.filter((p) => p.status === 'Aktif' || p.status === 'Perencanaan')
  const list = load(db, source, undefined, week)
    .allocations.map((a) => a.task)
    .filter((task) => !isLocked(task) && eligible.some((p) => p.id === task.projectId))
  const [taskId, choose] = useState(list[0]?.id ?? '')
  const [to, setTo] = useState('')
  const task = list.find((t) => t.id === taskId)
  const project = eligible.find((p) => p.id === task?.projectId)
  const options = db.users.filter(
    (u) =>
      u.id !== source.id &&
      project?.members.includes(u.id) &&
      (!task?.required || u.id !== task.reviewer),
  )
  const recipient = options.find((u) => u.id === to)
  const scenario = { ...db, tasks: db.tasks.map((t) => (t.id === taskId ? { ...t, assignee: to } : t)) }
  const issue =
    task && project && recipient
      ? validateTask({ ...task, assignee: to }, project, db.users, db.tasks)
      : null
  const predicted = recipient && load(scenario, recipient, project, week)
  const fits = predicted && !predicted.overload && predicted.capacity > 0
  function commit() {
    if (!recipient || !task || !project || !fits || issue || !canManage) return
    if (
      save(
        (draft) => {
          const target = draft.tasks.find((t) => t.id === task.id)
          if (
            !target ||
            target.assignee !== source.id ||
            target.updated !== task.updated ||
            isLocked(target)
          )
            throw Error('Penugasan sudah berubah. Periksa simulasi lagi.')
          target.assignee = to
          target.updated = Date.now()
        },
        {
          kind: 'Tugas',
          projectId: task.projectId,
          taskId: task.id,
          text: 'mengalihkan ' + task.title + ' dari ' + source.name + ' kepada ' + recipient.name,
        },
        'Penugasan diperbarui.',
      )
    )
      close()
  }
  return (
    <Sheet
      title="Simulasi alih tugas"
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            Kembali
          </button>
          <button className="btn primary" disabled={!fits || !canManage || !!issue} onClick={commit}>
            Alihkan tugas
          </button>
        </>
      }
    >
      <p className="muted small">
        Beban {weekLabel(week)} di seluruh proyek aktif. Penugasan hanya berubah ketika Anda memilih
        Alihkan tugas.
      </p>
      {!list.length ? (
        <Empty
          title="Belum ada tugas yang dapat dialihkan"
          description="Pilih minggu lain atau anggota dengan pekerjaan aktif."
        />
      ) : (
        <>
          <label className="field">
            Tugas {source.name}
            <select
              value={taskId}
              onChange={(e) => {
                choose(e.target.value)
                setTo('')
              }}
            >
              <option value="">Pilih tugas</option>
              {list.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} · {eligible.find((p) => p.id === t.projectId)?.name}
                </option>
              ))}
            </select>
          </label>
          {task && project && (
            <>
              <div className="cm-inset">
                <b>{task.title}</b>
                <p className="muted small">
                  {project.name} · Tenggat {dateLabel(task.due)}
                </p>
              </div>
              <label className="field">
                Pelaksana baru
                <select value={to} onChange={(e) => setTo(e.target.value)}>
                  <option value="">Pilih anggota proyek</option>
                  {options.map((u) => (
                    <option value={u.id} key={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>
              {!options.length && (
                <p className="muted">
                  Tambahkan anggota lain ke proyek ini. Peninjau bukti wajib tidak dapat menjadi
                  pelaksana.
                </p>
              )}
              {recipient && (
                <div aria-live="polite" className="stack">
                  {[source, recipient].map((u) => {
                    const before = load(db, u, project, week)
                    const after = load(scenario, u, project, week)
                    return (
                      <div className="cm-inset stack" key={u.id}>
                        <b>{u.name}</b>
                        <span className="row">
                          {number(before.hours)} jam <ArrowRight aria-hidden />
                          <span className="sr-only">menjadi</span> {number(after.hours)} jam
                        </span>
                        <p className={after.overload ? 'error small' : 'small muted'}>
                          Kapasitas {number(after.capacity)} jam · {after.label}
                        </p>
                      </div>
                    )
                  })}
                  {issue ? (
                    <p role="alert" className="error">
                      {issue.message}
                    </p>
                  ) : (
                    !fits && (
                      <p role="alert" className="error">
                        Jam tersedia tidak mencukupi. Pilih anggota lain.
                      </p>
                    )
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </Sheet>
  )
}

function MemberTasks({ member, scale, week }: { member: Allocation; scale: number; week: number }) {
  const { go, open, me, project, projects, canManage, db } = useApp()
  const { user, usage } = member
  const [simulation, simulate] = useState(false)
  const close = () => go('team', undefined, true)
  const visibleWork = usage.allocations.filter(({ task }) =>
    projects.some((p) => p.id === task.projectId),
  )
  const dayName = new Intl.DateTimeFormat('id-ID', { weekday: 'short' })
  const memberships = projects.filter((p) => p.members.includes(user.id))
  const outside = !project?.members.includes(user.id)
  const [target, choose] = useState('')
  const { save } = useApp()
  const writable = projects.filter(
    (p) => !p.members.includes(user.id) && !['Selesai', 'Diarsipkan'].includes(p.status),
  )
  const destination = writable.find((p) => p.id === target)
  function place() {
    if (!canManage || !destination) return
    if (
      save(
        (draft) => {
          const p = draft.projects.find((p) => p.id === destination.id)
          if (!p || p.members.includes(user.id)) throw Error('Keanggotaan proyek sudah berubah.')
          p.members.push(user.id)
        },
        {
          kind: 'Proyek',
          text: 'menambahkan ' + user.name + ' ke proyek ' + destination.name,
          projectId: destination.id,
        },
        'Anggota ditambahkan ke proyek.',
      )
    )
      choose('')
  }
  if (simulation) return <Simulation source={user} week={week} close={() => simulate(false)} />
  return (
    <Sheet
      title={'Tugas ' + user.name}
      onClose={close}
      footer={
        (me.role === 'Owner' || canManage) && !db.archived ? (
          <div className="cm-dates">
            {me.role === 'Owner' && (
              <button className="btn" onClick={() => go('workspace', user.id, true)}>
                <UserRoundCog />
                Atur kapasitas
              </button>
            )}
            {canManage && visibleWork.some((a) => !isLocked(a.task)) && (
              <button className="btn primary" onClick={() => simulate(true)}>
                <ArrowLeftRight />
                Simulasi alih tugas
              </button>
            )}
          </div>
        ) : undefined
      }
    >
      <div className="row">
        <Avatar user={user} size={50} />
        <div>
          <h3>{user.name}</h3>
          <p className="small muted">
            {user.role} · {memberships.length} proyek yang dapat Anda lihat
          </p>
        </div>
      </div>
      {(outside || !memberships.length) && (
        <section className="cm-inset stack">
          <h3>
            {!memberships.length
              ? 'Belum tergabung dalam proyek yang Anda lihat'
              : 'Anggota proyek lain'}
          </h3>
          {memberships.map((p) => (
            <button key={p.id} className="btn" onClick={() => go('members', p.id)}>
              {p.name}
              <ChevronRight />
            </button>
          ))}
          {canManage &&
            (writable.length ? (
              <>
                <label className="field">
                  Tambahkan ke proyek
                  <select value={target} onChange={(e) => choose(e.target.value)}>
                    <option value="">Pilih proyek</option>
                    {writable.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="btn primary" disabled={!destination} onClick={place}>
                  Tambahkan anggota
                </button>
              </>
            ) : (
              !memberships.length && (
                <button className="btn primary" onClick={() => open('create-project')}>
                  Buat proyek
                </button>
              )
            ))}
        </section>
      )}
      <div className="cm-inset stack">
        <h3>{weekLabel(week)}</h3>
        <Usage usage={usage} scale={scale} />
        <div className="cm-calendar">
          {Array.from({ length: 7 }, (_, i) => {
            const day = today(week * 7 + i)
            const busy = user.unavailable?.includes(day)
            return (
              <div key={day} className={busy ? 'cm-away' : ''}>
                <span>{dayName.format(new Date(day + 'T12:00:00'))}</span>
                <b>{Number(day.slice(-2))}</b>
                <span className="sr-only">{busy ? 'Tidak tersedia' : 'Tersedia'}</span>
              </div>
            )
          })}
        </div>
        <p className="muted small">
          Kapasitas mingguan {number(user.capacity)} jam.{' '}
          {user.unavailable?.some((day) => usage.start <= day && day <= usage.end)
            ? 'Tanggal dicoret menandai hari yang tidak tersedia. '
            : ''}
          Sisa jam setiap tugas dibagi merata selama hari pengerjaan yang tersisa.
        </p>
      </div>
      <section className="stack">
        <h3>Alokasi periode ini ({visibleWork.length})</h3>
        {visibleWork.map(({ task, hours }) => (
          <button
            key={task.id}
            className="cm-inset cm-task cm-between"
            onClick={() => open('task', task.id)}
          >
            <span>
              <strong>{task.title}</strong>
              <span className="muted small">
                {projects.find((p) => p.id === task.projectId)?.name} · {task.status}
              </span>
              <span className="small muted row">
                <Clock3 size={16} />
                {number(hours)} jam · {dateLabel(task.due)}
              </span>
            </span>
            <ChevronRight />
          </button>
        ))}
        {!visibleWork.length && (
          <p className="muted">Tidak ada alokasi yang dapat ditampilkan pada rentang ini.</p>
        )}
        {visibleWork.length !== usage.allocations.length && (
          <p className="muted small">
            Total juga mencakup proyek di luar akses Anda. Rincian proyek tersebut disembunyikan.
          </p>
        )}
      </section>
    </Sheet>
  )
}

function Suggestion({ members }: { members: Allocation[] }) {
  const { go, project } = useApp()
  const overloaded = members.find((m) => m.usage.overload)
  const spare = members
    .filter((m) => m.usage.hours < m.usage.capacity)
    .sort((a, b) => b.usage.capacity - b.usage.hours - (a.usage.capacity - a.usage.hours))[0]
  const missing = members.find((m) => m.usage.label === 'Belum diatur')
  const title = overloaded ? 'Atur ulang beban' : missing ? 'Lengkapi kapasitas' : 'Beban dalam batas'
  const message = overloaded
    ? overloaded.user.name +
      ' kelebihan ' +
      number(overloaded.usage.hours - overloaded.usage.capacity) +
      ' jam. ' +
      (spare
        ? spare.user.name + ' masih punya ' + number(spare.usage.capacity - spare.usage.hours) + ' jam.'
        : 'Tinjau kembali prioritas dan tenggat.')
    : missing
      ? 'Pemilik ruang kerja dapat melengkapi kapasitas ' + missing.user.name + '.'
      : 'Alokasi setiap anggota masih sesuai kapasitas untuk periode ini.'
  return (
    <button
      className="card cm-suggestion cm-action"
      onClick={() =>
        overloaded
          ? go('team', overloaded.user.id, true)
          : missing
            ? go('workspace')
            : go('board', project?.id)
      }
    >
      <span className="cm-icon">
        <Scale />
      </span>
      <strong>{title}</strong>
      <span>{message}</span>
      <span className="cm-link">
        {overloaded
          ? 'Tinjau tugas ' + overloaded.user.name
          : missing
            ? 'Lihat anggota'
            : 'Buka papan tugas'}
        <ArrowRight size={18} />
      </span>
    </button>
  )
}

export function Team() {
  const { db, project, param, go, sheet, canManage, open } = useApp()
  const [week, setWeek] = useState(0)
  const [scope, changeScope] = useState<'project' | 'all'>('project')
  const list = db.users
    .filter(
      (u) =>
        scope === 'all' || (project && (project.members.includes(u.id) || u.id === project.manager)),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
  function allocate(user: User): Allocation {
    const usage = load(db, user, project, week)
    return {
      user,
      usage,
      work: usage.allocations
        .filter((a) => scope === 'all' || a.task.projectId === project?.id)
        .map((a) => a.task),
    }
  }
  const members = list
    .map(allocate)
    .sort(
      (a, b) => Number(b.usage.overload) - Number(a.usage.overload) || b.usage.percent - a.usage.percent,
    )
  const user = db.users.find((u) => u.id === param)
  const selected = user && allocate(user)
  const scale = Math.max(125, selected?.usage.percent ?? 0, ...members.map((m) => m.usage.percent))
  return (
    <div className="page cm-page">
      <PageHeader
        title="Tim"
        subtitle="Bandingkan alokasi mingguan di seluruh proyek aktif."
        action={project && scope === 'project' && <ProjectPicker />}
      />
      <div className="cm-team-tools">
        <div className="tabs" role="group" aria-label="Kelompok anggota">
          <button
            aria-pressed={scope === 'project'}
            className={scope === 'project' ? 'active' : ''}
            onClick={() => changeScope('project')}
          >
            Tim proyek
          </button>
          <button
            aria-pressed={scope === 'all'}
            className={scope === 'all' ? 'active' : ''}
            onClick={() => changeScope('all')}
          >
            Semua anggota
          </button>
        </div>
        <div className="cm-week">
          <button
            className="icon-btn"
            aria-label="Minggu sebelumnya"
            onClick={() => setWeek(week - 1)}
            disabled={!week}
          >
            <ChevronLeft />
          </button>
          <button className="cm-range" title="Kembali ke tujuh hari terdekat" onClick={() => setWeek(0)}>
            <CalendarDays size={18} />
            <span aria-live="polite">{weekLabel(week)}</span>
          </button>
          <button className="icon-btn" aria-label="Minggu berikutnya" onClick={() => setWeek(week + 1)}>
            <ChevronRight />
          </button>
        </div>
      </div>
      {members.length ? (
        <>
          <div className="cm-between cm-caption small muted">
            <span className="row">
              <UsersRound size={18} />
              {members.length} anggota
            </span>
            <span className="row">
              <span className="cm-marker" aria-hidden />
              Batas kapasitas 100%
            </span>
          </div>
          <div className="cm-team-grid">
            {members.map(({ user, work, usage }) => (
              <button
                key={user.id}
                className="card cm-action cm-member"
                onClick={() => go('team', user.id, true)}
              >
                <span className="cm-between">
                  <span className="row">
                    <Avatar user={user} size={46} />
                    <span>
                      <strong>{user.name}</strong>
                      <span className="muted small">{user.role}</span>
                    </span>
                  </span>
                  <ChevronRight className="muted" />
                </span>
                <Usage usage={usage} scale={scale} />
                <span className="cm-member-bottom muted small">
                  {scope === 'project'
                    ? number(usage.projectHours) + ' jam di proyek ini'
                    : number(usage.hours) + ' jam seluruh proyek'}{' '}
                  · {work.length} tugas
                </span>
              </button>
            ))}
            <Suggestion members={members} />
          </div>
        </>
      ) : (
        <Empty
          title={project ? 'Belum ada anggota proyek' : 'Belum ada proyek'}
          description="Pilih Semua anggota untuk melihat tim di ruang kerja."
          action={
            canManage ? (
              <button
                className="btn primary"
                onClick={() => (project ? go('members', project.id) : open('create-project'))}
              >
                {project ? 'Kelola anggota' : 'Buat proyek'}
              </button>
            ) : (
              <button className="btn" onClick={() => go('workspace')}>
                Lihat ruang kerja
              </button>
            )
          }
        />
      )}
      {!sheet && selected && (
        <MemberTasks key={selected.user.id} member={selected} scale={scale} week={week} />
      )}
      {!sheet && param && !selected && (
        <Sheet title="Anggota tidak ditemukan" onClose={() => go('team', undefined, true)}>
          <p>Anggota tidak lagi ada di ruang kerja ini.</p>
        </Sheet>
      )}
    </div>
  )
}

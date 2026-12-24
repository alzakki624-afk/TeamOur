import { useState } from 'react'
import {
  ArrowLeftRight,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Scale,
  UserRoundCog,
  UsersRound,
  SlidersHorizontal,
  List,
  LayoutGrid,
} from 'lucide-react'
import { useApp } from '../app'
import {
  canCreateProject,
  canManageProject,
  effectiveReviewer,
  dateLabel,
  today,
  formatHours as number,
  type User,
  type Project,
} from '../model'
import { displayName, roleLabel } from '../labels'
import { actionDue, dailyLoad, load, workloadWeeks } from '../insights/engine'
import { afterSave } from '../shared'
import { Avatar, Empty, PageHeader, ProjectPicker, Sheet, Search } from '../ui'
import { matchesMember } from './members'
import { useView } from './useView'
import { isLocked, validateTask } from '../work/workflow'

import {
  type Allocation,
  fitsSchedule,
  filterCapacity,
  projectRole,
  spareHours,
  suggestMove,
  validMinimum,
} from './balance'
import { capacityStatus, CapacityBadge } from './CapacityBadge'
const weekLabel = (week: number) => dateLabel(today(week * 7)) + ' - ' + dateLabel(today(week * 7 + 6))

function Usage({ usage, scale }: { usage: Allocation['usage']; scale: number }) {
  const { label, rawHours: hours, rawCapacity: capacity, percent, overload } = usage
  const remaining = spareHours(usage)
  const { tone } = capacityStatus[label]
  return (
    <span className="cm-usage">
      <span className="cm-between cm-caption">
        <span>
          <b>{number(hours)}</b> dari {number(capacity)} jam
        </span>
        {capacity > 0 && <strong className={overload ? 'error' : ''}>{number(percent)}%</strong>}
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
      <span className="cm-caption">
        {overload ? (
          <strong className="error">Lebih {number(-remaining)} jam</strong>
        ) : usage.unestimated.length ? (
          <span>Jam revisi belum dihitung</span>
        ) : capacity > 0 ? (
          <span>{remaining === 0 ? 'Penuh' : 'Sisa ' + number(remaining) + ' jam'}</span>
        ) : (
          <CapacityBadge usage={usage} />
        )}
      </span>
    </span>
  )
}

type SuggestionIds = { taskId: string; recipient: string }
function Simulation({
  source,
  week,
  close,
  suggested,
}: {
  source: User
  week: number
  close: () => void
  suggested?: SuggestionIds
}) {
  const { db, projects, canManage, save, me } = useApp()
  const eligible = projects.filter(
    (p) => canManageProject(me, p) && (p.status === 'Aktif' || p.status === 'Perencanaan'),
  )
  const list = load(db, source, undefined, week)
    .allocations.map((a) => a.task)
    .filter((task) => !isLocked(task) && eligible.some((p) => p.id === task.projectId))
  const [taskId, choose] = useState(suggested?.taskId ?? list[0]?.id ?? '')
  const [to, setTo] = useState(suggested?.recipient ?? '')
  const task = list.find((t) => t.id === taskId)
  const project = eligible.find((p) => p.id === task?.projectId)
  const options = db.users.filter(
    (u) =>
      !u.pending &&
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
  const weeks = recipient && project && task ? workloadWeeks(db, scenario, recipient, project, task) : []
  const fits = fitsSchedule(weeks)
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
          simulated: true,
          projectId: task.projectId,
          taskId: task.id,
          text: 'mengalihkan ' + task.title + ' dari ' + source.name + ' kepada ' + recipient.name,
        },
        'Penugasan diperbarui.',
      )
    )
      afterSave(close)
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
            {suggested && (!task || (to && !recipient)) && (
              <span className="error">Jadwal atau tim berubah. Periksa pilihan lagi.</span>
            )}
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
                  {project.name} · Tenggat {dateLabel(actionDue(task))}
                </p>
              </div>
              <label className="field">
                Pelaksana baru
                <select value={to} onChange={(e) => setTo(e.target.value)}>
                  <option value="">Pilih anggota proyek</option>
                  {options.map((u) => (
                    <option value={u.id} key={u.id}>
                      {displayName(u, db.users)}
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
                  {weeks.length > 0 && (
                    <section className="stack">
                      <h3>Jadwal {recipient.name} hingga tenggat</h3>
                      {weeks.map(({ week, after, unavailable, share, shortfall }) => (
                        <div className="cm-week-check" key={week}>
                          <b>{weekLabel(week)}</b>
                          <span
                            className={
                              share && (shortfall || unavailable || after.overload || !after.capacity)
                                ? 'error'
                                : 'muted'
                            }
                          >
                            {!share
                              ? 'Tidak perlu alokasi minggu ini'
                              : shortfall
                                ? 'Kurang ' + number(shortfall) + ' jam hingga tenggat'
                                : unavailable
                                  ? 'Tidak ada hari kerja selama tugas ini'
                                  : number(after.hours) +
                                    ' dari ' +
                                    number(after.capacity) +
                                    ' jam · ' +
                                    after.label}
                          </span>
                        </div>
                      ))}
                    </section>
                  )}
                  {issue ? (
                    <p role="alert" className="error">
                      {issue.message}
                    </p>
                  ) : (
                    !fits && (
                      <p role="alert" className="error">
                        {weeks.length
                          ? 'Ada benturan jadwal. Pilih anggota lain atau sesuaikan tenggat tugas.'
                          : 'Rentang tugas terlalu panjang untuk disimulasikan. Periksa tanggal tugas.'}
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

function ProjectFunction({ project, user }: { project: Project; user: User }) {
  const { save, canManage, go, me, db } = useApp()
  const role = project.memberRoles?.[user.id] ?? ''
  const [name, setName] = useState(role)
  const editable =
    canManage && canManageProject(me, project) && ['Perencanaan', 'Aktif'].includes(project.status)
  function commit() {
    if (!editable || role === name.trim()) return
    const next = name.trim()
    if (
      save(
        (draft) => {
          const item = draft.projects.find((p) => p.id === project.id)
          if (!item?.members.includes(user.id) || (item.memberRoles?.[user.id] ?? '') !== role)
            throw Error('Fungsi anggota sudah berubah. Periksa kembali.')
          item.memberRoles ??= {}
          if (next) item.memberRoles[user.id] = next
          else delete item.memberRoles[user.id]
        },
        {
          kind: 'Proyek',
          projectId: project.id,
          text: next
            ? 'menetapkan ' + user.name + ' sebagai ' + next + ' di ' + project.name
            : 'menghapus fungsi ' + user.name + ' di ' + project.name,
        },
        'Fungsi anggota diperbarui.',
      )
    )
      afterSave(() => setName(next))
  }
  return (
    <div className="cm-role-project">
      <button className="cm-between" onClick={() => go('members', project.id)}>
        <span>
          {project.name} · {project.status}
        </span>
        <ChevronRight size={18} />
      </button>
      {editable && me.role === 'Owner' && user.role === 'Project Manager' && (
        <label className="row cm-option">
          <input
            type="checkbox"
            checked={!!project.memberOnly?.includes(user.id)}
            disabled={
              user.id === project.manager ||
              Object.values(db.risks).some(
                (r) =>
                  r.projectId === project.id &&
                  r.scheduledFor &&
                  !r.cleared &&
                  r.reviewOwnerId === user.id,
              ) ||
              db.tasks.some(
                (t) =>
                  t.projectId === project.id &&
                  t.status !== 'Terverifikasi' &&
                  (t.reviewer === user.id || effectiveReviewer(t) === user.id),
              )
            }
            onChange={(e) => {
              const limited = e.target.checked
              save(
                (d) => {
                  const p = d.projects.find((p) => p.id === project.id)!
                  p.memberOnly = [
                    ...(p.memberOnly ?? []).filter((id) => id !== user.id),
                    ...(limited ? [user.id] : []),
                  ]
                },
                {
                  kind: 'Proyek',
                  projectId: project.id,
                  text:
                    'mengatur akses ' +
                    user.name +
                    ' sebagai ' +
                    (limited ? 'anggota' : 'pengelola') +
                    ' di ' +
                    project.name,
                },
                'Akses proyek disimpan.',
              )
            }}
          />
          Hanya sebagai anggota di proyek ini
        </label>
      )}
      {editable && me.role === 'Owner' && user.role === 'Project Manager' && (
        <p className="muted small">
          Alihkan tugas pengelola, tinjauan aktif dan janji risiko sebelum membatasi akses.
        </p>
      )}
      {editable ? (
        <div className="cm-availability">
          <label className="field">
            Fungsi di {project.name}
            <input
              value={name}
              maxLength={60}
              placeholder="Contoh Koordinator acara"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button className="btn" disabled={name.trim() === role} onClick={commit}>
            {name.trim() || !role ? 'Simpan fungsi' : 'Hapus fungsi'}
          </button>
        </div>
      ) : (
        role && <p className="small muted">{role}</p>
      )}
    </div>
  )
}

function MemberTasks({ member, scale, week }: { member: Allocation; scale: number; week: number }) {
  const { go, open, me, project, projects, canManage, db } = useApp()
  const { user, usage } = member
  const [, requestedTask, requestedRecipient] = useApp().param.split('~')
  const suggested =
    requestedTask && requestedRecipient
      ? { taskId: requestedTask, recipient: requestedRecipient }
      : undefined
  const [simulation, simulate] = useState(!!suggested && canManage)
  const close = () =>
    history.state?.from?.startsWith('app/') ? history.back() : go('team', undefined, true)
  const visibleWork = usage.allocations.filter(({ task }) =>
    projects.some((p) => p.id === task.projectId),
  )
  const revisions = usage.unestimated.filter((task) => projects.some((p) => p.id === task.projectId))
  const dayName = new Intl.DateTimeFormat('id-ID', { weekday: 'short' })
  const memberships = projects.filter((p) => p.members.includes(user.id))
  const together = user.id !== me.id && !user.pending && canCreateProject(me, db)
  const [target, choose] = useState('')
  const { save } = useApp()
  const writable = projects.filter(
    (p) =>
      canManageProject(me, p) &&
      !p.members.includes(user.id) &&
      ['Aktif', 'Perencanaan'].includes(p.status),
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
      afterSave(() => choose(''))
  }
  if (simulation)
    return <Simulation source={user} week={week} suggested={suggested} close={() => simulate(false)} />
  return (
    <Sheet
      title={'Tugas ' + user.name}
      onClose={close}
      footer={
        (me.role === 'Owner' || canManage) && !db.archived ? (
          <div className="cm-dates">
            {me.role === 'Owner' && (
              <button className="btn" onClick={() => go('workspace', user.id)}>
                <UserRoundCog />
                Atur kapasitas
              </button>
            )}
            {canManage &&
              visibleWork.some(
                (a) =>
                  !isLocked(a.task) &&
                  canManageProject(
                    me,
                    projects.find((p) => p.id === a.task.projectId),
                  ),
              ) && (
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
            {roleLabel(user.role)} di ruang kerja · {memberships.length} proyek yang dapat Anda lihat
          </p>
        </div>
      </div>
      {user.division && <p className="small">Divisi · {user.division}</p>}
      {user.bio && (
        <p className="small" style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
          {user.bio}
        </p>
      )}
      {!!user.skills?.length && <p className="small">Keterampilan · {user.skills.join(', ')}</p>}
      {(!memberships.length || together || (canManage && writable.length > 0)) && (
        <section className="cm-inset stack">
          <h3>
            {!memberships.length ? 'Belum tergabung dalam proyek yang Anda lihat' : 'Keanggotaan proyek'}
          </h3>
          {canManage && writable.length > 0 && (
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
          )}
          {together && (
            <button className="btn" onClick={() => open('create-project', user.id)}>
              <UsersRound size={18} /> Buat proyek bersama
            </button>
          )}
        </section>
      )}
      <div className="cm-inset stack">
        <h3>{weekLabel(week)}</h3>
        {user.pending ? (
          <p className="muted small">Jadwal sementara. Penugasan tersedia setelah aktivasi akun.</p>
        ) : (
          <Usage usage={usage} scale={scale} />
        )}
        <table className="cm-calendar">
          <caption>Jam per hari · {number(user.capacity)} jam per minggu</caption>
          <thead>
            <tr>
              <th scope="col">Hari</th>
              <th scope="col">Jatah</th>
              <th scope="col">Beban</th>
              <th scope="col">Sisa</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 7 }, (_, i) => {
              const day = today(week * 7 + i)
              const hours = user.hoursByDate?.[day] ?? user.dailyHours?.[new Date(day).getUTCDay()]
              const busy = user.unavailable?.includes(day) || hours === 0
              const booked = dailyLoad(db, user, day)
              const daily = busy ? 0 : (hours ?? user.capacity / 7)
              const left = Math.round((daily - booked) * 1e6) / 1e6
              return (
                <tr key={day} className={busy ? 'cm-away' : ''}>
                  <th scope="row">
                    <time dateTime={day}>
                      {dayName.format(new Date(day + 'T12:00:00'))} {Number(day.slice(-2))}
                    </time>
                  </th>
                  <td>{busy ? 'Libur' : number(daily)}</td>
                  <td>{number(booked)}</td>
                  <td className={left < 0 ? 'error' : ''}>{number(left)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="muted small">Sisa jam negatif berarti beban berlebih.</p>
      </div>
      <details className="cm-rights">
        <summary>Kapasitas empat minggu</summary>
        {[week, week + 1, week + 2, week + 3].map((w) => {
          const stats = load(db, user, project, w)
          return (
            <div className="cm-week-check" key={w}>
              <b>{weekLabel(w)}</b>
              <span className={stats.overload ? 'error' : 'muted'}>
                {number(stats.hours)} dari {number(stats.capacity)} jam · {stats.label}
              </span>
            </div>
          )
        })}
      </details>
      {!!memberships.length && (
        <details className="cm-rights">
          <summary>Proyek dan fungsi anggota ({memberships.length})</summary>
          <p className="muted small">
            Fungsi menjelaskan tanggung jawab di setiap proyek. Pemilik dapat membatasi akses pengelola
            per proyek.
          </p>
          {memberships.map((p) => (
            <ProjectFunction
              key={p.id + ':' + (p.memberRoles?.[user.id] ?? '')}
              project={p}
              user={user}
            />
          ))}
        </details>
      )}
      <section className="stack">
        <h3>Alokasi periode ini ({visibleWork.length + revisions.length})</h3>
        {revisions.map((task) => (
          <button
            key={task.id}
            className="cm-inset cm-task cm-between"
            onClick={() => open('task', task.id)}
          >
            <span>
              <strong>{task.title}</strong>
              <span className="muted small">
                Jam revisi belum dihitung · {dateLabel(actionDue(task))}
              </span>
            </span>
            <ChevronRight />
          </button>
        ))}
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
                {number(hours)} jam · {dateLabel(actionDue(task))}
              </span>
            </span>
            <ChevronRight />
          </button>
        ))}
        {!visibleWork.length && !revisions.length && (
          <p className="muted">Tidak ada alokasi yang dapat ditampilkan pada rentang ini.</p>
        )}
        {(visibleWork.length !== usage.allocations.length || db.hiddenLoad?.[user.id]) && (
          <p className="muted small">
            Total juga mencakup proyek di luar akses Anda. Rincian proyek tersebut disembunyikan.
          </p>
        )}
      </section>
    </Sheet>
  )
}

function Suggestion({ members, team }: { members: Allocation[]; team: Allocation[] }) {
  const { go, project, projects, db, canManage, me } = useApp()
  if (!project) return null
  const choice = canManage ? suggestMove(db, me, projects, members, team) : undefined
  const overloaded = choice?.overloaded ?? members.find((m) => m.usage.overload && !m.user.pending)
  const task = choice?.task
  const spare = choice?.spare
  if (members.every((m) => m.user.pending))
    return (
      <button className="btn" onClick={() => go('workspace')}>
        Lihat anggota yang belum aktif
      </button>
    )
  const missing = members.find((m) => !m.user.pending && m.usage.label === 'Belum diatur')
  const title = overloaded
    ? canManage
      ? 'Atur ulang beban'
      : 'Beban melebihi kapasitas'
    : missing
      ? 'Lengkapi kapasitas'
      : 'Beban dalam batas'
  const message = overloaded
    ? spare && task
      ? 'Alihkan ' +
        task.title +
        ' dari ' +
        overloaded.user.name +
        ' ke ' +
        displayName(spare.user, db.users) +
        '.'
      : canManage
        ? 'Tinjau prioritas dan tenggat tugas ' + overloaded.user.name + '.'
        : 'Bahas beban ' + overloaded.user.name + ' dengan pengelola proyek.'
    : missing
      ? 'Pemilik ruang kerja dapat melengkapi kapasitas ' + missing.user.name + '.'
      : 'Semua anggota yang tampil masih sesuai kapasitas.'
  return (
    <button
      className="card cm-suggestion cm-action"
      onClick={() =>
        overloaded
          ? go('team', overloaded.user.id + (spare && task ? '~' + task.id + '~' + spare.user.id : ''))
          : missing
            ? go('workspace')
            : go('board', project?.id)
      }
    >
      <span className="cm-icon">
        <Scale />
      </span>
      <span className="cm-suggestion-copy">
        <strong>{title}</strong>
        <span>{message}</span>
      </span>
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
  const { db, project, param, go, sheet, canManage, open, me } = useApp()
  const canCreate = canCreateProject(me, db)
  const [view, update] = useView('team', {
    week: 0,
    scope: 'project',
    query: '',
    load: '',
    division: '',
    minimum: '',
    sortRemaining: false,
    listStyle: 'list',
  })
  const week = view.week
  const scope = project ? view.scope : 'all'
  const [advanced, expand] = useState(!!(view.load || view.division || view.minimum))
  const list = db.users
    .filter(
      (u) =>
        scope === 'all' || (project && (project.members.includes(u.id) || u.id === project.manager)),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
  const divisionCounts = new Map<string, number>()
  for (const user of list)
    if (user.division) divisionCounts.set(user.division, (divisionCounts.get(user.division) ?? 0) + 1)
  const divisions = [...divisionCounts.keys()].sort((a, b) => a.localeCompare(b, 'id'))
  const selectedDivision = divisionCounts.has(view.division) ? view.division : ''
  const minimum = view.load === 'pending' ? '' : view.minimum
  const invalidHours = !validMinimum(minimum)
  function allocate(user: User): Allocation {
    const usage = load(db, user, project, week)
    return {
      user,
      usage,
      work: [...usage.allocations.map((a) => a.task), ...usage.unestimated].filter(
        (task) => scope === 'all' || task.projectId === project?.id,
      ),
    }
  }
  const team = list
    .map(allocate)
    .sort(
      (a, b) => Number(b.usage.overload) - Number(a.usage.overload) || b.usage.percent - a.usage.percent,
    )
  const user = db.users.find((u) => u.id === param.split('~')[0])
  const selected = user && allocate(user)
  const shownRole = (user: User) => projectRole(user, scope === 'project' ? project : undefined)
  const members = team.filter((item) => {
    const { user } = item
    return (
      matchesMember(
        { ...user, role: shownRole(user) },
        view.query,
        scope === 'project' ? project?.memberRoles?.[user.id] : undefined,
      ) &&
      (!selectedDivision || user.division === selectedDivision) &&
      filterCapacity(item, view.load, minimum)
    )
  })
  if (view.sortRemaining)
    members.sort(
      (a, b) =>
        Number(!!a.user.pending) - Number(!!b.user.pending) || spareHours(b.usage) - spareHours(a.usage),
    )
  const scale = Math.max(125, ...team.map((m) => m.usage.percent))
  return (
    <div className="page cm-page cm-team-page">
      <PageHeader
        title="Beban tim"
        subtitle="Alokasi mingguan di semua proyek aktif."
        action={project && scope === 'project' && <ProjectPicker />}
      />
      <div className="cm-team-tools">
        <div className="tabs" role="group" aria-label="Kelompok anggota">
          {project && (
            <button
              aria-pressed={scope === 'project'}
              className={scope === 'project' ? 'active' : ''}
              onClick={() => update({ scope: 'project', division: '' })}
            >
              Tim proyek
            </button>
          )}
          <button
            aria-pressed={scope === 'all'}
            className={scope === 'all' ? 'active' : ''}
            onClick={() => update({ scope: 'all', division: '' })}
          >
            Semua anggota
          </button>
        </div>
        <div className="cm-week">
          <button
            className="icon-btn"
            aria-label="Minggu sebelumnya"
            onClick={() => update({ week: week - 1 })}
            disabled={!week}
          >
            <ChevronLeft />
          </button>
          <button
            className="cm-range"
            title="Kembali ke tujuh hari terdekat"
            onClick={() => update({ week: 0 })}
          >
            <CalendarDays size={18} />
            <span aria-live="polite">{weekLabel(week)}</span>
          </button>
          <button
            className="icon-btn"
            aria-label="Minggu berikutnya"
            onClick={() => update({ week: week + 1 })}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      {!project && (
        <section className="card cm-reset">
          <div>
            <h2>Belum ada proyek aktif</h2>
            <p className="muted">
              {canCreate
                ? 'Mulai proyek untuk membagi tugas dan melihat beban tim.'
                : 'Hubungi pengelola untuk bergabung dalam proyek.'}
            </p>
          </div>
          {canCreate ? (
            <button className="btn primary" onClick={() => open('create-project')}>
              Buat proyek
            </button>
          ) : (
            <button className="btn" onClick={() => go('workspace')}>
              Lihat ruang kerja
            </button>
          )}
        </section>
      )}
      {team.length > 0 && (
        <>
          <div className="cm-roster-tools">
            <div className="cm-team-search">
              <Search
                placeholder="Cari anggota"
                value={view.query}
                onChange={(query) => update({ query })}
              />
              {advanced && (
                <select
                  aria-label="Ketersediaan"
                  value={view.load}
                  onChange={(e) =>
                    update({
                      load: e.target.value,
                      minimum: e.target.value === 'pending' ? '' : view.minimum,
                    })
                  }
                >
                  <option value="">Semua kapasitas</option>
                  <option value="over">Beban berlebih</option>
                  <option value="free">Ada waktu luang</option>
                  <option value="away">Tidak tersedia</option>
                  <option value="pending">Belum aktif</option>
                </select>
              )}
              <button className="btn" aria-expanded={advanced} onClick={() => expand(!advanced)}>
                <SlidersHorizontal size={17} /> Filter
                {view.sortRemaining || minimum || selectedDivision || view.load ? ' aktif' : ''}
              </button>
            </div>
            {members.length > 0 && (
              <div className="cm-between cm-view-team">
                <div role="group" aria-label="Tampilan anggota" className="tabs">
                  {(
                    [
                      ['list', 'Ringkas', List],
                      ['cards', 'Kartu', LayoutGrid],
                    ] as const
                  ).map(([value, label, Icon]) => (
                    <button
                      key={value}
                      title={label}
                      aria-label={label}
                      className={view.listStyle === value ? 'active' : ''}
                      aria-pressed={view.listStyle === value}
                      onClick={() => update({ listStyle: value })}
                    >
                      <Icon size={18} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          {advanced && (
            <div className="cm-project-filter">
              <label className="field">
                Divisi
                <select value={selectedDivision} onChange={(e) => update({ division: e.target.value })}>
                  <option value="">Semua divisi</option>
                  {divisions.map((division) => (
                    <option key={division} value={division}>
                      {division} ({divisionCounts.get(division)})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Sisa jam minimal
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="168"
                  step="0.1"
                  disabled={view.load === 'pending'}
                  aria-invalid={invalidHours}
                  aria-describedby={invalidHours ? 'cm-hour-error' : undefined}
                  value={minimum}
                  placeholder="Contoh 4 jam"
                  onChange={(e) => update({ minimum: e.target.value })}
                />
                {invalidHours && (
                  <span className="error small" role="alert" id="cm-hour-error">
                    Isi 0 sampai 168 jam dengan maksimal satu angka desimal.
                  </span>
                )}
              </label>
              <label className="row cm-sort-time">
                <input
                  type="checkbox"
                  checked={view.sortRemaining}
                  onChange={() => update({ sortRemaining: !view.sortRemaining })}
                />
                Sisa jam terbanyak
              </label>
              <button
                className="btn ghost"
                onClick={() =>
                  update({ query: '', minimum: '', division: '', load: '', sortRemaining: false })
                }
              >
                Hapus filter
              </button>
            </div>
          )}
        </>
      )}
      {members.length ? (
        <>
          <Suggestion members={members} team={team} />
          <div className="cm-between cm-caption small muted">
            <span className="row">
              <UsersRound size={18} />
              <span role="status">
                {members.length} dari {team.length} anggota
              </span>
            </span>
            <span>Garis 100% · Skala 0 - {scale}%</span>
          </div>
          <div className={view.listStyle === 'list' ? 'cm-team-list card' : 'cm-team-grid'}>
            {members.map(({ user, work, usage }) => (
              <button
                key={user.id}
                className={(view.listStyle === 'list' ? '' : 'card ') + 'cm-action cm-member'}
                onClick={() => go('team', user.id)}
              >
                <span className="cm-between">
                  <span className="row">
                    <Avatar user={user} size={view.listStyle === 'list' ? 32 : 46} />
                    <span>
                      <strong>{displayName(user, db.users)}</strong>
                      <span className="muted small">
                        {roleLabel(shownRole(user))}
                        {user.pending && ' · Belum aktif'}
                        {user.division ? ' · ' + user.division : ''}
                        {scope === 'project' &&
                          project?.memberRoles?.[user.id] &&
                          ' · ' + project.memberRoles[user.id]}
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="muted" />
                </span>
                {user.pending ? (
                  <span className="small muted">Kapasitas tersedia setelah aktivasi.</span>
                ) : (
                  <Usage usage={usage} scale={scale} />
                )}
                <span className="cm-member-bottom muted small">
                  {work.length} tugas
                  {scope === 'project' && usage.projectHours !== usage.hours
                    ? ' · ' + number(usage.projectHours) + ' jam di proyek ini'
                    : ''}
                </span>
              </button>
            ))}
          </div>
        </>
      ) : team.length ? (
        <Empty
          title={invalidHours ? 'Periksa sisa jam minimal' : 'Tidak ada anggota yang cocok'}
          description={
            invalidHours
              ? 'Buka Filter dan isi 0 sampai 168 jam.'
              : 'Periksa nama, divisi atau kapasitas yang dicari.'
          }
          action={
            <button
              className="btn"
              onClick={() => update({ query: '', minimum: '', division: '', load: '' })}
            >
              Hapus filter
            </button>
          }
        />
      ) : (
        <Empty
          title={project ? 'Belum ada anggota proyek' : 'Belum ada proyek'}
          description="Pilih Semua anggota untuk melihat tim di ruang kerja."
          action={
            (project ? canManage && canManageProject(me, project) : canCreate) ? (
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
      <div className="cm-dates">
        <button className="btn" onClick={() => go('workspace')}>
          Anggota dan akses
        </button>
        {project && (
          <button className="btn" onClick={() => go('members', project.id)}>
            Anggota proyek
          </button>
        )}
      </div>
      {!sheet && selected && (
        <MemberTasks
          key={param}
          member={selected}
          scale={Math.max(scale, selected.usage.percent)}
          week={week}
        />
      )}
      {!sheet && param && !selected && (
        <Sheet title="Anggota tidak ditemukan" onClose={() => go('team', undefined, true)}>
          <p>Anggota tidak lagi ada di ruang kerja ini.</p>
        </Sheet>
      )}
    </div>
  )
}

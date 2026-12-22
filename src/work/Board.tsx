import {
  ArrowRight,
  Ban,
  CalendarDays,
  CheckCheck,
  ChevronRight,
  Clock3,
  FileUp,
  FolderKanban,
  Link2,
  MoveRight,
  PanelTopOpen,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  List,
  Columns3,
  Bookmark,
  BookmarkCheck,
} from 'lucide-react'
import { memo, useCallback, useMemo, useRef, useState, type DragEvent } from 'react'
import { useApp } from '../app'
import {
  dateLabel,
  today,
  type Project,
  type Status,
  type Task,
  type User,
  type Session,
} from '../model'
import { Avatar, Badge, Empty, PageHeader, Search } from '../ui'
import { RestoreTasks } from './RestoreTasks'
import { Meter, StatusBadge, Tabs } from './Controls'
import { TaskAction, type Action } from './TaskActions'
import {
  canSubmit,
  canWork,
  isLocked,
  isWritable,
  move,
  priorities,
  stages,
  transitionError,
  waitingOn,
} from './workflow'

type QuickAction = { task: Task; action: Action }
type View = { query: string; person: string; priority: string; list: boolean }
const emptyView: View = { query: '', person: '', priority: '', list: false }
function loadView(key: string, project: Project): View {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (saved && typeof saved.query === 'string')
      return {
        query: saved.query,
        person: project.members.includes(saved.person) ? saved.person : '',
        priority: priorities.includes(saved.priority) ? saved.priority : '',
        list: saved.list === true,
      }
  } catch {}
  return emptyView
}

const TaskCard = memo(function TaskCard({
  task,
  choose,
  drag,
  open,
  canMove,
  waiting,
  user,
  overdue,
}: {
  task: Task
  choose: (item: QuickAction) => void
  drag: (id: string) => void
  open: Session['open']
  canMove: boolean
  waiting: string
  user?: User
  overdue: boolean
}) {
  return (
    <article
      className="wk-task"
      draggable={canMove}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', task.id)
        event.dataTransfer.effectAllowed = 'move'
        drag(task.id)
      }}
      onDragEnd={() => drag('')}
    >
      <button className="wk-task-open" onClick={() => open('task', task.id)}>
        <span className="wk-between">
          <StatusBadge status={task.priority} />
          <Avatar user={user} size={30} />
        </span>
        <strong>{task.title}</strong>
        <span className="wk-assignee">
          <span className="sr-only">Penanggung jawab </span>
          {user?.name ?? 'Mantan anggota'}
        </span>
        {task.blocker && (
          <span className="wk-reason">
            <Ban size={15} />
            {task.blocker}
          </span>
        )}
        {waiting.length > 0 && (
          <span className="wk-wait">
            <Link2 size={15} />
            Menunggu {waiting}
          </span>
        )}
        {task.progress > 0 && task.progress < 100 && (
          <span className="row">
            <Meter value={task.progress} label="Progres" />
            {task.progress}%
          </span>
        )}
        <span className={'row ' + (overdue ? 'wk-overdue' : 'muted')}>
          <CalendarDays size={16} />
          {overdue ? 'Terlambat · ' : ''}
          {dateLabel(task.due)}
        </span>
      </button>
      {canMove && (
        <button
          className="wk-move"
          onClick={() => choose({ task, action: 'move' })}
          aria-label={'Pindahkan ' + task.title}
        >
          <MoveRight size={17} />
          Pindahkan
        </button>
      )}
    </article>
  )
})

const pageSize = 12
function TaskColumn({
  tasks,
  choose,
  drag,
  waiting,
  people,
}: {
  tasks: Task[]
  choose: (item: QuickAction) => void
  drag: (id: string) => void
  waiting: Map<string, string>
  people: Map<string, User>
}) {
  const app = useApp()
  const day = today()
  const [limit, show] = useState(pageSize)
  const container = useRef<HTMLDivElement>(null)
  const remaining = tasks.length - limit
  const reveal = () => {
    show(limit + pageSize)
    requestAnimationFrame(() => {
      container.current?.querySelectorAll<HTMLButtonElement>('.wk-task-open')[limit]?.focus()
    })
  }
  return (
    <div className="wk-cards" ref={container}>
      {tasks.slice(0, limit).map((t) => (
        <TaskCard
          key={t.id}
          task={t}
          choose={choose}
          drag={drag}
          open={app.open}
          canMove={canWork(app, t) && !isLocked(t)}
          overdue={t.due < day && t.status !== 'Terverifikasi'}
          waiting={t.deps
            .map((id) => waiting.get(id))
            .filter(Boolean)
            .join(', ')}
          user={people.get(t.assignee)}
        />
      ))}
      {remaining > 0 && (
        <button className="btn wk-show-more" onClick={reveal}>
          Tampilkan {Math.min(remaining, pageSize)} lagi ({remaining} tersisa)
        </button>
      )}
      {!tasks.length && <p className="wk-empty-column">Belum ada tugas di sini.</p>}
    </div>
  )
}

export function Board({ project }: { project: Project }) {
  const app = useApp()
  const { db, tasks, canManage, open } = app
  const viewKey = ['teamour', 'view', db.id, app.me.id, project.id].join('.')
  const [saved, saveView] = useState(() => loadView(viewKey, project))
  const [query, setQuery] = useState(saved.query)
  const [person, setPerson] = useState(saved.person)
  const [priority, setPriority] = useState(saved.priority)
  const [list, setList] = useState(saved.list)
  const [expanded, expand] = useState(false)
  const filterCount = Number(!!person) + Number(!!priority)
  const current = { query, person, priority, list }
  const savedNow = JSON.stringify(current) === JSON.stringify(saved) && saved !== emptyView
  const bookmark = () => {
    try {
      if (savedNow) localStorage.removeItem(viewKey)
      else localStorage.setItem(viewKey, JSON.stringify(current))
      saveView(savedNow ? emptyView : current)
      app.toast(savedNow ? 'Tampilan tersimpan dihapus.' : 'Tampilan akan dibuka lagi untuk proyek ini.')
    } catch {
      app.toast('Tampilan tidak dapat disimpan di peramban ini.', true)
    }
  }
  const [tab, setTab] = useState<Status>()
  const [panel, choose] = useState<QuickAction>()
  const [dragged, drag] = useState('')
  const [over, setOver] = useState<Status>()
  const onDrag = useCallback((id: string) => {
    drag(id)
    setOver(undefined)
  }, [])
  const waiting = useMemo(
    () => new Map(db.tasks.filter((t) => t.status !== 'Terverifikasi').map((t) => [t.id, t.title])),
    [db.tasks],
  )
  const people = useMemo(
    () => new Map([...(db.formerUsers ?? []), ...db.users].map((u) => [u.id, u])),
    [db.users, db.formerUsers],
  )
  const start = useRef({ x: 0, y: 0 })
  const shown = tasks.filter(
    (t) =>
      (!person || t.assignee === person) &&
      (!priority || t.priority === priority) &&
      t.title.toLowerCase().includes(query.trim().toLowerCase()),
  )
  const reset = () => {
    setQuery('')
    setPerson('')
    setPriority('')
    setTab(undefined)
  }
  const clear = () => choose(undefined)
  const drop = (event: DragEvent, status: Status) => {
    event.preventDefault()
    drag('')
    setOver(undefined)
    const task = tasks.find((t) => t.id === dragged)
    if (!task || !canWork(app, task) || task.status === status) return
    const issue = transitionError(tasks, task, status)
    if (issue) return app.toast(issue, true)
    if (status === 'Terhambat') return choose({ task, action: 'block' })
    if (status === 'Ditinjau' && !canSubmit(app, task))
      return app.toast('Minta penanggung jawab mengirim bukti.', true)
    if (status === 'Ditinjau') return choose({ task, action: 'submit' })
    move(app, task, status)
  }
  const grouped = stages.map((value) => ({ value, tasks: shown.filter((t) => t.status === value) }))
  const selected = tab ?? grouped.find((group) => group.tasks.length)?.value ?? stages[0]
  return (
    <div className={'wk-board' + (list ? ' wk-list' : '')}>
      <div className={'wk-filters' + (expanded ? ' filters-open' : '')}>
        <Search
          placeholder="Cari tugas"
          value={query}
          onChange={(value) => {
            setQuery(value)
            setTab(undefined)
          }}
        />
        <div className="wk-view-actions">
          <button
            className="btn wk-filter-toggle"
            type="button"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            <SlidersHorizontal size={17} />
            Filter{filterCount ? ' ' + filterCount : ''}
          </button>
          <button
            className="icon-btn"
            type="button"
            title={list ? 'Tampilan papan' : 'Tampilan daftar'}
            aria-label={list ? 'Tampilan papan' : 'Tampilan daftar'}
            onClick={() => setList(!list)}
          >
            {list ? <Columns3 size={18} /> : <List size={18} />}
          </button>
          <button
            className="icon-btn"
            type="button"
            aria-pressed={savedNow}
            title={savedNow ? 'Hapus tampilan tersimpan' : 'Simpan tampilan dan filter'}
            aria-label={savedNow ? 'Hapus tampilan tersimpan' : 'Simpan tampilan dan filter'}
            onClick={bookmark}
          >
            {savedNow ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
          </button>
        </div>
        <select
          aria-label="Anggota"
          value={person}
          onChange={(e) => {
            setPerson(e.target.value)
            setTab(undefined)
          }}
        >
          <option value="">Semua anggota</option>
          {db.users
            .filter((u) => project.members.includes(u.id))
            .map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
        </select>
        <select
          aria-label="Prioritas"
          value={priority}
          onChange={(e) => {
            setPriority(e.target.value)
            setTab(undefined)
          }}
        >
          <option value="">Semua prioritas</option>
          {priorities.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </div>
      {Boolean(query || person || priority) && shown.length > 0 && (
        <div className="wk-between">
          <span className="muted small" role="status">
            {shown.length} hasil {person ? '· ' + db.users.find((u) => u.id === person)?.name : ''}{' '}
            {priority ? '· ' + priority : ''}
          </span>
          <button className="btn ghost" onClick={reset}>
            Hapus filter
          </button>
        </div>
      )}
      {shown.length ? (
        <>
          <div className="wk-stage-tabs">
            <Tabs
              label="Kolom papan tugas"
              options={grouped.map((g) => ({ value: g.value, count: g.tasks.length }))}
              value={selected}
              onChange={setTab}
            />
          </div>
          <div
            className="wk-columns"
            onTouchStart={(e) => {
              start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
            }}
            onTouchEnd={(e) => {
              const dx = e.changedTouches[0].clientX - start.current.x
              const dy = e.changedTouches[0].clientY - start.current.y
              if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.6) return
              const next = stages[stages.indexOf(selected) + (dx < 0 ? 1 : -1)]
              if (next) setTab(next)
            }}
          >
            {grouped
              .filter((g) => !list || g.tasks.length)
              .map(({ value, tasks }) => (
                <section
                  key={value}
                  aria-label={value}
                  className={
                    'glass wk-column' +
                    (selected === value ? ' current' : '') +
                    (dragged && over === value ? ' dropping' : '')
                  }
                  onDragOver={(event) => {
                    if (dragged) {
                      event.preventDefault()
                      setOver(value)
                    }
                  }}
                  onDrop={(event) => drop(event, value)}
                >
                  <h3>
                    {value}
                    <span>{tasks.length}</span>
                  </h3>
                  <TaskColumn
                    key={JSON.stringify([priority, person, query])}
                    tasks={tasks}
                    choose={choose}
                    drag={onDrag}
                    waiting={waiting}
                    people={people}
                  />
                </section>
              ))}
          </div>
        </>
      ) : (
        <Empty
          title={tasks.length ? 'Tugas tidak ditemukan' : 'Belum ada tugas'}
          description={
            tasks.length ? 'Coba kata kunci atau filter lain.' : 'Tugas baru akan muncul di papan ini.'
          }
          action={
            tasks.length ? (
              <button className="btn" onClick={reset}>
                <RotateCcw size={16} />
                Hapus filter
              </button>
            ) : canManage && isWritable(project) ? (
              <button className="btn" onClick={() => open('create-task', project.id)}>
                <Plus size={17} />
                Buat tugas pertama
              </button>
            ) : undefined
          }
        />
      )}
      {canManage && isWritable(project) && <RestoreTasks project={project} />}
      {panel && <TaskAction {...panel} close={clear} cancel={clear} />}
    </div>
  )
}

function PersonalCard({ task, choose }: { task: Task; choose: (item: QuickAction) => void }) {
  const app = useApp()
  const { db, open, go } = app
  const waiting = waitingOn(db.tasks, task)
  const view = () => open('task', task.id)
  const evidence = db.evidence.find((e) => e.taskId === task.id)
  const primary = () => {
    if (waiting.length)
      return (
        <button className="btn" onClick={view}>
          <Link2 size={16} />
          Lihat ketergantungan
        </button>
      )
    if (isLocked(task))
      return evidence ? (
        <button
          className="btn"
          onClick={() => {
            app.selectProject(task.projectId)
            go('evidence', task.id)
          }}
        >
          Lihat bukti
          <ArrowRight size={17} />
        </button>
      ) : null
    if (task.status === 'Terhambat')
      return (
        <button className="btn" onClick={view}>
          Tinjau hambatan
          <ChevronRight size={16} />
        </button>
      )
    if (task.status === 'Belum mulai')
      return (
        <button className="btn" onClick={() => move(app, task, 'Dikerjakan')}>
          Mulai tugas
          <ArrowRight size={16} />
        </button>
      )
    if (!task.required)
      return (
        <button className="btn" onClick={() => move(app, task, 'Terverifikasi')}>
          <CheckCheck size={16} />
          Selesaikan tugas
        </button>
      )
    return (
      <button className="btn wk-blue" onClick={() => choose({ task, action: 'submit' })}>
        <FileUp size={17} />
        {evidence ? 'Kirim ulang bukti' : 'Kirim bukti'}
      </button>
    )
  }
  return (
    <article className="card wk-personal">
      <button className="wk-open" onClick={view}>
        <span className="wk-between">
          <StatusBadge status={task.status} />
          <ChevronRight size={19} />
        </span>
        <strong>{task.title}</strong>
        <span className="muted row">
          <FolderKanban size={17} />
          {db.projects.find((p) => p.id === task.projectId)?.name}
        </span>
        <span className="muted row">
          <CalendarDays size={17} />
          {dateLabel(task.due)}
          <Clock3 size={16} />
          {task.hours} jam
        </span>
        {task.blocker && (
          <span className="wk-reason">
            <Ban size={16} />
            {task.blocker}
          </span>
        )}
        {waiting.length > 0 && (
          <span className="wk-wait">
            <Link2 size={16} />
            Menunggu {waiting.map((t) => t.title).join(', ')}
          </span>
        )}
        {evidence?.status === 'Perlu revisi' && <span className="wk-note">{evidence.note}</span>}
        <span className="row">
          <Meter value={task.progress} label="Progres" />
          {task.progress}%
        </span>
      </button>
      <div className="wk-personal-actions">
        {primary()}
        {!waiting.length && !isLocked(task) && !task.blocker && (
          <button className="btn ghost" onClick={() => choose({ task, action: 'block' })}>
            Laporkan hambatan
          </button>
        )}
      </div>
    </article>
  )
}

export function MyTasks() {
  const { me, db, projects, go, canManage, open } = useApp()
  const [query, setQuery] = useState('')
  const [projectId, setProject] = useState('')
  const [panel, choose] = useState<QuickAction>()
  const clear = () => choose(undefined)
  const available = projects.filter((p) => p.status !== 'Diarsipkan')
  const mine = db.tasks.filter(
    (t) => t.assignee === me.id && available.some((p) => p.id === t.projectId),
  )
  const shown = mine
    .filter(
      (t) =>
        (!projectId || t.projectId === projectId) &&
        t.title.toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => a.due.localeCompare(b.due))
  const groups = ['Siap dimulai', 'Tugas berjalan', 'Menunggu tugas lain', 'Selesai']
  const classify = (task: Task) =>
    task.status === 'Terverifikasi'
      ? 3
      : waitingOn(db.tasks, task).length
        ? 2
        : task.status === 'Belum mulai'
          ? 0
          : 1
  const selected = available.find((p) => p.id === projectId)
  const nonempty = groups
    .map((name, i) => ({ name, tasks: shown.filter((t) => classify(t) === i) }))
    .filter((g) => g.tasks.length)
  return (
    <div className="page wk">
      <PageHeader
        title="Tugas saya"
        subtitle={
          mine.filter((t) => classify(t) !== 3).length + ' tugas belum selesai di seluruh proyek.'
        }
        action={
          canManage && (selected ? isWritable(selected) : available.some(isWritable)) ? (
            <button className="btn primary" onClick={() => open('create-task', projectId || undefined)}>
              <Plus size={18} />
              Buat tugas
            </button>
          ) : undefined
        }
      />
      <div className="wk-toolbar">
        <Search placeholder="Cari tugas saya" value={query} onChange={setQuery} />
        <select
          value={projectId}
          onChange={(e) => setProject(e.target.value)}
          aria-label="Filter proyek"
        >
          <option value="">Semua proyek</option>
          {available.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      {selected && !isWritable(selected) && (
        <div className="wk-note">Proyek selesai. Pilih proyek aktif untuk menambah tugas.</div>
      )}
      {nonempty.length ? (
        <div className={'wk-mine wk-mine-' + nonempty.length}>
          {nonempty.map((group) => (
            <section key={group.name}>
              <h2>
                {group.name} <Badge>{group.tasks.length}</Badge>
              </h2>
              <div className="wk-mine-list">
                {group.tasks.map((t) => (
                  <PersonalCard key={t.id} task={t} choose={choose} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <Empty
          title={!mine.length ? 'Belum ada tugas untuk Anda' : 'Tugas tidak ditemukan'}
          action={
            mine.length ? (
              <button
                className="btn"
                onClick={() => {
                  setProject('')
                  setQuery('')
                }}
              >
                Hapus filter
              </button>
            ) : (
              <button className="btn" onClick={() => go('projects')}>
                <PanelTopOpen size={18} />
                Lihat proyek
              </button>
            )
          }
        />
      )}
      {panel && <TaskAction {...panel} close={clear} cancel={clear} />}
    </div>
  )
}

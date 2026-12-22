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
  SlidersHorizontal,
  List,
  Columns3,
  Bookmark,
  BookmarkCheck,
  ListChecks,
} from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { useApp } from '../app'
import { type BoardView, sameBoardView, taskMatch } from './find'
import {
  canManageProject,
  dateLabel,
  formatHours,
  today,
  type Project,
  type Status,
  type Task,
  type User,
  type Session,
} from '../model'
import { Avatar, Badge, Empty, PageHeader, Search } from '../ui'
import { actionDue, available as availableHours, dailyLoad } from '../insights/engine'
import {
  byActionDate,
  pastActionDate,
  personalGroup,
  personalHours,
  personLabel,
  readyToday,
  remainingHours,
} from './schedule'
import { BulkTasks } from './BulkTasks'
import { DailyPlan } from './DailyPlan'
import { RestoreTasks } from './RestoreTasks'
import { Meter, StatusBadge, Tabs } from './Controls'
import { TaskAction, type Action } from './TaskActions'
import {
  canSubmit,
  needsRevision,
  canWork,
  isLocked,
  isWritable,
  latestSubmission,
  move,
  priorities,
  stages,
  transitionError,
  waitingOn,
} from './workflow'

type QuickAction = { task: Task; action: Action }
const emptyView: BoardView = { ready: false, query: '', person: '', priority: '', list: false }
function loadView(key: string, project: Project): BoardView {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (saved && typeof saved.query === 'string')
      return {
        query: saved.query,
        ready: saved.ready === true,
        person: project.members.includes(saved.person) ? saved.person : '',
        priority: priorities.includes(saved.priority) ? saved.priority : '',
        list: saved.list === true,
      }
  } catch {}
  return emptyView
}

function Prerequisites({
  title,
  items,
  open,
}: {
  title: string
  items: Pick<Task, 'id' | 'title'>[]
  open: Session['open']
}) {
  const links = items.map((item) => (
    <button
      key={item.id}
      type="button"
      className="wk-move wk-parent-link"
      onClick={() => open('task', item.id)}
      aria-label={(items.length === 1 ? 'Menunggu ' : '') + item.title + ' · Prasyarat untuk ' + title}
    >
      <Link2 size={16} /> {items.length === 1 ? 'Menunggu ' : ''}
      {item.title}
    </button>
  ))
  return (
    <div className="wk-blocker-links">
      {items.length > 1 ? (
        <details>
          <summary>Lihat {items.length} prasyarat</summary>
          {links}
        </details>
      ) : (
        links
      )}
    </div>
  )
}

const TaskCard = memo(function TaskCard({
  snippet,
  task,
  choose,
  drag,
  open,
  canMove,
  waiting,
  ready,
  user,
  overdue,
}: {
  task: Task
  choose: (item: QuickAction) => void
  drag: (id: string) => void
  open: Session['open']
  canMove: boolean
  waiting: Map<string, string>
  ready: boolean
  user?: User
  overdue: boolean
  snippet?: string
}) {
  const blockers = task.deps.filter((id) => waiting.has(id))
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
        </span>
        <strong>{task.title}</strong>
        <span className="wk-assignee">
          <Avatar user={user} size={22} />
          <span className="sr-only">Penanggung jawab </span>
          {user?.name ?? 'Mantan anggota'}
        </span>
        {snippet && <span className="wk-excerpt">{snippet}</span>}
        {task.blocker && (
          <span className="wk-reason" title={task.blocker}>
            <Ban size={15} />
            {task.blocker.length <= 48
              ? task.blocker
              : task.blocker.slice(0, 32).replace(/\s+\S*$/, '') + '… Baca alasan'}
          </span>
        )}
        {task.status === 'Belum mulai' && !blockers.length && (ready || task.start > today()) && (
          <span className="wk-readiness">
            {ready ? 'Siap dikerjakan' : 'Mulai ' + dateLabel(task.start)}
          </span>
        )}
        {task.progress > 0 && !isLocked(task) && (
          <span className="row">
            <Meter value={task.progress} label="Progres" />
            {task.progress}%
            {task.progress === 100 && (task.required || needsRevision(task))
              ? ' · Belum kirim bukti'
              : ''}
          </span>
        )}
        <span className={'row ' + (overdue ? 'wk-overdue' : 'muted')}>
          <CalendarDays size={16} />
          {overdue ? 'Terlambat · ' : ''}
          {task.status === 'Ditinjau' ? 'Tinjau ' : ''}
          {dateLabel(actionDue(task))}
        </span>
      </button>
      {blockers.length ? (
        <Prerequisites
          title={task.title}
          open={open}
          items={blockers.map((id) => ({ id, title: waiting.get(id)! }))}
        />
      ) : (
        canMove && (
          <button
            className="wk-move"
            onClick={() => choose({ task, action: 'move' })}
            aria-label={'Ubah status ' + task.title}
          >
            <MoveRight size={17} />
            Ubah status
          </button>
        )
      )}
    </article>
  )
})

const pageSize = 12
function TaskColumn({
  excerpts,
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
  excerpts: Map<string, string>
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
          snippet={excerpts.get(t.id)}
          choose={choose}
          drag={drag}
          open={app.open}
          canMove={canWork(app, t) && !isLocked(t)}
          overdue={pastActionDate(t, day)}
          waiting={waiting}
          ready={readyToday(
            t,
            app.db.tasks,
            app.projects.find((p) => p.id === t.projectId),
          )}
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
  const { db, tasks, open } = app
  const canManage = app.canManage && canManageProject(app.me, project)
  const lastLink = useRef('')
  useEffect(() => {
    const showComment = () => {
      const [path, query] = location.hash.split('?')
      const space = new URLSearchParams(query).get('space')
      const [, , board, projectId, panel, taskId, commentId] = path.split('/')
      if (board !== 'board' || projectId !== project.id || panel !== 'catatan' || !commentId) {
        lastLink.current = ''
        return
      }
      if (location.hash === lastLink.current) return
      lastLink.current = location.hash
      if (space && space !== db.id)
        return app.toast('Buka ruang kerja asal untuk melihat catatan ini.', true)
      if (tasks.some((t) => t.id === taskId)) open('task', taskId)
      else app.toast('Tugas pada tautan catatan tidak tersedia.', true)
    }
    showComment()
    window.addEventListener('hashchange', showComment)
    return () => window.removeEventListener('hashchange', showComment)
  }, [app, open, project.id, tasks])
  const viewKey = ['teamour', 'view', db.id, app.me.id, project.id].join('.')
  const [saved, saveView] = useState(() => loadView(viewKey, project))
  const [query, setQuery] = useState(saved.query)
  const [person, setPerson] = useState(saved.person)
  const [priority, setPriority] = useState(saved.priority)
  const [list, setList] = useState(saved.list)
  const [ready, setReady] = useState(saved.ready)
  const [bulk, setBulk] = useState(false)
  const [scope, setScope] = useState<Status>()
  const [expanded, expand] = useState(false)
  const filterCount = Number(!!person) + Number(!!priority) + Number(ready)
  const current = { ready, query, person, priority, list }
  const savedNow = saved !== emptyView && sameBoardView(current, saved)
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
  const [reason, reasonForDrop] = useState('')
  const [over, setOver] = useState<Status>()
  const onDrag = useCallback((id: string) => {
    reasonForDrop('')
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
  const start = useRef<{ x: number; y: number } | null>(null)
  const tabs = useRef<HTMLDivElement>(null)
  const dragError = (status: Status) => {
    const t = tasks.find((row) => row.id === dragged)
    if (!t || !canWork(app, t) || t.status === status) return 'Pilih kolom lain.'
    return (
      transitionError(tasks, t, status) ||
      (status === 'Ditinjau' && !canSubmit(app, t) ? 'Minta penanggung jawab mengirim bukti.' : '')
    )
  }
  const excerpts = new Map<string, string>()
  const shown = tasks
    .filter(
      (t) =>
        (!ready || readyToday(t, db.tasks, project)) &&
        (!person || t.assignee === person) &&
        (!priority || t.priority === priority),
    )
    .filter((t) => {
      const match = taskMatch(t, query, people.get(t.assignee)?.name)
      if (match) excerpts.set(t.id, match)
      return match !== undefined
    })
  const reset = () => {
    setQuery('')
    setPerson('')
    setPriority('')
    setReady(false)
    setTab(undefined)
  }
  const clear = () => choose(undefined)
  const drop = (event: DragEvent, status: Status) => {
    event.preventDefault()
    reasonForDrop('')
    drag('')
    setOver(undefined)
    const task = tasks.find((t) => t.id === dragged)
    if (!task || !canWork(app, task) || task.status === status) return
    const issue = dragError(status)
    if (issue) return app.toast(issue, true)
    if (status === 'Terhambat') return choose({ task, action: 'block' })
    if (status === 'Ditinjau' && !canSubmit(app, task))
      return app.toast('Minta penanggung jawab mengirim bukti.', true)
    if (status === 'Ditinjau') return choose({ task, action: 'submit' })
    if (status === 'Terverifikasi') return choose({ task, action: 'complete' })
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
            className="btn wk-only-ready"
            aria-pressed={ready}
            onClick={() => {
              setReady(!ready)
              setTab(undefined)
            }}
          >
            Siap hari ini
          </button>
          {canManage && isWritable(project) && shown.length > 1 && (
            <button
              type="button"
              className="icon-btn"
              title="Ubah beberapa tugas"
              aria-label="Ubah beberapa tugas"
              onClick={() => {
                setScope(!list && tabs.current?.offsetHeight ? selected : undefined)
                setBulk(true)
              }}
            >
              <ListChecks size={18} />
            </button>
          )}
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
                {personLabel(u, db.users)}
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
      {bulk && <BulkTasks project={project} status={scope} tasks={shown} close={() => setBulk(false)} />}
      {reason && (
        <p role="status" className="wk-note">
          {reason}
        </p>
      )}
      {Boolean(query || person || priority || ready) && (
        <div className="wk-between">
          <span className="muted small" role="status">
            {shown.length} hasil
          </span>
          {ready && (
            <button
              className="btn"
              onClick={() => {
                setReady(false)
                setTab(undefined)
              }}
            >
              Siap hari ini ×
            </button>
          )}
          {person && (
            <button
              className="btn"
              onClick={() => {
                setPerson('')
                setTab(undefined)
              }}
            >
              Anggota {people.get(person)?.name ?? 'tidak tersedia'} ×
            </button>
          )}
          {priority && (
            <button
              className="btn"
              onClick={() => {
                setPriority('')
                setTab(undefined)
              }}
            >
              Prioritas {priority} ×
            </button>
          )}
          <button className="btn ghost" onClick={reset}>
            Hapus filter
          </button>
        </div>
      )}
      {shown.length ? (
        <>
          <div className="wk-stage-tabs" ref={tabs}>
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
              if (list || !tabs.current?.offsetHeight || e.touches.length !== 1) {
                start.current = null
                return
              }
              start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
            }}
            onTouchCancel={() => {
              start.current = null
            }}
            onTouchEnd={(e) => {
              if (list || !start.current || !tabs.current?.offsetHeight || e.touches.length) return
              const dx = e.changedTouches[0].clientX - start.current.x
              const dy = e.changedTouches[0].clientY - start.current.y
              start.current = null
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
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setOver(undefined)
                      reasonForDrop('')
                    }
                  }}
                  onDragOver={(event) => {
                    if (!dragged) return
                    const issue = dragError(value)
                    reasonForDrop(issue)
                    if (issue) {
                      event.dataTransfer.dropEffect = 'none'
                      setOver(undefined)
                      return
                    }
                    event.preventDefault()
                    event.dataTransfer.dropEffect = 'move'
                    setOver(value)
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
                    excerpts={excerpts}
                  />
                </section>
              ))}
          </div>
        </>
      ) : (
        <Empty
          title={tasks.length ? 'Tugas tidak ditemukan' : 'Belum ada tugas'}
          description={
            tasks.length
              ? ['Coba kata kunci atau filter lain.', person && people.get(person)?.name, priority]
                  .filter(Boolean)
                  .join(' · ')
              : 'Tugas baru akan muncul di papan ini.'
          }
          action={
            tasks.length ? undefined : canManage && isWritable(project) ? (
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

function PersonalCard({
  snippet,
  task,
  choose,
  estimate,
  correct,
}: {
  task: Task
  choose: (item: QuickAction) => void
  snippet?: string
  estimate?: number
  correct: (hours?: number) => void
}) {
  const app = useApp()
  const { db, open, go } = app
  const [text, edit] = useState(estimate === undefined ? '' : String(estimate).replace('.', ','))
  const invalid = text !== '' && !/^\d+([.,]\d{1,2})?$/.test(text)
  const waiting = waitingOn(db.tasks, task)
  const view = () => open('task', task.id)
  const evidence = latestSubmission(db.evidence, task.id)
  const hoursLeft = personalHours(task, estimate)
  const primary = () => {
    if (waiting.length) return <Prerequisites title={task.title} items={waiting} open={open} />
    if (!isLocked(task) && !canWork(app, task))
      return (
        <button className="btn" onClick={view}>
          Lihat detail
        </button>
      )
    if (db.tasks.some((t) => t.parentId === task.id && t.status !== 'Terverifikasi'))
      return (
        <button className="btn" onClick={view}>
          Lihat subtugas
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
          {task.start > today() ? 'Mulai lebih awal' : 'Mulai tugas'}
          <ArrowRight size={16} />
        </button>
      )
    if (!task.required && !needsRevision(task))
      return (
        <button className="btn" onClick={() => choose({ task, action: 'complete' })}>
          <CheckCheck size={16} />
          Selesaikan tugas
        </button>
      )
    return (
      <button
        className={task.progress >= 100 ? 'btn primary' : 'btn wk-blue'}
        onClick={() => choose({ task, action: 'submit' })}
      >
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
        {snippet && <span className="wk-excerpt">{snippet}</span>}
        <span className="muted row">
          <FolderKanban size={17} />
          {db.projects.find((p) => p.id === task.projectId)?.name}
        </span>
        <span className="muted wk-wrap">
          <span className="row">
            <CalendarDays size={17} />
            {task.status === 'Ditinjau' ? 'Tenggat tinjauan' : 'Tenggat'} {dateLabel(actionDue(task))}
          </span>
          <span className="row">
            <Clock3 size={16} />
            {!hoursLeft && estimate === undefined && needsRevision(task)
              ? 'Revisi belum diestimasi'
              : (task.revisionHours !== undefined && estimate === undefined ? 'Sisa revisi ' : 'Sisa ') +
                formatHours(hoursLeft) +
                ' jam'}
            {estimate !== undefined && !isLocked(task) ? ' · dikoreksi' : ''}
            {hoursLeft !== task.hours && ' · awal ' + formatHours(task.hours) + ' jam'}
          </span>
          {task.startedOn && task.startedOn < task.start ? (
            <span>Dimulai lebih awal {dateLabel(task.startedOn)}</span>
          ) : (
            task.start > today() && <span>Mulai {dateLabel(task.start)}</span>
          )}
        </span>
        {task.blocker && (
          <span className="wk-reason">
            <Ban size={16} />
            {task.blocker}
          </span>
        )}

        {evidence?.status === 'Perlu revisi' && <span className="wk-note">{evidence.note}</span>}
        <span className="row">
          <Meter value={task.progress} label="Progres" />
          {task.progress}%
        </span>
      </button>
      {!db.archived &&
        readyToday(
          task,
          db.tasks,
          app.projects.find((p) => p.id === task.projectId),
        ) && (
          <details className="wk-extra wk-estimate">
            <summary>Koreksi perkiraan hari ini</summary>
            <label className="field">
              Perkiraan sisa kerja (jam)
              <input
                type="text"
                inputMode="decimal"
                value={text}
                maxLength={9}
                aria-invalid={invalid}
                onChange={(e) => edit(e.target.value)}
                placeholder={formatHours(remainingHours(task))}
              />
              <small>
                {invalid
                  ? 'Gunakan jam positif atau nol dengan maksimal dua angka desimal.'
                  : task.revisionHours !== undefined
                    ? 'Hanya untuk rencana pribadi. Kosongkan untuk mengikuti estimasi revisi.'
                    : 'Untuk rencana pribadi. Kosongkan untuk mengikuti progres.'}
              </small>
            </label>
            <button
              type="button"
              className="btn"
              disabled={invalid}
              onClick={() => correct(text === '' ? undefined : Number(text.replace(',', '.')))}
            >
              Terapkan perkiraan
            </button>
          </details>
        )}
      <div className="wk-personal-actions">
        {canWork(app, task) && needsRevision(task) && task.status === 'Perlu revisi' && (
          <button className="btn" onClick={view}>
            {task.revisionHours === undefined ? 'Atur waktu revisi' : 'Ubah waktu revisi'}
          </button>
        )}
        {canWork(app, task) &&
          !waiting.length &&
          task.status === 'Dikerjakan' &&
          task.progress < 100 && (
            <button className="btn primary" onClick={view}>
              Perbarui progres
            </button>
          )}
        {primary()}
        {canWork(app, task) && !waiting.length && !isLocked(task) && !task.blocker && (
          <button className="btn ghost" onClick={() => choose({ task, action: 'block' })}>
            Laporkan hambatan
          </button>
        )}
      </div>
    </article>
  )
}

function personalTime(key: string) {
  const fallback = { budget: '2', estimates: {} as Record<string, number | undefined> }
  try {
    const data = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (
      data &&
      typeof data.budget === 'string' &&
      data.estimates &&
      typeof data.estimates === 'object' &&
      Object.values(data.estimates).every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0)
    )
      return data as typeof fallback
  } catch {
    return fallback
  }
  return fallback
}

export function MyTasks() {
  const { me, db, projects, go, canManage, open } = useApp()
  const [query, setQuery] = useState('')
  const [projectId, setProject] = useState('')
  const [panel, choose] = useState<QuickAction>()
  const clear = () => choose(undefined)
  const [ready, setReady] = useState(false)
  const [fit, setFit] = useState(false)
  const dayKey = ['teamour', 'time', db.id, me.id, today()].join('.')
  const [savedTime, saveTime] = useState(() => ({ key: dayKey, ...personalTime(dayKey) }))
  const { budget, estimates } = savedTime.key === dayKey ? savedTime : personalTime(dayKey)
  const updateTime = (next: ReturnType<typeof personalTime>) => {
    saveTime({ key: dayKey, ...next })
    try {
      sessionStorage.setItem(dayKey, JSON.stringify(next))
    } catch {}
  }
  const correct = (values: typeof estimates) => updateTime({ budget, estimates: values })
  const [undo, setUndo] = useState<{ id: string; title: string; prior?: number }>()
  useEffect(() => setUndo(undefined), [dayKey])
  const remaining = Number(budget)
  const valid =
    remaining >= 0.01 &&
    remaining <= 24 &&
    Math.abs(remaining * 100 - Math.round(remaining * 100)) < 1e-6
  const capacity = availableHours(me, today(), today())
  const scheduled = dailyLoad(db, me, today())
  const available = projects.filter((p) => p.status !== 'Diarsipkan')
  const mine = db.tasks.filter(
    (t) => t.assignee === me.id && available.some((p) => p.id === t.projectId),
  )
  const eligible = mine.filter((t) =>
    readyToday(
      t,
      db.tasks,
      available.find((p) => p.id === t.projectId),
    ),
  )
  const showPlan = !db.archived && eligible.length > 0
  const readyIds = new Set(eligible.map((t) => t.id))
  const excerpts = new Map<string, string>()
  const shown = mine
    .filter((t) => {
      const match = taskMatch(t, query, me.name)
      if (match) excerpts.set(t.id, match)
      return match !== undefined
    })
    .filter(
      (t) =>
        (!projectId || t.projectId === projectId) &&
        (!showPlan || !(ready || fit) || readyIds.has(t.id)) &&
        (!showPlan || !fit || !valid || personalHours(t, estimates[t.id]) <= remaining),
    )
    .sort(byActionDate)
  const groups = [
    'Siap dimulai',
    'Tugas berjalan',
    'Terhambat',
    'Menunggu tugas lain',
    'Menunggu tinjauan',
    'Terjadwal',
    'Proyek ditunda',
    'Selesai',
  ]
  const selected = available.find((p) => p.id === projectId)
  const grouped = new Map<string, Task[]>()
  for (const t of shown) {
    const name = personalGroup(
      t,
      db.tasks,
      available.find((p) => p.id === t.projectId),
    )
    if (!grouped.has(name)) grouped.set(name, [])
    grouped.get(name)!.push(t)
  }
  const nonempty = groups
    .map((name) => ({ name, tasks: grouped.get(name) ?? [] }))
    .filter((g) => g.tasks.length)
  return (
    <div className="page wk">
      <PageHeader
        title="Tugas saya"
        subtitle={mine.filter((t) => t.status !== 'Terverifikasi').length + ' tugas belum selesai'}
        action={
          canManage &&
          (selected
            ? isWritable(selected) && canManageProject(me, selected)
            : available.some((p) => isWritable(p) && canManageProject(me, p))) ? (
            <button className="btn primary" onClick={() => open('create-task', projectId || undefined)}>
              <Plus size={18} />
              Buat tugas
            </button>
          ) : undefined
        }
      />
      <div className="wk-toolbar wk-personal-tools">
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
      {showPlan && (
        <section className="wk-day card">
          <div className="wk-between">
            <h2>Rencana hari ini</h2>
            <small className="muted">
              {me.capacity > 0 || capacity > 0
                ? 'Kapasitas ' +
                  formatHours(capacity) +
                  ' jam · terjadwal ' +
                  formatHours(scheduled) +
                  ' jam'
                : 'Kapasitas belum diatur. Isi waktu yang Anda miliki.'}
            </small>
          </div>
          <div className="wk-wrap">
            <label className="row">
              Waktu (jam)
              <input
                type="number"
                min="0.01"
                step="0.01"
                max="24"
                value={budget}
                onChange={(e) => {
                  updateTime({ budget: e.target.value, estimates })
                  setFit(false)
                }}
              />
            </label>
            <button
              className="btn"
              aria-pressed={ready || fit}
              onClick={() => {
                setReady(!(ready || fit))
                setFit(false)
              }}
            >
              Bisa dimulai
            </button>
            <button
              className="btn"
              aria-pressed={fit}
              disabled={!valid && !fit}
              onClick={() => setFit(!fit)}
            >
              Muat dalam {valid ? formatHours(remaining) : '…'} jam
            </button>
          </div>
          {!valid ? (
            <p className="error" role="alert">
              Isi 0,01 sampai 24 jam, maksimal dua angka desimal.
            </p>
          ) : (
            fit && (
              <p className="small muted">
                Batas berlaku untuk setiap tugas. Perkiraan sisa berasal dari progres, kecuali jika Anda
                mengoreksinya.{' '}
                {me.capacity > 0 && remaining > capacity
                  ? 'Waktu yang dipilih melebihi kapasitas hari ini.'
                  : ''}
              </p>
            )
          )}
          {valid && eligible.length > 0 && (
            <DailyPlan
              key={[db.id, me.id, today()].join('.')}
              tasks={eligible}
              estimates={estimates}
              budget={remaining}
            />
          )}
          {undo && (
            <div className="wk-between" role="status">
              Perkiraan diperbarui · {undo.title}
              <button
                className="btn"
                onClick={() => {
                  correct({ ...estimates, [undo.id]: undo.prior })
                  setUndo(undefined)
                }}
              >
                Urungkan perkiraan
              </button>
            </div>
          )}
          {Object.values(estimates).some((v) => v !== undefined) && (
            <button
              className="text-link"
              onClick={() => {
                correct({})
                setUndo(undefined)
              }}
            >
              Atur ulang perkiraan pribadi
            </button>
          )}
        </section>
      )}
      {selected && !isWritable(selected) && (
        <div className="wk-note">
          Proyek {selected.status.toLowerCase()}. Pilih proyek aktif untuk menambah tugas.
        </div>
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
                  <PersonalCard
                    key={dayKey + '-' + t.id + '-' + estimates[t.id]}
                    task={t}
                    choose={choose}
                    estimate={estimates[t.id]}
                    snippet={excerpts.get(t.id)}
                    correct={(hours) => {
                      setUndo({ id: t.id, title: t.title, prior: estimates[t.id] })
                      correct({ ...estimates, [t.id]: hours })
                    }}
                  />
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
                  setReady(false)
                  setFit(false)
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

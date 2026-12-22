import { useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Ban,
  CalendarRange,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  ClipboardCheck,
  FileClock,
  FilePenLine,
  GitFork,
  ListChecks,
  ShieldAlert,
  Timer,
  UsersRound,
  Waypoints,
  type LucideIcon,
} from 'lucide-react'
import { useApp } from '../app'
import { dateLabel, today, type Task } from '../model'
import { Empty, PageHeader, ProjectPicker, Sheet } from '../ui'
import {
  affected,
  delaying,
  impactedTasks,
  latestEvidence,
  pendingRevision,
  verificationDate,
  load,
  stats,
} from './engine'

function dependencies(tasks: Task[], root: Task) {
  const before = tasks.filter((t) => root.deps.includes(t.id))
  const levels = before.length ? [before, [root]] : [[root]]
  const pending = affected(tasks, root.id)
  const remaining = new Map(pending.map((t) => [t.id, 0]))
  const children = new Map<string, Task[]>()
  for (const task of pending) {
    for (const id of task.deps) {
      if (!remaining.has(id)) continue
      remaining.set(task.id, remaining.get(task.id)! + 1)
      if (!children.has(id)) children.set(id, [])
      children.get(id)!.push(task)
    }
  }
  let ready = pending.filter((t) => remaining.get(t.id) === 0)
  while (ready.length) {
    levels.push(ready)
    const next: Task[] = []
    for (const task of ready)
      for (const child of children.get(task.id) ?? []) {
        const count = remaining.get(child.id)! - 1
        remaining.set(child.id, count)
        if (!count) next.push(child)
      }
    ready = next
  }
  return levels
}

function Graph({ root, tasks, waiting }: { root: Task; tasks: Task[]; waiting: Set<string> }) {
  const { open } = useApp()
  const canvas = useRef<HTMLDivElement>(null)
  const links = useRef<SVGPathElement>(null)
  const rows = dependencies(tasks, root)
  const titles = new Map(tasks.map((t) => [t.id, t.title]))
  const compact = rows.some((row) => row.length > 2)
  useLayoutEffect(() => {
    const graph = canvas.current
    if (!graph || compact) return
    function draw() {
      const nodes = new Map(
        Array.from(graph!.querySelectorAll<HTMLElement>('[data-node]')).map((node) => [
          node.dataset.node,
          node,
        ]),
      )
      let path = ''
      for (const task of tasks) {
        const end = nodes.get(task.id)
        if (!end) continue
        for (const dep of task.deps) {
          const start = nodes.get(dep)
          if (!start) continue
          const x = start.offsetLeft + start.offsetWidth / 2
          const y = start.offsetTop + start.offsetHeight
          const tx = end.offsetLeft + end.offsetWidth / 2
          const ty = end.offsetTop
          const mid = (y + ty) / 2
          path += `M ${x},${y} C ${x},${mid} ${tx},${mid} ${tx},${ty}`
        }
      }
      links.current?.setAttribute('d', path)
    }
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(graph)
    graph.querySelectorAll('button').forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [tasks, root, compact])

  return (
    <div ref={canvas} className={'ins-chart' + (compact ? ' ins-compact' : '')}>
      {!compact && (
        <svg aria-hidden="true">
          <path ref={links} />
        </svg>
      )}
      {rows.map((row) => (
        <div className="ins-level" key={row[0].id}>
          {row.map((t) => {
            const verified = t.status === 'Terverifikasi'
            const blocked = delaying(t)
            const [Icon, color, label] = blocked
              ? [Ban, 'red', t.status === 'Terhambat' ? 'Terhambat' : 'Terlambat']
              : verified
                ? [CircleCheck, 'green', t.status]
                : waiting.has(t.id)
                  ? [Timer, 'amber', 'Terdampak']
                  : [CircleDashed, 'primary', t.status]
            const predecessors = t.deps.map((id) => titles.get(id)).filter(Boolean)
            return (
              <button
                key={t.id}
                onClick={() => open('task', t.id)}
                className="ins-node"
                data-node={t.id}
                data-color={color}
              >
                <Icon aria-hidden="true" />
                <span>{t.title}</span>
                <span className="sr-only">{label}</span>
                {!!predecessors.length && (
                  <span className={compact ? 'small muted' : 'sr-only'}>
                    Setelah {predecessors.join(', ')}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}

export function Intelligence() {
  const { db, go, tasks, project, open, canManage } = useApp()
  const [focus, setFocus] = useState('')
  const [detail, setDetail] = useState('')
  const header = <PageHeader title="Pusat analisis" action={<ProjectPicker />} />
  if (!project || !tasks.length)
    return (
      <div className="page">
        {header}
        <Empty
          title="Belum ada tugas untuk dianalisis"
          description="Ringkasan akan muncul setelah tim mulai bekerja."
          action={
            project && canManage && ['Aktif', 'Perencanaan'].includes(project.status) ? (
              <button className="btn primary" onClick={() => open('create-task', project.id)}>
                Buat tugas
              </button>
            ) : (
              <button className="btn primary" onClick={() => go('projects')}>
                Lihat proyek
              </button>
            )
          }
        />
      </div>
    )
  const { blocked, pending, revision, risks, health, healthLabel } = stats(db, project)
  const over = db.users.filter((u) => project.members.includes(u.id) && load(db, u, project).overload)
  const waiting = new Set(impactedTasks(tasks).map((t) => t.id))
  const predecessors = new Set(tasks.flatMap((task) => task.deps))
  const subjects = tasks
    .filter((t) => predecessors.has(t.id))
    .sort((a, b) => Number(delaying(b)) - Number(delaying(a)))
  const root = subjects.find((t) => t.id === focus) ?? subjects[0]
  const items: [LucideIcon, string, number, string, () => void][] = [
    [
      UsersRound,
      'Beban kerja',
      over.length,
      'anggota berlebih',
      () => go('team', over.length === 1 ? over[0].id : undefined),
    ],
    [GitFork, 'Ketergantungan', waiting.size, 'tugas terdampak', () => setDetail('Tugas terdampak')],
    [ClipboardCheck, 'Bukti', pending, 'menunggu, ' + revision + ' revisi', () => go('evidence')],
    [ShieldAlert, 'Risiko', risks, 'risiko terbuka', () => go('risks')],
  ]
  const start = new Date(today(-6) + 'T00:00:00').getTime()
  const counters: [LucideIcon, string, Task[]][] = [
    [ListChecks, 'Tugas terverifikasi', tasks.filter((t) => (verificationDate(db, t) ?? 0) >= start)],
    [
      FileClock,
      'Bukti menunggu',
      tasks.filter((t) => t.status === 'Ditinjau' && (latestEvidence(db, t.id)?.at ?? 0) >= start),
    ],
    [
      FilePenLine,
      'Permintaan revisi aktif',
      tasks.filter(
        (t) => pendingRevision(db, t) && (latestEvidence(db, t.id)?.reviewedAt ?? 0) >= start,
      ),
    ],
    [
      Ban,
      'Hambatan dilaporkan',
      tasks.filter(
        (t) =>
          t.status === 'Terhambat' &&
          db.events.some(
            (e) => e.taskId === t.id && e.at >= start && e.kind === 'Tugas' && /terhambat/i.test(e.text),
          ),
      ),
    ],
  ]
  const chosen =
    counters.find(([, label]) => label === detail)?.[2] ?? tasks.filter((t) => waiting.has(t.id))
  return (
    <div className="page ins-page">
      {header}
      <div className="ins-metrics">
        {items.map(([Icon, title, count, label, click]) => (
          <button className="card ins-stat" key={title} onClick={click}>
            <span className="row">
              <Icon />
              <strong>{title}</strong>
              <ChevronRight />
            </span>
            <span>
              <strong>{count}</strong> <span className="small muted">{label}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="ins-overview">
        <section className="card stack">
          <div className="ins-heading">
            <h2>Rantai ketergantungan</h2>
            {root && (
              <select
                aria-label="Tugas utama untuk ditelusuri"
                value={root.id}
                onChange={(e) => setFocus(e.target.value)}
              >
                {subjects.map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            )}
          </div>
          {root ? (
            <>
              <Graph root={root} tasks={tasks} waiting={waiting} />
              <div className="ins-key small">
                <span data-color="green">
                  <CircleCheck />
                  Terverifikasi
                </span>
                <span data-color="red">
                  <Ban />
                  Terhambat atau terlambat
                </span>
                <span data-color="amber">
                  <Timer />
                  Terdampak
                </span>
              </div>
            </>
          ) : (
            <Empty
              title="Belum ada ketergantungan"
              description="Hubungkan tugas dari halaman detail tugas."
              action={
                <button className="btn" onClick={() => go('board', project.id)}>
                  <Waypoints />
                  Buka papan
                </button>
              }
            />
          )}
        </section>
        <section className="card stack ins-week">
          <h2>Ringkasan mingguan</h2>
          <div className="row small muted">
            <CalendarRange />
            {dateLabel(today(-6))} - {dateLabel(today())}
          </div>
          <div className="ins-counts">
            {counters.map(([Icon, label, list]) => (
              <button
                className="row"
                key={label}
                onClick={() => setDetail(label)}
                disabled={!list.length}
              >
                <Icon />
                <span>{label}</span>
                <strong>{list.length}</strong>
                {!!list.length && <ChevronRight />}
              </button>
            ))}
          </div>
          <button className="ins-score" onClick={() => go('project', project.id)}>
            <span
              className="ins-arc"
              style={{ backgroundImage: `conic-gradient(var(--primary) ${health}%, var(--line) 0)` }}
            >
              {health}
            </span>
            <span>
              <strong>{healthLabel}</strong>
              <span className="small muted">
                {blocked ? blocked + ' tugas terhambat' : 'Kesehatan proyek'}
              </span>
            </span>
            <ChevronRight />
          </button>
          <button className="btn" onClick={() => go('reports')}>
            Lihat laporan <ArrowRight />
          </button>
        </section>
      </div>
      {detail && (
        <Sheet title={detail} onClose={() => setDetail('')}>
          {chosen.length ? (
            chosen.map((t) => (
              <button
                className="row ins-plan"
                key={t.id}
                onClick={() => {
                  setDetail('')
                  open('task', t.id)
                }}
              >
                <span>
                  <strong>{t.title}</strong>
                  {detail === 'Tugas terdampak'
                    ? 'Menunggu ' +
                      tasks
                        .filter((dep) => t.deps.includes(dep.id) && dep.status !== 'Terverifikasi')
                        .map((dep) => dep.title)
                        .join(', ')
                    : t.status + ' · ' + dateLabel(t.due)}
                </span>
                <ChevronRight />
              </button>
            ))
          ) : (
            <p>Belum ada tugas yang tertahan oleh hambatan lain.</p>
          )}
        </Sheet>
      )}
    </div>
  )
}

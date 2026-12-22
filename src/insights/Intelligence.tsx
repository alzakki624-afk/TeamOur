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
import { waitingEvidence, reportedBlocks } from './reporting'
import { useApp } from '../app'
import { canManageProject, dateLabel, today, type Task } from '../model'
import { Empty, PageHeader, ProjectPicker, Sheet } from '../ui'
import {
  affected,
  delaying,
  impactedTasks,
  latestEvidence,
  revisionDate,
  verificationDate,
  load,
  stats,
} from './engine'

function dependencies(tasks: Task[], root: Task) {
  const levels = [[root]]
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
    .map((row) => row.filter((t) => t.id === root.id || t.status !== 'Terverifikasi'))
    .filter((row) => row.length)
  const titles = new Map(tasks.map((t) => [t.id, t.title]))
  const displayed = new Set(rows.flat().map((t) => t.id))
  const prerequisites = new Set(rows.flatMap((row) => row.flatMap((t) => t.deps)))
  const descendants = new Set(affected(tasks, root.id))
  const external = tasks.filter(
    (t) =>
      !displayed.has(t.id) &&
      (prerequisites.has(t.id) || (t.status === 'Terverifikasi' && descendants.has(t))),
  )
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
            const predecessors = t.deps
              .filter(
                (id) =>
                  tasks.some((t) => t.id === id && t.status !== 'Terverifikasi') &&
                  (compact || !displayed.has(id)),
              )
              .map((id) => titles.get(id))
              .filter(Boolean)
            return (
              <button
                key={t.id}
                onClick={() => open('task', t.id)}
                className="ins-node"
                data-node={t.id}
                aria-current={t.id === root.id ? 'step' : undefined}
                data-color={color}
              >
                <Icon aria-hidden="true" />
                <span className="ins-node-label">
                  <span>{t.title}</span>
                  {t.parentId && <small>Menahan penutupan {titles.get(t.parentId)}</small>}
                  <small>
                    {label}
                    {label !== t.status ? ' · ' + t.status : ''}
                  </small>
                  {predecessors.length > 0 && (
                    <small>
                      {compact ? 'Setelah ' : 'Juga perlu '}
                      {predecessors.join(', ')}
                    </small>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      ))}
      {!!external.length && (
        <details className="ins-history-list" key={root.id}>
          <summary>Prasyarat dan cabang selesai ({external.length})</summary>
          <div className="ins-prerequisites">
            {external.map((t) => (
              <button key={t.id} className="btn" onClick={() => open('task', t.id)}>
                {t.title} · {t.status}
                <ChevronRight />
              </button>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}

export function Intelligence() {
  const { db, go, tasks, project, open, canManage, param, me } = useApp()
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
            project &&
            canManage &&
            canManageProject(me, project) &&
            ['Aktif', 'Perencanaan'].includes(project.status) ? (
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
  const { blocked, pending, revision, risks, health, healthLabel, stalled } = stats(db, project)
  const over = db.users.filter((u) => {
    if (!project.members.includes(u.id)) return false
    const w = load(db, u, project)
    return w.overload && w.projectHours > 0
  })
  const waiting = new Set(impactedTasks(tasks).map((t) => t.id))
  const graphTasks = tasks.map((t) => {
    const children = tasks.filter((c) => c.parentId === t.id).map((c) => c.id)
    return children.length ? { ...t, deps: [...new Set([...t.deps, ...children])] } : t
  })
  const predecessors = new Set(graphTasks.flatMap((task) => task.deps))
  const subjects = graphTasks
    .filter((t) => predecessors.has(t.id) || delaying(t) || t.id === param)
    .sort((a, b) => Number(delaying(b)) - Number(delaying(a)))
  const root = subjects.find((t) => t.id === param) ?? subjects[0]
  const linkedImpact = root
    ? affected(
        graphTasks.filter((t) => t.status !== 'Terverifikasi'),
        root.id,
      )
    : []
  const items: [LucideIcon, string, number, string, () => void][] = [
    [UsersRound, 'Beban kerja', over.length, 'orang melebihi kapasitas', () => setDetail('Beban kerja')],
    [GitFork, 'Ketergantungan', waiting.size, 'tugas terdampak', () => setDetail('Tugas terdampak')],
    [ClipboardCheck, 'Bukti', pending, 'menunggu, ' + revision + ' revisi', () => go('evidence')],
    [ShieldAlert, 'Risiko', risks, 'risiko terbuka', () => go('risks')],
  ]
  const start = new Date(today(-6) + 'T00:00:00').getTime()
  const reports = reportedBlocks(db.events, project.id, start)
  const verifiedThisWeek = tasks.filter((t) => (verificationDate(db, t) ?? 0) >= start)
  const { backlog, oldest, recent } = waitingEvidence(db, project, start)
  const counters: [LucideIcon, string, Task[]][] = [
    [ListChecks, 'Tugas terverifikasi', verifiedThisWeek.filter((t) => !t.parentId)],
    [FileClock, 'Kiriman baru menunggu', recent],
    [FilePenLine, 'Permintaan revisi aktif', tasks.filter((t) => (revisionDate(db, t) ?? 0) >= start)],
    [Ban, 'Hambatan dilaporkan', []],
  ]
  if (tasks.some((t) => t.parentId)) {
    counters.splice(1, 0, [
      CircleCheck,
      'Subtugas terverifikasi',
      verifiedThisWeek.filter((t) => t.parentId),
    ])
  }
  const chosen =
    detail === 'Tunggakan tinjauan'
      ? backlog
      : detail === 'Tugas lanjutan'
        ? linkedImpact
        : (counters.find(([, label]) => label === detail)?.[2] ??
          graphTasks.filter((t) => waiting.has(t.id)))
  const focus = !!param && root?.id === param
  const metrics = (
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
  )
  return (
    <div className="page ins-page">
      {header}
      {!focus && metrics}
      <div className="ins-jump row">
        <button className="btn" onClick={() => document.getElementById('ins-dependencies')?.focus()}>
          Ketergantungan
        </button>
        <button className="btn" onClick={() => document.getElementById('ins-weekly')?.focus()}>
          Ringkasan pekan
        </button>
      </div>
      <div className="ins-overview">
        <section className="card stack">
          <div className="ins-heading">
            <h2 tabIndex={-1} id="ins-dependencies">
              Rantai ketergantungan
            </h2>
            {root && (
              <select
                aria-label="Tugas utama untuk ditelusuri"
                value={root.id}
                onChange={(e) => go('intelligence', e.target.value, true)}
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
              <Graph root={root} tasks={graphTasks} waiting={waiting} />
              {linkedImpact.length > 0 && (
                <button className="btn ghost" onClick={() => setDetail('Tugas lanjutan')}>
                  Lihat {linkedImpact.length} tugas lanjutan dan pelaksana <ArrowRight />
                </button>
              )}
              <div className="ins-key small">
                <span data-color="primary">
                  <CircleDashed />
                  Pekerjaan aktif atau terjadwal
                </span>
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
          <h2 tabIndex={-1} id="ins-weekly">
            Ringkasan mingguan
          </h2>
          <div className="row small muted">
            <CalendarRange />
            {dateLabel(today(-6))} - {dateLabel(today())}
          </div>
          <div className="ins-counts">
            {counters.map(([Icon, label, list]) => {
              const count = label === 'Hambatan dilaporkan' ? reports.length : list.length
              return (
                <button className="row" key={label} onClick={() => setDetail(label)} disabled={!count}>
                  <Icon />
                  <span>{label}</span>
                  <strong>{count}</strong>
                  {!!count && <ChevronRight />}
                </button>
              )
            })}
          </div>
          {!!backlog.length && (
            <button className="ins-plan" onClick={() => setDetail('Tunggakan tinjauan')}>
              <span>
                <strong>{backlog.length} kiriman sebelumnya masih menunggu</strong>
                {oldest
                  ? 'Tertua ' +
                    Math.floor((Date.now() - oldest) / 86400000) +
                    ' hari · ' +
                    new Date(oldest).toLocaleDateString('id-ID')
                  : 'Waktu kirim belum tercatat'}
              </span>
              <ChevronRight />
            </button>
          )}
          {stalled && (
            <button className="btn" onClick={() => go('risks')}>
              Tidak ada pekerjaan siap. Lihat hambatan <ArrowRight />
            </button>
          )}
          <p className="small muted">
            {reports.length} laporan hambatan dalam 7 hari. Saat ini {blocked} tugas masih terhambat.
          </p>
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
      {focus && metrics}
      {detail && (
        <Sheet title={detail} onClose={() => setDetail('')}>
          {detail === 'Beban kerja' ? (
            <>
              <p className="small muted">
                Lintas proyek · {dateLabel(today())} - {dateLabel(today(6))}
              </p>
              {over.map((u) => {
                const w = load(db, u, project)
                return (
                  <button
                    key={u.id}
                    className="ins-plan"
                    onClick={() => {
                      setDetail('')
                      go('team', u.id)
                    }}
                  >
                    <span>
                      <strong>{u.name}</strong>
                      {w.hours} dari {w.capacity} jam
                    </span>
                    <ChevronRight />
                  </button>
                )
              })}
              {!over.length && <p>Semua anggota masih dalam kapasitas.</p>}
              <button
                className="btn"
                onClick={() => {
                  setDetail('')
                  go('team')
                }}
              >
                Lihat beban tim
              </button>
            </>
          ) : detail === 'Hambatan dilaporkan' ? (
            reports.map((e) => {
              const task = tasks.find((t) => t.id === e.taskId)
              return (
                <button
                  className="ins-plan"
                  key={e.id}
                  disabled={!task}
                  onClick={() => {
                    if (task) {
                      setDetail('')
                      open('task', task.id)
                    }
                  }}
                >
                  <span>
                    <strong>{e.text}</strong>
                    {new Date(e.at).toLocaleString('id-ID')} · {task?.status ?? 'Tugas tidak tersedia'}
                  </span>
                  {task && <ChevronRight />}
                </button>
              )
            })
          ) : chosen.length ? (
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
                  {detail === 'Tugas lanjutan'
                    ? (db.users.find((u) => u.id === t.assignee)?.name ?? 'Belum ditugaskan') +
                      ' · ' +
                      t.status +
                      ' · ' +
                      dateLabel(t.due)
                    : detail === 'Tugas terdampak'
                      ? 'Menunggu ' +
                        tasks
                          .filter((dep) => t.deps.includes(dep.id) && dep.status !== 'Terverifikasi')
                          .map((dep) => dep.title)
                          .join(', ')
                      : t.status === 'Ditinjau' && latestEvidence(db, t.id)
                        ? 'Menunggu sejak ' +
                          new Date(latestEvidence(db, t.id)!.at).toLocaleDateString('id-ID', {
                            dateStyle: 'medium',
                          })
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

import { useState } from 'react'
import { Ban, ChevronRight, Link2, ChevronDown, CalendarDays } from 'lucide-react'
import { useApp } from '../app'
import { dateLabel, today, type Project } from '../model'
import { Empty } from '../ui'
import { StatusBadge } from './Controls'
import { actionDue } from '../insights/engine'
import { pastActionDate, timelineStart, timelineTargets } from './schedule'

const day = 86400000
const shortDate = (epoch: number) =>
  new Date(epoch).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })

export function Timeline({ project }: { project: Project }) {
  const { tasks, open, go } = useApp()
  const completed = [...new Set(tasks.map((t) => t.milestone))].filter((name) =>
    tasks.every((t) => t.milestone !== name || t.status === 'Terverifikasi'),
  )
  const [collapsed, hide] = useState<string[]>(() => {
    if (!matchMedia('(max-width: 700px)').matches) return completed
    const { current, nearest } = timelineTargets(tasks, today())
    const active = (current ?? nearest)?.milestone
    return active ? [...new Set(tasks.map((t) => t.milestone))].filter((n) => n !== active) : completed
  })
  const [recent, focusToday] = useState(true)
  const date = today()
  const { current, nearest } = timelineTargets(tasks, date)
  if (!tasks.length)
    return (
      <Empty
        title="Belum ada jadwal tugas"
        action={
          <button className="btn" onClick={() => go('board', project.id)}>
            Buka papan tugas
          </button>
        }
      />
    )
  const dates = [
    project.start,
    project.due,
    ...tasks.flatMap((t) => [timelineStart(t), actionDue(t)]),
  ].map(Date.parse)
  const start = Math.min(...dates)
  const duration = Math.max(...dates) + day - start
  const x = (date: string, extra = 0) => ((Date.parse(date) + day * extra - start) / duration) * 100
  const now = x(today(), 0.5)
  const groups = [...new Set([...project.milestones, ...tasks.map((t) => t.milestone)])]
    .map((name) => ({
      name,
      tasks: tasks
        .filter((t) => t.milestone === name)
        .sort((a, b) => timelineStart(a).localeCompare(timelineStart(b))),
    }))
    .filter((group) => group.tasks.length)
  if (recent) {
    const target = current ?? nearest
    const rank = (name: string) => (name === target?.milestone ? 0 : completed.includes(name) ? 2 : 1)
    groups.sort((a, b) => rank(a.name) - rank(b.name))
    if (target) groups[0].tasks.sort((a, b) => Number(b.id === target.id) - Number(a.id === target.id))
  }
  const rows = groups.flatMap((group) => [
    undefined,
    ...(collapsed.includes(group.name) ? [] : group.tasks),
  ])
  const indices = new Map(rows.map((item, index) => [item?.id, index]))
  const names = new Map(tasks.map((task) => [task.id, task.title]))
  const jump = (target = nearest) => {
    if (!target) return
    hide(collapsed.filter((n) => n !== target.milestone))
    requestAnimationFrame(() => {
      const node = document.getElementById('schedule-' + target.id)
      node?.focus({ preventScroll: true })
      node?.scrollIntoView({ block: 'center' })
    })
  }
  const intervals = Math.min(4, Math.floor(duration / day) - 1)
  return (
    <div className="card wk-timeline">
      <div className="wk-between">
        <h2>Jadwal tugas</h2>
        <span className="small muted">
          {dateLabel(project.start)} - {dateLabel(project.due)}
        </span>
      </div>
      <div className="wk-between wk-jump-time">
        <button
          className="btn"
          type="button"
          disabled={!current}
          onClick={() => current && jump(current)}
        >
          <CalendarDays size={16} />{' '}
          {current ? 'Hari ini, ' + dateLabel(today()) : 'Tidak ada tugas hari ini'}
        </button>
        <button
          className="btn"
          type="button"
          onClick={() => {
            focusToday(!recent)
            hide(recent ? [] : completed)
          }}
        >
          {recent ? 'Dari awal proyek' : 'Dahulukan tugas aktif'}
        </button>
        <button
          className="btn"
          type="button"
          onClick={() => hide(collapsed.length ? [] : groups.map((g) => g.name))}
        >
          {collapsed.length ? 'Buka semua tahap' : 'Lipat semua tahap'}
        </button>
        {nearest && nearest.id !== current?.id && (
          <button className="btn" type="button" onClick={() => jump()}>
            {pastActionDate(nearest, date) ? 'Lihat keterlambatan' : 'Tenggat terdekat'}{' '}
            <ChevronRight size={16} />
          </button>
        )}
      </div>
      <div className="wk-time-axis">
        {Array.from({ length: intervals + 1 }, (_, i) => (
          <span key={i}>{shortDate(start + ((duration - day) * i) / (intervals || 1))}</span>
        ))}
      </div>
      <div className="wk-time-grid">
        <div className="wk-connectors" aria-hidden>
          {now >= 0 && now <= 100 && <span style={{ left: now + '%' }}>Hari ini</span>}
          <svg viewBox={'0 0 100 ' + rows.length} preserveAspectRatio="none">
            {rows.map((task, index) =>
              task?.deps.map((id) => {
                const row = indices.get(id) ?? -1
                const dep = rows[row]
                if (!dep) return null
                const a = x(actionDue(dep), 1)
                const b = x(timelineStart(task))
                const elbow = a + (b - a) * 0.5
                return (
                  <path key={task.id + id} d={`M${a},${row + 0.5} H${elbow} V${index + 0.5} H${b}`} />
                )
              }),
            )}
          </svg>
        </div>
        {groups.map((group) => (
          <section key={group.name}>
            <h3>
              <button
                type="button"
                className="wk-phase-toggle"
                aria-expanded={!collapsed.includes(group.name)}
                onClick={() =>
                  hide(
                    collapsed.includes(group.name)
                      ? collapsed.filter((n) => n !== group.name)
                      : [...collapsed, group.name],
                  )
                }
              >
                <ChevronDown size={16} />
                {group.name || 'Tanpa tahap'} ({group.tasks.length})
                {completed.includes(group.name) ? ' · Selesai' : ''}
              </button>
            </h3>
            {!collapsed.includes(group.name) &&
              group.tasks.map((task) => (
                <button
                  key={task.id}
                  id={'schedule-' + task.id}
                  title={
                    task.title +
                    (task.status === 'Ditinjau' ? ' · Tenggat tinjauan ' : ' · ') +
                    dateLabel(actionDue(task))
                  }
                  onClick={() => open('task', task.id)}
                >
                  <span className="wk-time-title">
                    {pastActionDate(task, date) && <span className="wk-overdue">Terlambat</span>}
                    {task.blocker && <Ban size={17} className="wk-overdue" />}
                    <span className="wk-time-name">
                      <strong>{task.title}</strong>
                      <small className="wk-time-status">
                        {task.status} · {task.progress}%
                        <span className="sr-only">
                          {' dari ' + dateLabel(timelineStart(task)) + ' hingga ' + dateLabel(task.due)}
                          {task.status === 'Ditinjau' && ', tinjau hingga ' + dateLabel(actionDue(task))}
                          {!!task.deps.length &&
                            ', pendahulu ' + task.deps.map((id) => names.get(id)).join(', ')}
                        </span>
                      </small>
                    </span>
                    <ChevronRight size={15} />
                  </span>
                  <span className="wk-time-bar">
                    <span
                      className={task.blocker ? 'blocked' : ''}
                      style={{
                        left: x(timelineStart(task)) + '%',
                        width: x(actionDue(task), 1) - x(timelineStart(task)) + '%',
                      }}
                    >
                      <span style={{ width: task.progress + '%' }} />
                    </span>
                  </span>
                  <span className="wk-time-meta">
                    <StatusBadge status={task.status} />
                    <strong>{task.progress}%</strong>
                    {dateLabel(timelineStart(task))} - {dateLabel(task.due)}
                    {task.status === 'Ditinjau' && (
                      <span>Tinjau hingga {dateLabel(actionDue(task))}</span>
                    )}
                    {task.deps.length > 0 && (
                      <span className="row">
                        <Link2 size={16} />
                        {task.deps
                          .map((id) => names.get(id))
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                    )}
                  </span>
                </button>
              ))}
          </section>
        ))}
      </div>
    </div>
  )
}

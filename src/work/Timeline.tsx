import { useState } from 'react'
import { Ban, ChevronRight, Link2, ChevronDown, CalendarDays } from 'lucide-react'
import { useApp } from '../app'
import { dateLabel, today, type Project } from '../model'
import { Empty } from '../ui'
import { StatusBadge } from './Controls'

const day = 86400000
const shortDate = (epoch: number) =>
  new Date(epoch).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })

export function Timeline({ project }: { project: Project }) {
  const { tasks, open, go } = useApp()
  const [collapsed, hide] = useState<string[]>([])
  const nearest = tasks
    .filter((t) => t.status !== 'Terverifikasi')
    .sort((a, b) => a.due.localeCompare(b.due))[0]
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
  const dates = [project.start, project.due, ...tasks.flatMap((t) => [t.start, t.due])].map(Date.parse)
  const start = Math.min(...dates)
  const duration = Math.max(...dates) + day - start
  const x = (date: string, extra = 0) => ((Date.parse(date) + day * extra - start) / duration) * 100
  const now = x(today(), 0.5)
  const groups = [...new Set([...project.milestones, ...tasks.map((t) => t.milestone)])]
    .map((name) => ({
      name,
      tasks: tasks.filter((t) => t.milestone === name).sort((a, b) => a.start.localeCompare(b.start)),
    }))
    .filter((group) => group.tasks.length)
  const rows = groups.flatMap((group) => [
    undefined,
    ...(collapsed.includes(group.name) ? [] : group.tasks),
  ])
  const indices = new Map(rows.map((item, index) => [item?.id, index]))
  const names = new Map(tasks.map((task) => [task.id, task.title]))
  const jump = () => {
    if (!nearest) return
    hide(collapsed.filter((n) => n !== nearest.milestone))
    requestAnimationFrame(() => {
      const target = document.getElementById('schedule-' + nearest.id)
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'center' })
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
        <span className="row small">
          <CalendarDays size={16} />
          Hari ini, {dateLabel(today())}
        </span>
        {nearest && (
          <button className="btn" type="button" onClick={jump}>
            {nearest.due < today() ? 'Lihat keterlambatan' : 'Tenggat terdekat'}{' '}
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
                const a = x(dep.due, 1)
                const b = x(task.start)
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
              </button>
            </h3>
            {!collapsed.includes(group.name) &&
              group.tasks.map((task) => (
                <button
                  key={task.id}
                  id={'schedule-' + task.id}
                  title={task.title + ' · ' + dateLabel(task.due)}
                  onClick={() => open('task', task.id)}
                >
                  <span className="wk-time-title">
                    {task.status !== 'Terverifikasi' && task.due < today() && (
                      <span className="wk-overdue">Terlambat</span>
                    )}
                    {task.blocker && <Ban size={17} className="wk-overdue" />}
                    <strong>{task.title}</strong>
                    <ChevronRight size={15} />
                  </span>
                  <span className="wk-time-bar">
                    <span
                      className={task.blocker ? 'blocked' : ''}
                      style={{
                        left: x(task.start) + '%',
                        width: x(task.due, 1) - x(task.start) + '%',
                      }}
                    >
                      <span style={{ width: task.progress + '%' }} />
                    </span>
                  </span>
                  <span className="wk-time-meta">
                    <StatusBadge status={task.status} />
                    {dateLabel(task.start)} - {dateLabel(task.due)}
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

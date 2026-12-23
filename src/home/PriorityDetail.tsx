import { useApp } from '../app'
import { dateLabel } from '../model'
import { ClipboardCheck } from 'lucide-react'

export function PriorityDetail({
  title,
  reason,
  sourceId,
}: {
  title: string
  reason: string
  sourceId?: string
}) {
  const { project, events, db, open } = useApp()
  if (!project) return null
  const event = events.find((e) => e.taskId === sourceId && e.projectId === project.id)
  const task = db.tasks.find((t) => t.id === sourceId && t.projectId === project.id)
  return (
    <details className="why-priority">
      <summary>Alasan prioritas</summary>
      <div className="stack">
        <strong>{title}</strong>
        <p>{reason}</p>
        {event && (
          <p className="muted small">
            Perubahan terakhir ·{' '}
            {new Date(event.at).toLocaleString('id-ID', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })}
            <br />
            {event.text}
          </p>
        )}
        {task && (
          <button className="btn" onClick={() => open('task', task.id)}>
            <ClipboardCheck size={17} />
            {task.title} · {dateLabel(task.due)}
          </button>
        )}
      </div>
    </details>
  )
}

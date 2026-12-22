import { RotateCcw } from 'lucide-react'
import type { Project } from '../model'
import { useApp } from '../app'
import { validateTask } from './workflow'

export function RestoreTasks({ project }: { project: Project }) {
  const { db, save, toast } = useApp()
  const removed = db.cancelled?.filter((entry) => entry.task.projectId === project.id)
  if (!removed?.length) return null
  return (
    <details className="wk-template">
      <summary>Tugas dibatalkan ({removed.length})</summary>
      {removed.map((entry) => {
        const { task } = entry
        const who = [...db.users, ...(db.formerUsers ?? [])].find((u) => u.id === entry.by)?.name
        const restore = () => {
          const issue = validateTask(task, project, db.users, db.tasks)
          if (issue) return toast('Belum dapat dipulihkan. ' + issue.message, true)
          save(
            (space) => {
              if (space.tasks.some((t) => t.id === task.id))
                throw new Error('Tugas ini sudah dipulihkan.')
              space.tasks.unshift({ ...task, updated: Date.now() })
              space.cancelled = space.cancelled?.filter((e) => e.task.id !== task.id)
            },
            {
              kind: 'Tugas',
              taskId: task.id,
              projectId: project.id,
              text: 'memulihkan tugas ' + task.title,
            },
            'Tugas dipulihkan.',
          )
        }
        return (
          <div key={task.id} className="wk-between">
            <div>
              <strong>{task.title}</strong>
              <p className="muted small">
                {who} · {new Date(entry.at).toLocaleDateString('id-ID')}
              </p>
              <p>{entry.reason}</p>
            </div>
            <button className="btn" onClick={restore}>
              <RotateCcw size={16} />
              Pulihkan tugas
            </button>
          </div>
        )
      })}
    </details>
  )
}

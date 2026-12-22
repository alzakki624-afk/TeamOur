import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { dateLabel, type Project, type Task } from '../model'
import { personLabel } from './schedule'
import { restorePreview, restoreTasks } from './cancellations'
import { useApp } from '../app'
import { validReviewer, validateTask } from './workflow'

export function RestoreTasks({ project }: { project: Project }) {
  const { db, save, toast } = useApp()
  const [updates, setUpdates] = useState<Record<string, Partial<Task>>>({})
  const [expanded, setExpanded] = useState(false)
  const removed = db.cancelled?.filter((entry) => entry.task.projectId === project.id)
  if (!removed?.length) return null
  const tasks = removed.map(({ task }) => ({ ...task, ...updates[task.id] }))
  const people = db.users.filter((u) => project.members.includes(u.id) && !u.pending)
  const restore = (rows: Task[]) => {
    const preview = restorePreview(db, project, rows)
    if (preview.problem) return toast('Belum dapat dipulihkan. ' + preview.problem, true)
    save(
      (space) => restoreTasks(space, project, rows),
      {
        kind: 'Tugas',
        taskId: rows[0].id,
        projectId: project.id,
        text:
          rows.length > 1
            ? 'memulihkan ' + rows.length + ' kejadian ' + rows[0].title
            : 'memulihkan tugas ' + rows[0].title,
      },
      'Tugas dipulihkan.',
    )
  }
  const batches = [...new Set(removed.map((e) => e.batchId).filter(Boolean))]
  return (
    <details className="wk-template" onToggle={(e) => setExpanded(e.currentTarget.open)}>
      <summary>Tugas dibatalkan ({removed.length})</summary>
      {expanded &&
        batches.map((id) => {
          const batch = tasks.filter((_, i) => removed[i].batchId === id)
          if (batch.length < 2) return null
          const preview = restorePreview(db, project, batch)
          return (
            <details key={id} className="wk-extra">
              <summary>
                Pulihkan seri {batch[0].title} · {batch.length} kejadian
              </summary>
              <div className="wk-group">
                <p className="muted small">
                  Perbarui data per kejadian di bawah sebelum memulihkan seri.
                </p>
                {batch.map((t) => (
                  <span key={t.id}>
                    {dateLabel(t.start)} - {dateLabel(t.due)} ·{' '}
                    {people.find((u) => u.id === t.assignee)?.name ?? 'Mantan anggota'}
                  </span>
                ))}
                <Preview {...preview} />
                <button className="btn" disabled={!!preview.problem} onClick={() => restore(batch)}>
                  Pulihkan {batch.length} kejadian
                </button>
              </div>
            </details>
          )
        })}
      {expanded &&
        removed.map((entry, index) => {
          const task = tasks[index]
          const update = (patch: Partial<Task>) =>
            setUpdates({ ...updates, [task.id]: { ...updates[task.id], ...patch } })
          const invalid = validateTask(entry.task, project, db.users, db.tasks)
          const preview = restorePreview(db, project, [task])
          const problem = preview.problem
          const assignee = people.find((u) => u.id === task.assignee)
          const missing = task.deps.filter((d) => !db.tasks.some((t) => t.id === d))
          const who = [...db.users, ...(db.formerUsers ?? [])].find((u) => u.id === entry.by)?.name
          return (
            <div key={task.id} className="wk-between">
              <div>
                <strong>{task.title}</strong>
                <p className="muted small">
                  {who} · {new Date(entry.at).toLocaleDateString('id-ID')}
                </p>
                <p>{entry.reason}</p>
                <p className="small">
                  {dateLabel(task.start)} - {dateLabel(task.due)} ·{' '}
                  {assignee ? personLabel(assignee, db.users) : 'Mantan anggota'}
                </p>
                <Preview {...preview} />
                <details className="wk-extra" open={!!invalid}>
                  <summary>Sesuaikan tugas</summary>
                  <div className="wk-group">
                    <label className="field">
                      Pelaksana baru
                      <select
                        value={people.some((u) => u.id === task.assignee) ? task.assignee : ''}
                        onChange={(e) => update({ assignee: e.target.value })}
                      >
                        <option value="" disabled>
                          Pilih anggota
                        </option>
                        {people.map((u) => (
                          <option value={u.id} key={u.id}>
                            {personLabel(u, db.users)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      Peninjau baru
                      <select
                        value={
                          people.some((u) => u.id === task.reviewer && validReviewer(u, project))
                            ? task.reviewer
                            : ''
                        }
                        onChange={(e) => update({ reviewer: e.target.value })}
                      >
                        <option value="" disabled>
                          Pilih pengelola
                        </option>
                        {people
                          .filter((u) => validReviewer(u, project))
                          .map((u) => (
                            <option value={u.id} key={u.id}>
                              {personLabel(u, db.users)}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="field">
                      Tahap
                      <select
                        value={task.milestone}
                        onChange={(e) => update({ milestone: e.target.value })}
                      >
                        {task.milestone && !project.milestones.includes(task.milestone) && (
                          <option disabled value={task.milestone}>
                            Tahap dihapus
                          </option>
                        )}
                        <option value="">Tanpa tahap</option>
                        {project.milestones.map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      Mulai
                      <input
                        type="date"
                        value={task.start}
                        onChange={(e) => update({ start: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      Tenggat
                      <input
                        type="date"
                        value={task.due}
                        onChange={(e) => update({ due: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      Tenggat tinjauan
                      <input
                        type="date"
                        min={task.due}
                        max={project.due}
                        value={task.reviewDue ?? ''}
                        onChange={(e) => update({ reviewDue: e.target.value || undefined })}
                      />
                      <small>Kosongkan untuk mengikuti tenggat tugas.</small>
                    </label>
                    {task.reviewDue && (
                      <button
                        type="button"
                        className="btn"
                        onClick={() => update({ reviewDue: undefined })}
                      >
                        Gunakan tenggat tugas
                      </button>
                    )}
                    {!!missing.length && (
                      <button
                        className="btn"
                        onClick={() => update({ deps: task.deps.filter((d) => !missing.includes(d)) })}
                      >
                        Lepas pendahulu tidak tersedia ({missing.length})
                      </button>
                    )}
                    {task.parentId && (
                      <button className="btn" onClick={() => update({ parentId: undefined })}>
                        Pulihkan sebagai tugas mandiri
                      </button>
                    )}
                  </div>
                </details>
              </div>
              <button className="btn" disabled={!!problem} onClick={() => restore([task])}>
                <RotateCcw size={16} />
                Pulihkan tugas
              </button>
            </div>
          )
        })}
    </details>
  )
}

function Preview({ problem, warnings, overview }: ReturnType<typeof restorePreview>) {
  if (problem) return <p className="wk-note">{problem}</p>
  return (
    <div aria-live="polite">
      {overview.map((message, i) => (
        <p className="muted small" key={i}>
          {message}
        </p>
      ))}
      {warnings.map((message, i) => (
        <p className="wk-note" key={i}>
          {message}
        </p>
      ))}
    </div>
  )
}

import { useState } from 'react'
import { useApp } from '../app'
import { afterSave } from '../shared'
import { canManageProject, dateLabel, type Project, type Task } from '../model'
import { Sheet } from '../ui'
import { bulkChange, checkAllocation, personLabel } from './schedule'
import { PlanCheck } from './Controls'
import { isLocked, priorities } from './workflow'

export function BulkTasks({
  project,
  status,
  tasks,
  close,
}: {
  project: Project
  status?: Task['status']
  tasks: Task[]
  close: () => void
}) {
  const app = useApp()
  const { db } = app
  const [ids, select] = useState<string[]>([])
  const [priority, setPriority] = useState<Task['priority'] | ''>('')
  const [assignee, assign] = useState('')
  const [preview, review] = useState('')
  const [onlyStage, scope] = useState(!!status)
  const visible = onlyStage ? tasks.filter((t) => t.status === status) : tasks
  const picked = visible.filter((t) => ids.includes(t.id))
  const updates = picked.map((task) => bulkChange(task, assignee, priority, project, db))
  const eligible = updates.filter((u) => !u.reason)
  const changes = new Map(eligible.map((u) => [u.next.id, u.next]))
  const person = db.users.find((u) => u.id === assignee)
  const allocation = checkAllocation(db, project, [...changes.values()])
  const signature = JSON.stringify([
    allocation,
    db.users
      .filter((u) => eligible.some((e) => e.next.assignee === u.id))
      .map((u) => [u.id, u.capacity, u.dailyHours, u.hoursByDate, u.unavailable]),
    updates.map(({ task, next, reason }) => [
      task.id,
      task.updated,
      next.assignee,
      next.priority,
      reason,
    ]),
  ])
  const apply = () => {
    if (
      !app.canManage ||
      !canManageProject(app.me, project) ||
      !eligible.length ||
      signature !== preview
    )
      return
    if (
      app.save(
        (space) => {
          for (const t of space.tasks) {
            const patch = changes.get(t.id)
            if (!patch) continue
            if (t.updated !== patch.updated || isLocked(t))
              throw new Error('Data berubah. Periksa pratinjau kembali.')
            Object.assign(t, {
              priority: patch.priority,
              assignee: patch.assignee,
              required: patch.required,
              updated: Date.now(),
            })
          }
        },
        {
          kind: 'Tugas',
          projectId: project.id,
          text:
            'mengubah ' +
            eligible.length +
            ' tugas di ' +
            project.name +
            (person ? ' untuk ' + person.name : '') +
            (priority ? ' dengan prioritas ' + priority : ''),
        },
        'Perubahan tugas disimpan.',
      )
    )
      afterSave(close)
  }
  return (
    <Sheet
      title="Ubah beberapa tugas"
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            Batalkan
          </button>
          {preview && signature === preview ? (
            <button className="btn primary" onClick={apply}>
              Simpan {eligible.length} tugas
            </button>
          ) : (
            <button
              className="btn primary"
              disabled={!eligible.length}
              onClick={() => review(signature)}
            >
              Pratinjau perubahan
            </button>
          )}
        </>
      }
    >
      <div className="wk-group">
        {status && (
          <label className="field">
            Cakupan status
            <select
              value={onlyStage ? 'active' : 'all'}
              onChange={(e) => {
                scope(e.target.value === 'active')
                select([])
                review('')
              }}
            >
              <option value="active">
                {status} ({tasks.filter((t) => t.status === status).length})
              </option>
              <option value="all">Semua status ({tasks.length})</option>
            </select>
          </label>
        )}
        <p className="small muted">
          {onlyStage ? status : 'Semua status'} · {visible.length} tugas dalam hasil filter. Tugas yang
          dikunci atau tidak sesuai akan dilewati.
        </p>
        <label className="field">
          Penanggung jawab
          <select value={assignee} onChange={(e) => assign(e.target.value)}>
            <option value="">Pertahankan pelaksana</option>
            {db.users
              .filter((u) => project.members.includes(u.id) && !u.pending)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {personLabel(u, db.users)}
                </option>
              ))}
          </select>
        </label>
        <label className="field">
          Prioritas
          <select value={priority} onChange={(e) => setPriority(e.target.value as Task['priority'])}>
            <option value="">Pertahankan prioritas</option>
            {priorities.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <div className="wk-between">
          <strong>{picked.length} dipilih</strong>
          <button
            className="btn"
            onClick={() => select(picked.length === visible.length ? [] : visible.map((t) => t.id))}
          >
            {picked.length === visible.length ? 'Kosongkan pilihan' : 'Pilih semua'}
          </button>
        </div>
        {preview && signature !== preview && (
          <p className="wk-note">Data atau pilihan berubah. Periksa kembali sebelum menyimpan.</p>
        )}
        {!!preview && signature === preview && (
          <div role="status" className="wk-note">
            <strong>
              {eligible.length} tugas berubah · {updates.length - eligible.length} dilewati
            </strong>
            <PlanCheck {...allocation} />
          </div>
        )}
        {visible.map((t) => {
          const update = updates.find((u) => u.task.id === t.id)
          return (
            <label key={t.id} className="row">
              <input
                type="checkbox"
                checked={!!update}
                onChange={(e) =>
                  select(e.target.checked ? [...ids, t.id] : ids.filter((id) => id !== t.id))
                }
              />
              <span>
                {t.title}
                <small className="wk-meta">
                  {dateLabel(t.start)} - {dateLabel(t.due)} ·{' '}
                  {db.users.find((u) => u.id === t.assignee)?.name ?? 'Mantan anggota'} · {t.status}
                </small>
                {update && (
                  <small className="wk-meta">
                    {update.reason ??
                      (update
                        ? db.users.find((u) => u.id === update.next.assignee)?.name +
                          ' · ' +
                          update.next.priority
                        : null)}
                  </small>
                )}
              </span>
            </label>
          )
        })}
      </div>
    </Sheet>
  )
}

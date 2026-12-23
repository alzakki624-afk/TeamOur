import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { useApp } from '../app'
import { today, uid, type Project, type Task } from '../model'
import { recordAccess } from '../records'
import { isWritable, validateTask, validReviewer } from '../work/workflow'
import type { Entry, Tool } from './engine'

export function FollowUp({ project, entry, tool }: { project: Project; entry: Entry; tool: Tool }) {
  const { db, me, save } = useApp()
  const [editing, edit] = useState(false)
  const [error, setError] = useState('')
  const team = db.users.filter((u) => !u.pending && project.members.includes(u.id))
  const managers = team.filter((u) => validReviewer(u, project))
  const start = [project.start, today(), project.due].sort()[1]
  const [draft, change] = useState(() => ({
    title: (
      'Tindak lanjuti ' + (entry.value.audience === 'managers' ? tool.name : entry.value.title)
    ).slice(0, 100),
    description: entry.value.audience === 'managers' ? tool.name : tool.name + ' · ' + entry.value.title,
    start,
    due: [start, today(3), project.due].sort()[1],
    assignee: team.find((u) => u.id !== project.manager)?.id ?? project.manager,
    reviewer: project.manager,
    hours: '1',
  }))
  if (!isWritable(project)) return null
  if (!editing)
    return (
      <button type="button" className="btn" onClick={() => edit(true)}>
        <Plus size={15} />
        Buat tugas lanjutan
      </button>
    )
  function create(e: FormEvent) {
    e.preventDefault()
    const source = db.records?.find(
      (r) => r.namespace === 'operations' && r.id === entry.id && r.projectId === project.id,
    )
    if (!source || !recordAccess(db, me, source, true))
      return setError('Akses ke catatan ini berubah. Buka ulang proyek.')
    const now = Date.now()
    const task: Task = {
      ...draft,
      title: draft.title.trim(),
      description: draft.description.trim(),
      hours: Number(draft.hours),
      id: uid(),
      projectId: project.id,
      priority: 'Sedang',
      status: 'Belum mulai',
      createdAt: now,
      createdBy: me.id,
      updated: now,
      progress: 0,
      required: draft.assignee !== draft.reviewer,
      deps: [],
      milestone: project.milestones[0] ?? '',
      comments: [],
    }
    const problem = validateTask(task, project, db.users, db.tasks)
    if (problem) return setError(problem.message)
    if (db.tasks.some((t) => t.projectId === project.id && t.title === task.title))
      return setError('Nama tugas sudah dipakai. Beri nama yang lebih spesifik.')
    const updated = { ...entry.value, taskId: task.id }
    if (JSON.stringify(updated).length > 32768)
      return setError('Catatan penuh. Buat tugas langsung dari proyek.')
    const ok = save(
      (space) => {
        const record = space.records?.find((r) => r.id === entry.id)
        if (!record || record.updatedAt !== source.updatedAt || !recordAccess(space, me, record, true))
          throw Error('Catatan berubah. Periksa kembali sebelum membuat tugas.')
        space.tasks.unshift(task)
        Object.assign(record, { by: me.id, updatedAt: now, value: updated })
      },
      {
        kind: 'Tugas',
        projectId: project.id,
        taskId: task.id,
        text: 'membuat tugas ' + task.title + ' dari ' + tool.name,
      },
      'Tugas dibuat dan ditautkan.',
    )
    if (ok) edit(false)
  }
  return (
    <form className="op-step op-stack" onSubmit={create}>
      <strong>Buat tugas lanjutan</strong>
      {entry.value.audience === 'managers' && (
        <p>Tugas terlihat oleh anggota proyek. Jangan cantumkan biaya atau informasi pelanggan.</p>
      )}
      <label className="op-field">
        <span>Judul tugas</span>
        <input
          required
          maxLength={100}
          value={draft.title}
          onChange={(e) => change({ ...draft, title: e.target.value })}
        />
      </label>
      <label className="op-field">
        <span>Petunjuk pelaksanaan</span>
        <input
          required
          maxLength={300}
          value={draft.description}
          onChange={(e) => change({ ...draft, description: e.target.value })}
        />
      </label>
      <div className="op-grid">
        <label className="op-field">
          <span>Pelaksana</span>
          <select
            value={draft.assignee}
            onChange={(e) => change({ ...draft, assignee: e.target.value })}
          >
            {team.map((user) => (
              <option value={user.id} key={user.id}>
                {user.name}
              </option>
            ))}
          </select>
        </label>
        <label className="op-field">
          <span>Peninjau</span>
          <select
            value={draft.reviewer}
            onChange={(e) => change({ ...draft, reviewer: e.target.value })}
          >
            {managers.map((user) => (
              <option value={user.id} key={user.id}>
                {user.name}
              </option>
            ))}
          </select>
        </label>
        <label className="op-field">
          <span>Mulai</span>
          <input
            type="date"
            required
            min={project.start}
            max={project.due}
            value={draft.start}
            onChange={(e) => change({ ...draft, start: e.target.value })}
          />
        </label>
        <label className="op-field">
          <span>Tenggat</span>
          <input
            type="date"
            required
            min={draft.start}
            max={project.due}
            value={draft.due}
            onChange={(e) => change({ ...draft, due: e.target.value })}
          />
        </label>
        <label className="op-field">
          <span>Estimasi jam</span>
          <input
            type="number"
            step=".01"
            min=".01"
            max={9999}
            value={draft.hours}
            required
            onChange={(e) => change({ ...draft, hours: e.target.value })}
          />
        </label>
      </div>
      <p>
        {draft.assignee === draft.reviewer
          ? 'Bukti opsional karena pelaksana dan peninjau sama.'
          : 'Bukti akan diperiksa oleh peninjau.'}
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="op-actions">
        <button className="btn primary" type="submit">
          Simpan tugas
        </button>
        <button type="button" className="btn ghost" onClick={() => edit(false)}>
          Batal
        </button>
      </div>
    </form>
  )
}

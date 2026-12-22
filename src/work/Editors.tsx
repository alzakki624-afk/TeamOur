import { Check, CircleAlert, Plus, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useApp } from '../app'
import { today, dateLabel, uid, type Project, type Task } from '../model'
import { useDraft } from './Draft'
import { prepareTasks, templates, templateKeys } from './templates'
import { Avatar, Empty, Sheet } from '../ui'
import { Choices, Dates, FormActions, useFormErrors } from './Controls'
import {
  isLocked,
  isWritable,
  needsRevision,
  phases,
  priorities,
  validateProject,
  validateTask,
} from './workflow'

function Sections({ labels }: { labels: string[] }) {
  return (
    <nav className="wk-jumps" aria-label="Bagian formulir">
      {labels.map((label, index) => (
        <button
          key={label}
          type="button"
          onClick={(e) => {
            const section = e.currentTarget
              .closest('form')
              ?.querySelectorAll<HTMLElement>('section[data-part]')[index]
            if (!section) return
            section.tabIndex = -1
            section.focus({ preventScroll: true })
            section.scrollIntoView({ block: 'start' })
          }}
        >
          <span>{index + 1}</span>
          {label}
        </button>
      ))}
    </nav>
  )
}

function Milestones({ value, change }: { value: string[]; change: (names: string[]) => void }) {
  const [draft, setDraft] = useState('')
  const add = () => {
    if (!draft.trim() || value.includes(draft.trim())) return
    change([...value, draft.trim()])
    setDraft('')
  }
  return (
    <div className="wk-milestones">
      <label className="field" htmlFor="milestone">
        Tahap proyek
      </label>
      <div className="row">
        <input
          id="milestone"
          value={draft}
          placeholder="Contoh: Uji internal"
          maxLength={48}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
        />
        <button
          type="button"
          className="btn"
          onClick={add}
          disabled={!draft.trim() || value.includes(draft.trim())}
        >
          <Plus size={17} />
          Tambah
        </button>
      </div>
      {value.length > 0 && (
        <div className="wk-wrap">
          {value.map((name) => (
            <button
              className="btn"
              type="button"
              key={name}
              aria-label={'Hapus tahap ' + name}
              onClick={() => change(value.filter((item) => item !== name))}
            >
              {name}
              <X size={16} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function ProjectEditor({ existing }: { existing?: Project }) {
  const { db, me, close, save, go, canManage, projects, toast } = useApp()
  const autosave = useDraft<Project>(
    'project.' + (existing?.id ?? 'new'),
    () =>
      existing ?? {
        id: uid(),
        name: '',
        description: '',
        start: today(),
        due: today(14),
        status: 'Perencanaan',
        manager: me.id,
        members: db.users.map((u) => u.id),
        priority: 'Sedang',
        milestones: ['Perencanaan', 'Pelaksanaan', 'Evaluasi'],
      },
    existing,
  )
  const { draft } = autosave
  const template = templateKeys.find((key) => key === draft.template)
  const source = projects.find((p) => p.id === draft.template)
  const sourceTasks = source
    ? db.tasks.filter((t) => t.projectId === source.id).sort((a, b) => a.start.localeCompare(b.start))
    : []
  const examples = existing ? [] : prepareTasks(draft, me.id, sourceTasks)
  const errors = useFormErrors()
  const change = (patch: Partial<Project>) => {
    autosave.patch(patch)
    errors.clear()
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!canManage) return
    if (autosave.conflicted) return toast('Selesaikan perbedaan draf dahulu.', true)
    if (me.role === 'Project Manager' && !draft.members.includes(me.id))
      return errors.report({
        field: 'members',
        message: 'Keanggotaan Anda masih diperlukan untuk mengelola proyek ini.',
      })
    if (!existing && draft.template && !source && !template)
      return toast('Pilih kembali templat yang tersedia.', true)
    const data = {
      ...draft,
      ...(!existing ? { createdBy: me.id, createdAt: Date.now() } : {}),
      name: draft.name.trim(),
      description: draft.description.trim(),
    }
    const issue = validateProject(data, db.users, db.tasks)
    if (issue) return errors.report(issue)
    if (db.projects.some((p) => p.id !== data.id && p.name.toLowerCase() === data.name.toLowerCase()))
      return errors.report({ field: 'name', message: 'Nama proyek ini sudah dipakai. Pilih nama lain.' })
    const saved = save(
      (space) => {
        if (existing) space.projects = space.projects.map((p) => (p.id === data.id ? data : p))
        else {
          space.projects.unshift(data)
          space.tasks.unshift(...examples)
        }
      },
      {
        kind: 'Proyek',
        projectId: data.id,
        text: (existing ? 'memperbarui proyek ' : 'membuat proyek ') + data.name,
      },
      existing ? 'Perubahan proyek disimpan.' : 'Proyek dibuat.',
    )
    if (!saved) return
    autosave.clear()
    if (existing) close()
    else go('project', data.id)
  }
  const manager = db.users.filter((user) => user.role !== 'Member')
  return (
    <Sheet
      title={existing ? 'Ubah proyek' : 'Buat proyek'}
      onClose={close}
      footer={<FormActions form="project-form" label="Simpan proyek" onCancel={close} />}
    >
      <form className="wk-form" id="project-form" onSubmit={submit} noValidate>
        <Sections labels={['Proyek', 'Jadwal', 'Tim']} />
        {autosave.banner}
        <section data-part>
          <h3>Informasi proyek</h3>
          <label className="field">
            Nama proyek
            <input
              {...errors.field('name')}
              required
              value={draft.name}
              placeholder="Contoh: Peluncuran aplikasi"
              maxLength={90}
              onChange={(e) => change({ name: e.target.value })}
            />
          </label>
          {errors.message('name')}
          {!existing && (
            <>
              <label className="field">
                Mulai dari
                <select
                  value={draft.template ?? ''}
                  onChange={(e) => {
                    const id = e.target.value
                    const key = templateKeys.find((k) => k === id)
                    const src = projects.find((p) => p.id === id)
                    change({
                      template: id,
                      category: key ?? src?.category ?? db.type,
                      milestones: key
                        ? templates[key].stages
                        : (src?.milestones ?? templates.Umum.stages),
                      description: draft.description || src?.description || '',
                    })
                  }}
                >
                  <option value="">Proyek kosong</option>
                  <optgroup label="Templat kerja">
                    {[db.type ?? 'Umum', ...templateKeys.filter((k) => k !== (db.type ?? 'Umum'))].map(
                      (k) => (
                        <option key={k} value={k}>
                          {templates[k].name}
                        </option>
                      ),
                    )}
                  </optgroup>
                  {!!projects.length && (
                    <optgroup label="Salin struktur proyek">
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
              {draft.template && (
                <div className="wk-note">
                  Tahap dan tugas disalin tanpa bukti atau riwayat. Periksa jadwal sebelum menyimpan.
                </div>
              )}
            </>
          )}
          <label className="field">
            Kategori proyek
            <select
              value={draft.category ?? db.type ?? 'Umum'}
              onChange={(e) => change({ category: e.target.value })}
            >
              {[...new Set([db.type ?? 'Umum', ...templateKeys])].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Deskripsi (opsional)
            <textarea
              rows={3}
              value={draft.description}
              placeholder="Apa yang ingin dicapai tim?"
              maxLength={1200}
              onChange={(e) => change({ description: e.target.value })}
            />
          </label>
          <label className="field">
            Status proyek
            <select
              {...errors.field('status')}
              value={draft.status}
              onChange={(e) => change({ status: e.target.value as Project['status'] })}
            >
              {phases
                .filter((s) => s !== 'Selesai' || existing)
                .map((s) => (
                  <option key={s}>{s}</option>
                ))}
            </select>
          </label>
          {errors.message('status')}
          <Choices
            label="Prioritas"
            options={priorities}
            value={draft.priority}
            onChange={(priority) => change({ priority })}
          />
        </section>
        <section data-part>
          <h3>Jadwal</h3>
          <Dates value={draft} change={change} errors={errors} />
          <Milestones value={draft.milestones} change={(milestones) => change({ milestones })} />
          {errors.message('milestones')}
          {!!examples.length && (
            <details className="wk-template" open>
              <summary>Pratinjau {examples.length} tugas</summary>
              {examples.map((t) => (
                <p key={t.title + t.id}>
                  <b>{t.title}</b>
                  <br />
                  {db.users.find((u) => u.id === t.assignee)?.name} · {dateLabel(t.start)} -{' '}
                  {dateLabel(t.due)}
                </p>
              ))}
            </details>
          )}
        </section>
        <section data-part>
          <h3>Tim</h3>
          <label className="field">
            Project Manager
            <select
              {...errors.field('manager')}
              value={draft.manager}
              onChange={(e) => {
                const manager = e.target.value
                change({ manager, members: Array.from(new Set([...draft.members, manager])) })
              }}
            >
              {manager.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </select>
          </label>
          {errors.message('manager')}
          <fieldset className="wk-fieldset" {...errors.field('members')}>
            <legend>Anggota proyek ({draft.members.length})</legend>
            <div className="wk-checklist">
              {db.users.map((user) => (
                <label key={user.id}>
                  <input
                    type="checkbox"
                    disabled={
                      user.id === draft.manager || (user.id === me.id && me.role === 'Project Manager')
                    }
                    checked={draft.members.includes(user.id)}
                    onChange={(e) =>
                      change({
                        members: e.target.checked
                          ? [...draft.members, user.id]
                          : draft.members.filter((id) => id !== user.id),
                      })
                    }
                  />
                  <Avatar user={user} size={32} />
                  <strong>{user.name}</strong>
                  <span className="muted small">{user.role}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {errors.message('members')}
        </section>
      </form>
    </Sheet>
  )
}

function newTask(id: string, project: Project, me: string): Task {
  const assignee = project.members.find((id) => id !== project.manager) ?? project.manager
  const start = [today(), project.start].sort().at(-1)!
  const due =
    project.due >= start && project.due < today(3) ? project.due : start > today(3) ? start : today(3)
  return {
    id,
    projectId: project.id,
    title: '',
    description: '',
    priority: 'Sedang',
    status: 'Belum mulai',
    hours: 4,
    start,
    due,
    reviewer: project.manager,
    assignee,
    createdBy: me,
    createdAt: Date.now(),
    progress: 0,
    required: assignee !== project.manager,
    deps: [],
    milestone: project.milestones[0] ?? '',
    comments: [],
    updated: Date.now(),
  }
}

export function TaskEditor({ existing, initial }: { existing?: Task; initial: Project }) {
  const { db, me, projects, project, page, go, close, open, save, canManage, selectProject, toast } =
    useApp()
  const autosave = useDraft<Task>(
    'task.' + (existing?.id ?? 'new.' + initial.id),
    () => existing ?? newTask(uid(), initial, me.id),
    existing,
  )
  const { draft } = autosave
  const errors = useFormErrors()
  const change = (patch: Partial<Task>) => {
    autosave.patch(patch)
    errors.clear()
  }
  const available = projects.filter(isWritable)
  const selected = available.find((p) => p.id === draft.projectId)
  if (!selected)
    return (
      <Sheet title="Buat tugas" onClose={close}>
        <Empty
          title="Pilih proyek aktif"
          description="Proyek di draf Anda tidak lagi tersedia. Buang draf untuk mulai kembali."
          action={
            <button
              className="btn"
              onClick={() => {
                autosave.clear()
                close()
              }}
            >
              Buang draf
            </button>
          }
        />
      </Sheet>
    )
  const members = db.users.filter((user) => selected.members.includes(user.id))
  const reviewOptions = members.filter(
    (u) => u.role !== 'Member' && (u.id !== draft.assignee || !draft.required),
  )
  const lockedProof =
    !!existing &&
    (needsRevision(existing) ||
      db.evidence.find((e) => e.taskId === existing.id)?.status === 'Perlu revisi')
  const related = db.tasks.filter((t) => t.projectId === selected.id && t.id !== draft.id)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!canManage || isLocked(draft)) return
    if (autosave.conflicted) return toast('Selesaikan perbedaan draf dahulu.', true)
    const data = {
      ...draft,
      title: draft.title.trim(),
      description: draft.description.trim(),
      hours: draft.hours,
      required: lockedProof || draft.required,
      updated: Date.now(),
    }
    const issue = validateTask(data, selected, db.users, db.tasks)
    if (issue) return errors.report(issue)
    const assignee = members.find((u) => u.id === data.assignee)
    const depsChanged = existing && existing.deps.join() !== data.deps.join()
    const text = !existing
      ? `menugaskan ${data.title} kepada ${assignee?.name}`
      : existing.assignee !== data.assignee
        ? `mengalihkan ${data.title} kepada ${assignee?.name}`
        : 'memperbarui tugas ' + data.title
    const saved = save(
      (space) => {
        if (existing) space.tasks = space.tasks.map((t) => (t.id === data.id ? data : t))
        else space.tasks.unshift(data)
      },
      {
        kind: 'Tugas',
        taskId: data.id,
        projectId: selected.id,
        text: text + (depsChanged ? ' dan mengubah ketergantungannya' : ''),
      },
      existing ? 'Perubahan tugas disimpan.' : 'Tugas dibuat.',
    )
    if (saved) {
      autosave.clear()
      if (selected.id !== project?.id) {
        if (!existing && ['board', 'members', 'project', 'timeline'].includes(page))
          return go('board', selected.id)
        selectProject(selected.id)
      }
      if (existing) open('task', data.id)
      else close()
    }
  }
  const cancel = () => (existing ? open('task', existing.id) : close())
  return (
    <Sheet
      title={existing ? 'Ubah tugas' : 'Buat tugas'}
      onClose={close}
      footer={<FormActions form="task-form" label="Simpan tugas" onCancel={cancel} />}
    >
      <form className="wk-form" id="task-form" onSubmit={submit} noValidate>
        <Sections labels={['Tugas', 'Tim', 'Jadwal', 'Relasi']} />
        {autosave.banner}
        <section data-part>
          <h3>Detail tugas</h3>
          {!existing && (
            <label className="field">
              Proyek
              <select
                {...errors.field('projectId')}
                value={selected.id}
                onChange={(e) => {
                  const next = available.find((p) => p.id === e.target.value)!
                  const { title, description, priority, required } = draft
                  change({
                    ...newTask(draft.id, next, me.id),
                    title,
                    description,
                    priority,
                    hours: draft.hours,
                    required: required && next.members.length > 1,
                  })
                }}
              >
                {available.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {errors.message('projectId')}
          <label className="field">
            Judul tugas
            <input
              {...errors.field('title')}
              required
              value={draft.title}
              maxLength={100}
              placeholder="Contoh: Susun rencana pengujian"
              onChange={(e) => change({ title: e.target.value })}
            />
          </label>
          {errors.message('title')}
          <details className="wk-extra" open={!!existing}>
            <summary>Deskripsi dan tahap proyek</summary>
            <label className="field">
              Deskripsi (opsional)
              <textarea
                rows={3}
                value={draft.description}
                maxLength={1600}
                placeholder="Jelaskan hasil yang diharapkan"
                onChange={(e) => change({ description: e.target.value })}
              />
            </label>
            {!!selected.milestones.length && (
              <label className="field">
                Tahap proyek
                <select
                  {...errors.field('milestone')}
                  value={draft.milestone}
                  onChange={(e) => change({ milestone: e.target.value })}
                >
                  <option value="">Tanpa tahap</option>
                  {selected.milestones.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
            )}
          </details>
          {errors.message('milestone')}
        </section>
        <section data-part>
          <h3>Penugasan</h3>
          <label className="field">
            Penanggung jawab
            <select
              {...errors.field('assignee')}
              required
              value={draft.assignee}
              onChange={(e) => {
                const assignee = e.target.value
                const reviewer =
                  members.find(
                    (u) => u.id === draft.reviewer && u.id !== assignee && u.role !== 'Member',
                  ) ?? members.find((u) => u.role !== 'Member' && u.id !== assignee)
                change({
                  assignee,
                  reviewer: reviewer?.id ?? selected.manager,
                  required: lockedProof || (!!reviewer && draft.required),
                })
              }}
            >
              {members.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          {errors.message('assignee')}
          <label className="field">
            Peninjau
            <select
              {...errors.field('reviewer')}
              required
              value={draft.reviewer}
              onChange={(e) => change({ reviewer: e.target.value })}
            >
              {reviewOptions.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          {errors.message('reviewer')}
          {draft.reviewer === draft.assignee && (
            <p className="wk-note">
              Tugas ini tidak membutuhkan bukti. Tambahkan pengelola kedua atau pilih pelaksana lain
              untuk tinjauan terpisah.
            </p>
          )}
          <Choices
            label="Prioritas"
            options={priorities}
            value={draft.priority}
            onChange={(priority) => change({ priority })}
          />
        </section>
        <section data-part>
          <h3>Jadwal</h3>
          <Dates value={draft} change={change} errors={errors} />
          {draft.due > selected.due && (
            <p className="row small muted">
              <CircleAlert size={17} />
              Tugas akan jatuh tempo setelah tenggat proyek.
            </p>
          )}
          <label className="field">
            Estimasi waktu (jam)
            <input
              {...errors.field('hours')}
              type="number"
              min="0.01"
              step="any"
              required
              inputMode="decimal"
              value={draft.hours || ''}
              onChange={(e) => change({ hours: Number(e.target.value) })}
            />
          </label>
          {errors.message('hours')}
          <label className="wk-switch">
            <span>
              Wajib bukti
              <small className="muted">
                {lockedProof
                  ? 'Masih ada revisi yang wajib ditinjau.'
                  : 'Tugas selesai setelah bukti disetujui.'}
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={lockedProof || draft.required}
              disabled={
                lockedProof || !members.some((u) => u.role !== 'Member' && u.id !== draft.assignee)
              }
              onChange={(e) =>
                change({
                  required: e.target.checked,
                  reviewer: e.target.checked
                    ? (members.find((u) => u.role !== 'Member' && u.id !== draft.assignee)?.id ??
                      draft.reviewer)
                    : draft.reviewer,
                })
              }
            />
            <span aria-hidden>
              <Check size={13} />
            </span>
          </label>
        </section>
        <section data-part>
          <fieldset className="wk-fieldset" {...errors.field('deps')}>
            <legend>Ketergantungan ({draft.deps.length})</legend>
            {related.length > 0 ? (
              <>
                <p className="small muted">Pilih tugas yang harus selesai lebih dulu.</p>
                <div className="wk-checklist">
                  {related.map((t) => (
                    <label key={t.id}>
                      <input
                        type="checkbox"
                        checked={draft.deps.includes(t.id)}
                        onChange={(e) =>
                          change({
                            deps: e.target.checked
                              ? [...draft.deps, t.id]
                              : draft.deps.filter((id) => id !== t.id),
                          })
                        }
                      />
                      <strong>{t.title}</strong>
                      <span className="muted small">{t.status}</span>
                    </label>
                  ))}
                </div>
              </>
            ) : (
              <p className="small muted">Belum ada tugas lain di proyek ini.</p>
            )}
          </fieldset>
          {errors.message('deps')}
          {errors.message('required')}
        </section>
      </form>
    </Sheet>
  )
}

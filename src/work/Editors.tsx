import { Check, CircleAlert, Plus, X } from 'lucide-react'
import { read, remember } from '../store'
import { useServiceAccount } from '../access/SharedAccess'
import { afterSave, shared } from '../shared'
import { available as hoursAvailable, scheduledHours, load } from '../insights/engine'
import { roleLabel } from '../labels'
import { checkAllocation, personLabel, scheduleWarnings, shiftSeries } from './schedule'
import {
  canCreateProject,
  canManageProject,
  today,
  dateLabel,
  uid,
  formatHours,
  type Space,
  type Project,
  type Task,
} from '../model'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useApp } from '../app'
import { useDraft } from './Draft'
import { occurrences, prepareTasks, scheduleOrder, templates, templateKeys } from './templates'
import { Avatar, Empty, Sheet } from '../ui'
import { Choices, Dates, FormActions, PlanCheck, useFormErrors } from './Controls'
import {
  isLocked,
  taskEnd,
  validReviewer,
  projectData as normalizeProject,
  isWritable,
  latestSubmission,
  needsRevision,
  phases,
  priorities,
  validateProject,
  validateTask,
} from './workflow'

function useDraftBackGuard(failed: boolean) {
  const { toast } = useApp()
  useEffect(() => {
    const panel = history.state
    if (!failed || !panel?.panel) return
    const url = location.href
    const onBack = (event: Event) => {
      if (location.href !== url || history.state?.localSheet) return
      event.preventDefault()
      history.pushState(panel, '', url)
      toast('Draf belum tersimpan. Unduh isian, coba simpan lagi, atau buang draf.', true)
    }
    window.addEventListener('teamour-before-back', onBack)
    return () => window.removeEventListener('teamour-before-back', onBack)
  }, [failed, toast])
}

function Sections({ labels, issue }: { labels: string[]; issue?: number }) {
  const [active, setActive] = useState(0)
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const form = ref.current?.closest('form')
    const body = form?.closest('.sheet-body')
    if (!form || !body) return
    const sections = [...form.querySelectorAll<HTMLElement>('section[data-part]')]
    const scroll = () => {
      const y = body.getBoundingClientRect().top + Math.min(112, body.clientHeight / 3)
      const index = sections.reduce((n, part, i) => (part.getBoundingClientRect().top <= y ? i : n), 0)
      setActive(
        body.scrollTop > 0 && body.scrollHeight - body.clientHeight - body.scrollTop < 2
          ? sections.length - 1
          : index,
      )
    }
    const focus = (event: Event) => {
      const i = sections.findIndex((part) => part.contains(event.target as Node))
      if (i >= 0) setActive(i)
    }
    form.addEventListener('focusin', focus)
    body.addEventListener('scroll', scroll)
    return () => {
      form.removeEventListener('focusin', focus)
      body.removeEventListener('scroll', scroll)
    }
  }, [])
  return (
    <nav ref={ref} className="wk-jumps" aria-label="Bagian formulir">
      {labels.map((label, index) => (
        <button
          key={label}
          data-error={issue === index || undefined}
          aria-label={issue === index ? label + ' perlu diperiksa' : undefined}
          aria-current={active === index ? 'location' : undefined}
          type="button"
          onClick={(e) => {
            const section = e.currentTarget
              .closest('form')
              ?.querySelectorAll<HTMLElement>('section[data-part]')[index]
            if (!section) return
            const details = section.querySelector('details')
            if (details && section.firstElementChild === details) details.open = true
            setActive(index)
            section.tabIndex = -1
            section.focus({ preventScroll: true })
            section.scrollIntoView({ block: 'start' })
          }}
        >
          {label}
        </button>
      ))}
    </nav>
  )
}

const duplicateStage = 'Nama tahap ini sudah digunakan. Hapus atau ubah nama sebelum menyimpan.'

function Milestones({
  value,
  change,
  draft,
  setDraft,
  errors,
}: {
  value: string[]
  change: (names: string[]) => void
  draft: string
  setDraft: (s: string) => void
  errors: ReturnType<typeof useFormErrors>
}) {
  const [composing, setComposing] = useState(false)
  const name = draft.trim()
  const duplicate = !!name && value.includes(name)
  const showDuplicate = !composing && duplicate && errors.issue?.field !== 'milestones'
  const add = () => {
    if (!name || duplicate || composing) return
    change([...value, name])
  }
  return (
    <div className="wk-milestones">
      <label className="field" htmlFor="milestone">
        Tahap proyek
      </label>
      <div className="row">
        <input
          id="milestone"
          {...(showDuplicate
            ? { 'aria-invalid': true, 'aria-describedby': 'milestone-duplicate' }
            : errors.field('milestones'))}
          value={draft}
          placeholder="Contoh: Uji internal"
          maxLength={48}
          onChange={(e) => setDraft(e.target.value)}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
            e.preventDefault()
            if (!e.repeat) add()
          }}
        />
        <button type="button" className="btn" onClick={add} disabled={!name || duplicate || composing}>
          <Plus size={17} />
          Tambah
        </button>
      </div>
      {showDuplicate && (
        <p className="wk-error" id="milestone-duplicate" role="alert">
          {duplicateStage}
        </p>
      )}
      {errors.message('milestones')}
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

export function ProjectEditor({ existing, colleagueId }: { existing?: Project; colleagueId?: string }) {
  const { db, me, close, save, go, open, canManage, projects, toast } = useApp()
  const multiWorkspace = useServiceAccount()?.multiWorkspace
  const [memberQuery, setMemberQuery] = useState('')
  const autosave = useDraft<
    Project & {
      pending?: string
      assignments?: Record<string, string>
      sourceVersion?: string
      copySchedule?: boolean
      manualStages?: boolean
      saveTemplate?: boolean
    }
  >(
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
        createdBy: me.id,
        members: [me.id],
        category: db.type ?? 'Umum',
        priority: 'Sedang',
        milestones: ['Perencanaan', 'Pelaksanaan', 'Evaluasi'],
      },
    existing,
  )
  const { draft } = autosave
  const colleague = db.users.find((u) => !u.pending && u.id !== me.id && u.id === colleagueId)
  const [initialColleague] = useState(!existing && !autosave.dirty ? colleague?.id : undefined)
  useEffect(() => {
    if (initialColleague) autosave.patch({ members: [me.id, initialColleague] })
  }, [initialColleague, me.id])
  useDraftBackGuard(autosave.failed)
  const libraryKey = ['teamour.patterns', db.id, me.id].join('.')
  const [savedTemplates] = useState(() =>
    read(libraryKey)
      .split(',')
      .filter((id) => projects.some((p) => p.id === id)),
  )
  const wasTemplate = savedTemplates.includes(draft.id)
  const saveTemplate = draft.saveTemplate ?? wasTemplate
  const template = templateKeys.find((key) => key === draft.template)
  const source = projects.find((p) => p.id === draft.template)
  const sourceTasks = source
    ? db.tasks.filter((t) => t.projectId === source.id).sort((a, b) => a.start.localeCompare(b.start))
    : []
  const results = db.users.filter((u) =>
    [u.name, u.email, u.division]
      .join(' ')
      .toLocaleLowerCase('id')
      .includes(memberQuery.trim().toLocaleLowerCase('id')),
  )
  const team = db.users.filter((u) => !u.pending && draft.members.includes(u.id))
  const estimates = Object.fromEntries(
    team.map((u) => [
      u.id,
      draft.start && draft.due ? scheduledHours(db, u, draft.start, draft.due) : 0,
    ]),
  )
  const eligibleMembers = draft.members.filter((id) => db.users.some((u) => !u.pending && u.id === id))
  const orderedSource = template ? [] : scheduleOrder(sourceTasks)
  const sourceVersion = JSON.stringify(orderedSource.map((t) => [t.id, t.updated]))
  const sourceChanged =
    !!source && !existing && draft.sourceVersion !== undefined && draft.sourceVersion !== sourceVersion
  const examples = existing
    ? []
    : prepareTasks(
        { ...draft, members: eligibleMembers },
        me.id,
        sourceTasks,
        draft.assignments,
        estimates,
        { db, copySchedule: draft.copySchedule },
      )
  const allocation = checkAllocation(db, draft, examples)
  const [confirmed, confirm] = useState('')
  const signature = JSON.stringify([allocation.warnings, sourceVersion])
  const checks = sourceChanged
    ? [
        'Susunan tugas sumber berubah. Periksa kembali pilihan pelaksana dan jadwal.',
        ...allocation.warnings,
      ]
    : allocation.warnings
  const beyondProject = examples.some((t) => taskEnd(t) > draft.due)
  const invalidSchedule = examples.some((t) =>
    examples.some((p) => t.deps.includes(p.id) && p.due >= t.start),
  )
  const unavailable = draft.members.filter((id) => !db.users.some((u) => u.id === id))
  const affected = db.tasks.filter(
    (t) => t.projectId === draft.id && (t.start < draft.start || taskEnd(t) > draft.due),
  )
  const errors = useFormErrors()
  const change = (patch: Partial<typeof draft>) => {
    autosave.patch(patch)
    errors.clear()
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (
      existing
        ? !canManage || !canManageProject(me, existing) || existing.status === 'Diarsipkan'
        : !canCreateProject(me, db)
    )
      return toast('Akses proyek Anda berubah. Periksa kembali ruang kerja.', true)
    if (autosave.conflicted) return toast('Selesaikan perbedaan draf dahulu.', true)
    if (me.role !== 'Owner' && !draft.members.includes(me.id))
      return errors.report({
        field: 'members',
        message: 'Keanggotaan Anda masih diperlukan untuk mengelola proyek ini.',
      })
    if (!existing && draft.template && !source && !template)
      return toast('Pilih kembali templat yang tersedia.', true)
    if (
      existing &&
      Object.values(db.risks).some(
        (r) =>
          r.projectId === draft.id &&
          r.reviewOwnerId &&
          !draft.members.includes(r.reviewOwnerId) &&
          !!r.scheduledFor &&
          !r.cleared,
      )
    )
      return errors.report({
        field: 'members',
        message: 'Alihkan tinjauan di Pusat risiko sebelum melepas anggota ini.',
      })
    if (beyondProject)
      return errors.report({
        field: 'due',
        message: 'Perpanjang jadwal proyek atau matikan penyalinan seri dan tinjauan.',
      })
    if (invalidSchedule)
      return errors.report({
        field: 'due',
        message: 'Perpanjang proyek agar tugas pendahulu selesai sebelum tugas berikutnya dimulai.',
      })
    if (!existing && sourceTasks.length && !examples.length && draft.start <= draft.due)
      return errors.report({
        field: 'status',
        message: 'Ketergantungan pada proyek sumber perlu diperiksa.',
      })
    if (examples.some((t) => t.required && t.assignee === t.reviewer))
      return errors.report({
        field: 'members',
        message: 'Pilih pelaksana lain untuk tugas yang wajib ditinjau.',
      })
    const {
      pending,
      assignments: _,
      copySchedule: _copySchedule,
      manualStages: _manual,
      sourceVersion: _source,
      saveTemplate: templateChange,
      ...projectData
    } = draft
    const name = pending?.trim()
    if (name && draft.milestones.includes(name))
      return errors.report({ field: 'milestones', message: duplicateStage })
    const data = normalizeProject(
      {
        ...projectData,
        milestones: name ? [...draft.milestones, name] : draft.milestones,
        category: draft.category ?? db.type ?? 'Umum',
        closedManager: ['Diarsipkan', 'Selesai'].includes(draft.status)
          ? draft.closedManager
          : undefined,
        ...(!existing ? { createdBy: me.id, createdAt: Date.now() } : {}),
        name: draft.name.trim(),
        description: draft.description.trim(),
      },
      existing,
    )
    const issue = validateProject(data, db.users, db.tasks)
    if (issue) return errors.report(issue)
    if (db.projects.some((p) => p.id !== data.id && p.name.toLowerCase() === data.name.toLowerCase()))
      return errors.report({ field: 'name', message: 'Nama proyek ini sudah dipakai. Pilih nama lain.' })
    if (checks.length && confirmed !== signature)
      return errors.report({
        field: 'preview',
        message: 'Periksa dan konfirmasikan pratinjau tugas terlebih dahulu.',
      })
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
    afterSave(() => {
      if (typeof templateChange === 'boolean') {
        const next = read(libraryKey)
          .split(',')
          .filter((id) => id && id !== data.id)
        if (templateChange) next.unshift(data.id)
        if (!remember(libraryKey, next.join(',')))
          toast('Proyek disimpan. Templat tidak dapat disimpan di perangkat ini.', true)
      }
      autosave.clear()
      if (existing) close()
      else go('project', data.id)
    })
  }
  const manager = db.users.filter(
    (user) =>
      !user.pending &&
      !draft.memberOnly?.includes(user.id) &&
      (user.role !== 'Member' || user.id === (existing ? existing.createdBy : me.id)),
  )
  return (
    <Sheet
      title={existing ? 'Ubah proyek' : 'Buat proyek'}
      onClose={autosave.guard(close)}
      footer={
        <FormActions
          dirty={autosave.dirty && !autosave.failed}
          form="project-form"
          label="Simpan proyek"
          onCancel={autosave.guard(close)}
        />
      }
    >
      <form className="wk-form" id="project-form" onSubmit={submit} noValidate>
        <Sections labels={['Proyek', 'Jadwal', 'Tim']} />
        {autosave.banner}
        <section data-part>
          <h3>Informasi proyek</h3>
          {colleague && (
            <div className="wk-note">
              {draft.members.includes(colleague.id) ? (
                <span>
                  {personLabel(colleague, db.users)} sudah dipilih. Periksa anggota di bagian Tim.
                </span>
              ) : (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => change({ members: [...draft.members, colleague.id] })}
                >
                  Tambahkan {personLabel(colleague, db.users)} ke draf ini
                </button>
              )}
            </div>
          )}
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
                      category: key ? templates[key].category : (src?.category ?? db.type),
                      assignments: {},
                      sourceVersion: src
                        ? JSON.stringify(
                            scheduleOrder(db.tasks.filter((t) => t.projectId === src.id)).map((t) => [
                              t.id,
                              t.updated,
                            ]),
                          )
                        : undefined,
                      milestones: draft.manualStages
                        ? draft.milestones
                        : key
                          ? templates[key].stages
                          : (src?.milestones ?? templates.Umum.stages),
                      description:
                        !draft.description || draft.description === source?.description
                          ? (src?.description ?? '')
                          : draft.description,
                    })
                  }}
                >
                  <option value="">Proyek kosong</option>
                  <optgroup label="Templat kerja">
                    {[...templateKeys]
                      .sort(
                        (a, b) =>
                          Number(templates[b].category === (db.type ?? 'Umum')) -
                          Number(templates[a].category === (db.type ?? 'Umum')),
                      )
                      .map((k) => (
                        <option key={k} value={k}>
                          {templates[k].name}
                        </option>
                      ))}
                  </optgroup>
                  {!!savedTemplates.length && (
                    <optgroup label="Templat saya">
                      {projects
                        .filter((p) => savedTemplates.includes(p.id))
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  {!!projects.some((p) => !savedTemplates.includes(p.id)) && (
                    <optgroup label="Salin struktur proyek">
                      {projects
                        .filter((p) => !savedTemplates.includes(p.id))
                        .map((p) => (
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
                  {template === 'pesanan-mingguan'
                    ? 'Satu pesanan per pekan penuh, hingga 12 pekan. Atur durasi proyek untuk mengubah jumlahnya. Durasi 3 sampai 6 hari menghasilkan satu pesanan.'
                    : 'Tahap dan tugas disalin tanpa bukti atau riwayat. Periksa jadwal sebelum menyimpan.'}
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
              {[...new Set([db.type ?? 'Umum', ...templateKeys.map((k) => templates[k].category)])].map(
                (k) => (
                  <option key={k}>{k}</option>
                ),
              )}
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
          {!!affected.length && (
            <div className="wk-note">
              {affected.length} tugas di luar jadwal.{' '}
              <button
                type="button"
                className="text-link"
                onClick={() =>
                  change({
                    start: [draft.start, ...affected.map((t) => t.start)].sort()[0],
                    due: [draft.due, ...affected.map(taskEnd)].sort().at(-1),
                  })
                }
              >
                Sesuaikan batas proyek
              </button>
            </div>
          )}
          <Milestones
            value={draft.milestones}
            draft={draft.pending ?? ''}
            errors={errors}
            setDraft={(pending) => change({ pending })}
            change={(milestones) => change({ milestones, pending: '', manualStages: true })}
          />
          <label className="row">
            <input
              type="checkbox"
              checked={saveTemplate}
              onChange={(e) =>
                change({ saveTemplate: e.target.checked === wasTemplate ? undefined : e.target.checked })
              }
            />
            Simpan sebagai templat saya
          </label>
          {saveTemplate && (
            <p className="small muted">
              Pintasan di perangkat ini mengikuti struktur proyek terbaru. Bukti dan percakapan tidak
              disalin.
            </p>
          )}
          {!!examples.length && (
            <details className="wk-template" open>
              <summary>Pratinjau {examples.length} tugas</summary>
              {sourceTasks.some((t) => t.seriesId || t.reviewDue) && (
                <label className="row">
                  <input
                    type="checkbox"
                    checked={draft.copySchedule !== false}
                    onChange={(e) => change({ copySchedule: e.target.checked })}
                  />
                  Salin seri, tanggal yang dilewati dan jeda tinjauan
                </label>
              )}
              {beyondProject && <p className="error">Jadwal salinan melewati batas proyek.</p>}
              {invalidSchedule && (
                <p className="error">Jadwal terlalu singkat untuk urutan tugas ini.</p>
              )}
              {examples.map((t, i) => (
                <label key={i} className="field">
                  <strong>{t.title}</strong>
                  <span className="small muted">
                    {dateLabel(t.start)} - {dateLabel(t.due)} · {formatHours(t.hours)} jam ·{' '}
                    {t.required ? 'Wajib bukti' : 'Bukti opsional'}
                    {t.repeat && ' · ' + t.repeat}
                    {t.reviewDue && ' · Tinjauan ' + dateLabel(t.reviewDue)}
                    {t.required && ' · Peninjau ' + team.find((u) => u.id === t.reviewer)?.name}
                    {t.required && t.assignee === t.reviewer && (
                      <strong className="error">
                        {' '}
                        Pilih pelaksana lain atau tambahkan pengelola kedua.
                      </strong>
                    )}
                  </span>
                  <select
                    value={t.assignee}
                    aria-label={'Pelaksana ' + t.title}
                    onChange={(e) =>
                      change({
                        assignments: {
                          ...draft.assignments,
                          [orderedSource[i]?.id ?? i]: e.target.value,
                        },
                      })
                    }
                  >
                    {team.map((u) => (
                      <option key={u.id} value={u.id}>
                        {personLabel(u, db.users)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              {team.length < 2 && (
                <p className="small muted">
                  Pilih anggota di bagian Tim untuk membagi tugas dan mengaktifkan peninjauan terpisah.
                </p>
              )}
              {team.map((u) => (
                <p className="small" key={u.id}>
                  {u.name} ·{' '}
                  {formatHours(
                    examples.filter((t) => t.assignee === u.id).reduce((n, t) => n + t.hours, 0),
                  )}{' '}
                  jam proyek baru · {formatHours(estimates[u.id])} jam terjadwal pada tanggal proyek
                </p>
              ))}
            </details>
          )}
          <PlanCheck
            warnings={checks}
            accepted={confirmed === signature}
            onAccept={(yes) => confirm(yes ? signature : '')}
          />
          {errors.message('preview')}
        </section>
        <section data-part>
          <h3>Tim</h3>
          {me.role === 'Member' ? (
            <p className="wk-note">
              Anda mengelola proyek ini. Pilih rekan dari {db.name} untuk bekerja bersama.
            </p>
          ) : (
            <label className="field">
              Pengelola proyek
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
                    {personLabel(user, db.users)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {errors.message('manager')}
          <fieldset className="wk-fieldset" {...errors.field('members')}>
            <legend>Anggota proyek ({draft.members.length})</legend>
            {!!unavailable.length && (
              <button
                type="button"
                className="btn"
                onClick={() =>
                  change({ members: draft.members.filter((id) => !unavailable.includes(id)) })
                }
              >
                Hapus {unavailable.length} anggota yang tidak tersedia
              </button>
            )}
            {db.users.length > 4 && (
              <input
                aria-label="Cari anggota proyek"
                placeholder="Cari anggota"
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
              />
            )}
            <button
              type="button"
              className="text-link"
              disabled={!results.length}
              onClick={() =>
                change({ members: [...new Set([...draft.members, ...results.map((u) => u.id)])] })
              }
            >
              {memberQuery.trim()
                ? 'Pilih hasil pencarian (' + results.length + ')'
                : 'Pilih semua anggota'}
            </button>
            <div className="wk-checklist">
              {!results.length && (
                <p className="muted small">Tidak ada anggota yang cocok. Coba nama atau email lain.</p>
              )}
              {results.map((user) => (
                <label key={user.id}>
                  <input
                    type="checkbox"
                    disabled={user.id === draft.manager || (user.id === me.id && me.role !== 'Owner')}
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
                  <strong>{personLabel(user, db.users)}</strong>
                  <span className="muted small">
                    {user.id === draft.manager ? 'Pengelola proyek' : roleLabel(user.role)}
                    {user.pending ? ' · Belum aktif' : ''}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {errors.message('members')}
          {me.role === 'Owner' ? (
            <div className="wk-note">
              <button
                type="button"
                className="text-link"
                onClick={autosave.guard(() => go('workspace', '~invite'))}
              >
                {shared ? 'Undang rekan ke ruang kerja' : 'Tambahkan anggota ke ruang kerja'}
              </button>
              <p className="small">Buka kembali formulir ini di tab yang sama untuk melanjutkan draf.</p>
            </div>
          ) : (
            <div className="wk-note">
              <p className="muted small">
                Untuk menambah rekan dari luar ruang ini, minta pemilik mengundangnya.
              </p>
              {multiWorkspace && !existing && (
                <button
                  type="button"
                  className="text-link"
                  onClick={autosave.guard(() => open('memberships'))}
                >
                  Pilih atau buat ruang untuk tim lain
                </button>
              )}
            </div>
          )}
        </section>
      </form>
    </Sheet>
  )
}

function newTask(id: string, project: Project, me: string, db: Space): Task {
  const start = today() > project.due ? project.due : [today(), project.start].sort().at(-1)!
  const due =
    project.due >= start && project.due < today(3) ? project.due : start > today(3) ? start : today(3)
  const available = db.users
    .filter((u) => project.members.includes(u.id) && !u.pending && u.id !== project.manager)
    .map((u) => ({ id: u.id, hours: hoursAvailable(u, start, due) - scheduledHours(db, u, start, due) }))
    .sort((a, b) => b.hours - a.hours)
  const assignee = available[0]?.id ?? project.manager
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
  const [destination, setDestination] = useState('')
  const [confirmed, confirm] = useState('')
  const [alsoFuture, setAlsoFuture] = useState(false)
  const [query, search] = useState('')
  const inactive = db.users.filter((u) => u.pending).map((u) => u.id)
  const autosave = useDraft<Task & { until?: string; except?: string[] }>(
    'task.' + (existing?.id ?? 'new.' + initial.id),
    () => existing ?? newTask(uid(), initial, me.id, db),
    existing,
  )
  const { draft } = autosave
  useDraftBackGuard(autosave.failed)
  const errors = useFormErrors()
  const change = (patch: Partial<typeof draft>) => {
    const datesChanged =
      patch.start !== undefined || patch.due !== undefined || patch.until !== undefined
    if (datesChanged && draft.repeat && draft.except?.length) {
      const next = { ...draft, ...patch }
      const dates = occurrences(next, next.until ?? selected?.due ?? '')
        .slice(1)
        .map((t) => t.start)
      autosave.patch({ ...patch, except: draft.except.filter((date) => dates.includes(date)) })
    } else autosave.patch(patch)
    errors.clear()
    confirm('')
  }
  const available = projects.filter((p) => isWritable(p) && canManageProject(me, p))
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
  const members = db.users.filter((user) => selected.members.includes(user.id) && !user.pending)
  const choices = available.find((p) => p.id === destination)
  const moveDraft = (next: Project) => {
    const base = newTask(draft.id, next, me.id, db)
    const assignee =
      next.members.includes(draft.assignee) && !inactive.includes(draft.assignee)
        ? draft.assignee
        : base.assignee
    const reviewer =
      db.users.find((u) => u.id === draft.reviewer && validReviewer(u, next) && u.id !== assignee) ??
      db.users.find((u) => validReviewer(u, next) && u.id !== assignee)
    const keepDates = draft.start >= next.start && draft.due <= next.due
    const target = {
      ...draft,
      projectId: next.id,
      assignee,
      reviewer: reviewer?.id ?? next.manager,
      start: keepDates ? draft.start : base.start,
      due: keepDates ? draft.due : base.due,
      reviewDue:
        keepDates && draft.reviewDue && draft.reviewDue <= next.due ? draft.reviewDue : undefined,
      parentId: undefined,
      deps: [],
      except: [],
      until: next.due,
      milestone: next.milestones.includes(draft.milestone) ? draft.milestone : '',
    }
    if (!autosave.relocate('task.new.' + next.id, target, base))
      return toast(
        'Draf tujuan sudah ada atau ruang simpan penuh. Buka proyek tujuan untuk memeriksa.',
        true,
      )
    setDestination('')
    errors.clear()
  }
  const until = draft.until ?? selected.due
  const except = (draft.except ?? []).filter((date) => date !== draft.start)
  const preview = !existing && draft.repeat ? occurrences(draft, until) : [draft]
  const planned = preview.filter((t, i) => i === 0 || !except.includes(t.start))
  const shifted = existing ? shiftSeries(db.tasks, existing, draft) : []
  const future = alsoFuture ? shifted : []
  const count = planned.length + future.length
  const changes = [...planned, ...future]
  const allocation = checkAllocation(db, selected, changes)
  const warnings = [...scheduleWarnings(db.tasks, changes), ...allocation.warnings]
  const signature = JSON.stringify([warnings, future.map((t) => [t.id, t.updated])])
  const criteriaText = draft.criteria?.join('\n') ?? ''
  const hasCriteria = !!criteriaText.trim()
  const owner = members.find((u) => u.id === draft.assignee)
  const windowStart = draft.start < today() ? today() : draft.start
  const before = { ...db, tasks: db.tasks.filter((t) => t.id !== draft.id) }
  const free =
    owner && draft.start && draft.due && draft.due >= draft.start
      ? hoursAvailable(owner, windowStart, draft.due) -
        scheduledHours(before, owner, windowStart, draft.due)
      : undefined
  const week = owner && draft.start <= today(6) && draft.due >= today() ? load(before, owner) : undefined
  const invalidPerson = !members.some((u) => u.id === draft.assignee)
  const reviewOptions = members.filter(
    (u) => validReviewer(u, selected) && (u.id !== draft.assignee || (!draft.required && !hasCriteria)),
  )
  const lockedProof =
    !!existing &&
    (needsRevision(existing) || latestSubmission(db.evidence, existing.id)?.status === 'Perlu revisi')
  const proofNeeded = lockedProof || draft.required || hasCriteria
  const related = db.tasks.filter((t) => t.projectId === selected.id && t.id !== draft.id)
  const matches = related
    .filter(
      (t) =>
        draft.deps.includes(t.id) ||
        [t.title, t.due, db.users.find((u) => u.id === t.assignee)?.name]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => Number(draft.deps.includes(b.id)) - Number(draft.deps.includes(a.id)))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!canManage || !canManageProject(me, selected) || isLocked(draft)) return
    if (autosave.conflicted) return toast('Selesaikan perbedaan draf dahulu.', true)
    if (destination) return toast('Konfirmasi atau batalkan perpindahan proyek.', true)
    if (!existing && draft.repeat && (until < draft.due || until > selected.due || count < 2))
      return errors.report({
        field: 'repeat',
        message:
          'Pilih batas pengulangan dalam proyek dengan sedikitnya dua kejadian, atau pilih Tidak berulang.',
      })
    const { until: _until, except: _except, ...taskData } = draft
    const data = {
      ...taskData,
      criteria: (draft.criteria ?? []).map((c) => c.trim()).filter(Boolean),
      title: draft.title.trim(),
      description: draft.description.trim(),
      hours: draft.hours,
      required: proofNeeded,
      updated: Date.now(),
    }
    const issue = validateTask(data, selected, db.users, db.tasks)
    if (issue) return errors.report(issue)
    const series: Task[] = existing
      ? [data, ...future.map((t) => ({ ...t, updated: data.updated }))]
      : planned.map((t) => ({
          ...data,
          id: t.id,
          seriesId: t.seriesId,
          seriesExcept: t.seriesId ? except : undefined,
          start: t.start,
          due: t.due,
          reviewDue: t.reviewDue,
        }))
    for (const t of future) {
      const error = validateTask(t, selected, db.users, db.tasks)
      if (error)
        return errors.report({
          field: 'preview',
          message: 'Kejadian ' + dateLabel(t.start) + ' · ' + error.message,
        })
    }
    if (warnings.length && confirmed !== signature)
      return errors.report({
        field: 'preview',
        message: 'Tinjau dan konfirmasikan benturan sebelum menyimpan.',
      })
    if (series.some((t) => t.reviewDue && t.reviewDue > selected.due)) {
      return errors.report({
        field: 'reviewDue',
        message:
          'Tinjauan pengulangan terakhir melewati batas proyek. Sesuaikan akhir pengulangan atau tenggat tinjauan.',
      })
    }
    const assignee = members.find((u) => u.id === data.assignee)
    const depsChanged = existing && existing.deps.join() !== data.deps.join()
    const text = !existing
      ? `menugaskan ${data.title} kepada ${assignee?.name}`
      : existing.assignee !== data.assignee
        ? `mengalihkan ${data.title} kepada ${assignee?.name}`
        : 'memperbarui tugas ' + data.title
    const saved = save(
      (space) => {
        if (existing) space.tasks = space.tasks.map((t) => series.find((row) => row.id === t.id) ?? t)
        else space.tasks.unshift(...series)
      },
      {
        kind: 'Tugas',
        taskId: data.id,
        projectId: selected.id,
        text:
          text +
          (series.length > 1 ? ' (' + series.length + ' kejadian)' : '') +
          (depsChanged ? ' dan mengubah ketergantungannya' : ''),
      },
      existing ? 'Perubahan tugas disimpan.' : 'Tugas dibuat.',
    )
    if (saved)
      afterSave(() => {
        autosave.clear()
        if (selected.id !== project?.id) {
          if (!existing && ['board', 'members', 'project', 'timeline'].includes(page))
            return go('board', selected.id)
          selectProject(selected.id)
        }
        if (existing) open('task', data.id)
        else close()
      })
  }
  const cancel = () => (existing ? open('task', existing.id) : close())
  return (
    <Sheet
      title={existing ? 'Ubah tugas' : 'Buat tugas'}
      onClose={autosave.guard(close)}
      footer={
        <FormActions
          form="task-form"
          dirty={autosave.dirty && !autosave.failed}
          label={
            existing
              ? count > 1
                ? 'Ubah ' + count + ' tugas'
                : 'Simpan perubahan'
              : count > 1
                ? 'Buat ' + count + ' tugas'
                : 'Buat tugas'
          }
          onCancel={autosave.guard(cancel)}
        />
      }
    >
      <form className="wk-form" id="task-form" onSubmit={submit} noValidate>
        <Sections
          labels={['Tugas', 'Bukti', existing ? 'Estimasi' : 'Jam & ulangi', 'Prasyarat']}
          issue={
            !errors.issue
              ? undefined
              : ['reviewDue', 'criteria', 'reviewer', 'required'].includes(errors.issue.field)
                ? 1
                : ['hours', 'repeat', 'priority', 'description', 'milestone'].includes(
                      errors.issue.field,
                    )
                  ? 2
                  : ['parentId', 'deps'].includes(errors.issue.field)
                    ? 3
                    : 0
          }
        />
        {autosave.banner}
        <section data-part>
          <h3>Detail tugas</h3>
          <label className="field">
            Judul tugas
            <input
              {...errors.field('title')}
              required
              value={draft.title}
              maxLength={100}
              placeholder="Uji login"
              onChange={(e) => change({ title: e.target.value })}
            />
          </label>
          {errors.message('title')}

          {choices && (
            <div className="wk-note">
              Pindahkan draf ke {choices.name}? Relasi dan pengecualian dihapus. Jadwal, tahap dan
              anggota dipertahankan bila cocok.
              <div className="wk-wrap">
                <button type="button" className="btn" onClick={() => setDestination('')}>
                  Tetap di sini
                </button>
                <button type="button" className="btn" onClick={() => moveDraft(choices)}>
                  Pindahkan draf
                </button>
              </div>
            </div>
          )}
          {!existing && (
            <label className="field">
              Proyek
              <select
                {...errors.field('projectId')}
                value={destination || selected.id}
                onChange={(e) => {
                  const next = available.find((p) => p.id === e.target.value)!
                  if (next.id === selected.id) return setDestination('')
                  if (autosave.dirty) setDestination(next.id)
                  else moveDraft(next)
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
            Penanggung jawab
            <select
              {...errors.field('assignee')}
              required
              value={draft.assignee}
              onChange={(e) => {
                const assignee = e.target.value
                const reviewer =
                  members.find(
                    (u) => u.id === draft.reviewer && u.id !== assignee && validReviewer(u, selected),
                  ) ?? members.find((u) => validReviewer(u, selected) && u.id !== assignee)
                change({
                  assignee,
                  reviewer: reviewer?.id ?? selected.manager,
                  required: draft.required,
                })
              }}
            >
              {invalidPerson && (
                <option value={draft.assignee} disabled>
                  Pilih pengganti
                </option>
              )}
              {members.map((u) => (
                <option key={u.id} value={u.id}>
                  {personLabel(u, db.users)}
                </option>
              ))}
            </select>
          </label>
          {errors.message('assignee')}
          {free !== undefined && (
            <p className={free < draft.hours || week?.overload ? 'wk-note' : 'muted small'}>
              {free < 0
                ? 'Kelebihan ' + formatHours(-free) + ' jam'
                : 'Tersedia ' + formatHours(free) + ' jam'}{' '}
              pada tanggal tugas, sebelum penugasan ini.
              {week?.overload &&
                ' Pekan ini kelebihan ' + formatHours(week.rawHours - week.capacity) + ' jam.'}
            </p>
          )}
          <Dates value={draft} change={change} errors={errors} />
          <p className="small muted">
            Batas proyek {dateLabel(selected.start)} - {dateLabel(selected.due)}
          </p>

          {!!shifted.length && (
            <fieldset className="wk-fieldset">
              <legend>Jadwal seri</legend>
              <label className="row">
                <input
                  type="radio"
                  name="series"
                  checked={!alsoFuture}
                  onChange={() => setAlsoFuture(false)}
                />
                Hanya kejadian ini
              </label>
              <label className="row">
                <input
                  type="radio"
                  name="series"
                  checked={alsoFuture}
                  onChange={() => setAlsoFuture(true)}
                />
                Juga {shifted.length} kejadian berikutnya yang belum dimulai
              </label>
              {alsoFuture && (
                <div className="wk-note">
                  {shifted.map((t) => (
                    <span key={t.id}>
                      {dateLabel(db.tasks.find((x) => x.id === t.id)!.start)} → {dateLabel(t.start)}{' '}
                      hingga {dateLabel(t.due)}
                    </span>
                  ))}
                  Kejadian yang dilewati dan tugas yang sudah berjalan tetap dipertahankan.
                </div>
              )}
            </fieldset>
          )}
          <PlanCheck
            overview={allocation.overview}
            warnings={warnings}
            accepted={confirmed === signature}
            onAccept={(yes) => confirm(yes ? signature : '')}
          />
          {errors.message('preview')}

          <p className="small muted">
            {existing
              ? 'Tim akan melihat perubahan setelah Anda menyimpan.'
              : 'Tugas dibagikan ke tim saat dibuat.'}{' '}
            Draf hanya tersedia di tab ini.
          </p>
        </section>
        <section data-part>
          <details className="wk-extra" open={proofNeeded}>
            <summary>Bukti dan tinjauan · {proofNeeded ? 'Wajib' : 'Opsional'}</summary>
            <div className="wk-group">
              {' '}
              <label className="wk-switch">
                <span>
                  Wajib bukti
                  <small className="muted">
                    {lockedProof
                      ? 'Masih ada revisi yang wajib ditinjau.'
                      : hasCriteria
                        ? 'Syarat penerimaan membuat bukti wajib selama daftar terisi.'
                        : proofNeeded
                          ? 'Tugas selesai setelah bukti disetujui.'
                          : 'Pelaksana bisa menyelesaikan tugas tanpa bukti.'}
                  </small>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={proofNeeded}
                  disabled={
                    lockedProof ||
                    hasCriteria ||
                    (!draft.required &&
                      !members.some((u) => validReviewer(u, selected) && u.id !== draft.assignee))
                  }
                  onChange={(e) =>
                    change({
                      required: e.target.checked,
                      reviewer: e.target.checked
                        ? (reviewOptions.find((u) => u.id === draft.reviewer && u.id !== draft.assignee)
                            ?.id ??
                          reviewOptions.find((u) => u.id !== draft.assignee)?.id ??
                          draft.reviewer)
                        : draft.reviewer,
                    })
                  }
                />
                <span aria-hidden>
                  <Check size={13} />
                </span>
              </label>
              {errors.message('required')}
              <details className="wk-extra" open={proofNeeded}>
                <summary hidden={proofNeeded}>
                  {proofNeeded ? 'Peninjau bukti' : 'Atur peninjau opsional'}
                </summary>
                <label className="field">
                  Peninjau
                  <select
                    {...errors.field('reviewer')}
                    required
                    value={draft.reviewer}
                    onChange={(e) => change({ reviewer: e.target.value })}
                  >
                    {!reviewOptions.some((u) => u.id === draft.reviewer) && (
                      <option value={draft.reviewer} disabled>
                        Pilih peninjau lain
                      </option>
                    )}
                    {reviewOptions.map((u) => (
                      <option key={u.id} value={u.id}>
                        {personLabel(u, db.users)}
                      </option>
                    ))}
                  </select>
                </label>
                {errors.message('reviewer')}
                {draft.reviewer === draft.assignee && (
                  <p className="wk-note">
                    {proofNeeded
                      ? 'Bukti wajib membutuhkan peninjau terpisah.'
                      : 'Bukti bersifat opsional.'}{' '}
                    Tambahkan pengelola kedua atau pilih pelaksana lain untuk tinjauan terpisah.
                  </p>
                )}
              </details>
              <label className="field">
                Syarat penerimaan (opsional)
                <textarea
                  {...errors.field('criteria')}
                  value={criteriaText}
                  rows={2}
                  placeholder="Satu syarat per baris, misalnya laporan memuat total biaya"
                  onChange={(e) => change({ criteria: e.target.value.split('\n') })}
                />
                <span className="muted small">
                  Maksimal 12 syarat. Setiap syarat diperiksa saat meninjau bukti.
                </span>
              </label>
              {errors.message('criteria')}
              {(proofNeeded || draft.reviewDue) && (
                <label className="field">
                  Tenggat tinjauan (opsional)
                  <input
                    type="date"
                    {...errors.field('reviewDue')}
                    min={draft.due}
                    max={selected.due}
                    value={draft.reviewDue ?? ''}
                    onChange={(e) => change({ reviewDue: e.target.value || undefined })}
                  />
                  <span className="small muted">Jika kosong, gunakan tenggat tugas.</span>
                </label>
              )}
              {errors.message('reviewDue')}
              {draft.reviewDue && draft.reviewDue < draft.due && (
                <button className="btn" type="button" onClick={() => change({ reviewDue: undefined })}>
                  Gunakan tenggat tugas
                </button>
              )}
            </div>
          </details>
        </section>
        <section data-part>
          <details className="wk-extra">
            <summary>
              Estimasi {formatHours(draft.hours)} jam, prioritas{existing ? '' : ' dan pengulangan'}
            </summary>
            <div className="wk-group">
              {' '}
              {draft.start < selected.start && <p className="error">Tugas dimulai sebelum proyek.</p>}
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
                  step="0.01"
                  required
                  inputMode="decimal"
                  value={draft.hours || ''}
                  onChange={(e) => change({ hours: Number(e.target.value) })}
                />
              </label>
              {errors.message('hours')}
              {related.some((t) => t.parentId === draft.id) && (
                <p className="small muted">
                  Masukkan waktu kerja induk saja. Estimasi subtugas sudah dihitung terpisah.
                </p>
              )}
              <Choices
                label="Prioritas"
                options={priorities}
                value={draft.priority}
                onChange={(priority) => change({ priority })}
              />
              {!existing && (
                <>
                  <label className="field">
                    Pengulangan
                    <select
                      {...errors.field('repeat')}
                      value={draft.repeat ?? ''}
                      onChange={(e) =>
                        change({ repeat: (e.target.value as Task['repeat']) || undefined, except: [] })
                      }
                    >
                      <option value="">Tidak berulang</option>
                      <option>Mingguan</option>
                      <option>Bulanan</option>
                    </select>
                  </label>
                  {draft.repeat && (
                    <>
                      <label className="field">
                        Berakhir pada
                        <input
                          type="date"
                          min={draft.due}
                          max={selected.due}
                          value={until}
                          onChange={(e) => change({ until: e.target.value })}
                        />
                      </label>
                      <details className="wk-extra">
                        <summary>{count} tugas terpisah · Atur pengecualian</summary>
                        <p className="small muted">
                          Hingga 52 pengulangan. Hapus centang pada tanggal yang dilewati.
                        </p>
                        {preview.map((t, i) => (
                          <label className="row" key={i}>
                            <input
                              type="checkbox"
                              disabled={!i}
                              checked={!except.includes(t.start)}
                              onChange={(e) =>
                                change({
                                  except: e.target.checked
                                    ? except.filter((x) => x !== t.start)
                                    : [...except, t.start],
                                })
                              }
                            />
                            {dateLabel(t.start)} - {dateLabel(t.due)}
                          </label>
                        ))}
                      </details>
                    </>
                  )}
                  {errors.message('repeat')}
                </>
              )}
            </div>
          </details>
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
            {(!!selected.milestones.length || draft.milestone) && (
              <label className="field">
                Tahap proyek
                <select
                  {...errors.field('milestone')}
                  value={draft.milestone}
                  onChange={(e) => change({ milestone: e.target.value })}
                >
                  {draft.milestone && !selected.milestones.includes(draft.milestone) && (
                    <option value={draft.milestone} disabled>
                      Tahap dihapus
                    </option>
                  )}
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
          <details className="wk-extra" open={related.length > 0 && related.length <= 3}>
            <summary>Induk dan prasyarat ({draft.deps.length})</summary>
            <div className="wk-group">
              {' '}
              {!related.some((t) => t.parentId === draft.id) && (
                <label className="field">
                  Tugas induk (opsional)
                  <select
                    {...errors.field('parentId')}
                    value={draft.parentId ?? ''}
                    onChange={(e) => change({ parentId: e.target.value || undefined })}
                  >
                    <option value="">Tugas mandiri</option>
                    {draft.parentId && !related.some((t) => t.id === draft.parentId) && (
                      <option value={draft.parentId} disabled>
                        Induk tidak tersedia
                      </option>
                    )}
                    {related
                      .filter((t) => !t.parentId && (!isLocked(t) || t.id === draft.parentId))
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title} · {dateLabel(t.start)} - {dateLabel(t.due)} ·{' '}
                          {db.users.find((u) => u.id === t.assignee)?.name}
                        </option>
                      ))}
                  </select>
                  {draft.parentId && (
                    <span className="small muted">
                      Pisahkan jam subtugas dari jam induk. Induk hanya dapat ditutup setelah seluruh
                      subtugas selesai.
                    </span>
                  )}
                </label>
              )}
              {errors.message('parentId')}
              <fieldset className="wk-fieldset" {...errors.field('deps')}>
                <legend>Ketergantungan ({draft.deps.length})</legend>
                {draft.deps
                  .filter((id) => !related.some((t) => t.id === id))
                  .map((id) => (
                    <button
                      className="btn"
                      type="button"
                      key={id}
                      onClick={() => change({ deps: draft.deps.filter((d) => d !== id) })}
                    >
                      Hapus pendahulu tidak tersedia · {id.slice(-6)}
                    </button>
                  ))}
                {related.length > 0 ? (
                  <>
                    <label className="field">
                      Cari prasyarat
                      <input
                        type="search"
                        placeholder="Nama tugas atau pelaksana"
                        value={query}
                        onChange={(e) => search(e.target.value)}
                      />
                    </label>
                    {matches.length === 0 && (
                      <p className="small muted">Tidak ada prasyarat yang sesuai.</p>
                    )}
                    <div className="wk-checklist">
                      {matches.map((t) => (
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
                          <strong>
                            {t.title}
                            <small className="wk-meta">
                              {dateLabel(t.start)} - {dateLabel(t.due)} ·{' '}
                              {db.users.find((u) => u.id === t.assignee)?.name}
                            </small>
                          </strong>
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
            </div>
          </details>
        </section>
      </form>
    </Sheet>
  )
}

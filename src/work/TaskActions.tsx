import { Ban, CodeXml, FileCheck, FileText, Image, PenTool, Rocket } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useApp } from '../app'
import { useDraft } from './Draft'
import { AttachmentInput } from './Attachment'
import type { Evidence, Status, Task } from '../model'
import { Sheet } from '../ui'
import { Choices, ErrorMessage, FormActions, StatusBadge, useFormErrors } from './Controls'
import {
  canWork,
  canSubmit,
  isLocked,
  move,
  stages,
  submitEvidence,
  transitionError,
  validateLink,
  validateTask,
} from './workflow'

const formats = [
  { value: 'Dokumen', icon: FileText },
  { value: 'Repositori', icon: CodeXml },
  { value: 'Desain', icon: PenTool },
  { value: 'Tangkapan layar', icon: Image },
  { value: 'Hasil uji', icon: FileCheck },
  { value: 'Publikasi', icon: Rocket },
]
export type Action = 'move' | 'block' | 'submit' | 'delete' | 'dependencies'

function EvidenceForm({ task, cancel, close, sent }: ActionProps) {
  const app = useApp()
  const autosave = useDraft('evidence.' + task.id, () => ({
    type: formats[0].value,
    url: '',
    description: '',
    attachment: undefined as Evidence['attachment'],
  }))
  const {
    draft: { type, url, description, attachment },
    patch,
  } = autosave
  const [busy, setBusy] = useState(false)
  const errors = useFormErrors()
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (busy) return errors.report({ field: 'url', message: 'Tunggu hingga lampiran selesai dibaca.' })
    const issue = (url.trim() || !attachment) && validateLink(url.trim())
    if (issue) return errors.report({ field: 'url', message: issue })
    if (!description.trim())
      return errors.report({ field: 'description', message: 'Jelaskan hasil pekerjaan Anda.' })
    if (
      submitEvidence(app, task, { type, url: url.trim(), description: description.trim(), attachment })
    ) {
      autosave.clear()
      close()
      sent?.()
    }
  }
  const revision = app.db.evidence.find((e) => e.taskId === task.id && e.status === 'Perlu revisi')
  return (
    <Sheet
      title="Kirim bukti"
      onClose={close}
      footer={<FormActions form="evidence-form" label="Kirim bukti" onCancel={cancel} />}
    >
      <form id="evidence-form" className="wk-form" onSubmit={submit} noValidate>
        {autosave.banner}
        <h3>{task.title}</h3>
        <p className="small muted">
          Peninjau {app.db.users.find((u) => u.id === task.reviewer)?.name}. Gunakan tautan, lampiran,
          atau keduanya.
        </p>
        {revision && (
          <p className="wk-note">
            <strong>Catatan revisi</strong>
            {revision.note}
          </p>
        )}
        <Choices
          label="Jenis bukti"
          options={formats}
          value={type}
          onChange={(type) => patch({ type })}
        />
        <label className="field">
          Tautan bukti
          <input
            type="url"
            {...errors.field('url')}
            placeholder="https://contoh.id/hasil-kerja"
            required={!attachment}
            value={url}
            maxLength={2048}
            onChange={(e) => {
              patch({ url: e.target.value })
              errors.clear()
            }}
          />
          <span className="muted small">Pastikan peninjau bisa mengakses tautan ini.</span>
        </label>
        {errors.message('url')}
        <AttachmentInput
          value={attachment}
          busy={setBusy}
          change={(attachment) => {
            patch({ attachment })
            errors.clear()
          }}
        />
        <label className="field">
          Deskripsi
          <textarea
            {...errors.field('description')}
            rows={4}
            required
            placeholder="Bagian mana yang perlu ditinjau?"
            value={description}
            maxLength={1600}
            onChange={(e) => {
              patch({ description: e.target.value })
              errors.clear()
            }}
          />
        </label>
        {errors.message('description')}
      </form>
    </Sheet>
  )
}

function Dependencies({ task, close, cancel }: ActionProps) {
  const app = useApp()
  const autosave = useDraft('deps.' + task.id, () => ({ deps: task.deps }), { deps: task.deps })
  const deps = autosave.draft.deps
  const [error, setError] = useState('')
  const tasks = app.db.tasks.filter((t) => t.projectId === task.projectId && t.id !== task.id)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const project = app.projects.find((p) => p.id === task.projectId)
    if (autosave.conflicted) return setError('Selesaikan perbedaan draf dahulu.')
    if (!app.canManage || !project || !canWork(app, task) || isLocked(task)) return
    const issue = validateTask({ ...task, deps }, project, app.db.users, app.db.tasks)
    if (issue) return setError(issue.message)
    const added = tasks.filter((t) => deps.includes(t.id) && !task.deps.includes(t.id))
    const removed = tasks.filter((t) => !deps.includes(t.id) && task.deps.includes(t.id))
    const summary = [
      added.length && 'menambahkan ' + added.map((t) => t.title).join(', '),
      removed.length && 'menghapus ' + removed.map((t) => t.title).join(', '),
    ]
      .filter(Boolean)
      .join(' dan ')
    if (!summary) {
      autosave.clear()
      return cancel()
    }
    if (
      app.save(
        (db) => {
          const current = db.tasks.find((t) => t.id === task.id)!
          current.deps = deps
          current.updated = Date.now()
        },
        {
          kind: 'Tugas',
          taskId: task.id,
          projectId: task.projectId,
          text: summary + ' pada ketergantungan ' + task.title,
        },
        'Ketergantungan disimpan.',
      )
    ) {
      autosave.clear()
      cancel()
    }
  }
  return (
    <Sheet
      title="Atur ketergantungan"
      onClose={close}
      footer={<FormActions form="dep-form" label="Simpan" onCancel={cancel} />}
    >
      <form className="wk-form" id="dep-form" onSubmit={submit}>
        {autosave.banner}
        <p>
          Pilih tugas yang harus selesai sebelum <strong>{task.title}</strong> bisa dimulai.
        </p>
        <div className="wk-checklist">
          {tasks.map((t) => (
            <label key={t.id}>
              <input
                type="checkbox"
                checked={deps.includes(t.id)}
                onChange={(e) => {
                  autosave.patch({
                    deps: e.target.checked ? [...deps, t.id] : deps.filter((id) => id !== t.id),
                  })
                  setError('')
                }}
              />
              <strong>{t.title}</strong>
              <span className="muted small">{t.status}</span>
            </label>
          ))}
        </div>
        <ErrorMessage>{error}</ErrorMessage>
      </form>
    </Sheet>
  )
}

interface ActionProps {
  task: Task
  sent?: () => void
  close: () => void
  cancel: () => void
}

export function TaskAction({
  task: initial,
  action,
  close,
  cancel,
  sent,
}: ActionProps & { action: Action }) {
  const app = useApp()
  const task = app.db.tasks.find((t) => t.id === initial.id) ?? initial
  const base = {
    status: (action === 'block' ? 'Terhambat' : task.status) as Status,
    reason: action === 'delete' ? '' : task.blocker || '',
  }
  const autosave = useDraft(action + '.' + task.id, () => base, base)
  const { status, reason } = autosave.draft
  const [error, setError] = useState('')
  const [submit, setSubmit] = useState(action === 'submit')
  if (
    !app.db.tasks.some((t) => t.id === initial.id) ||
    !canWork(app, task) ||
    isLocked(task) ||
    (submit && !canSubmit(app, task))
  )
    return (
      <Sheet title="Tugas telah berubah" onClose={close}>
        <p>Periksa kembali status dan penanggung jawab tugas.</p>
        <button className="btn" onClick={close}>
          Tutup
        </button>
      </Sheet>
    )
  if (submit)
    return (
      <EvidenceForm
        task={task}
        close={close}
        cancel={cancel}
        sent={() => {
          autosave.clear()
          sent?.()
        }}
      />
    )
  if (action === 'dependencies') return <Dependencies task={task} cancel={cancel} close={close} />
  if (action === 'delete') {
    const remove = () => {
      if (!reason.trim()) return setError('Tulis alasan pembatalan tugas.')
      if (
        !app.canManage ||
        !canWork(app, task) ||
        app.db.tasks.some((t) => t.deps.includes(task.id)) ||
        app.db.evidence.some((e) => e.taskId === task.id) ||
        isLocked(task)
      )
        return app.toast('Tugas masih terhubung dengan data lain.', true)
      if (
        app.save(
          (space) => {
            space.cancelled ??= []
            space.cancelled.unshift({ task, by: app.me.id, at: Date.now(), reason: reason.trim() })
            space.tasks = space.tasks.filter((t) => t.id !== task.id)
          },
          {
            kind: 'Tugas',
            projectId: task.projectId,
            taskId: task.id,
            text: 'membatalkan tugas ' + task.title + ' karena ' + reason.trim(),
          },
          'Tugas dibatalkan. Pulihkan dari papan tugas.',
        )
      ) {
        autosave.clear()
        close()
      }
    }
    return (
      <Sheet
        title="Batalkan tugas?"
        onClose={close}
        footer={
          <>
            <button className="btn" onClick={cancel}>
              Pertahankan
            </button>
            <button className="btn danger" onClick={remove}>
              Batalkan tugas
            </button>
          </>
        }
      >
        <p>
          <strong>{task.title}</strong> dan catatannya dapat dipulihkan dari papan proyek. Riwayat
          aktivitas tetap tersedia.
        </p>
        {autosave.banner}
        <label className="field">
          Alasan pembatalan
          <textarea
            rows={3}
            required
            maxLength={400}
            value={reason}
            onChange={(e) => {
              autosave.patch({ reason: e.target.value })
              setError('')
            }}
          />
        </label>
        <ErrorMessage>{error}</ErrorMessage>
      </Sheet>
    )
  }
  const confirm = () => {
    if (autosave.conflicted) return setError('Selesaikan perbedaan draf dahulu.')
    const issue = transitionError(app.db.tasks, task, status)
    if (issue) return setError(issue)
    if (status === 'Ditinjau') return setSubmit(true)
    if (status === 'Terhambat' && !reason.trim()) return setError('Jelaskan hambatan yang Anda temui.')
    if (move(app, task, status, status === 'Terhambat' ? reason.trim() : undefined)) {
      autosave.clear()
      close()
    }
  }
  const disabled = status === task.status && (status !== 'Terhambat' || reason.trim() === task.blocker)
  const title =
    action === 'move' ? 'Pindahkan tugas' : task.blocker ? 'Ubah hambatan' : 'Laporkan hambatan'
  return (
    <Sheet
      title={title}
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={cancel}>
            Batal
          </button>
          <button className="btn primary" disabled={disabled} onClick={confirm}>
            {status === 'Ditinjau'
              ? 'Lanjut ke bukti'
              : status === 'Terhambat'
                ? 'Simpan hambatan'
                : 'Pindahkan tugas'}
          </button>
        </>
      }
    >
      {autosave.banner}
      <h3>{task.title}</h3>
      {action === 'move' && (
        <fieldset className="wk-fieldset">
          <legend>Pilih status</legend>
          <div className="wk-checklist">
            {stages
              .filter(
                (stage) =>
                  stage === task.status ||
                  (!transitionError(app.db.tasks, task, stage) &&
                    (stage !== 'Ditinjau' || canSubmit(app, task))),
              )
              .map((stage) => (
                <label key={stage}>
                  <input
                    type="radio"
                    name="status"
                    checked={status === stage}
                    onChange={() => {
                      autosave.patch({ status: stage })
                      setError('')
                    }}
                  />
                  <StatusBadge status={stage} />
                  {stage === task.status && <span className="small muted">Saat ini</span>}
                </label>
              ))}
          </div>
        </fieldset>
      )}
      {status === 'Terhambat' && (
        <label className="field">
          <span className="row">
            <Ban size={18} />
            Apa hambatannya?
          </span>
          <textarea
            rows={4}
            required
            maxLength={800}
            value={reason}
            placeholder="Contoh: Belum mendapat akses ke server"
            onChange={(e) => {
              autosave.patch({ reason: e.target.value })
              setError('')
            }}
          />
        </label>
      )}
      {status === 'Terverifikasi' && task.required && !error && (
        <p className="muted small">
          Tugas ini memerlukan bukti. Pilih Ditinjau untuk mengirim bukti terlebih dahulu.
        </p>
      )}
      <ErrorMessage>{error}</ErrorMessage>
    </Sheet>
  )
}

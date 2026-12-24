import {
  Ban,
  Circle,
  CircleCheck,
  CodeXml,
  FileCheck,
  FileText,
  Image,
  PenTool,
  Rocket,
} from 'lucide-react'
import './decision.css'
import { useState, useRef, type FormEvent } from 'react'
import { afterSave } from '../shared'
import { useApp } from '../app'
import { useDraft } from './Draft'
import { AttachmentInput } from './Attachment'
import { canManageProject, dateLabel, uid, type Evidence, type Status, type Task } from '../model'
import { Sheet } from '../ui'
import { Choices, ErrorMessage, FormActions, PlanCheck, StatusBadge, useFormErrors } from './Controls'
import { scheduleWarnings } from './schedule'
import { canCancel, cancelTasks, cancellableSeries } from './cancellations'
import {
  canWork,
  canSubmit,
  isLocked,
  move,
  latestSubmission,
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
export type Action = 'move' | 'block' | 'submit' | 'delete' | 'dependencies' | 'complete'

function EvidenceForm({ task, cancel, close, sent }: ActionProps) {
  const app = useApp()
  const urlField = useRef<HTMLInputElement>(null)
  const autosave = useDraft('evidence.' + task.id, () => ({
    type: formats[0].value,
    url: '',
    description: '',
    attachment: undefined as Evidence['attachment'],
    attachments: undefined as Evidence['attachments'],
    criteria: [] as string[],
  }))
  const {
    draft: { type, url, description, attachment, attachments, criteria = [] },
    patch,
  } = autosave
  const [busy, setBusy] = useState(false)
  const errors = useFormErrors()
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (busy) return errors.report({ field: 'url', message: 'Tunggu hingga lampiran selesai dibaca.' })
    const issue = (url.trim() || !attachment) && validateLink(url.trim())
    if (issue) return errors.report({ field: 'url', message: issue })
    if (task.criteria?.some((c) => !criteria.includes(c)))
      return errors.report({
        field: 'criteria',
        message: 'Pastikan semua syarat terpenuhi sebelum mengirim bukti.',
      })
    if (!description.trim())
      return errors.report({ field: 'description', message: 'Jelaskan hasil pekerjaan Anda.' })
    const evidenceId = uid()
    if (
      submitEvidence(
        app,
        task,
        { type, url: url.trim(), description: description.trim(), attachment, attachments, criteria },
        evidenceId,
      )
    ) {
      afterSave(() => {
        autosave.clear()
        close()
        sent?.(evidenceId)
      })
    }
  }
  const latest = latestSubmission(app.db.evidence, task.id)
  const revision = latest?.status === 'Perlu revisi' ? latest : undefined
  const checks = [
    { label: 'Bukti', ok: !busy && (url.trim() ? !validateLink(url.trim()) : !!attachment) },
    { label: 'Deskripsi', ok: !!description.trim() },
    ...(task.criteria?.length
      ? [{ label: 'Syarat', ok: task.criteria.every((c) => criteria.includes(c)) }]
      : []),
  ]
  const complete = checks.filter((c) => c.ok).length
  return (
    <Sheet
      title="Kirim bukti"
      onClose={autosave.guard(close)}
      footer={
        <FormActions
          form="evidence-form"
          label="Kirim bukti"
          dirty={autosave.dirty && !autosave.failed}
          onCancel={autosave.guard(cancel)}
        />
      }
    >
      <form id="evidence-form" className="wk-form" onSubmit={submit} noValidate>
        {autosave.banner}
        <h3>{task.title}</h3>
        <p className="small muted">
          Peninjau {app.db.users.find((u) => u.id === task.reviewer)?.name}. Kirim tautan atau lampiran.
          Tugas dikunci saat ditinjau. Progres proyek menunggu persetujuan.
        </p>
        <div className="proof-check small" role="status" aria-atomic="true">
          <strong>
            {busy
              ? 'Membaca lampiran'
              : complete === checks.length
                ? 'Siap dikirim'
                : complete + ' dari ' + checks.length + ' lengkap'}
          </strong>
          {checks.map(({ label, ok }) => (
            <span key={label} className={ok ? 'check-ready' : 'muted'}>
              {ok ? <CircleCheck size={15} aria-hidden /> : <Circle size={15} aria-hidden />}
              <span className="sr-only">{ok ? 'Lengkap' : 'Belum lengkap'} </span>
              {label}
            </span>
          ))}
        </div>
        {revision?.url && revision.url === url.trim() && (
          <p className="wk-note">
            Tautan sama dengan versi sebelumnya. Pastikan revisi sudah tersimpan dan peninjau dapat
            membuka versi terbaru.
          </p>
        )}
        {revision && (
          <p className="wk-note">
            <strong>Catatan revisi</strong>
            {revision.note}
          </p>
        )}
        {!!task.criteria?.length && (
          <fieldset className="wk-fieldset" {...errors.field('criteria')}>
            <legend>
              Syarat terpenuhi ({task.criteria.filter((c) => criteria.includes(c)).length}/
              {task.criteria.length})
            </legend>
            {task.criteria.map((c) => (
              <label className="row small" key={c}>
                <input
                  type="checkbox"
                  checked={criteria.includes(c)}
                  onChange={(e) => {
                    patch({
                      criteria: e.target.checked ? [...criteria, c] : criteria.filter((v) => v !== c),
                    })
                    errors.clear()
                  }}
                />
                {c}
              </label>
            ))}
          </fieldset>
        )}
        {errors.message('criteria')}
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
            ref={urlField}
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
          onLink={() => urlField.current?.focus()}
          value={attachment}
          additional={attachments}
          busy={setBusy}
          change={(attachment, extras) => {
            patch({ attachment, attachments: extras?.length ? extras : undefined })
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
  const [approval, approve] = useState('')
  const warnings = deps.some((id) => !task.deps.includes(id))
    ? scheduleWarnings(app.db.tasks, [{ ...task, deps }])
    : []
  const signature = JSON.stringify([deps, warnings])
  const [query, search] = useState('')
  const tasks = app.db.tasks.filter((t) => t.projectId === task.projectId && t.id !== task.id)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const project = app.projects.find((p) => p.id === task.projectId)
    if (autosave.conflicted) return setError('Selesaikan perbedaan draf dahulu.')
    if (
      !app.canManage ||
      !project ||
      !canManageProject(app.me, project) ||
      !canWork(app, task) ||
      isLocked(task)
    )
      return
    const issue = validateTask({ ...task, deps }, project, app.db.users, app.db.tasks)
    if (issue) return setError(issue.message)
    if (warnings.length && approval !== signature)
      return setError('Periksa dan konfirmasikan benturan jadwal sebelum menyimpan.')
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
      afterSave(() => {
        autosave.clear()
        cancel()
      })
    }
  }
  return (
    <Sheet
      title="Atur ketergantungan"
      onClose={autosave.guard(close)}
      footer={
        <FormActions
          form="dep-form"
          label="Simpan"
          dirty={autosave.dirty && !autosave.failed}
          onCancel={autosave.guard(cancel)}
        />
      }
    >
      <form className="wk-form" id="dep-form" onSubmit={submit}>
        {autosave.banner}
        <p>
          Pilih tugas yang harus selesai sebelum <strong>{task.title}</strong> bisa dimulai.
        </p>
        {deps
          .filter((id) => !tasks.some((t) => t.id === id))
          .map((id) => (
            <button
              type="button"
              className="btn"
              key={id}
              onClick={() => autosave.patch({ deps: deps.filter((d) => d !== id) })}
            >
              Hapus pendahulu tidak tersedia · {id.slice(-6)}
            </button>
          ))}
        <div className="wk-checklist">
          <label className="field">
            Cari prasyarat
            <input
              type="search"
              value={query}
              onChange={(e) => search(e.target.value)}
              placeholder="Tugas atau pelaksana"
            />
          </label>
          <p>{deps.length} prasyarat dipilih</p>
          {tasks
            .filter(
              (t) =>
                deps.includes(t.id) ||
                [t.title, app.db.users.find((u) => u.id === t.assignee)?.name]
                  .join(' ')
                  .toLowerCase()
                  .includes(query.trim().toLowerCase()),
            )
            .sort((a, b) => Number(deps.includes(b.id)) - Number(deps.includes(a.id)))
            .map((t) => (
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
                <strong>
                  {t.title}
                  <small className="wk-meta">
                    {dateLabel(t.start)} - {dateLabel(t.due)} ·{' '}
                    {app.db.users.find((u) => u.id === t.assignee)?.name}
                  </small>
                </strong>
                <span className="muted small">{t.status}</span>
              </label>
            ))}
        </div>
        <PlanCheck
          warnings={warnings}
          accepted={approval === signature}
          onAccept={(yes) => {
            approve(yes ? signature : '')
            setError('')
          }}
        />
        <ErrorMessage>{error}</ErrorMessage>
      </form>
    </Sheet>
  )
}

interface ActionProps {
  task: Task
  sent?: (id: string) => void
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
  const [seriesPreview, setSeriesPreview] = useState('')
  const [submit, setSubmit] = useState(action === 'submit')
  const [confirmClose, setConfirmClose] = useState(action === 'complete')
  if (
    !app.db.tasks.some((t) => t.id === initial.id) ||
    !canWork(app, task) ||
    isLocked(task) ||
    (submit && !canSubmit(app, task))
  )
    return (
      <Sheet title="Tugas telah berubah" onClose={autosave.guard(close)}>
        <p>Periksa kembali status dan penanggung jawab tugas.</p>
        <button className="btn" onClick={close}>
          Tutup
        </button>
      </Sheet>
    )
  if (confirmClose) {
    const issue = transitionError(app.db.tasks, task, 'Terverifikasi')
    return (
      <Sheet
        title="Selesaikan tugas tanpa bukti?"
        onClose={cancel}
        footer={
          <>
            <button className="btn" onClick={cancel}>
              Batal
            </button>
            <button
              className="btn primary"
              disabled={!!issue}
              onClick={() => {
                if (move(app, task, 'Terverifikasi'))
                  afterSave(() => {
                    autosave.clear()
                    close()
                  })
              }}
            >
              Konfirmasi selesai
            </button>
          </>
        }
      >
        <p>
          <strong>{task.title}</strong> akan terkunci dengan progres 100%. Pekerjaan berikutnya dapat
          dimulai. Penutupan tanpa bukti tidak dapat dibatalkan.
        </p>
        <ErrorMessage>{issue}</ErrorMessage>
      </Sheet>
    )
  }
  if (submit)
    return (
      <EvidenceForm
        task={task}
        close={close}
        cancel={cancel}
        sent={(id) => {
          autosave.clear()
          sent?.(id)
        }}
      />
    )
  if (action === 'dependencies') return <Dependencies task={task} cancel={cancel} close={close} />
  if (action === 'delete') {
    const upcoming = cancellableSeries(app.db, task)
    const signature = JSON.stringify([task, ...upcoming].map((t) => [t.id, t.updated]))
    const all = seriesPreview === signature && !!upcoming.length
    const selected = all ? [task, ...upcoming] : [task]
    const remove = () => {
      if (!reason.trim()) return setError('Tulis alasan pembatalan tugas.')
      if (
        !app.canManage ||
        !canManageProject(
          app.me,
          app.projects.find((p) => p.id === task.projectId),
        ) ||
        !canWork(app, task) ||
        !canCancel(app.db, task)
      )
        return app.toast('Tugas masih terhubung dengan data lain.', true)
      if (
        app.save(
          (space) => {
            cancelTasks(space, selected, app.me.id, reason, all ? uid() : undefined)
          },
          {
            kind: 'Tugas',
            projectId: task.projectId,
            taskId: task.id,
            text:
              (all ? 'membatalkan ' + selected.length + ' kejadian ' : 'membatalkan tugas ') +
              task.title +
              ' karena ' +
              reason.trim(),
          },
          'Tugas dibatalkan. Pulihkan dari papan tugas.',
        )
      ) {
        afterSave(() => {
          autosave.clear()
          close()
        })
      }
    }
    return (
      <Sheet
        title="Batalkan tugas?"
        onClose={autosave.guard(close)}
        footer={
          <>
            <button
              className="btn"
              onClick={() => {
                autosave.clear()
                cancel()
              }}
            >
              Pertahankan
            </button>
            <button className="btn danger" onClick={remove}>
              {all ? 'Batalkan ' + selected.length + ' kejadian' : 'Batalkan tugas'}
            </button>
          </>
        }
      >
        <p>
          <strong>{task.title}</strong> dan catatannya dapat dipulihkan dari papan proyek. Riwayat
          aktivitas tetap tersedia.
        </p>
        {upcoming.length > 0 && (
          <div className="wk-group">
            <label className="row">
              <input
                type="checkbox"
                checked={all}
                onChange={(e) => setSeriesPreview(e.target.checked ? signature : '')}
              />
              Sertakan {upcoming.length} kejadian berikutnya
            </label>
            <small className="muted">
              Hanya kejadian berikutnya yang belum dimulai, tanpa bukti atau ketergantungan.
            </small>
            {all && (
              <div className="wk-note">
                <strong>Yang akan dibatalkan</strong>
                {selected.map((t) => (
                  <span key={t.id}>
                    {dateLabel(t.start)} · {t.title}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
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
    if (status === 'Terverifikasi') return setConfirmClose(true)
    if (status === 'Ditinjau') return setSubmit(true)
    if (status === 'Terhambat' && !reason.trim()) return setError('Jelaskan hambatan yang Anda temui.')
    if (move(app, task, status, status === 'Terhambat' ? reason.trim() : undefined)) {
      afterSave(() => {
        autosave.clear()
        close()
      })
    }
  }
  const disabled = status === task.status && (status !== 'Terhambat' || reason.trim() === task.blocker)
  const title = action === 'move' ? 'Ubah status' : task.blocker ? 'Ubah hambatan' : 'Laporkan hambatan'
  return (
    <Sheet
      title={title}
      onClose={autosave.guard(close)}
      footer={
        <>
          <button className="btn" onClick={autosave.guard(cancel)}>
            {autosave.dirty ? 'Simpan draf' : 'Batal'}
          </button>
          <button className="btn primary" disabled={disabled} onClick={confirm}>
            {status === 'Ditinjau'
              ? 'Lanjut ke bukti'
              : status === 'Terhambat'
                ? 'Simpan hambatan'
                : 'Ubah status'}
          </button>
        </>
      }
    >
      {autosave.banner}
      <h3>{task.title}</h3>
      {action === 'move' && (
        <fieldset className="wk-fieldset">
          <legend>Pilih status</legend>
          <p className="small muted">
            Hanya pilihan yang diizinkan saat ini yang ditampilkan. Jika prasyarat belum selesai, Anda
            masih dapat melaporkan hambatan.
          </p>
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
      {action === 'move' && (task.required || task.revisionPending) && !error && (
        <p className="muted small">
          {canSubmit(app, task)
            ? 'Pilih Ditinjau untuk mengirim bukti.'
            : 'Tugas ini memerlukan bukti dari penanggung jawab sebelum ditutup.'}
        </p>
      )}
      <ErrorMessage>{error}</ErrorMessage>
    </Sheet>
  )
}

import { Check, ChevronRight, Clock3, ExternalLink, FileText, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { afterSave } from '../shared'
import { useApp } from '../app'
import { useAdaptive } from '../display/adaptive'
import {
  ago,
  canManageProject,
  dateLabel,
  effectiveReviewer,
  today,
  type Evidence,
  type Project,
  type Task,
} from '../model'
import { correctApproval, correctionIssue, correctionPrefix } from './correction'
import { Avatar, Empty, PageHeader, ProjectPicker } from '../ui'
import { StatusBadge, Tabs, useFormErrors } from './Controls'
import { AttachmentPreview } from './Attachment'
import { useDraft } from './Draft'
import {
  canSubmit,
  canReview,
  isWritable,
  review,
  evidenceQueue,
  canWork,
  validReviewer,
} from './workflow'
import { postComment } from './comments'
import { TaskAction } from './TaskActions'
import { decisionDay, matchesReviewDate } from './find'
import { DecisionPreview } from './DecisionPreview'
import { submissionChanges } from './changes'

const filters: Evidence['status'][] = ['Menunggu', 'Perlu revisi', 'Diterima']
const time = (at: number) =>
  new Date(at).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

function VersionNotes({ task, item, version }: { task: Task; item: Evidence; version: number }) {
  const app = useApp()
  const draft = useDraft('version-note.' + item.id, () => ({ note: '' }))
  const note = draft.draft.note
  const notes = task.comments.filter((c) => c.evidenceId === item.id)
  const people = [...app.db.users, ...(app.db.formerUsers ?? [])]
  const writable = canWork(app, task)
  if (!notes.length && !writable) return null
  return (
    <details className="wk-extra">
      <summary>
        Catatan versi {version} ({notes.length})
      </summary>
      <div className="wk-group">
        {notes.map((c, i) => (
          <div key={c.id ?? i}>
            <span className="muted small">
              {people.find((p) => p.id === c.userId)?.name ?? 'Mantan anggota'} · {time(c.at)}
            </span>
            <p className="wk-text">{c.text}</p>
          </div>
        ))}
        {writable && (
          <form
            className="wk-group"
            onSubmit={(e) => {
              e.preventDefault()
              if (
                postComment(
                  app,
                  task.id,
                  note,
                  [item.userId, item.reviewer ?? effectiveReviewer(task, item.id)],
                  undefined,
                  undefined,
                  item.id,
                )
              )
                afterSave(draft.clear)
            }}
          >
            {draft.banner}
            <label className="field">
              Catatan untuk versi {version}
              <textarea
                required
                maxLength={1000}
                rows={2}
                placeholder="Tulis bagian yang perlu diperhatikan"
                value={note}
                onChange={(e) => draft.patch({ note: e.target.value })}
              />
            </label>
            <button className="btn" type="submit" disabled={!note.trim()}>
              Kirim catatan
            </button>
          </form>
        )}
      </div>
    </details>
  )
}

function FileLink({ item }: { item: Evidence }) {
  const file = item.attachment
  const { mode } = useApp()
  const { face, size, solid, compact, reduced, glassTone, blur, light, contrast, opacity } =
    useAdaptive()
  let url: URL | undefined
  try {
    const address = new URL(item.url)
    if (
      address.protocol === 'https:' ||
      (address.origin === location.origin && address.pathname.includes('/bukti/'))
    )
      url = address
  } catch {}
  if (
    url &&
    /^[-\w]+$/.test(item.taskId) &&
    url.href === new URL('bukti/' + item.taskId + '.html', document.baseURI).href
  ) {
    url.hash = new URLSearchParams({
      mode,
      face,
      size,
      glass: solid ? 'solid' : 'clear',
      glassTone,
      blur: String(blur),
      light: String(light),
      contrast: String(contrast),
      opacity: String(opacity),
      spacing: compact ? 'compact' : 'normal',
      motion: reduced ? 'reduced' : 'normal',
    }).toString()
  }
  return (
    <>
      {url && (
        <a className="wk-file" href={url.href} target="_blank" rel="noopener noreferrer">
          <FileText size={24} />
          <span>
            <strong>Buka {item.type.toLocaleLowerCase('id-ID')}</strong>
            <small>{url.origin === location.origin ? 'Dokumen TeamOur' : url.hostname}</small>
          </span>
          <ExternalLink size={18} />
        </a>
      )}
      {file && <AttachmentPreview file={file} />}
      {item.attachments?.map((extra, i) => (
        <AttachmentPreview file={extra} key={i} />
      ))}
      {!url && !file && (
        <p className="wk-error">Bukti tidak dapat dibuka. Minta pengirim memeriksa tautan.</p>
      )}
    </>
  )
}

function Transfer({ task, item, project }: { task: Task; item: Evidence; project: Project }) {
  const { db, save, me, toast } = useApp()
  const [to, select] = useState('')
  const [reason, note] = useState('')
  const late = project.due < today()
  const [temporary, setTemporary] = useState(!late)
  const [until, setUntil] = useState(today(2) < project.due ? today(2) : project.due)
  const minReview = task.due > today() ? task.due : today()
  const [due, setDue] = useState(
    task.reviewDue && task.reviewDue >= minReview ? task.reviewDue : minReview,
  )
  const [prior] = useState(task.reviewer)
  const active = effectiveReviewer(task, item.id)
  const eligible = db.users.filter(
    (u) =>
      validReviewer(u, project) &&
      u.id !== task.assignee &&
      u.id !== item.userId &&
      u.id !== task.reviewer &&
      u.id !== me.id,
  )
  const candidate = eligible.find((u) => u.id === to)
  if (!eligible.length && !task.delegation)
    return <p className="muted small">Untuk mengalihkan tinjauan, tambahkan pengelola lain ke proyek.</p>
  const apply = (recall: boolean) => {
    if (!reason.trim() || task.reviewer !== prior || (!recall && !candidate)) return
    if (
      !recall &&
      !late &&
      (!due ||
        due < minReview ||
        due > project.due ||
        (temporary && (!until || until < today() || until > project.due)))
    )
      return toast(
        'Tenggat tinjauan tidak boleh mendahului tenggat tugas. Periksa juga akhir masa pengalihan.',
        true,
      )
    const assignee = recall ? db.users.find((u) => u.id === task.reviewer) : candidate
    if (!assignee) return
    if (
      save(
        (d) => {
          const target = d.tasks.find((t) => t.id === task.id)!
          if (
            target.status !== 'Ditinjau' ||
            target.reviewer !== prior ||
            effectiveReviewer(target, item.id) !== active ||
            !d.evidence.some((e) => e.id === item.id && e.status === 'Menunggu')
          )
            throw new Error('Tinjauan sudah berubah. Buka kembali kiriman ini.')
          if (recall) delete target.delegation
          else {
            if (!late) target.reviewDue = due
            if (temporary && !late)
              target.delegation = {
                evidenceId: item.id,
                by: me.id,
                to: assignee.id,
                until,
                reason: reason.trim(),
              }
            else {
              target.reviewer = assignee.id
              delete target.delegation
            }
          }
          target.updated = Date.now()
        },
        {
          kind: 'Bukti',
          evidenceId: item.id,
          taskId: task.id,
          projectId: project.id,
          mentions: [...new Set([prior, active, assignee.id])],
          text:
            (recall ? 'mengembalikan tinjauan ' : 'mengalihkan tinjauan ') +
            task.title +
            ' dari ' +
            (db.users.find((u) => u.id === active)?.name ?? 'peninjau lama') +
            ' ke ' +
            assignee.name +
            (!recall && temporary && !late ? ' hingga ' + dateLabel(until) : '') +
            (!recall
              ? ' · Tenggat tinjauan ' + dateLabel(late ? (task.reviewDue ?? task.due) : due)
              : '') +
            ' dengan alasan ' +
            reason.trim(),
        },
        'Peninjau diperbarui.',
      )
    )
      afterSave(() => {
        note('')
        select('')
      })
  }
  return (
    <details className="wk-extra">
      <summary>Alihkan tinjauan</summary>
      {late ? (
        <p className="wk-note">
          Proyek melewati tenggat. Ganti peninjau tetap tanpa mengubah tanggal yang disepakati.
        </p>
      ) : (
        <label className="field">
          Masa penugasan
          <select
            value={temporary ? 'sementara' : 'tetap'}
            onChange={(e) => setTemporary(e.target.value === 'sementara')}
          >
            <option value="sementara">Sementara untuk versi ini</option>
            <option value="tetap">Ganti peninjau tugas</option>
          </select>
        </label>
      )}
      <label className="field">
        Peninjau pengganti
        <select value={to} onChange={(e) => select(e.target.value)}>
          <option value="">Pilih pengelola</option>
          {eligible.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
              {u.id === me.id ? ' (Anda)' : ''}
            </option>
          ))}
        </select>
      </label>
      {temporary && !late && (
        <label className="field">
          Berlaku sampai
          <input
            type="date"
            min={today()}
            max={project.due}
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
          <small>Setelah tanggal ini, tinjauan kembali ke peninjau asal.</small>
        </label>
      )}
      {!late && (
        <label className="field">
          Tenggat tinjauan
          <input
            type="date"
            min={minReview}
            max={project.due}
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
          <small>
            Mulai {dateLabel(minReview)} sampai {dateLabel(project.due)}. Anda tetap bisa meninjau lebih
            awal.
          </small>
        </label>
      )}
      <label className="field">
        Alasan pengalihan atau pengembalian
        <textarea
          required
          rows={2}
          maxLength={300}
          value={reason}
          onChange={(e) => note(e.target.value)}
        />
      </label>
      <button
        className="btn"
        disabled={!candidate || !reason.trim()}
        type="button"
        onClick={() => apply(false)}
      >
        Simpan pengalihan
      </button>
      {task.delegation && (
        <button className="btn" disabled={!reason.trim()} type="button" onClick={() => apply(true)}>
          Kembalikan ke peninjau asal
        </button>
      )}
    </details>
  )
}

function Correction({
  task,
  item,
  version,
  done,
}: {
  task: Task
  item: Evidence
  version: number
  done: () => void
}) {
  const app = useApp()
  const [confirming, setConfirming] = useState(false)
  const draft = useDraft('correction.' + item.id, () => ({ reason: '' }))
  const { reason } = draft.draft
  const problem = correctionIssue(app.db, app.me.id, task.id, item.id)
  const submit = () => {
    if (!confirming) return setConfirming(true)
    if (correctApproval(app, task.id, item.id, reason, confirming))
      afterSave(() => {
        draft.clear()
        done()
      })
  }
  return (
    <details
      className="wk-extra"
      onToggle={(e) => {
        if (!e.currentTarget.open) setConfirming(false)
      }}
    >
      <summary>Koreksi persetujuan</summary>
      {problem ? (
        <p className="wk-note">{problem}</p>
      ) : (
        <>
          {draft.banner}
          {item.reviewer !== app.me.id && (
            <p className="wk-note">
              Anda mengoreksi persetujuan peninjau pengganti sebagai peninjau tetap. Kedua keputusan
              tersimpan di riwayat.
            </p>
          )}
          <label className="field">
            Alasan koreksi
            <textarea
              value={reason}
              rows={3}
              maxLength={400}
              required
              placeholder="Jelaskan bagian yang perlu diperbaiki"
              onChange={(e) => {
                setConfirming(false)
                draft.patch({ reason: e.target.value })
              }}
            />
          </label>
          {confirming && (
            <p className="wk-note" role="status">
              Kembalikan {task.title} versi {version} ke Perlu revisi? Tugas berikutnya akan menunggu
              verifikasi ulang. Persetujuan awal tetap tercatat.
            </p>
          )}
          {confirming && (
            <button className="btn" onClick={() => setConfirming(false)}>
              Pertahankan persetujuan
            </button>
          )}
          <button
            className={confirming ? 'btn danger' : 'btn'}
            disabled={!reason.trim()}
            onClick={submit}
          >
            {confirming ? 'Konfirmasi koreksi' : 'Tinjau koreksi'}
          </button>
        </>
      )}
    </details>
  )
}

function RevisionChanges({
  previous,
  current,
  version,
}: {
  previous: Evidence
  current: Evidence
  version: number
}) {
  const { changes, sameLink, sameFiles, repeat } = submissionChanges(previous, current)
  return (
    <details className="wk-extra wk-changes">
      <summary>
        Perubahan sejak versi {version - 1} ·{' '}
        {changes.length ? changes.length + ' perubahan' : 'Data sama'}
      </summary>
      <div className="wk-group small">
        {previous.note && (
          <div>
            <strong>Catatan peninjau sebelumnya</strong>
            <p className="wk-text">{previous.note}</p>
          </div>
        )}
        {changes.length > 0 && (
          <ul>
            {changes.map((text, i) => (
              <li key={i}>{text}</li>
            ))}
          </ul>
        )}
        {sameLink && <p>Tautan sama. Buka kembali untuk memeriksa isi di situs tujuan.</p>}
        {sameFiles && <p>Semua berkas saat ini juga ada di versi sebelumnya dengan isi yang sama.</p>}
        {!!repeat.length && (
          <div>
            <strong>Periksa kembali</strong>
            <ul>
              {repeat.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        )}
        <span className="muted">
          Perbandingan ini tidak menilai mutu revisi. Periksa hasil sebelum memutuskan.
        </span>
      </div>
    </details>
  )
}

function EvidenceItem({
  item,
  task,
  project,
  onDecision,
}: {
  item: Evidence
  task: Task
  project: Project
  onDecision: (status: Evidence['status'], afterSubmit?: string) => void
}) {
  const app = useApp()
  const { db, open, me } = app
  const canManage = app.canManage && canManageProject(me, project)
  const [confirming, confirm] = useState(false)
  const [compare, setCompare] = useState('')
  const [resubmit, setResubmit] = useState(false)
  const autosave = useDraft('review.' + item.id, () => ({
    note: '',
    accepted: [] as string[],
    refs: [] as string[],
  }))
  const { note, accepted = [], refs = [] } = autosave.draft
  const [revision, setRevision] = useState(!!note.trim())
  const people = [...db.users, ...(db.formerUsers ?? [])]
  const reviewer = people.find((u) => u.id === (item.reviewer ?? effectiveReviewer(task, item.id)))
  const writable = !db.archived && isWritable(project)
  const pending = item.status === 'Menunggu' && task.status === 'Ditinjau' && writable
  const errors = useFormErrors()
  const issuer = people.find((u) => u.id === item.userId)
  const history = db.evidence.filter((e) => e.taskId === task.id).sort((a, b) => b.at - a.at)
  const position = history.findIndex((e) => e.id === item.id)
  const version = history.length - position
  const previous = history[position + 1]
  const allowed = position === 0 && canReview(app, task, item)
  const comparison = history.find((e) => e.id === compare)
  const missing = (item.criteria ?? []).filter((c) => !accepted.includes(c))
  const submit = (revise: boolean) => {
    if (!revise && missing.length) {
      errors.report({ field: 'criteria', message: 'Periksa setiap syarat sebelum menyetujui.' })
      return
    }
    if (!revise && !confirming) {
      confirm(true)
      return
    }
    if (revise && !note.trim()) return errors.report({ field: 'note', message: 'Tulis alasan revisi.' })
    if (
      review(
        app,
        task,
        item,
        revise
          ? [note.trim(), missing.length ? 'Perlu diperbaiki: ' + missing.join(', ') : '']
              .filter(Boolean)
              .join('\n')
          : undefined,
        accepted,
        refs,
      )
    ) {
      afterSave(() => {
        setRevision(false)
        confirm(false)
        autosave.clear()
        onDecision(revise ? 'Perlu revisi' : 'Diterima')
      })
    }
  }
  return (
    <>
      <div className="wk-between">
        <span className="row small">
          <StatusBadge status={item.status} />
          Versi {version}
        </span>
        <button className="btn ghost" onClick={() => open('task', task.id)}>
          Lihat tugas
          <ChevronRight size={17} />
        </button>
      </div>
      <h2>{task.title}</h2>
      {position > 0 && (
        <div className="wk-note">
          Ini versi sebelumnya.{' '}
          <button
            className="text-link"
            onClick={() => app.go('evidence', task.id + '~' + history[0].id, true)}
          >
            Lihat versi terbaru
          </button>
        </div>
      )}
      <div className="row">
        <Avatar user={issuer} />
        <div className="wk-sender">
          <strong>{issuer?.name}</strong>
          <details className="muted small wk-sent-time">
            <summary>Dikirim {ago(item.at)}</summary>
            <time dateTime={new Date(item.at).toISOString()}>{time(item.at)}</time>
          </details>
        </div>
      </div>
      {item.status !== 'Menunggu' && (
        <p className="muted small">
          {decisionDay(item)
            ? 'Tanggal keputusan · ' + dateLabel(decisionDay(item)!)
            : 'Tanggal keputusan tidak tersedia'}
        </p>
      )}
      {pending && (
        <p className={(task.reviewDue ?? task.due) < today() ? 'wk-overdue wk-deadline' : 'wk-deadline'}>
          {(task.reviewDue ?? task.due) < today() ? 'Terlambat · ' : ''}Tenggat tinjauan{' '}
          {dateLabel(task.reviewDue ?? task.due)}
          {task.delegation && effectiveReviewer(task, item.id) !== task.reviewer && (
            <>
              {' '}
              · Pengganti sampai {dateLabel(task.delegation.until)}. Peninjau asal{' '}
              {people.find((u) => u.id === task.reviewer)?.name}.
            </>
          )}
        </p>
      )}
      {!writable && item.status === 'Menunggu' && (
        <p className="wk-note">
          Tinjauan tertahan.{' '}
          {db.archived
            ? 'Ruang diarsipkan.'
            : 'Status proyek ' + project.status + '. Tinjau setelah pengelola mengaktifkan proyek.'}
        </p>
      )}
      <FileLink item={item} />
      <p className="wk-text">{item.description}</p>
      {previous?.status === 'Perlu revisi' && (
        <RevisionChanges previous={previous} current={item} version={version} />
      )}
      <p className="muted small">
        Peninjau <strong>{reviewer?.name ?? 'Belum ditunjuk'}</strong>
        {reviewer?.id === me.id ? ' (Anda)' : ''}
      </p>
      {!!item.criteria?.length && (
        <fieldset className="wk-fieldset" {...errors.field('criteria')}>
          <legend>Syarat penerimaan</legend>
          {item.criteria.map((c, i) => (
            <div className="criterion-entry" key={c}>
              <label className="row small">
                <input
                  type="checkbox"
                  disabled={!allowed}
                  checked={
                    item.status === 'Diterima' ||
                    (item.status === 'Menunggu' ? accepted : (item.acceptedCriteria ?? [])).includes(c)
                  }
                  onChange={(e) => {
                    confirm(false)
                    errors.clear()
                    autosave.patch({
                      accepted: e.target.checked ? [...accepted, c] : accepted.filter((x) => x !== c),
                    })
                  }}
                />
                {c}
              </label>
              {allowed ? (
                <input
                  aria-label={'Acuan untuk ' + c}
                  placeholder="Seluruh bukti atau tulis halaman dan bagian"
                  maxLength={160}
                  value={refs[i] ?? ''}
                  onChange={(e) => {
                    confirm(false)
                    autosave.patch({
                      refs: item.criteria!.map((_, j) => (i === j ? e.target.value : (refs[j] ?? ''))),
                    })
                  }}
                />
              ) : (
                item.criterionRefs?.[i] && <p className="muted small">{item.criterionRefs[i]}</p>
              )}
            </div>
          ))}
          {allowed && (
            <p className="small muted">
              {missing.length
                ? missing.length + ' syarat belum dicentang. Syarat ini akan masuk catatan revisi.'
                : 'Semua syarat sudah dicentang.'}
            </p>
          )}
        </fieldset>
      )}
      {errors.message('criteria')}
      {allowed && (
        <div className="wk-decision">
          {revision && (
            <>
              {autosave.banner}
              <label className="field">
                Alasan revisi
                <textarea
                  {...errors.field('note')}
                  rows={3}
                  required
                  maxLength={1000}
                  placeholder="Tuliskan bagian yang perlu diperbaiki"
                  value={note}
                  onChange={(e) => {
                    autosave.patch({ note: e.target.value })
                    errors.clear()
                  }}
                />
              </label>
              {errors.message('note')}
              {!!missing.length && (
                <p className="wk-note">Disertakan dalam revisi · {missing.join(', ')}</p>
              )}
            </>
          )}
          {confirming && <DecisionPreview task={task} project={project} version={version} />}
          <div className="wk-wrap">
            <button
              className="btn"
              onClick={() => {
                if (confirming) {
                  confirm(false)
                  return
                }
                setRevision(!revision)
                errors.clear()
              }}
            >
              {!revision && <RotateCcw size={17} />}
              {revision || confirming ? 'Batal' : 'Minta revisi'}
            </button>
            <button className="btn primary" onClick={() => submit(revision)}>
              <Check size={18} />
              {revision ? 'Kirim revisi' : confirming ? 'Konfirmasi persetujuan' : 'Setujui bukti'}
            </button>
          </div>
        </div>
      )}
      <VersionNotes key={item.id} task={task} item={item} version={version} />
      {position === 0 && item.status === 'Diterima' && task.reviewer === me.id && canManage && (
        <Correction task={task} item={item} version={version} done={() => onDecision('Perlu revisi')} />
      )}
      {pending &&
        position === 0 &&
        project.status === 'Aktif' &&
        me.id !== item.userId &&
        me.id !== task.assignee &&
        canManage &&
        (task.reviewer === me.id || me.role === 'Owner' || project.manager === me.id) && (
          <Transfer key={task.reviewer} item={item} task={task} project={project} />
        )}
      {position === 0 && item.status === 'Perlu revisi' && canSubmit(app, task) && (
        <button className="btn primary" onClick={() => setResubmit(true)}>
          Kirim ulang bukti
        </button>
      )}
      {resubmit && (
        <TaskAction
          task={task}
          action="submit"
          close={() => setResubmit(false)}
          cancel={() => setResubmit(false)}
          sent={(id) => onDecision('Menunggu', id)}
        />
      )}
      <section className="wk-group">
        <h3>{history.length > 1 ? 'Bandingkan versi' : 'Riwayat tinjauan'}</h3>
        {history.length > 1 && (
          <label className="field">
            Bandingkan versi {version} dengan
            <select value={compare} onChange={(e) => setCompare(e.target.value)}>
              <option value="">Pilih versi lain</option>
              {history.map(
                (other, i) =>
                  other.id !== item.id && (
                    <option key={other.id} value={other.id}>
                      Versi {history.length - i} · {time(other.at)}
                    </option>
                  ),
              )}
            </select>
          </label>
        )}
        {comparison && (
          <div className="wk-compare">
            {[comparison, item].map((entry) => (
              <div key={entry.id} className="wk-group">
                <strong>Versi {history.length - history.indexOf(entry)}</strong>
                <StatusBadge status={entry.status} />
                <p className="wk-text">{entry.description}</p>
                <FileLink item={entry} />
                {entry.note && <p className="wk-note">{entry.note}</p>}
                {entry.criteria?.map((c) => (
                  <p className="small" key={c}>
                    {entry.status === 'Diterima' || entry.acceptedCriteria?.includes(c)
                      ? 'Sesuai · '
                      : entry.acceptedCriteria
                        ? 'Perlu perbaikan · '
                        : ''}
                    {c}
                  </p>
                ))}
              </div>
            ))}
          </div>
        )}
        {history.map((e, i) => (
          <div className="wk-review" key={e.id}>
            <div className="wk-between">
              <strong>
                Versi {history.length - i} · {people.find((u) => u.id === e.userId)?.name}
              </strong>
              <StatusBadge status={e.status} />
            </div>
            <span className="muted small">
              {e.note?.startsWith(correctionPrefix) ? 'Disetujui semula pada ' : ''}
              {time(e.reviewedAt ?? e.at)}
              {e.reviewer ? ' · ' + (people.find((u) => u.id === e.reviewer)?.name ?? 'Pengelola') : ''}
            </span>
            {e.note && <p className="wk-note">{e.note}</p>}
            {e.note?.startsWith(correctionPrefix) &&
              db.events
                .filter((event) => event.evidenceId === e.id && event.taskStatus === 'Perlu revisi')
                .map((event) => (
                  <p key={event.id} className="small muted">
                    Dikoreksi pada {time(event.at)} oleh{' '}
                    {people.find((u) => u.id === event.userId)?.name ?? 'Peninjau'}
                  </p>
                ))}
            {e.id !== item.id && (
              <button
                className="text-link"
                onClick={() => app.go('evidence', task.id + '~' + e.id, true)}
              >
                Buka versi {history.length - i}
              </button>
            )}
          </div>
        ))}
      </section>
    </>
  )
}

type QueueOptions = {
  query: string
  date: string
  projectId: string
  decisions: Record<string, Evidence['status']>
}
const clearFilters = { query: '', date: '' }
function EvidencePanels({
  project,
  tasks,
  target,
  options,
  update,
}: {
  options: QueueOptions
  update: (patch: Partial<QueueOptions>) => void
  project: Project
  tasks: Task[]
  target?: string
}) {
  const app = useApp()
  const { db, go, me, param } = app
  const canManage = app.canManage && canManageProject(me, project)
  const [route, part, scope] = param.split('~')
  const version = target ? part : undefined
  const own = route === 'mine' || scope === 'sent'
  const mine = route === 'queue' || scope === 'mine'
  const people = [...db.users, ...(db.formerUsers ?? [])]
  const taskMap = new Map(tasks.map((t) => [t.id, t]))
  const { latest, initial } = evidenceQueue(tasks, db.evidence, target, version, own ? me.id : undefined)
  const filter =
    initial?.status ??
    (route === 'queue' ? 'Menunggu' : !target && part ? filters[Number(part)] : undefined) ??
    filters.find((f) => latest.some((e) => e.status === f)) ??
    'Menunggu'
  const detail = useRef<HTMLDivElement>(null)
  const queue = latest.filter((e) => canReview(app, taskMap.get(e.taskId)!, e))
  const pendingFilter = mine || filter === 'Menunggu'
  const [showFilters, setShowFilters] = useState(Boolean(options.query || options.date))
  const todayKey = today()
  const matches = (e: Evidence, criteria: typeof clearFilters) => {
    const task = taskMap.get(e.taskId)!
    const person = people.find((u) => u.id === e.userId)

    return (
      [task.title, person?.name, person?.email]
        .join(' ')
        .toLocaleLowerCase('id')
        .includes(criteria.query.trim().toLocaleLowerCase('id')) &&
      matchesReviewDate(e, task, criteria.date, todayKey)
    )
  }
  const group = mine ? queue : latest.filter((e) => e.status === filter)
  const rows = group.filter((e) => matches(e, options))
  const narrowed = !!(options.query || options.date)
  const item = initial ?? rows[0]
  const outsideFilter = !!initial && narrowed && !matches(initial, options)
  useEffect(() => {
    if (outsideFilter) update(clearFilters)
  }, [outsideFilter, update])
  const due = (e: Evidence) => dateLabel(taskMap.get(e.taskId)?.reviewDue ?? taskMap.get(e.taskId)!.due)
  const showDate = (e: Evidence) => {
    if (e.status === 'Menunggu') return 'Tinjau ' + due(e)
    const date = decisionDay(e)
    return date ? 'Diputuskan ' + dateLabel(date) : 'Tanggal keputusan tidak tersedia'
  }
  const versions = new Map<string, number>()
  const counts = new Map<string, number>()
  for (const e of db.evidence
    .filter((e) => taskMap.has(e.taskId))
    .sort((a, b) => b.at - a.at)
    .reverse()) {
    const n = (counts.get(e.taskId) ?? 0) + 1
    counts.set(e.taskId, n)
    versions.set(e.id, n)
  }
  const decisions = Object.values(options.decisions)
  const task = item && taskMap.get(item.taskId)
  const context = project.status === 'Diarsipkan' ? '?project=' + encodeURIComponent(project.id) : ''
  const pick = (id?: string, reviewing = mine, status = filter) => {
    const row = latest.find((e) => e.id === id)
    if (!row) {
      const tab = reviewing ? 'queue' : (own ? 'mine' : 'status') + '~' + filters.indexOf(status)
      go('evidence', tab + context, true)
      return
    }
    go('evidence', row.taskId + '~' + row.id + (reviewing ? '~mine' : own ? '~sent' : ''), true)
  }
  function applyFilters(patch: Partial<typeof clearFilters>, status = filter, reviewing = mine) {
    const criteria = { query: options.query, date: options.date, ...patch }
    if (criteria.date && pendingFilter !== (reviewing || status === 'Menunggu')) {
      criteria.date = ''
      app.toast('Filter tanggal dihapus karena jenis tanggal berubah.')
    }
    const candidates = reviewing ? queue : latest.filter((e) => e.status === status)
    const next =
      candidates.find((e) => e.id === item?.id && matches(e, criteria)) ??
      candidates.find((e) => matches(e, criteria))
    update(criteria)
    if (next?.id !== initial?.id || reviewing !== mine || status !== filter)
      pick(next?.id, reviewing, status)
  }
  if (target && !initial)
    return (
      <Empty
        title="Kiriman tidak ditemukan"
        description="Tugas atau versi ini belum memiliki bukti yang dapat dibuka."
        action={
          <button
            className="btn"
            onClick={() => go('evidence', context ? 'status~0' + context : undefined, true)}
          >
            Kembali ke daftar bukti
          </button>
        }
      />
    )
  if (initial && ((!version && !group.includes(initial)) || (mine && !queue.includes(initial))))
    return (
      <Empty
        title="Antrean sudah berubah"
        description="Periksa kembali daftar sebelum mengambil keputusan."
        action={
          <button
            className="btn"
            onClick={() => {
              pick(rows[0]?.id)
            }}
          >
            Perbarui daftar
          </button>
        }
      />
    )
  const others =
    mine || narrowed
      ? []
      : latest.filter((e) => e.status !== filter).slice(0, Math.max(0, 5 - rows.length))
  return (
    <>
      {own && (
        <div className="wk-between">
          <strong>Kiriman saya · {me.name}</strong>
          <button
            className="btn"
            type="button"
            onClick={() => go('evidence', context ? 'status~0' + context : undefined, true)}
          >
            Lihat seluruh bukti proyek
          </button>
        </div>
      )}
      <div className="wk-between wk-proof-controls">
        <Tabs
          label="Status bukti"
          value={filter}
          options={filters.map((value) => ({
            value,
            count: latest.filter((e) => e.status === value).length,
          }))}
          onChange={(value) => applyFilters({}, value, false)}
        />
        {canManage && !own && (
          <button
            className={'btn ' + (mine ? 'primary' : '')}
            aria-pressed={mine}
            onClick={() => applyFilters({}, 'Menunggu', !mine)}
          >
            Perlu saya tinjau ({queue.length})
          </button>
        )}
        <button
          type="button"
          className="btn wk-find-proof"
          aria-expanded={showFilters}
          onClick={() => setShowFilters(!showFilters)}
        >
          Cari dan filter{narrowed ? ' · ' + rows.length : ''}
        </button>
      </div>
      {showFilters && (
        <div className="wk-evidence-filter">
          <label className="field">
            Cari bukti
            <input
              type="search"
              placeholder="Judul atau pengirim"
              value={options.query}
              onChange={(e) => applyFilters({ query: e.target.value })}
            />
          </label>
          <label className="field">
            {pendingFilter ? 'Tenggat tinjauan' : 'Tanggal keputusan'}
            {pendingFilter ? (
              <select value={options.date} onChange={(e) => applyFilters({ date: e.target.value })}>
                <option value="">Semua tanggal</option>
                <option value="late">Lewat tenggat</option>
                <option value="today">Hari ini</option>
              </select>
            ) : (
              <input
                type="date"
                max={todayKey}
                value={options.date}
                onChange={(e) => applyFilters({ date: e.target.value })}
              />
            )}
          </label>
          {narrowed && (
            <button type="button" className="btn" onClick={() => applyFilters(clearFilters)}>
              Hapus filter ({rows.length} hasil)
            </button>
          )}
        </div>
      )}
      {item && task ? (
        <div className="wk-split">
          {rows.length > 1 && rows.some((e) => e.id === item.id) && (
            <details className="field wk-mobile-picker">
              <summary>
                Pilih kiriman · {rows.findIndex((e) => e.id === item.id) + 1} dari {rows.length}
              </summary>
              {rows.map((e, i) => (
                <button
                  key={e.id}
                  type="button"
                  aria-pressed={e.id === item.id}
                  onClick={(event) => {
                    const disclosure = event.currentTarget.closest('details')
                    if (disclosure) disclosure.open = false
                    pick(e.id)
                    requestAnimationFrame(() =>
                      document.querySelector<HTMLElement>('.wk-evidence .wk-proof')?.focus(),
                    )
                  }}
                >
                  <strong>
                    {i + 1}. {taskMap.get(e.taskId)?.title}
                  </strong>
                  <span>
                    {people.find((u) => u.id === e.userId)?.name ?? 'Mantan anggota'} · Versi{' '}
                    {versions.get(e.id)} · {showDate(e)}
                  </span>
                </button>
              ))}
            </details>
          )}
          <div className="glass wk-inbox">
            {rows.map((e) => {
              const person = people.find((user) => user.id === e.userId)
              return (
                <button
                  className={e.id === item.id ? 'chosen' : ''}
                  aria-pressed={e.id === item.id}
                  key={e.id}
                  onClick={() => {
                    pick(e.id)
                    if (
                      detail.current &&
                      detail.current.getBoundingClientRect().top > window.innerHeight / 2
                    )
                      detail.current.scrollIntoView({ block: 'start' })
                  }}
                >
                  <Avatar user={person} />
                  <span>
                    <strong>{tasks.find((t) => t.id === e.taskId)?.title}</strong>
                    <span>
                      {person?.name} / {e.type}
                    </span>
                    <span>
                      <Clock3 size={14} />
                      {showDate(e)}
                    </span>
                  </span>
                  <ChevronRight size={18} />
                </button>
              )
            })}
            {others.length > 0 && (
              <section className="wk-others">
                <h3>Bukti lainnya</h3>
                {others.map((e) => (
                  <button key={e.id} onClick={() => pick(e.id)}>
                    <Avatar user={people.find((u) => u.id === e.userId)} size={36} />
                    <span>
                      <strong>{tasks.find((t) => t.id === e.taskId)?.title}</strong>
                      <span>
                        <StatusBadge status={e.status} /> {ago(e.reviewedAt ?? e.at)}
                      </span>
                    </span>
                    <ChevronRight size={18} />
                  </button>
                ))}
              </section>
            )}
          </div>
          <div className="card wk-proof" ref={detail} tabIndex={-1}>
            <EvidenceItem
              key={item.id}
              item={item}
              task={task}
              project={project}
              onDecision={(status, afterSubmit) => {
                if (mine && !afterSubmit) {
                  const next = rows.find((e) => e.id !== item.id)
                  update({
                    decisions: { ...options.decisions, [item.id]: status },
                    ...(!next ? clearFilters : {}),
                  })
                  pick(next?.id, true, 'Menunggu')
                  return
                }
                update(clearFilters)
                if (afterSubmit) go('evidence', task.id + '~' + afterSubmit, true)
                else pick(item.id, false)
                requestAnimationFrame(() => {
                  detail.current?.focus({ preventScroll: true })
                  detail.current?.scrollIntoView({ block: 'nearest' })
                })
              }}
            />
          </div>
        </div>
      ) : (
        <Empty
          title={
            narrowed
              ? 'Tidak ada bukti yang cocok'
              : own && !latest.length
                ? 'Anda belum mengirim bukti pada proyek ini'
                : mine
                  ? decisions.length
                    ? 'Antrean Anda selesai'
                    : 'Tidak ada bukti yang bisa Anda tinjau sekarang'
                  : filter === 'Menunggu'
                    ? 'Tidak ada bukti yang menunggu tinjauan'
                    : 'Belum ada bukti dengan status ini'
          }
          description={
            narrowed
              ? 'Ubah pencarian atau hapus filter.'
              : !isWritable(project)
                ? 'Status proyek ' +
                  project.status +
                  '. Tinjauan dilanjutkan setelah pengelola mengaktifkan proyek.'
                : mine
                  ? decisions.length
                    ? 'Sesi ini · ' +
                      decisions.filter((s) => s === 'Diterima').length +
                      ' disetujui, ' +
                      decisions.filter((s) => s === 'Perlu revisi').length +
                      ' diminta revisi.'
                    : 'Buka Menunggu untuk melihat semua kiriman.'
                  : 'Buka tugas untuk mengirim hasil pekerjaan.'
          }
          action={
            narrowed ? (
              <button className="btn" onClick={() => applyFilters(clearFilters)}>
                Tampilkan semua hasil
              </button>
            ) : mine ? (
              <button className="btn" onClick={() => applyFilters({}, 'Menunggu', false)}>
                Lihat semua yang menunggu
              </button>
            ) : (
              <button className="btn" onClick={() => go('board', project.id)}>
                Buka papan tugas
              </button>
            )
          }
        />
      )}
    </>
  )
}

export function EvidenceCenter() {
  const { db, projects, project, param, go } = useApp()
  const [query, setQuery] = useState<QueueOptions>({ ...clearFilters, projectId: '', decisions: {} })
  const first = param.split('~')[0]
  const requested = ['mine', 'queue', 'status'].includes(first) ? '' : first
  const target = db.tasks.find((t) => t.id === requested)
  const selected = projects.find((p) => p.id === target?.projectId) ?? project
  const options: QueueOptions =
    query.projectId === selected?.id
      ? query
      : { ...clearFilters, projectId: selected?.id ?? '', decisions: {} }
  return (
    <div className="page wk wk-evidence">
      <PageHeader
        title="Pusat bukti"
        subtitle="Periksa hasil pekerjaan dan ikuti riwayat revisinya."
        action={<ProjectPicker />}
      />
      {selected ? (
        <EvidencePanels
          key={selected.id}
          options={options}
          update={(patch) => setQuery({ ...options, ...patch })}
          project={selected}
          tasks={db.tasks.filter((t) => t.projectId === selected.id)}
          target={requested || undefined}
        />
      ) : (
        <Empty
          title="Belum ada proyek"
          action={
            <button className="btn" onClick={() => go('projects')}>
              Buka proyek
            </button>
          }
        />
      )}
    </div>
  )
}

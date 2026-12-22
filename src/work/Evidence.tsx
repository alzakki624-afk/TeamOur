import { Check, ChevronRight, Clock3, ExternalLink, FileText, RotateCcw } from 'lucide-react'
import { useRef, useState } from 'react'
import { useApp } from '../app'
import { ago, type Evidence, type Project, type Task } from '../model'
import { Avatar, Empty, PageHeader, ProjectPicker } from '../ui'
import { StatusBadge, Tabs, useFormErrors } from './Controls'
import { AttachmentPreview } from './Attachment'
import { useDraft } from './Draft'
import { canSubmit, canReview, isWritable, review } from './workflow'
import { TaskAction } from './TaskActions'

const filters: Evidence['status'][] = ['Menunggu', 'Perlu revisi', 'Diterima']
const time = (at: number) =>
  new Date(at).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

function FileLink({ item }: { item: Evidence }) {
  const file = item.attachment
  let url: URL | undefined
  try {
    const address = new URL(item.url)
    if (
      address.protocol === 'https:' ||
      (address.origin === location.origin && address.pathname.includes('/bukti/'))
    )
      url = address
  } catch {}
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
      {!url && !file && (
        <p className="wk-error">Bukti tidak dapat dibuka. Minta pengirim memeriksa tautan.</p>
      )}
    </>
  )
}

function Transfer({ task, item, project }: { task: Task; item: Evidence; project: Project }) {
  const { db, save, me } = useApp()
  const [to, select] = useState('')
  const [reason, note] = useState('')
  const [prior] = useState(task.reviewer)
  const eligible = db.users.filter(
    (u) =>
      project.members.includes(u.id) &&
      u.role !== 'Member' &&
      u.id !== task.assignee &&
      u.id !== item.userId &&
      u.id !== task.reviewer,
  )
  const candidate = eligible.find((u) => u.id === to)
  if (!eligible.length)
    return <p className="muted small">Untuk mengalihkan tinjauan, tambahkan pengelola lain ke proyek.</p>
  const apply = () => {
    if (!candidate || !reason.trim() || task.reviewer !== prior) return
    save(
      (d) => {
        const target = d.tasks.find((t) => t.id === task.id)!
        target.reviewer = candidate.id
      },
      {
        kind: 'Bukti',
        taskId: task.id,
        projectId: project.id,
        text:
          'mengalihkan tinjauan ' +
          task.title +
          ' dari ' +
          (db.users.find((u) => u.id === prior)?.name ?? 'peninjau lama') +
          ' ke ' +
          candidate.name +
          ' dengan alasan ' +
          reason.trim(),
      },
      'Peninjau diperbarui.',
    )
  }
  return (
    <details className="wk-extra">
      <summary>Alihkan tinjauan</summary>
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
      <label className="field">
        Alasan pengalihan
        <textarea
          required
          rows={2}
          maxLength={300}
          value={reason}
          onChange={(e) => note(e.target.value)}
        />
      </label>
      <button className="btn" disabled={!candidate || !reason.trim()} type="button" onClick={apply}>
        Simpan pengalihan
      </button>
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
  onDecision: (status: Evidence['status'], afterSubmit?: boolean) => void
}) {
  const app = useApp()
  const { db, open, canManage, me } = app
  const [revision, setRevision] = useState(false)
  const [resubmit, setResubmit] = useState(false)
  const autosave = useDraft('review.' + item.id, () => ({ note: '' }))
  const { note } = autosave.draft
  const people = [...db.users, ...(db.formerUsers ?? [])]
  const reviewer = people.find((u) => u.id === (item.reviewer ?? task.reviewer))
  const writable = isWritable(project)
  const pending = item.status === 'Menunggu' && task.status === 'Ditinjau' && writable
  const errors = useFormErrors()
  const issuer = people.find((u) => u.id === item.userId)
  const history = db.evidence.filter((e) => e.taskId === task.id).sort((a, b) => b.at - a.at)
  const submit = (revise: boolean) => {
    if (revise && !note.trim()) return errors.report({ field: 'note', message: 'Tulis alasan revisi.' })
    if (review(app, task, item, revise ? note : undefined)) {
      setRevision(false)
      autosave.clear()
      onDecision(revise ? 'Perlu revisi' : 'Diterima')
    }
  }
  return (
    <>
      <div className="wk-between">
        <span className="row small">
          <StatusBadge status={item.status} />
          Versi {history.length}
        </span>
        <button className="btn ghost" onClick={() => open('task', task.id)}>
          Lihat tugas
          <ChevronRight size={17} />
        </button>
      </div>
      <h2>{task.title}</h2>
      <div className="row">
        <Avatar user={issuer} />
        <div>
          <strong>{issuer?.name}</strong>
          <p className="muted small">
            {time(item.at)} · {ago(item.at)}
          </p>
        </div>
      </div>
      <FileLink item={item} />
      <p className="wk-text">{item.description}</p>
      <p className="muted small">
        Peninjau <strong>{reviewer?.name ?? 'Belum ditunjuk'}</strong>
        {reviewer?.id === me.id ? ' (Anda)' : ''}
      </p>
      {canReview(app, task, item) && (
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
            </>
          )}
          <div className="wk-wrap">
            <button
              className="btn"
              onClick={() => {
                setRevision(!revision)
                errors.clear()
              }}
            >
              {!revision && <RotateCcw size={17} />}
              {revision ? 'Batal' : 'Minta revisi'}
            </button>
            <button className="btn primary" onClick={() => submit(revision)}>
              <Check size={18} />
              {revision ? 'Kirim revisi' : 'Setujui bukti'}
            </button>
          </div>
        </div>
      )}
      {pending && canManage && (
        <Transfer key={task.reviewer} item={item} task={task} project={project} />
      )}
      {item.status === 'Perlu revisi' && canSubmit(app, task) && (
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
          sent={() => onDecision('Menunggu', true)}
        />
      )}
      <section className="wk-group">
        <h3>{history.length > 1 ? 'Bandingkan versi' : 'Riwayat tinjauan'}</h3>
        {history.map((e, i) => (
          <div className="wk-review" key={e.id}>
            <div className="wk-between">
              <strong>
                Versi {history.length - i} · {people.find((u) => u.id === e.userId)?.name}
              </strong>
              <StatusBadge status={e.status} />
            </div>
            <span className="muted small">
              {time(e.reviewedAt ?? e.at)}
              {e.reviewer ? ' · ' + (people.find((u) => u.id === e.reviewer)?.name ?? 'Pengelola') : ''}
            </span>
            {e.note && <p className="wk-note">{e.note}</p>}
            {i > 0 && (
              <>
                <p>{e.description}</p>
                <FileLink item={e} />
              </>
            )}
          </div>
        ))}
      </section>
    </>
  )
}

function EvidencePanels({
  project,
  tasks,
  target,
}: {
  project: Project
  tasks: Task[]
  target?: string
}) {
  const { db, go, me, canManage } = useApp()
  const [mine, onlyMine] = useState(false)
  // Only the most recent submission belongs in a queue. Older rounds remain in the detail.
  const latest = db.evidence
    .filter((e) => tasks.some((t) => t.id === e.taskId))
    .sort((a, b) => b.at - a.at)
    .filter((e, i, all) => all.findIndex((other) => other.taskId === e.taskId) === i)
  const initial = latest.find((e) => e.taskId === target)
  const [filter, setFilter] = useState<Evidence['status']>(
    initial?.status ?? filters.find((f) => latest.some((e) => e.status === f)) ?? 'Menunggu',
  )
  const [chosen, choose] = useState(initial?.id)
  const detail = useRef<HTMLDivElement>(null)
  const queue = latest.filter(
    (e) => tasks.find((t) => t.id === e.taskId)?.reviewer === me.id && e.status === 'Menunggu',
  )
  const rows = mine ? queue : latest.filter((e) => e.status === filter)
  const item = rows.find((e) => e.id === chosen) ?? rows[0]
  const task = tasks.find((t) => t.id === item?.taskId)
  const others = mine
    ? []
    : latest.filter((e) => e.status !== filter).slice(0, Math.max(0, 5 - rows.length))
  return (
    <>
      <div className="wk-between wk-proof-controls">
        <Tabs
          label="Status bukti"
          value={filter}
          options={filters.map((value) => ({
            value,
            count: latest.filter((e) => e.status === value).length,
          }))}
          onChange={(value) => {
            onlyMine(false)
            choose(undefined)
            setFilter(value)
          }}
        />
        {canManage && (
          <button
            className={'btn ' + (mine ? 'primary' : '')}
            aria-pressed={mine}
            onClick={() => {
              choose(undefined)
              setFilter('Menunggu')
              onlyMine(!mine)
            }}
          >
            Perlu saya tinjau ({queue.length})
          </button>
        )}
      </div>
      {item && task ? (
        <div className="wk-split">
          {rows.length > 1 && (
            <label className="field wk-mobile-picker">
              Pilih kiriman
              <select value={item.id} onChange={(e) => choose(e.target.value)}>
                {rows.map((e) => (
                  <option key={e.id} value={e.id}>
                    {tasks.find((t) => t.id === e.taskId)?.title} ·{' '}
                    {db.users.find((u) => u.id === e.userId)?.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="glass wk-inbox">
            {rows.map((e) => {
              const person = db.users.find((user) => user.id === e.userId)
              return (
                <button
                  className={e.id === item.id ? 'chosen' : ''}
                  aria-pressed={e.id === item.id}
                  key={e.id}
                  onClick={() => {
                    choose(e.id)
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
                      {ago(e.at)}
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
                  <button
                    key={e.id}
                    onClick={() => {
                      choose(e.id)
                      setFilter(e.status)
                    }}
                  >
                    <Avatar user={db.users.find((u) => u.id === e.userId)} size={36} />
                    <span>
                      <strong>{tasks.find((t) => t.id === e.taskId)?.title}</strong>
                      <span>
                        {e.status} / {ago(e.reviewedAt ?? e.at)}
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
                onlyMine(false)
                choose(afterSubmit ? undefined : item.id)
                setFilter(status)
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
            filter === 'Menunggu'
              ? 'Tidak ada bukti yang menunggu tinjauan'
              : 'Belum ada bukti dengan status ini'
          }
          description={
            mine
              ? 'Semua kiriman yang ditugaskan kepada Anda sudah ditinjau.'
              : 'Buka tugas untuk mengirim hasil pekerjaan.'
          }
          action={
            <button className="btn" onClick={() => go('board', project.id)}>
              Buka papan tugas
            </button>
          }
        />
      )}
    </>
  )
}

export function EvidenceCenter() {
  const { db, projects, project, param, go } = useApp()
  const target = db.tasks.find((t) => t.id === param)
  const selected = projects.find((p) => p.id === target?.projectId) ?? project
  return (
    <div className="page wk">
      <PageHeader
        title="Pusat bukti"
        subtitle="Periksa hasil pekerjaan dan ikuti riwayat revisinya."
        action={<ProjectPicker />}
      />
      {selected ? (
        <EvidencePanels
          key={selected.id + '/' + param}
          project={selected}
          tasks={db.tasks.filter((t) => t.projectId === selected.id)}
          target={target?.id}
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

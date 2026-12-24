import {
  ArrowRight,
  Ban,
  CalendarDays,
  CheckCheck,
  ChevronRight,
  Clock3,
  CopyCheck,
  Edit3,
  FileUp,
  Link2,
  MoveRight,
  Send,
  Trash2,
  UserRound,
} from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { useSaving } from '../access/SharedAccess'
import { afterSave } from '../shared'
import { useApp } from '../app'
import {
  canCreateProject,
  canManageProject,
  ago,
  dateLabel,
  effectiveReviewer,
  formatHours,
  today,
  type Project,
  type Task,
} from '../model'
import { remainingHours } from './schedule'
import { validRevisionHours } from './revision'
import { commentThreads, invitedToReply, postComment } from './comments'
import { Avatar, Empty, Sheet } from '../ui'
import { affected } from '../insights/engine'
import { Meter, StatusBadge } from './Controls'
import { ProjectEditor, TaskEditor } from './Editors'
import { TaskAction, type Action } from './TaskActions'
import { useDraft } from './Draft'
import {
  canSubmit,
  canWork,
  needsRevision,
  isLocked,
  isWritable,
  latestSubmission,
  move,
  setProgress,
  setRevisionHours,
  waitingOn,
} from './workflow'

function Comments({ task, enabled }: { task: Task; enabled: boolean }) {
  const app = useApp()
  const { db, me, toast } = app
  const canManage =
    app.canManage &&
    canManageProject(
      me,
      app.projects.find((p) => p.id === task.projectId),
    )
  const autosave = useDraft('comment.' + task.id, () => ({
    text: '',
    mentions: [] as string[],
    kind: '' as '' | 'Pertanyaan' | 'Keputusan',
    replyTo: '',
  }))
  const { text, kind, replyTo } = autosave.draft
  const threads = commentThreads(task)
  const reply = threads.find((t) => t.root.id === replyTo)
  const canReply = !!replyTo && invitedToReply(app, task, replyTo)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (replyTo) field.current?.focus()
  }, [replyTo])
  const hash = location.hash.split('?')[0]
  const [manualLink, showLink] = useState('')
  const [highlight, select] = useState('')
  const copy = async (id: string) => {
    const link = new URL(
      '#/app/board/' +
        task.projectId +
        '/catatan/' +
        task.id +
        '/' +
        id +
        '?space=' +
        encodeURIComponent(db.id),
      location.href,
    ).href
    try {
      await navigator.clipboard.writeText(link)
      showLink('')
      toast('Tautan catatan disalin.')
    } catch {
      showLink(link)
    }
  }
  useEffect(() => {
    const parts = hash.split('/')
    if (parts[4] !== 'catatan' || parts[5] !== task.id || !parts[6]) return
    const id = parts[6]
    const frame = requestAnimationFrame(() => {
      const node = document.getElementById('catatan-' + id)
      if (!node) {
        toast('Catatan pada tautan tidak tersedia.', true)
        return
      }
      select(id)
      node.focus({ preventScroll: true })
      node.scrollIntoView({ block: 'center' })
    })
    return () => cancelAnimationFrame(frame)
  }, [task.id, hash])
  const people = db.users.filter(
    (u) => db.projects.find((p) => p.id === task.projectId)?.members.includes(u.id) && u.id !== me.id,
  )
  const lower = text.toLocaleLowerCase('id')
  const mentions = people
    .filter((person) => {
      const name = person.name.toLocaleLowerCase('id')
      const marker = '@' + name
      const tagged = lower
        .split(marker)
        .slice(1)
        .some((s) => !s || !/^([\p{L}\p{N}_])/u.test(s))
      if (!tagged) return false
      if (autosave.draft.mentions?.includes(person.id)) return true
      return (
        people.filter((p) => p.name.toLocaleLowerCase('id') === name).length === 1 &&
        !people.some(
          (p) =>
            p.name.toLocaleLowerCase('id').startsWith(name + ' ') &&
            lower.includes('@' + p.name.toLocaleLowerCase('id')),
        )
      )
    })
    .map((p) => p.id)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!text.trim() || (!enabled && !canReply)) return
    if (
      postComment(
        app,
        task.id,
        text,
        mentions,
        replyTo ? 'Balasan' : kind || undefined,
        replyTo || undefined,
      )
    )
      afterSave(autosave.clear)
  }
  return (
    <section className="wk-group">
      <h3>Catatan ({task.comments.length})</h3>
      {threads.map(({ root, replies, answered }) => (
        <div key={root.id} className="wk-thread">
          {[root, ...replies].map((c) => {
            const user = [...db.users, ...(db.formerUsers ?? [])].find((u) => u.id === c.userId)
            return (
              <div
                className={'wk-comment' + (highlight === c.id ? ' wk-linked' : '')}
                key={c.id}
                id={'catatan-' + c.id}
                tabIndex={-1}
              >
                <Avatar user={user} size={32} />
                <div>
                  <strong>{user?.name ?? 'Mantan anggota'}</strong>{' '}
                  <time
                    className="muted small"
                    dateTime={new Date(c.at).toISOString()}
                    title={new Date(c.at).toLocaleString('id-ID')}
                  >
                    {ago(c.at)}
                  </time>
                  {c.kind && (
                    <span className="wk-meta">
                      {c.kind}
                      {c.kind === 'Pertanyaan' && (answered ? ' · Terjawab' : ' · Terbuka')}
                    </span>
                  )}
                  {c.evidenceId && (
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => app.go('evidence', task.id + '~' + c.evidenceId)}
                    >
                      Lihat versi bukti
                    </button>
                  )}
                  <p>{c.text}</p>
                  <div className="wk-wrap">
                    {c.id === root.id && (enabled || invitedToReply(app, task, root.id)) && (
                      <button
                        className="text-link"
                        onClick={() => {
                          autosave.patch({ replyTo: root.id })
                          field.current?.focus()
                        }}
                      >
                        Balas
                      </button>
                    )}
                    <button className="text-link" onClick={() => copy(c.id)}>
                      Salin tautan
                    </button>
                    {enabled &&
                      c.kind === 'Pertanyaan' &&
                      !answered &&
                      (canManage || c.userId === me.id) && (
                        <button
                          className="text-link"
                          onClick={() =>
                            postComment(
                              app,
                              task.id,
                              'Pertanyaan telah terjawab.',
                              [],
                              'Terjawab',
                              root.id,
                            )
                          }
                        >
                          Tandai terjawab
                        </button>
                      )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ))}
      {manualLink && (
        <label className="field">
          Salin tautan ini
          <input value={manualLink} readOnly onFocus={(e) => e.currentTarget.select()} />
        </label>
      )}
      {(enabled || canReply) && (
        <form className="wk-group" onSubmit={submit}>
          {autosave.banner}
          {replyTo ? (
            <div className="wk-note">
              Membalas {reply?.root.text ?? 'catatan yang sudah tidak tersedia'}
              <button
                type="button"
                className="text-link"
                onClick={() => autosave.patch({ replyTo: '' })}
              >
                Batalkan balasan
              </button>
            </div>
          ) : (
            <label className="field">
              Jenis catatan
              <select
                value={kind ?? ''}
                onChange={(e) => autosave.patch({ kind: e.target.value as typeof kind })}
              >
                <option value="">Catatan</option>
                <option>Pertanyaan</option>
                {canManage && <option>Keputusan</option>}
              </select>
            </label>
          )}
          <div className="row">
            <input
              aria-label="Tulis catatan"
              ref={field}
              placeholder="Tulis catatan atau @nama"
              value={text}
              maxLength={1000}
              onChange={(e) => autosave.patch({ text: e.target.value })}
            />
            <button className="btn" type="submit" disabled={!text.trim()} aria-label="Kirim catatan">
              <Send size={18} />
            </button>
          </div>
          {text.endsWith('@') && (
            <div className="wk-wrap">
              {people.map((user) => (
                <button
                  key={user.id}
                  className="btn"
                  type="button"
                  onClick={() =>
                    autosave.patch({
                      text: text + user.name + ' ',
                      mentions: [...new Set([...(autosave.draft.mentions ?? []), user.id])],
                    })
                  }
                >
                  @{user.name}
                  {people.filter((p) => p.name === user.name).length > 1 ? ' · ' + user.email : ''}
                </button>
              ))}
            </div>
          )}
        </form>
      )}
      {!enabled && !task.comments.length && <p className="muted">Belum ada catatan.</p>}
    </section>
  )
}

function RevisionEstimate({ task }: { task: Task }) {
  const app = useApp()
  const saving = useSaving()
  const hint = useId()
  const display = task.revisionHours?.toString().replace('.', ',') ?? ''
  const [value, change] = useState(display)
  useEffect(() => change(display), [task.id, display])
  const hours = value === '' ? undefined : Number(value.replace(',', '.'))
  const invalid =
    hours !== undefined && (!/^\d+([.,]\d{1,2})?$/.test(value) || !validRevisionHours(hours))
  const disabled = saving || invalid || hours === task.revisionHours
  return (
    <form
      className="wk-group"
      onSubmit={(e) => {
        e.preventDefault()
        if (!disabled) setRevisionHours(app, task, hours)
      }}
    >
      <label className="field">
        Sisa waktu revisi (jam)
        <input
          inputMode="decimal"
          value={value}
          onChange={(e) => change(e.target.value)}
          placeholder="Contoh, 1,5"
          aria-invalid={invalid}
          aria-describedby={hint}
        />
      </label>
      <p className={invalid ? 'error small' : 'muted small'} id={hint} aria-live="polite">
        {invalid
          ? 'Isi 0,01 sampai 9.999,99 jam dengan maksimal dua angka desimal.'
          : 'Dipakai untuk beban tim sampai bukti dikirim ulang. Kosongkan untuk mengikuti progres.'}
      </p>
      <button type="submit" className="btn" disabled={disabled}>
        {hours === undefined && task.revisionHours !== undefined
          ? 'Hapus estimasi revisi'
          : 'Simpan estimasi revisi'}
      </button>
    </form>
  )
}

function TaskDetail({ task, project }: { task: Task; project: Project }) {
  const app = useApp()
  const { db, close, open, go } = app
  const canManage = app.canManage && canManageProject(app.me, project)
  const [action, setAction] = useState<Action>()
  const [progress, changeProgress] = useState(task.progress)
  useEffect(() => changeProgress(task.progress), [task.progress, task.status])
  const related = useMemo(
    () => db.tasks.filter((t) => t.projectId === task.projectId),
    [db.tasks, task.projectId],
  )
  const impact = useMemo(() => affected(related, task.id, true), [related, task.id])
  if (action)
    return <TaskAction task={task} action={action} cancel={() => setAction(undefined)} close={close} />
  const user = (id: string) => [...db.users, ...(db.formerUsers ?? [])].find((u) => u.id === id)
  const predecessors = related.filter((t) => task.deps.includes(t.id))
  const children = related.filter((t) => t.parentId === task.id)
  const parent = related.find((t) => t.id === task.parentId)
  const successors = related.filter((t) => t.deps.includes(task.id))
  const evidence = latestSubmission(db.evidence, task.id)
  const editable = canWork(app, task) && !isLocked(task)
  const pending = waitingOn(related, task)
  const blocked = task.status === 'Terhambat'
  const review = () => {
    if (app.project?.id !== task.projectId) app.selectProject(task.projectId)
    go('evidence', task.id)
  }
  const dependencyList = (tasks: Task[], title: string) =>
    tasks.length > 0 && (
      <div className="wk-deps">
        <span className="muted small">{title}</span>
        {tasks.map((t) => (
          <button key={t.id} onClick={() => open('task', t.id)}>
            <strong>{t.title}</strong>
            <StatusBadge status={t.status} />
            <ChevronRight size={17} />
          </button>
        ))}
      </div>
    )
  const primary = () => {
    if (!editable)
      return evidence ? (
        <button className="btn primary" onClick={review}>
          <CopyCheck size={18} />
          {task.status === 'Ditinjau' && app.me.id === effectiveReviewer(task)
            ? 'Tinjau bukti'
            : 'Lihat bukti'}
        </button>
      ) : null
    if (blocked && pending.length && task.progress > 0)
      return (
        <button className="btn" onClick={() => open('task', pending[0].id)}>
          Lihat pendahulu
        </button>
      )
    if (blocked)
      return (
        <button
          className="btn primary"
          onClick={() => move(app, task, pending.length ? 'Belum mulai' : 'Dikerjakan')}
        >
          <CheckCheck size={18} />
          Selesaikan hambatan
        </button>
      )
    if (pending.length)
      return (
        <button className="btn primary" onClick={() => open('task', pending[0].id)}>
          Lihat tugas pendahulu
          <ArrowRight size={16} />
        </button>
      )
    if (task.status === 'Belum mulai')
      return (
        <button className="btn primary" onClick={() => move(app, task, 'Dikerjakan')}>
          {task.start > today() ? 'Mulai lebih awal' : 'Mulai tugas'}
          <ArrowRight size={16} />
        </button>
      )
    const child = children.find((t) => t.status !== 'Terverifikasi')
    if (child)
      return (
        <button className="btn" onClick={() => open('task', child.id)}>
          Lanjutkan subtugas
        </button>
      )
    if (!task.required && !needsRevision(task))
      return (
        <button className="btn primary" onClick={() => setAction('complete')}>
          Selesaikan tugas
        </button>
      )
    if (!canSubmit(app, task)) return null
    return (
      <button className="btn primary" onClick={() => setAction('submit')}>
        <FileUp size={18} />
        {evidence ? 'Kirim ulang bukti' : 'Kirim bukti'}
      </button>
    )
  }
  const main = primary()
  return (
    <Sheet
      title={task.title}
      onClose={close}
      footer={
        (editable || main) && (
          <>
            {editable && (
              <button className="btn" onClick={() => setAction('move')}>
                <MoveRight size={17} />
                Ubah status
              </button>
            )}
            {main}
          </>
        )
      }
    >
      <div className="wk-group">
        <div className="wk-wrap">
          <StatusBadge status={task.status} />
          <StatusBadge status={task.priority} />
          {editable && canManage && (
            <button className="btn ghost wk-end" onClick={() => open('edit-task', task.id)}>
              <Edit3 size={17} />
              Ubah tugas
            </button>
          )}
        </div>
        <span className="muted small">
          {project.name}
          {task.milestone && ' / ' + task.milestone}
        </span>
        {app.me.id !== task.assignee && editable && task.required && (
          <p className="wk-note">
            Bukti wajib dikirim langsung oleh {user(task.assignee)?.name}. Periksa penugasan jika
            pelaksana berubah.
          </p>
        )}
        {task.createdBy && task.createdAt && (
          <span className="small muted">
            Dibuat oleh {user(task.createdBy)?.name ?? 'mantan anggota'} ·{' '}
            {new Date(task.createdAt).toLocaleDateString('id-ID')}
          </span>
        )}
        {task.description && <p className="wk-text">{task.description}</p>}
        <div className="wk-attributes">
          <span>
            <UserRound size={17} />
            Penanggung jawab
          </span>
          <strong>{user(task.assignee)?.name}</strong>
          <span>
            <CopyCheck size={17} />
            Peninjau
          </span>
          <strong>{user(effectiveReviewer(task))?.name}</strong>
          {task.reviewDue && (
            <>
              <span>
                <CalendarDays size={17} />
                Tenggat tinjauan
              </span>
              <strong>{dateLabel(task.reviewDue)}</strong>
            </>
          )}
          <span>
            <CalendarDays size={17} />
            Tanggal mulai
          </span>
          <strong>{dateLabel(task.start)}</strong>
          <span>
            <Clock3 size={17} />
            Estimasi awal
          </span>
          <strong>{formatHours(task.hours)} jam</strong>
          <span>{task.revisionHours !== undefined ? 'Sisa revisi' : 'Perkiraan sisa'}</span>
          <strong>
            {needsRevision(task) && !remainingHours(task)
              ? 'Belum diestimasi'
              : formatHours(remainingHours(task)) + ' jam'}
          </strong>
          <span>
            <CalendarDays size={17} />
            Tenggat
          </span>
          <strong>{dateLabel(task.due)}</strong>
        </div>
      </div>
      {editable && needsRevision(task) && <RevisionEstimate task={task} />}
      <section className="wk-group">
        <div className="wk-between">
          <h3>Progres</h3>
          <strong>{editable && !pending.length ? progress : task.progress}%</strong>
        </div>
        {editable && !pending.length ? (
          <div className="row">
            <input
              type="range"
              aria-label="Progres tugas"
              min={0}
              max={100}
              value={progress}
              onChange={(e) => changeProgress(Number(e.target.value))}
            />
            <button
              className="btn"
              disabled={progress === task.progress}
              onClick={() => setProgress(app, task, progress)}
            >
              Simpan progres
            </button>
          </div>
        ) : (
          <Meter label="Progres tugas" value={task.progress} />
        )}
        {!needsRevision(task) && (
          <p className="muted small">Perkiraan sisa mengikuti progres dan estimasi awal.</p>
        )}
        {task.required && editable && (
          <p className="muted small">Progres 100% tetap perlu ditinjau lewat bukti.</p>
        )}
      </section>
      {!!task.criteria?.length && (
        <section className="wk-group">
          <h3>Syarat penerimaan</h3>
          <ul>
            {task.criteria.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </section>
      )}
      {(parent || children.length > 0) && (
        <section className="wk-group">
          {parent && (
            <button className="text-link" onClick={() => open('task', parent.id)}>
              Induk · {parent.title}
            </button>
          )}
          {!!children.length && (
            <>
              <h3>
                Subtugas · {children.filter((t) => t.status === 'Terverifikasi').length} dari{' '}
                {children.length} selesai
              </h3>
              {children.map((child) => (
                <button key={child.id} className="wk-between btn" onClick={() => open('task', child.id)}>
                  {child.title}
                  <StatusBadge status={child.status} />
                </button>
              ))}
            </>
          )}
        </section>
      )}
      <section className="wk-group">
        <h3>Ketergantungan</h3>
        {dependencyList(predecessors, 'Tugas pendahulu')}
        {dependencyList(successors, 'Ditunggu oleh')}
        {!predecessors.length && !successors.length && (
          <p className="muted small">Tidak ada tugas yang saling menunggu.</p>
        )}
        {impact.length > successors.length && (
          <p className="muted small">
            Sebanyak {impact.length} tugas terhubung langsung dan tidak langsung.
          </p>
        )}
        {editable && canManage && related.length > 1 && (
          <button className="btn wk-start" onClick={() => setAction('dependencies')}>
            <Link2 size={17} />
            {task.deps.length ? 'Atur ketergantungan' : 'Tambah ketergantungan'}
          </button>
        )}
      </section>
      {(editable || blocked) && (
        <section className="wk-group">
          <h3>Hambatan</h3>
          {blocked && <p className="wk-note">{task.blocker}</p>}
          {editable && (
            <button className="btn wk-start" onClick={() => setAction('block')}>
              <Ban size={17} />
              {blocked ? 'Ubah hambatan' : 'Laporkan hambatan'}
            </button>
          )}
        </section>
      )}
      <section className="wk-group">
        <h3>Bukti</h3>
        {evidence ? (
          <>
            <div className="wk-between">
              <StatusBadge status={evidence.status} />
              <button className="btn ghost" onClick={review}>
                Lihat bukti
                <ChevronRight size={16} />
              </button>
            </div>
            {evidence.note && <p className="wk-note">{evidence.note}</p>}
          </>
        ) : (
          <p className="muted small">{task.required ? 'Belum ada bukti.' : 'Bukti tidak diwajibkan.'}</p>
        )}
        {canSubmit(app, task) && (!task.required || task.status === 'Belum mulai') && (
          <button className="btn wk-start" onClick={() => setAction('submit')}>
            Kirim bukti
          </button>
        )}
      </section>
      <Comments task={task} enabled={!db.archived && isWritable(project) && (canManage || editable)} />
      {canManage && editable && !evidence && !children.length && !successors.length && (
        <button className="btn ghost wk-delete wk-start" onClick={() => setAction('delete')}>
          <Trash2 size={17} />
          Batalkan tugas
        </button>
      )}
    </Sheet>
  )
}

export function WorkSheet() {
  const { sheet, canManage, projects, db, me, project, close, open } = useApp()
  if (!sheet) return null
  const { type, id } = sheet
  const task = db.tasks.find((t) => t.id === id)
  const selected = projects.find((p) => p.id === (task?.projectId ?? id))
  if (type === 'task' && task && selected)
    return <TaskDetail key={task.id} task={task} project={selected} />
  if (
    type === 'edit-task' &&
    task &&
    selected &&
    canManage &&
    canManageProject(me, selected) &&
    isWritable(selected) &&
    !isLocked(task)
  )
    return <TaskEditor initial={selected} existing={task} />
  if (type === 'create-task' && canManage) {
    const initial = id
      ? selected && canManageProject(me, selected) && isWritable(selected)
        ? selected
        : undefined
      : [project, ...projects].find((p) => p && canManageProject(me, p) && isWritable(p))
    if (initial) return <TaskEditor initial={initial} />
    return (
      <Sheet title="Buat tugas" onClose={close}>
        <Empty
          title={id ? 'Proyek ini tidak menerima tugas baru' : 'Belum ada proyek yang berjalan'}
          description={
            id ? 'Pilih proyek aktif dari daftar proyek.' : 'Buat proyek untuk mulai membagi tugas.'
          }
          action={
            <button className="btn primary" onClick={() => open('create-project')}>
              Buat proyek
            </button>
          }
        />
      </Sheet>
    )
  }
  if (type === 'create-project' && canCreateProject(me, db)) return <ProjectEditor colleagueId={id} />
  if (type === 'edit-project' && canManage && selected && canManageProject(me, selected)) {
    if (selected.status === 'Diarsipkan')
      return (
        <Sheet title="Proyek diarsipkan" onClose={close}>
          <p>
            Pulihkan proyek dari daftar proyek sebelum melanjutkan draf. Isian Anda tetap tersimpan di
            tab ini.
          </p>
        </Sheet>
      )
    return <ProjectEditor existing={selected} />
  }
  if (!['task', 'edit-task', 'create-task', 'edit-project', 'create-project'].includes(type)) return null
  return (
    <Sheet title="Tidak tersedia" onClose={close}>
      <Empty
        title="Data tidak ditemukan atau akses dibatasi"
        action={
          <button className="btn" onClick={close}>
            Tutup
          </button>
        }
      />
    </Sheet>
  )
}

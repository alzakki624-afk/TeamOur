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
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useApp } from '../app'
import { ago, dateLabel, type Project, type Task } from '../model'
import { Avatar, Empty, Sheet } from '../ui'
import { affected } from '../insights/engine'
import { Meter, StatusBadge } from './Controls'
import { ProjectEditor, TaskEditor } from './Editors'
import { TaskAction, type Action } from './TaskActions'
import { useDraft } from './Draft'
import { canSubmit, canWork, isLocked, isWritable, move, setProgress, waitingOn } from './workflow'

function Comments({ task, enabled }: { task: Task; enabled: boolean }) {
  const { db, me, save } = useApp()
  const autosave = useDraft('comment.' + task.id, () => ({ text: '' }))
  const text = autosave.draft.text
  const people = db.users.filter(
    (u) => db.projects.find((p) => p.id === task.projectId)?.members.includes(u.id) && u.id !== me.id,
  )
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!text.trim() || !enabled) return
    if (
      save(
        (draft) => {
          const item = draft.tasks.find((t) => t.id === task.id)!
          item.updated = Date.now()
          item.comments.push({ userId: me.id, text: text.trim(), at: item.updated })
        },
        {
          kind: 'Tugas',
          projectId: task.projectId,
          taskId: task.id,
          text:
            'menambahkan catatan pada ' +
            task.title +
            ' ' +
            people
              .filter((person) => text.toLowerCase().includes('@' + person.name.toLowerCase()))
              .map((person) => '@' + person.name)
              .join(' '),
        },
        'Catatan ditambahkan.',
      )
    )
      autosave.clear()
  }
  return (
    <section className="wk-group">
      <h3>Catatan ({task.comments.length})</h3>
      {task.comments.map((c) => {
        const user = [...db.users, ...(db.formerUsers ?? [])].find((u) => u.id === c.userId)
        return (
          <div className="wk-comment" key={c.at}>
            <Avatar user={user} size={32} />
            <div>
              <strong>{user?.name}</strong> <span className="muted small">{ago(c.at)}</span>
              <p>{c.text}</p>
            </div>
          </div>
        )
      })}
      {enabled && (
        <form className="wk-group" onSubmit={submit}>
          {autosave.banner}
          <div className="row">
            <input
              aria-label="Tulis catatan"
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
                  onClick={() => autosave.patch({ text: text + user.name + ' ' })}
                >
                  @{user.name}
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

function TaskDetail({ task, project }: { task: Task; project: Project }) {
  const app = useApp()
  const { db, close, open, canManage, go } = app
  const [action, setAction] = useState<Action>()
  const [progress, changeProgress] = useState(task.progress)
  useEffect(() => changeProgress(task.progress), [task.progress, task.status])
  const related = useMemo(
    () => db.tasks.filter((t) => t.projectId === task.projectId),
    [db.tasks, task.projectId],
  )
  const impact = useMemo(() => affected(related, task.id), [related, task.id])
  if (action)
    return <TaskAction task={task} action={action} cancel={() => setAction(undefined)} close={close} />
  const user = (id: string) => [...db.users, ...(db.formerUsers ?? [])].find((u) => u.id === id)
  const predecessors = related.filter((t) => task.deps.includes(t.id))
  const successors = related.filter((t) => t.deps.includes(task.id))
  const evidence = db.evidence.find((e) => e.taskId === task.id)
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
          {task.status === 'Ditinjau' && app.me.id === task.reviewer ? 'Tinjau bukti' : 'Lihat bukti'}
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
          Mulai tugas
          <ArrowRight size={16} />
        </button>
      )
    if (!task.required)
      return (
        <button className="btn primary" onClick={() => move(app, task, 'Terverifikasi')}>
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
                Pindahkan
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
          <strong>{user(task.reviewer)?.name}</strong>
          <span>
            <Clock3 size={17} />
            Estimasi
          </span>
          <strong>{task.hours} jam</strong>
          <span>
            <CalendarDays size={17} />
            Tenggat
          </span>
          <strong>{dateLabel(task.due)}</strong>
        </div>
      </div>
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
        {task.required && editable && (
          <p className="muted small">Progres 100% tetap perlu ditinjau lewat bukti.</p>
        )}
      </section>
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
      <Comments task={task} enabled={isWritable(project) && (canManage || editable)} />
      {canManage && editable && !evidence && !successors.length && (
        <button className="btn ghost wk-delete wk-start" onClick={() => setAction('delete')}>
          <Trash2 size={17} />
          Batalkan tugas
        </button>
      )}
    </Sheet>
  )
}

export function WorkSheet() {
  const { sheet, canManage, projects, db, project, close, open } = useApp()
  if (!sheet) return null
  const { type, id } = sheet
  const task = db.tasks.find((t) => t.id === id)
  const selected = projects.find((p) => p.id === (task?.projectId ?? id))
  if (type === 'task' && task && selected)
    return <TaskDetail key={task.id} task={task} project={selected} />
  if (type === 'edit-task' && task && selected && canManage && isWritable(selected) && !isLocked(task))
    return <TaskEditor initial={selected} existing={task} />
  if (type === 'create-task' && canManage) {
    const initial = id
      ? selected && isWritable(selected)
        ? selected
        : undefined
      : [project, ...projects].find((p) => p && isWritable(p))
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
  if (type === 'create-project' && canManage) return <ProjectEditor />
  if (type === 'edit-project' && canManage && selected) return <ProjectEditor existing={selected} />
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

import { useMemo } from 'react'
import { FilePenLine, CloudOff } from 'lucide-react'
import { useApp } from '../app'
import { canCreateProject, canManageProject, effectiveReviewer, type Session } from '../model'
import { useSyncCenter } from '../access/SharedAccess'
import { shared } from '../shared'
import { localMemberLabel } from '../access/localAccounts'
import { draftsInTab, type LocalDraft } from './pending'

const taskActions: Record<string, string> = {
  comment: 'Komentar',
  evidence: 'Kirim bukti',
  deps: 'Prasyarat',
  move: 'Pindahkan tugas',
  block: 'Hambatan',
  delete: 'Batalkan tugas',
}

type Destination = { label: string; name?: string; viaTask?: boolean; resume?: () => void }

function destination({ purpose, name }: LocalDraft, app: Session): Destination | undefined {
  const { db, me, projects, canManage, go, open } = app
  const [kind, id, projectId] = purpose.split('.')
  const owner = me.role === 'Owner'
  const active = !db.archived
  if (kind === 'decision') {
    const r = db.requests?.find((r) => r.id === id && !r.result)
    if (!r || (!owner && r.by !== me.id && !(r.type === 'Serah terima' && r.to === me.id))) return
    return {
      label: r.type === 'Cuti' ? 'Keputusan jadwal' : 'Serah terima',
      name: db.users.find((u) => u.id === r.by)?.name,
      resume: active ? () => go('workspace', 'req-' + r.id) : undefined,
    }
  }
  if (kind === 'space' && owner && (id === 'edit' || (id === 'new' && !shared)))
    return {
      label: id === 'new' ? 'Buat ruang kerja' : 'Pengaturan ruang',
      name,
      resume: () => go('workspace', id === 'new' ? '~create' : '~edit'),
    }
  if (kind === 'member' && owner && (id === 'new' || db.users.some((u) => u.id === id)))
    return {
      label: id === 'new' ? (shared ? 'Tambah anggota' : localMemberLabel) : 'Edit anggota',
      name,
      resume: active ? () => go('workspace', id === 'new' ? '~invite' : id) : undefined,
    }
  if (
    kind === 'project' &&
    (id === 'new'
      ? canCreateProject(me, db)
      : projects.some((p) => p.id === id && canManageProject(me, p)))
  )
    return {
      label: id === 'new' ? 'Buat proyek' : 'Edit proyek',
      name,
      resume: active
        ? () => (id === 'new' ? open('create-project') : open('edit-project', id))
        : undefined,
    }
  if (kind === 'task' && id === 'new' && canManage) {
    const project = projects.find((p) => p.id === projectId)
    if (!project || !canManageProject(me, project)) return
    return {
      label: 'Buat tugas di ' + project.name,
      name,
      resume:
        active && ['Aktif', 'Perencanaan'].includes(project.status)
          ? () => open('create-task', project.id)
          : undefined,
    }
  }
  if (kind === 'evaluation') {
    const p = projects.find((p) => p.id === id)
    if (!p || !canManageProject(me, p)) return
    return {
      label: 'Evaluasi proyek',
      name: p.name,
      resume:
        active && !['Diarsipkan', 'Ditunda'].includes(p.status)
          ? () => {
              app.selectProject(id)
              go('reports', 'review')
            }
          : undefined,
    }
  }
  if (kind === 'risk-review' || kind === 'recovery') {
    const risk = db.risks[id]
    const p = projects.find((p) => p.id === risk?.projectId)
    if (!p || !canManageProject(me, p)) return
    return {
      label: kind === 'recovery' ? 'Rencana pemulihan' : 'Tinjau risiko',
      name: risk.title,
      resume:
        active && ['Aktif', 'Perencanaan'].includes(p.status)
          ? () => {
              app.selectProject(p.id)
              go('risks', (kind === 'recovery' ? 'plan_' : '') + id)
            }
          : undefined,
    }
  }
  const review = ['review', 'correction', 'version-note'].includes(kind)
    ? db.evidence.find((item) => item.id === id)
    : undefined
  const task = db.tasks.find((item) => item.id === (review?.taskId ?? id))
  if (!task) return
  const project = projects.find((p) => p.id === task.projectId)
  if (!project) return
  const writable = active && ['Aktif', 'Perencanaan'].includes(project.status)
  if (kind === 'task' && canManage && canManageProject(me, project))
    return {
      label: 'Edit tugas',
      name: name || task.title,
      resume:
        writable && !['Ditinjau', 'Terverifikasi'].includes(task.status)
          ? () => open('edit-task', task.id)
          : undefined,
    }
  if (review && (kind === 'correction' || kind === 'version-note')) {
    if (kind === 'correction' && (task.reviewer !== me.id || !canManageProject(me, project))) return
    if (kind === 'version-note' && !(task.assignee === me.id || canManageProject(me, project))) return
    return {
      label: kind === 'correction' ? 'Koreksi persetujuan' : 'Catatan versi',
      name: task.title,
      resume:
        writable && (kind !== 'correction' || review.status === 'Diterima')
          ? () => go('evidence', task.id + '~' + review.id)
          : undefined,
    }
  }
  if (review && effectiveReviewer(task, review.id) === me.id)
    return {
      label: 'Tinjau bukti',
      name: task.title,
      resume:
        writable && review.status === 'Menunggu'
          ? () => go('evidence', task.id + '~' + review.id)
          : undefined,
    }
  if (
    Object.hasOwn(taskActions, kind) &&
    ((canManage && canManageProject(me, project)) || task.assignee === me.id)
  )
    return {
      label: taskActions[kind],
      name: task.title,
      viaTask: true,
      resume: writable ? () => open('task', task.id) : undefined,
    }
}

export function DraftCenter() {
  const app = useApp()
  const sync = useSyncCenter()
  const drafts = useMemo(() => {
    try {
      return draftsInTab(sessionStorage, app.db.id, app.me.id)
    } catch {
      return null
    }
  }, [app.sheet, app.db.id, app.me.id])
  const visible = drafts?.flatMap((draft) => {
    const target = destination(draft, app)
    return target ? [{ ...draft, ...target }] : []
  })
  return (
    <section className="card stack">
      <h2>Perubahan belum tersimpan</h2>
      {sync && (
        <div className="cm-reset">
          <p>
            {sync.count
              ? sync.count + ' perubahan belum dikonfirmasi server.'
              : sync.issue || 'Tidak ada perubahan yang tertunda di server.'}
          </p>
          <button className="btn" onClick={sync.open}>
            {sync.count > 0 && <CloudOff size={18} />}
            Periksa sinkronisasi
          </button>
        </div>
      )}
      <p className="small muted">
        {!visible
          ? 'Draf tidak dapat dibaca. Periksa izin penyimpanan peramban.'
          : visible.length
            ? visible.length + ' draf untuk akun Anda di ' + app.db.name + '. Draf hanya ada di tab ini.'
            : 'Tidak ada draf yang dapat dilanjutkan di tab ini.'}
      </p>
      {visible?.map(({ key, label, name, at, resume, viaTask }) => (
        <div className="cm-reset cm-inset" key={key}>
          <div>
            <strong>{label}</strong>
            {name && <p>{name}</p>}
            <p className="small muted">
              {new Date(at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
              {viaTask && resume && ' · Pilih ' + label.toLocaleLowerCase('id') + ' di rincian tugas.'}
            </p>
          </div>
          {resume ? (
            <button
              className="btn"
              onClick={resume}
              aria-label={'Lanjutkan draf ' + label + (name ? ' ' + name : '')}
            >
              <FilePenLine size={18} />
              {viaTask ? 'Buka tugas' : 'Lanjutkan'}
            </button>
          ) : (
            <span className="small muted">Tidak dapat diedit saat ini</span>
          )}
        </div>
      ))}
    </section>
  )
}

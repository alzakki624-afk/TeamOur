import type { Evidence, Priority, Project, Session, Status, Task, User } from '../model'
import { uid } from '../model'
import { affected } from '../insights/engine'

export const priorities: Priority[] = ['Rendah', 'Sedang', 'Tinggi', 'Kritis']
export const stages: Status[] = [
  'Belum mulai',
  'Dikerjakan',
  'Terhambat',
  'Ditinjau',
  'Perlu revisi',
  'Terverifikasi',
]
export const phases: Project['status'][] = ['Perencanaan', 'Aktif', 'Ditunda', 'Selesai']

export const isLocked = (task: Task) => task.status === 'Ditinjau' || task.status === 'Terverifikasi'
export const isWritable = (project: Project) => !['Diarsipkan', 'Selesai'].includes(project.status)
export const canWork = (s: Session, task: Task) =>
  (s.canManage || task.assignee === s.me.id) &&
  s.projects.some((p) => p.id === task.projectId && isWritable(p))

export function waitingOn(tasks: Task[], task: Task) {
  return tasks.filter((t) => task.deps.includes(t.id) && t.status !== 'Terverifikasi')
}

export const needsRevision = (task: Task) => task.status === 'Perlu revisi' || !!task.revisionPending

export function canReview(s: Session, task: Task, evidence: Evidence) {
  return (
    s.canManage &&
    s.me.id === task.reviewer &&
    s.me.id !== task.assignee &&
    evidence.userId !== s.me.id &&
    canWork(s, task) &&
    evidence.taskId === task.id &&
    task.status === 'Ditinjau' &&
    evidence.status === 'Menunggu'
  )
}

export function canSubmit(s: Session, task: Task) {
  return (
    canWork(s, task) &&
    task.assignee === s.me.id &&
    !isLocked(task) &&
    !transitionError(s.db.tasks, task, 'Ditinjau')
  )
}

export type Issue = { field: keyof Task | keyof Project | 'url' | 'note'; message: string }

function validateDates({ start, due }: Pick<Project, 'start' | 'due'>): Issue | undefined {
  if (!start) return { field: 'start', message: 'Pilih tanggal mulai.' }
  if (!due) return { field: 'due', message: 'Pilih tenggat.' }
  if (start > due) return { field: 'due', message: 'Tenggat tidak boleh lebih awal dari tanggal mulai.' }
}

export function validateProject(project: Project, users: User[], tasks: Task[]): Issue | undefined {
  if (!project.name.trim()) return { field: 'name', message: 'Isi nama proyek.' }
  const dates = validateDates(project)
  if (dates) return dates
  if (!users.some((u) => u.id === project.manager && u.role !== 'Member'))
    return { field: 'manager', message: 'Pilih pengelola proyek.' }
  if (!project.members.includes(project.manager))
    return { field: 'members', message: 'Pengelola harus menjadi anggota proyek.' }
  if (project.members.some((id) => !users.some((u) => u.id === id)))
    return { field: 'members', message: 'Periksa kembali daftar anggota.' }
  if (new Set(project.milestones).size !== project.milestones.length)
    return { field: 'milestones', message: 'Nama setiap tahap harus berbeda.' }
  const work = tasks.filter((t) => t.projectId === project.id)
  if (
    work.some(
      (t) =>
        t.status !== 'Terverifikasi' &&
        (!project.members.includes(t.assignee) || !project.members.includes(t.reviewer)),
    )
  )
    return {
      field: 'members',
      message: 'Pindahkan tanggung jawab tugas dan peninjauan sebelum mengeluarkan anggota.',
    }
  if (work.some((t) => t.milestone && !project.milestones.includes(t.milestone)))
    return { field: 'milestones', message: 'Pindahkan tugas ke tahap lain sebelum menghapus tahap ini.' }
  if (project.status === 'Selesai' && !work.length)
    return { field: 'status', message: 'Tambahkan dan selesaikan tugas dahulu.' }
  if (project.status === 'Selesai' && work.some((t) => t.status !== 'Terverifikasi'))
    return { field: 'status', message: 'Verifikasi semua tugas sebelum menyelesaikan proyek.' }
}

export function validateTask(
  task: Task,
  project: Project,
  users: User[],
  tasks: Task[],
): Issue | undefined {
  if (!isWritable(project) || project.id !== task.projectId)
    return { field: 'projectId', message: 'Pilih proyek yang masih berjalan.' }
  if (!task.title.trim()) return { field: 'title', message: 'Isi judul tugas.' }
  if (!project.members.includes(task.assignee))
    return { field: 'assignee', message: 'Pilih penanggung jawab dari anggota proyek.' }
  const saved = tasks.find((t) => t.id === task.id)
  if (saved && needsRevision(saved) && !task.required)
    return { field: 'required', message: 'Kewajiban bukti tetap berlaku selama revisi.' }
  if (task.assignee === task.reviewer && task.required)
    return { field: 'reviewer', message: 'Pilih peninjau yang berbeda dari penanggung jawab.' }
  if (task.milestone && !project.milestones.includes(task.milestone))
    return { field: 'milestone', message: 'Tahap ini tidak tersedia di proyek yang dipilih.' }
  if (
    !project.members.includes(task.reviewer) ||
    !users.some((u) => u.id === task.reviewer && u.role !== 'Member')
  )
    return { field: 'reviewer', message: 'Pilih peninjau dengan peran Owner atau Project Manager.' }
  const dates = validateDates(task)
  if (dates) return dates
  if (!Number.isFinite(task.hours) || task.hours <= 0)
    return { field: 'hours', message: 'Isi estimasi lebih dari 0 jam.' }
  if (task.deps.includes(task.id))
    return { field: 'deps', message: 'Tugas tidak bisa menunggu dirinya sendiri.' }
  const related = tasks.filter((t) => t.projectId === task.projectId)
  if (related.filter((t) => task.deps.includes(t.id)).length !== task.deps.length)
    return { field: 'deps', message: 'Pilih tugas pendahulu yang berbeda dari proyek ini.' }
  if (affected(related, task.id).some((t) => task.deps.includes(t.id)))
    return {
      field: 'deps',
      message: 'Tidak bisa disimpan. Ketergantungan ini membuat lingkaran antar tugas.',
    }
  if (
    (task.status === 'Dikerjakan' || needsRevision(task) || task.progress > 0) &&
    waitingOn(related, task).length
  )
    return {
      field: 'deps',
      message:
        'Tugas ini sudah berjalan. Pilih pendahulu yang sudah selesai agar progres tidak terkunci.',
    }
}

export function validateLink(value: string) {
  if (!value.startsWith('https://')) return 'Tautan harus diawali https://'
  try {
    const url = new URL(value)
    if (!url.username && !url.password && url.hostname && !/\s/.test(value)) return
  } catch {
    // Show a consistent message for malformed and incomplete links.
  }
  return 'Periksa kembali alamat tautan bukti.'
}

function update(s: Session, task: Task, next: Partial<Task>, text: string, success: string) {
  if (!canWork(s, task) || isLocked(task)) return false
  return s.save(
    (draft) => {
      const stored = draft.tasks.find((t) => t.id === task.id)
      if (stored) Object.assign(stored, next, { updated: Date.now() })
    },
    { kind: 'Tugas', taskId: task.id, projectId: task.projectId, text },
    success,
  )
}

function reject(s: Session, error: string) {
  s.toast(error, true)
  return false
}

export function transitionError(tasks: Task[], task: Task, status: Status, updatingProgress = false) {
  if (isLocked(task)) return 'Tugas yang ditinjau atau terverifikasi tidak bisa dipindahkan.'
  if (!updatingProgress && status === 'Dikerjakan' && task.status === 'Perlu revisi')
    return 'Perbarui progres atau kirim ulang bukti untuk ditinjau.'
  if (status === 'Perlu revisi') return 'Minta revisi melalui Pusat bukti.'
  if (status === 'Ditinjau' && task.status === 'Terhambat')
    return 'Selesaikan hambatan sebelum mengirim bukti.'
  if (status === 'Ditinjau' && task.assignee === task.reviewer)
    return 'Minta pengelola menunjuk peninjau lain sebelum mengirim bukti.'
  if (status === 'Terverifikasi' && task.status === 'Terhambat')
    return 'Selesaikan hambatan sebelum menutup tugas.'
  if (needsRevision(task) && (status === 'Terverifikasi' || status === 'Belum mulai'))
    return 'Tugas ini masih perlu revisi. Kirim ulang bukti untuk ditinjau.'
  if (status === 'Terverifikasi' && task.required) return 'Tidak bisa diverifikasi. Bukti belum dikirim.'
  if (status === 'Belum mulai' && task.progress > 0)
    return 'Ubah progres ke 0% sebelum memindahkan tugas ke Belum mulai.'
  const waiting = waitingOn(tasks, task)
  if (waiting.length && status !== 'Terhambat' && status !== 'Belum mulai')
    return 'Tunggu verifikasi ' + waiting.map((t) => t.title).join(', ') + ' dahulu.'
}

export function move(s: Session, task: Task, status: Status, blocker?: string) {
  const error = transitionError(s.db.tasks, task, status)
  if (error) return reject(s, error)
  if (status === 'Ditinjau') return reject(s, 'Kirim bukti agar tugas bisa ditinjau.')
  if (status === 'Terhambat' && !blocker?.trim()) return reject(s, 'Jelaskan hambatan yang Anda temui.')
  const revised = needsRevision(task)
  if (revised && status === 'Dikerjakan') status = 'Perlu revisi'
  const text =
    status === 'Terhambat'
      ? `menandai ${task.title} terhambat: ${blocker}`
      : `memindahkan ${task.title} ke ${status}`
  return update(
    s,
    task,
    {
      status,
      blocker,
      revisionPending: revised,
      verifiedAt: status === 'Terverifikasi' ? Date.now() : undefined,
      progress: status === 'Terverifikasi' ? 100 : task.progress,
    },
    text,
    'Status tugas diperbarui.',
  )
}

export function setProgress(s: Session, task: Task, progress: number) {
  if (!Number.isFinite(progress) || progress < 0 || progress > 100)
    return reject(s, 'Isi progres antara 0 dan 100%.')
  const status = task.status === 'Terhambat' ? task.status : 'Dikerjakan'
  const error = transitionError(s.db.tasks, task, status, true)
  if (error) return reject(s, error)
  return update(
    s,
    task,
    { progress, status: status === 'Dikerjakan' && needsRevision(task) ? 'Perlu revisi' : status },
    `memperbarui ${task.title} ke ${progress}%`,
    'Progres disimpan.',
  )
}

export function submitEvidence(
  s: Session,
  task: Task,
  data: Pick<Evidence, 'type' | 'url' | 'description' | 'attachment'>,
) {
  if (!canWork(s, task) || isLocked(task)) return reject(s, 'Bukti tidak bisa dikirim untuk tugas ini.')
  if (s.me.id !== task.assignee)
    return reject(s, 'Hanya penanggung jawab tugas yang dapat mengirim bukti.')
  if (task.status === 'Terhambat') return reject(s, 'Selesaikan hambatan sebelum mengirim bukti.')
  if (
    data.attachment &&
    (!/^data:(image\/(png|jpeg|webp)|application\/pdf);base64,[\w+/]+=*$/.test(data.attachment.data) ||
      data.attachment.data.length > 350000)
  )
    return reject(s, 'Berkas tidak sesuai format atau melebihi batas ukuran.')
  const error =
    transitionError(s.db.tasks, task, 'Ditinjau') ||
    ((!data.attachment || data.url) && validateLink(data.url))
  if (error) return reject(s, error)
  if (!data.description.trim()) return reject(s, 'Jelaskan hasil pekerjaan Anda.')
  const at = Date.now()
  return s.save(
    (draft) => {
      draft.evidence.unshift({
        ...data,
        id: uid(),
        userId: s.me.id,
        taskId: task.id,
        at,
        status: 'Menunggu',
        priorProgress: task.progress,
      })
      const stored = draft.tasks.find((t) => t.id === task.id)!
      Object.assign(stored, { status: 'Ditinjau', progress: 100, updated: at, revisionPending: false })
    },
    { kind: 'Bukti', taskId: task.id, projectId: task.projectId, text: 'mengirim bukti ' + task.title },
    'Bukti dikirim untuk ditinjau.',
  )
}

export function review(s: Session, task: Task, evidence: Evidence, revision?: string) {
  const active = s.db.tasks.find((t) => t.id === task.id)
  const current = s.db.evidence.find((e) => e.id === evidence.id)
  if (!active || !current || !canReview(s, active, current))
    return reject(s, 'Hanya peninjau yang ditunjuk selain pengirim yang dapat memutuskan.')
  const revise = revision !== undefined
  if (revise && !revision.trim()) return reject(s, 'Tulis alasan revisi.')
  const at = Date.now()
  return s.save(
    (draft) => {
      const stored = draft.evidence.find((e) => e.id === evidence.id)!
      Object.assign(stored, {
        status: revise ? 'Perlu revisi' : 'Diterima',
        reviewer: s.me.id,
        note: revision?.trim(),
        reviewedAt: at,
      })
      const current = draft.tasks.find((t) => t.id === task.id)!
      Object.assign(current, {
        status: revise ? 'Perlu revisi' : 'Terverifikasi',
        revisionPending: revise,
        verifiedAt: revise ? undefined : at,
        progress: revise ? (stored.priorProgress ?? task.progress) : 100,
        updated: at,
      })
    },
    {
      kind: 'Bukti',
      taskId: task.id,
      projectId: task.projectId,
      text: (revise ? 'meminta revisi ' : 'menyetujui bukti ') + task.title,
    },
    revise ? 'Permintaan revisi dikirim.' : 'Bukti ' + task.title + ' disetujui.',
  )
}

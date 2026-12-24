import { shared } from '../shared'
import { encodedLimit, localAttachmentLimit, privateAttachmentLimit } from '../limits'
import {
  canManageProject,
  effectiveReviewer,
  formatHours,
  uid,
  today,
  type Evidence,
  type Priority,
  type Project,
  type Session,
  type Status,
  type Task,
  type User,
} from '../model'
import { needsRevision, validRevisionHours } from './revision'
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
export const isWritable = (project: Project) => ['Perencanaan', 'Aktif'].includes(project.status)
export const canWork = (s: Session, task: Task) =>
  !s.db.archived &&
  s.projects.some(
    (p) =>
      p.id === task.projectId &&
      isWritable(p) &&
      ((s.canManage && canManageProject(s.me, p)) || task.assignee === s.me.id),
  )

export function waitingOn(tasks: Task[], task: Task) {
  return tasks.filter((t) => task.deps.includes(t.id) && t.status !== 'Terverifikasi')
}

export { needsRevision }

export function latestSubmission(items: Evidence[], taskId: string) {
  let latest: Evidence | undefined
  for (const item of items) {
    if (item.taskId === taskId && (!latest || item.at > latest.at)) latest = item
  }
  return latest
}

export function evidenceQueue(
  tasks: Task[],
  items: Evidence[],
  target?: string,
  version?: string,
  sender?: string,
) {
  const scope = new Set(tasks.map((t) => t.id))
  const evidence = items
    .filter((e) => scope.has(e.taskId) && (!sender || e.userId === sender))
    .sort((a, b) => b.at - a.at)
  const seen = new Set<string>()
  const latest = evidence.filter((e) => !seen.has(e.taskId) && seen.add(e.taskId))
  const deadline = new Map(tasks.map((t) => [t.id, t.reviewDue ?? t.due]))
  latest.sort((a, b) => {
    if (a.status === 'Menunggu' && b.status === 'Menunggu')
      return deadline.get(a.taskId)!.localeCompare(deadline.get(b.taskId)!) || a.at - b.at
    return Number(b.status === 'Menunggu') - Number(a.status === 'Menunggu')
  })
  const initial = evidence.find((e) => e.taskId === target && (!version || e.id === version))
  return { evidence, latest, initial }
}

export function canReview(s: Session, task: Task, evidence: Evidence) {
  return (
    s.canManage &&
    s.me.id === effectiveReviewer(task, evidence.id) &&
    s.projects.some((p) => p.id === task.projectId && p.members.includes(s.me.id)) &&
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

export type Issue = { field: keyof Task | keyof Project | 'url' | 'note' | 'preview'; message: string }

function validateDates({ start, due }: Pick<Project, 'start' | 'due'>): Issue | undefined {
  if (!start) return { field: 'start', message: 'Pilih tanggal mulai.' }
  if (!due) return { field: 'due', message: 'Pilih tenggat.' }
  if (start > due) return { field: 'due', message: 'Tenggat tidak boleh lebih awal dari tanggal mulai.' }
}

export const taskEnd = (task: Task) =>
  [
    task.due,
    task.reviewDue ?? '',
    task.delegation && task.delegation.until >= today() ? task.delegation.until : '',
  ]
    .sort()
    .at(-1)!

export function validReviewer(user: User, project: Project) {
  return !user.pending && project.members.includes(user.id) && canManageProject(user, project)
}

export function projectData(project: Project, existing?: Project): Project {
  const memberRoles = Object.fromEntries(
    Object.entries(project.memberRoles ?? {}).filter(([id]) => project.members.includes(id)),
  )
  return {
    ...project,
    memberRoles,
    memberOnly: project.memberOnly?.filter(
      (id) => project.members.includes(id) && id !== project.manager,
    ),
    closedManager:
      project.status === 'Selesai'
        ? (existing?.closedManager ??
          (existing?.status === 'Selesai' ? existing.manager : project.manager))
        : undefined,
  }
}

export function validateProject(project: Project, users: User[], tasks: Task[]): Issue | undefined {
  if (!project.name.trim()) return { field: 'name', message: 'Isi nama proyek.' }
  const dates = validateDates(project)
  if (dates) return dates
  if (!project.members.includes(project.manager))
    return { field: 'members', message: 'Pengelola harus menjadi anggota proyek.' }
  if (!users.some((u) => u.id === project.manager && validReviewer(u, project)))
    return { field: 'manager', message: 'Pilih pengelola proyek.' }
  if (project.members.some((id) => !users.some((u) => u.id === id)))
    return { field: 'members', message: 'Periksa kembali daftar anggota.' }
  if (new Set(project.milestones).size !== project.milestones.length)
    return { field: 'milestones', message: 'Nama setiap tahap harus berbeda.' }
  const work = tasks.filter((t) => t.projectId === project.id)
  const early = work.filter((t) => t.start < project.start)
  const late = work.filter((t) => taskEnd(t) > project.due)
  if (early.length)
    return {
      field: 'start',
      message:
        early.length +
        ' tugas mulai lebih awal, termasuk ' +
        early[0].title +
        '. Majukan tanggal proyek.',
    }
  if (late.length)
    return {
      field: 'due',
      message:
        late.length +
        ' tugas atau tinjauan melewati tenggat, termasuk ' +
        late[0].title +
        '. Mundurkan tenggat proyek.',
    }
  if (
    work.some(
      (t) =>
        t.status === 'Ditinjau' &&
        t.delegation &&
        t.delegation.until >= today() &&
        !users.some((u) => u.id === t.delegation?.to && validReviewer(u, project)),
    )
  )
    return {
      field: 'members',
      message: 'Tarik atau alihkan tinjauan sementara sebelum mengeluarkan peninjau pengganti.',
    }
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
  if (
    !project.members.includes(task.assignee) ||
    !users.some((u) => u.id === task.assignee && !u.pending)
  )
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
    !users.some((u) => u.id === task.reviewer && validReviewer(u, project))
  )
    return { field: 'reviewer', message: 'Pilih pemilik atau pengelola aktif sebagai peninjau.' }
  const dates = validateDates(task)
  if (dates) return dates
  if (task.seriesExcept?.includes(task.start))
    return { field: 'start', message: 'Tanggal ini dikecualikan dari seri. Pilih tanggal lain.' }
  if (task.reviewDue && (task.reviewDue < task.due || task.reviewDue > project.due))
    return {
      field: 'reviewDue',
      message: 'Pilih tenggat tinjauan antara tenggat tugas dan akhir proyek.',
    }
  if (task.start < project.start)
    return { field: 'start', message: 'Jadwal tugas dimulai sebelum proyek. Sesuaikan tanggal mulai.' }
  if (task.due > project.due)
    return {
      field: 'due',
      message: 'Tenggat tugas melewati akhir proyek. Sesuaikan jadwal proyek atau tugas.',
    }
  if (
    task.criteria?.length &&
    (!task.required ||
      task.criteria.length > 12 ||
      task.criteria.some((c) => !c.trim() || c.length > 180) ||
      new Set(task.criteria).size !== task.criteria.length)
  )
    return {
      field: 'criteria',
      message:
        'Gunakan hingga 12 syarat berbeda, maksimal 180 karakter per baris, dan aktifkan Wajib bukti.',
    }
  if (task.parentId) {
    const parent = tasks.find((t) => t.id === task.parentId && t.projectId === project.id)
    if (!parent || parent.parentId || parent.id === task.id || tasks.some((t) => t.parentId === task.id))
      return {
        field: 'parentId',
        message: 'Pilih tugas induk dari proyek ini. Subtugas dibatasi satu tingkat.',
      }
    if (parent.id !== saved?.parentId && isLocked(parent))
      return { field: 'parentId', message: 'Tugas induk sudah dikunci.' }
    if (
      task.deps.includes(parent.id) ||
      affected(tasks, parent.id).some((t) => task.deps.includes(t.id))
    )
      return { field: 'deps', message: 'Subtugas tidak boleh menunggu induk atau penerusnya.' }
  }
  if (
    !Number.isFinite(task.hours) ||
    task.hours < 0.01 ||
    Math.abs(task.hours * 100 - Math.round(task.hours * 100)) > 1e-7
  )
    return {
      field: 'hours',
      message: 'Isi estimasi minimal 0,01 jam dengan maksimal dua angka desimal.',
    }
  if (task.deps.includes(task.id))
    return { field: 'deps', message: 'Tugas tidak bisa menunggu dirinya sendiri.' }
  const related = tasks.filter((t) => t.projectId === task.projectId)
  if (task.parentId || related.some((t) => t.parentId)) {
    const graph = new Map([...related, task].map((t) => [t.id, t]))
    const edges = new Map([...graph].map(([id, node]) => [id, [...node.deps]]))
    for (const node of graph.values()) if (node.parentId) edges.get(node.parentId)?.push(node.id)
    const queue = [...(edges.get(task.id) ?? [])],
      seen = new Set<string>()
    while (queue.length) {
      const id = queue.pop()!
      if (id === task.id)
        return { field: 'deps', message: 'Subtugas dan tugas induk tidak boleh saling menunggu.' }
      if (seen.has(id)) continue
      seen.add(id)
      queue.push(...(edges.get(id) ?? []))
    }
  }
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
  if (
    ['Ditinjau', 'Terverifikasi'].includes(status) &&
    tasks.some((t) => t.parentId === task.id && t.status !== 'Terverifikasi')
  )
    return 'Selesaikan seluruh subtugas sebelum menutup atau mengirim bukti induk.'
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
  if (status === 'Terverifikasi' && (task.required || task.criteria?.length))
    return 'Tidak bisa diverifikasi. Bukti belum dikirim.'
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
      startedOn:
        status === 'Belum mulai'
          ? undefined
          : (task.startedOn ?? (status === 'Dikerjakan' ? today() : undefined)),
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
    {
      progress,
      startedOn: task.startedOn ?? today(),
      status: status === 'Dikerjakan' && needsRevision(task) ? 'Perlu revisi' : status,
    },
    `memperbarui ${task.title} ke ${progress}%`,
    'Progres disimpan.',
  )
}

export function setRevisionHours(s: Session, task: Task, hours?: number) {
  if (!needsRevision(task) || !canWork(s, task) || isLocked(task))
    return reject(s, 'Estimasi revisi hanya tersedia untuk tugas yang masih perlu revisi.')
  if (hours !== undefined && !validRevisionHours(hours))
    return reject(s, 'Masukkan 0,01 sampai 9.999,99 jam dengan maksimal dua angka desimal.')
  if (task.revisionHours === hours) return false
  return update(
    s,
    task,
    { revisionHours: hours },
    hours === undefined
      ? 'menghapus estimasi revisi ' + task.title
      : 'memperkirakan sisa revisi ' + task.title + ' selama ' + formatHours(hours) + ' jam',
    hours === undefined ? 'Estimasi revisi dihapus.' : 'Estimasi revisi disimpan.',
  )
}

export function submitEvidence(
  s: Session,
  snapshot: Task,
  data: Pick<Evidence, 'type' | 'url' | 'description' | 'attachment' | 'attachments' | 'criteria'>,
  evidenceId = uid(),
) {
  const task = s.db.tasks.find((t) => t.id === snapshot.id && t.projectId === snapshot.projectId)
  if (
    !task ||
    task.updated !== snapshot.updated ||
    task.reviewer !== snapshot.reviewer ||
    task.assignee !== snapshot.assignee ||
    task.status !== snapshot.status
  )
    return reject(s, 'Tugas sudah berubah. Buka kembali tugas sebelum mengirim bukti.')
  if (
    s.db.evidence.some((e) => e.id === evidenceId || (e.taskId === task.id && e.status === 'Menunggu'))
  )
    return reject(s, 'Kiriman sudah ada. Periksa versi terbaru di Bukti.')
  if (!canWork(s, task) || isLocked(task)) return reject(s, 'Bukti tidak bisa dikirim untuk tugas ini.')
  if (s.me.id !== task.assignee)
    return reject(s, 'Hanya penanggung jawab tugas yang dapat mengirim bukti.')
  if (task.status === 'Terhambat') return reject(s, 'Selesaikan hambatan sebelum mengirim bukti.')
  if ((task.criteria ?? []).some((c) => !data.criteria?.includes(c)))
    return reject(s, 'Periksa semua syarat penerimaan sebelum mengirim bukti.')
  const limit = shared ? privateAttachmentLimit : localAttachmentLimit
  const files = [...(data.attachment ? [data.attachment] : []), ...(data.attachments ?? [])]
  if (
    (data.attachments?.length && !data.attachment) ||
    files.length > 3 ||
    files.reduce((sum, f) => sum + f.size, 0) > limit ||
    files.some(
      (f) =>
        f.size <= 0 ||
        !/^data:(image\/(png|jpeg|webp)|application\/pdf);base64,[\w+/]+=*$/.test(f.data) ||
        f.data.length > encodedLimit(limit),
    )
  )
    return reject(s, 'Pilih hingga 3 berkas dengan total maksimal ' + limit / 1024 + ' KB.')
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
        id: evidenceId,
        criteria: task.criteria,
        userId: s.me.id,
        taskId: task.id,
        at,
        status: 'Menunggu',
        priorProgress: task.progress,
      })
      const stored = draft.tasks.find((t) => t.id === task.id)!
      delete stored.revisionHours
      Object.assign(stored, { status: 'Ditinjau', progress: 100, updated: at, revisionPending: false })
    },
    {
      kind: 'Bukti',
      evidenceId,
      taskId: task.id,
      projectId: task.projectId,
      text: 'mengirim bukti ' + task.title,
    },
    'Bukti dikirim untuk ditinjau.',
  )
}

export function review(
  s: Session,
  task: Task,
  evidence: Evidence,
  revision?: string,
  accepted?: string[],
  refs?: string[],
) {
  const active = s.db.tasks.find((t) => t.id === task.id)
  const current = s.db.evidence.find((e) => e.id === evidence.id)
  if (
    !active ||
    !current ||
    latestSubmission(s.db.evidence, active.id)?.id !== current.id ||
    !canReview(s, active, current)
  )
    return reject(s, 'Hanya peninjau yang ditunjuk selain pengirim yang dapat memutuskan.')
  const revise = revision !== undefined
  const checked = (current.criteria ?? []).filter((c) => accepted?.includes(c))
  if (!revise && checked.length !== (current.criteria?.length ?? 0))
    return reject(s, 'Periksa setiap syarat sebelum menyetujui.')
  if (revise && !revision.trim()) return reject(s, 'Tulis alasan revisi.')
  const at = Date.now()
  return s.save(
    (draft) => {
      const stored = draft.evidence.find((e) => e.id === evidence.id)!
      Object.assign(stored, {
        status: revise ? 'Perlu revisi' : 'Diterima',
        reviewer: s.me.id,
        criterionRefs: current.criteria?.map(
          (_, i) => refs?.[i]?.trim() || 'Seluruh bukti yang dikirim',
        ),
        acceptedCriteria: checked.length || current.criteria?.length ? checked : undefined,
        note: revision?.trim(),
        reviewedAt: at,
      })
      const currentTask = draft.tasks.find((t) => t.id === task.id)!
      delete currentTask.delegation
      Object.assign(currentTask, {
        status: revise ? 'Perlu revisi' : 'Terverifikasi',
        revisionPending: revise,
        verifiedAt: revise ? undefined : at,
        progress: revise ? (stored.priorProgress ?? task.progress) : 100,
        updated: at,
      })
    },
    {
      kind: 'Bukti',
      evidenceId: evidence.id,
      taskId: task.id,
      projectId: task.projectId,
      text: (revise ? 'meminta revisi ' : 'menyetujui bukti ') + task.title,
    },
    revise ? 'Permintaan revisi dikirim.' : 'Bukti ' + task.title + ' disetujui.',
  )
}

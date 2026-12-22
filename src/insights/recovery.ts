import { today, uid, type Change, type Project, type Space, type Task, type User } from '../model'
import { affected, daysBetween, load, risksFor, type Risk } from './engine'

export type Option = {
  title: string
  why: string
  needs: string
  tradeoff: string
  action: string
}

const api: Option[] = [
  {
    title: 'Prioritaskan endpoint kritis',
    why: 'Tim bisa mulai menghubungkan halaman saat bagian utama API sudah siap.',
    needs: 'Daftar endpoint yang dipakai dalam pengujian pertama.',
    tradeoff: 'Pekerjaan endpoint lain mundur.',
    action: 'Sepakati kontrak API',
  },
  {
    title: 'Pakai mock API sementara',
    why: 'Contoh respons memungkinkan pengujian antarmuka sambil menunggu API.',
    needs: 'Contoh respons sukses, kosong, dan gagal.',
    tradeoff: 'Format contoh bisa berbeda dari versi akhir.',
    action: 'Siapkan contoh respons API untuk integrasi',
  },
  {
    title: 'Jadwalkan sesi integrasi',
    why: 'Tim bisa memeriksa format respons dan memperbaiki selisih bersama.',
    needs: 'Sesi pengujian bersama tim frontend dan backend.',
    tradeoff: 'Semua pihak harus hadir pada waktu yang sama.',
    action: 'Uji integrasi frontend dan backend bersama',
  },
]

const general: Option[] = [
  {
    title: 'Periksa hambatan bersama',
    why: 'Penanggung jawab dapat menyepakati bantuan yang dibutuhkan hari ini.',
    needs: 'Catatan kendala dan kesepakatan langkah berikutnya.',
    tradeoff: 'Tim perlu menyisihkan waktu untuk koordinasi.',
    action: 'Tinjau hambatan dan sepakati langkah berikutnya',
  },
  {
    title: 'Pisahkan bagian yang siap',
    why: 'Bagian yang tidak bergantung pada pekerjaan lain bisa berjalan lebih dulu.',
    needs: 'Daftar hasil yang dapat diuji secara mandiri.',
    tradeoff: 'Tim perlu waktu untuk menyatukan hasilnya.',
    action: 'Petakan pekerjaan yang bisa dimulai sekarang',
  },
  {
    title: 'Susun ulang jadwal',
    why: 'Perubahan urutan kerja dapat memberi waktu untuk menuntaskan bagian penting.',
    needs: 'Perkiraan sisa waktu dari setiap penanggung jawab.',
    tradeoff: 'Jadwal tim lain mungkin ikut bergeser.',
    action: 'Sepakati jadwal baru dengan tim terkait',
  },
]

const workload: Option[] = [
  {
    title: 'Tinjau pembagian tugas',
    why: 'Pekerjaan yang masih bisa dibagi dapat ditawarkan ke anggota lain.',
    needs: 'Konfirmasi kesiapan dari anggota yang punya waktu.',
    tradeoff: 'Serah terima membutuhkan waktu tambahan.',
    action: 'Sepakati pembagian ulang tugas',
  },
  {
    title: 'Kurangi cakupan awal',
    why: 'Hasil terpenting lebih mudah dicapai jika detail tambahan ditunda.',
    needs: 'Persetujuan tim tentang batas hasil pertama.',
    tradeoff: 'Ada bagian yang harus dijadwalkan kembali.',
    action: 'Tentukan cakupan prioritas untuk rilis',
  },
  general[2],
]

const proof: Option = {
  title: 'Periksa hasil bersama',
  why: 'Tinjauan singkat membantu pemilik tugas mengetahui bagian yang belum lengkap.',
  needs: 'Contoh hasil yang dapat diterima peninjau.',
  tradeoff: 'Peninjau harus menyediakan waktu tambahan.',
  action: 'Sepakati bukti dan kriteria penerimaan',
}

export function suggestions(risk: Risk, task: Task): Option[] {
  if (risk.category === 'Beban kerja') return workload
  if (risk.category === 'Bukti') return [proof, general[0], general[2]]
  if (risk.category === 'Penugasan') return workload
  const context = [task.description, task.blocker].filter(Boolean).join(' ')
  if (
    /endpoint|autentikasi|kontrak API|integrasi API/i.test(context) &&
    (task.status === 'Terhambat' || risk.category === 'Ketergantungan')
  )
    return api
  if (risk.category === 'Tenggat' && task.progress > 0) return [general[1], general[2], general[0]]
  return general
}

export type FollowUp = Pick<Task, 'title' | 'assignee' | 'due' | 'hours' | 'description'>

export function followUp(project: Project, option: Option, task: Task, index = 0): FollowUp {
  const start = project.start > today() ? project.start : today()
  const last = project.due < task.due ? project.due : task.due
  const days = Math.max(0, Math.min(1 + index, daysBetween(start, last) - 1))
  const due = today(daysBetween(today(), start) + days)
  return {
    title: option.action,
    description: option.needs,
    assignee: project.manager,
    hours: index + 1,
    due,
  }
}

const canonical = (s: string) => s.trim().toLocaleLowerCase('id-ID').replace(/\s+/g, ' ')
export function simulate(db: Space, project: Project, source: Task, input: FollowUp) {
  const tasks = db.tasks.filter((t) => t.projectId === project.id)
  const duplicate = tasks.find(
    (t) => t.status !== 'Terverifikasi' && canonical(t.title) === canonical(input.title),
  )
  const start = project.start > today() ? project.start : today()
  const owner = db.users.find((u) => u.id === (duplicate ?? input).assignee)
  const candidate = duplicate ?? {
    ...source,
    ...input,
    start,
    status: 'Belum mulai' as const,
    progress: 0,
  }
  const added = duplicate ? db : { ...db, tasks: [...db.tasks, candidate] }
  const before = owner && load(db, owner, project)
  const after = owner && load(added, owner, project)
  const freed = tasks.filter(
    (t) =>
      t.status !== 'Terverifikasi' &&
      t.deps.includes(source.id) &&
      !t.deps.some(
        (dep) => dep !== source.id && tasks.some((x) => x.id === dep && x.status !== 'Terverifikasi'),
      ),
  )
  const downstream = affected(
    tasks.filter((t) => t.status !== 'Terverifikasi'),
    source.id,
  ).length
  const verified = tasks.filter((t) => t.status === 'Terverifikasi').length
  const progress = (count: number) => Math.round((verified / Math.max(1, count)) * 100)
  const margin = daysBetween(candidate.due, source.due)
  let problem = ''
  if (!input.title.trim()) problem = 'Tulis judul tugas.'
  else if (duplicate?.id === source.id) problem = 'Gunakan judul yang berbeda dari tugas sumber.'
  else if (!owner || !project.members.includes(owner.id)) problem = 'Pilih anggota proyek.'
  else if (!candidate.due || !Number.isFinite(margin) || candidate.due < start)
    problem = 'Tenggat paling awal adalah tanggal mulai tugas.'
  else if (candidate.due > project.due)
    problem = 'Perbarui jadwal proyek dahulu. Tenggat melewati akhir proyek.'
  else if (margin <= 0 && start < source.due) problem = 'Pilih tanggal sebelum tenggat tugas sumber.'
  else if (!(candidate.hours > 0) || !Number.isFinite(candidate.hours))
    problem = 'Estimasi harus lebih dari 0 jam.'
  else if (duplicate && affected(tasks, source.id).some((t) => t.id === duplicate.id))
    problem = 'Tugas itu masih bergantung pada sumber risiko. Pilih judul lain.'
  const warning = !problem && (margin <= 0 || (!duplicate && after?.overload))
  return {
    candidate,
    owner,
    duplicate,
    margin,
    freed,
    downstream,
    before,
    after,
    problem,
    warning,
    oldProgress: progress(tasks.length),
    newProgress: progress(tasks.length + Number(!duplicate)),
    start,
  }
}

type Decision =
  | {
      action: 'approve'
      option: string
      input: FollowUp
      edited: boolean
      link?: string
      acknowledged?: boolean
    }
  | { action: 'reject' | 'restore'; option: string }
  | { action: 'confirm' | 'reopen' }
  | { action: 'dismiss'; reason: string; reviewOn: string }

export function decisionEvent(risk: Risk, decision: Decision): Change {
  const base = { projectId: risk.projectId, target: 'risks/' + risk.id }
  switch (decision.action) {
    case 'approve':
      return {
        ...base,
        kind: 'Keputusan',
        text:
          (decision.edited ? 'menyesuaikan dan menyetujui ' : 'menyetujui ') +
          decision.option +
          ' untuk ' +
          risk.title +
          (decision.link ? '. Ditautkan ke ' : '. Tugas baru ') +
          decision.input.title.trim(),
      }
    case 'reject':
      return {
        ...base,
        kind: 'Keputusan',
        text: 'menolak opsi ' + decision.option + ' untuk ' + risk.title,
      }
    case 'restore':
      return {
        ...base,
        kind: 'Keputusan',
        text: 'memulihkan opsi ' + decision.option + ' untuk ' + risk.title,
      }
    case 'confirm':
      return { ...base, kind: 'Risiko', text: 'mengonfirmasi risiko ' + risk.title }
    case 'reopen':
      return { ...base, kind: 'Risiko', text: 'membuka kembali risiko ' + risk.title }
    case 'dismiss':
      return {
        ...base,
        kind: 'Keputusan',
        text:
          'menjadwalkan tinjauan ulang ' +
          risk.title +
          ' pada ' +
          decision.reviewOn +
          '. ' +
          decision.reason.trim(),
      }
  }
}

export function applyDecision(db: Space, actor: User, current: Risk, decision: Decision) {
  const project = db.projects.find((p) => p.id === current.projectId)
  const user = db.users.find((u) => u.id === actor.id)
  if (
    !project ||
    !user ||
    user.role === 'Member' ||
    (user.role !== 'Owner' && !project.members.includes(user.id))
  )
    throw new Error('Hanya pengelola proyek yang bisa memutuskan tindakan.')
  const risk = risksFor(db, project).find((r) => r.id === current.id)
  if (!risk || risk.cleared || (risk.status === 'Diabaikan' && decision.action !== 'reopen'))
    throw new Error('Risiko ini sudah ditutup.')
  const now = Date.now()
  const updated = { ...risk, at: now, userId: actor.id }
  switch (decision.action) {
    case 'confirm':
      if (risk.status !== 'Terbuka') throw new Error('Risiko sudah dikonfirmasi.')
      updated.status = 'Dikonfirmasi'
      break
    case 'reopen':
      updated.status = risk.taskId ? 'Tindakan direncanakan' : 'Terbuka'
      updated.reviewOn = undefined
      updated.reason = undefined
      break
    case 'dismiss':
      if (!decision.reason.trim()) throw new Error('Tulis alasan keputusan.')
      if (!decision.reviewOn || decision.reviewOn <= today() || decision.reviewOn > today(28))
        throw new Error('Pilih tanggal tinjau dalam 28 hari ke depan.')
      updated.status = 'Diabaikan'
      updated.reviewOn = decision.reviewOn
      updated.reason = decision.reason.trim()
      break
    case 'reject':
    case 'restore':
      updated.rejected =
        decision.action === 'reject'
          ? [...new Set([...(risk.rejected ?? []), decision.option])]
          : risk.rejected?.filter((value) => value !== decision.option)
      break
    case 'approve': {
      if (risk.taskId && db.tasks.some((t) => t.id === risk.taskId))
        throw new Error('Tugas tindak lanjut sudah dibuat.')
      const { input } = decision
      const source = db.tasks.find((t) => t.id === risk.source)
      if (!source || risk.rejected?.includes(decision.option))
        throw new Error('Periksa kembali opsi ini.')
      const simulation = simulate(db, project, source, input)
      if (simulation.problem) throw new Error(simulation.problem)
      if (simulation.warning && !decision.acknowledged)
        throw new Error('Periksa dampak pada kapasitas dan jadwal dahulu.')
      if (simulation.duplicate?.id !== decision.link)
        throw new Error('Periksa tugas yang sudah ada sebelum menyetujui.')
      updated.status = 'Tindakan direncanakan'
      updated.decision = decision.option
      if (simulation.duplicate) {
        updated.taskId = simulation.duplicate.id
        break
      }
      const reviewers = db.users.filter((u) => project.members.includes(u.id) && u.role !== 'Member')
      const reviewer = reviewers.find((u) => u.id !== input.assignee) ?? reviewers[0]
      if (!reviewer) throw new Error('Pilih pengelola proyek terlebih dahulu.')
      const taskId = uid()
      db.tasks.unshift({
        ...input,
        id: taskId,
        createdAt: now,
        createdBy: user.id,
        title: input.title.trim(),
        reviewer: reviewer.id,
        projectId: project.id,
        start: simulation.start,
        required: reviewer.id !== input.assignee,
        status: 'Belum mulai',
        progress: 0,
        priority: 'Tinggi',
        deps: [],
        updated: now,
        comments: [],
        milestone: db.tasks.find((t) => t.id === risk.source)?.milestone ?? project.milestones[0] ?? '',
      })
      updated.taskId = taskId
      break
    }
  }
  updated.history = [
    ...(risk.history ?? []),
    { at: now, userId: actor.id, text: decisionEvent(risk, decision).text, taskId: updated.taskId },
  ]
  db.risks[risk.id] = updated
}

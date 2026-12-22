import {
  canManageProject,
  effectiveReviewer,
  today,
  uid,
  type Change,
  type Project,
  type Space,
  type Task,
  type User,
} from '../model'
import {
  actionDue,
  affected,
  available,
  completion,
  dailyLoad,
  deadlineAtRisk,
  daysBetween,
  latestEvidence,
  priority,
  remaining,
  workloadWeeks,
  risksFor,
  type Risk,
} from './engine'

export type Option = {
  title: string
  label?: string
  why: string
  needs: string
  tradeoff: string
  action: string
  estimate: number
}

const api: Option[] = [
  {
    title: 'Prioritaskan endpoint kritis',
    label: 'Dahulukan fungsi utama',
    estimate: 1,
    why: 'Tim bisa mulai menghubungkan halaman saat bagian utama API sudah siap.',
    needs: 'Daftar endpoint yang dipakai dalam pengujian pertama.',
    tradeoff: 'Pekerjaan endpoint lain mundur.',
    action: 'Sepakati kontrak API',
  },
  {
    title: 'Pakai mock API sementara',
    label: 'Uji dengan data contoh',
    estimate: 2,
    why: 'Contoh respons memungkinkan pengujian antarmuka sambil menunggu API.',
    needs: 'Contoh respons sukses, kosong, dan gagal.',
    tradeoff: 'Format contoh bisa berbeda dari versi akhir.',
    action: 'Siapkan contoh respons API untuk integrasi',
  },
  {
    title: 'Jadwalkan sesi integrasi',
    label: 'Uji bersama dua tim',
    estimate: 3,
    why: 'Tim bisa memeriksa format respons dan memperbaiki selisih bersama.',
    needs: 'Sesi pengujian bersama tim frontend dan backend.',
    tradeoff: 'Semua pihak harus hadir pada waktu yang sama.',
    action: 'Uji integrasi frontend dan backend bersama',
  },
]

const general: Option[] = [
  {
    title: 'Periksa hambatan bersama',
    estimate: 1,
    why: 'Penanggung jawab dapat menyepakati bantuan yang dibutuhkan hari ini.',
    needs: 'Catatan kendala dan kesepakatan langkah berikutnya.',
    tradeoff: 'Tim perlu menyisihkan waktu untuk koordinasi.',
    action: 'Tinjau hambatan dan sepakati langkah berikutnya',
  },
  {
    title: 'Pisahkan bagian yang siap',
    estimate: 2,
    why: 'Bagian yang tidak bergantung pada pekerjaan lain bisa berjalan lebih dulu.',
    needs: 'Daftar hasil yang dapat diuji secara mandiri.',
    tradeoff: 'Tim perlu waktu untuk menyatukan hasilnya.',
    action: 'Petakan pekerjaan yang bisa dimulai sekarang',
  },
  {
    title: 'Susun ulang jadwal',
    estimate: 1.5,
    why: 'Perubahan urutan kerja dapat memberi waktu untuk menuntaskan bagian penting.',
    needs: 'Perkiraan sisa waktu dari setiap penanggung jawab.',
    tradeoff: 'Jadwal tim lain mungkin ikut bergeser.',
    action: 'Sepakati jadwal baru dengan tim terkait',
  },
]

const workload: Option[] = [
  {
    title: 'Tinjau pembagian tugas',
    estimate: 1,
    why: 'Pekerjaan yang masih bisa dibagi dapat ditawarkan ke anggota lain.',
    needs: 'Konfirmasi kesiapan dari anggota yang punya waktu.',
    tradeoff: 'Serah terima membutuhkan waktu tambahan.',
    action: 'Sepakati pembagian ulang tugas',
  },
  {
    title: 'Kurangi cakupan awal',
    estimate: 2,
    why: 'Hasil terpenting lebih mudah dicapai jika detail tambahan ditunda.',
    needs: 'Persetujuan tim tentang batas hasil pertama.',
    tradeoff: 'Ada bagian yang harus dijadwalkan kembali.',
    action: 'Tentukan cakupan prioritas untuk rilis',
  },
  general[2],
]

const proof: Option = {
  title: 'Periksa hasil bersama',
  estimate: 1,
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

export type FollowUp = Pick<Task, 'title' | 'assignee' | 'due' | 'hours' | 'description'> & {
  link?: string
  recoveryOn?: string
}

export function followUp(project: Project, option: Option, task: Task, _index = 0): FollowUp {
  const start = project.start > today() ? project.start : today()
  const last = project.due < actionDue(task) ? project.due : actionDue(task)
  const days = Math.max(0, Math.min(Math.ceil(option.estimate), daysBetween(start, last) - 1))
  const due = today(daysBetween(today(), start) + days)
  return {
    title: option.action,
    description: option.needs,
    assignee: project.manager,
    hours: option.estimate,
    due,
  }
}

// Forecast only this path. Other work keeps its scheduled capacity and other
// prerequisites keep their dates. Unknown blockers prevent a definite forecast.
export function forecast(db: Space, source: Task, recoveryOn: string) {
  const tasks = db.tasks.filter((t) => t.projectId === source.projectId && t.status !== 'Terverifikasi')
  const path = [
    source,
    ...affected(tasks, source.id, true).sort(
      (a, b) =>
        actionDue(a).localeCompare(actionDue(b)) ||
        priority[b.priority] - priority[a.priority] ||
        a.id.localeCompare(b.id, 'en'),
    ),
  ]
  const ids = new Set(path.map((t) => t.id))
  const busy = { ...db, tasks: db.tasks.filter((t) => !ids.has(t.id)) }
  const reserved = new Map<string, number>()
  const starts = new Map<string, string>()
  const finish = new Map<string, string | null>()
  const pending = new Set(path)
  const now = today()
  const max = today(366)
  while (pending.size) {
    const count = pending.size
    for (const task of pending) {
      const deps = tasks.filter((t) => task.deps.includes(t.id) || t.parentId === task.id)
      if (deps.some((t) => ids.has(t.id) && !finish.has(t.id))) continue
      pending.delete(task)
      const owner = db.users.find((u) => u.id === task.assignee)
      const dates = deps.map((t) =>
        ids.has(t.id)
          ? finish.get(t.id)
          : t.status === 'Terhambat' || actionDue(t) < now
            ? null
            : actionDue(t),
      )
      if (!owner || dates.some((d) => !d) || (task.id !== source.id && task.status === 'Terhambat')) {
        finish.set(task.id, null)
        break
      }
      let offset = Math.max(
        0,
        daysBetween(now, task.startedOn ?? task.start),
        task.id === source.id ? daysBetween(now, recoveryOn) : 0,
        ...dates.map((d) => daysBetween(now, d!) + 1),
      )
      let left = remaining(task)
      let date = today(offset)
      while (left > 1e-6 && date <= max) {
        const key = owner.id + '|' + date
        const free =
          reserved.get(key) ?? Math.max(0, available(owner, date, date) - dailyLoad(busy, owner, date))
        const used = Math.min(left, free)
        if (used > 1e-6 && !starts.has(task.id)) starts.set(task.id, date)
        reserved.set(key, free - used)
        left -= used
        if (left > 1e-6) date = today(++offset)
      }
      finish.set(task.id, date <= max ? date : null)
      break
    }
    if (count === pending.size) break
  }
  return path.map((task) => ({
    task,
    start: starts.get(task.id) ?? finish.get(task.id) ?? null,
    end: finish.get(task.id) ?? null,
  }))
}

const canonical = (s: string) => s.trim().toLocaleLowerCase('id-ID').replace(/\s+/g, ' ')
export function simulate(db: Space, project: Project, source: Task, input: FollowUp) {
  const tasks = db.tasks.filter((t) => t.projectId === project.id)
  const matches = tasks.filter(
    (t) => t.status !== 'Terverifikasi' && canonical(t.title) === canonical(input.title),
  )
  const duplicate = input.link ? matches.find((t) => t.id === input.link) : undefined
  const start = project.start > today() ? project.start : today()
  const owner = db.users.find((u) => !u.pending && u.id === (duplicate ?? input).assignee)
  const reviewers = db.users.filter(
    (u) => !u.pending && project.members.includes(u.id) && canManageProject(u, project),
  )
  const reviewer = duplicate
    ? reviewers.find((u) => u.id === effectiveReviewer(duplicate, latestEvidence(db, duplicate.id)?.id))
    : (reviewers.find((u) => u.id !== input.assignee) ?? reviewers[0])
  const candidate = duplicate ?? {
    ...source,
    ...input,
    id: '__preview__',
    revisionPending: false,
    revisionHours: undefined,
    parentId: undefined,
    startedOn: undefined,
    reviewDue: undefined,
    deps: [],
    start,
    status: 'Belum mulai' as const,
    progress: 0,
    required: reviewer?.id !== input.assignee,
  }
  const added = duplicate ? db : { ...db, tasks: [...db.tasks, candidate] }
  const weeks =
    owner && candidate.due && candidate.due <= project.due && candidate.due >= start
      ? workloadWeeks(db, added, owner, project, candidate)
      : []
  const score = (w: (typeof weeks)[number]) =>
    w.after.capacity ? w.after.hours / w.after.capacity : w.after.hours ? Infinity : 0
  const peak = weeks.reduce<(typeof weeks)[number] | undefined>(
    (a, b) => (!a || score(b) > score(a) ? b : a),
    undefined,
  )
  const unavailable = weeks.filter((w) => w.unavailable)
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
    true,
  ).length
  const { total, verified, progress } = completion(tasks)
  const decisionDue =
    candidate.required && candidate.reviewDue && candidate.reviewDue > candidate.due
      ? candidate.reviewDue
      : actionDue(candidate)
  const recoveryOn = input.recoveryOn && input.recoveryOn > decisionDue ? input.recoveryOn : decisionDue
  const margin = daysBetween(recoveryOn, actionDue(source))
  let problem = ''
  if (db.archived || !['Perencanaan', 'Aktif'].includes(project.status))
    problem = 'Aktifkan proyek sebelum merencanakan pekerjaan.'
  else if (input.link && !duplicate) problem = 'Tugas yang dipilih berubah. Pilih kembali.'
  else if (input.link === undefined && matches.length)
    problem = 'Judul sudah ada. Pilih tugas untuk ditautkan atau buat tugas terpisah.'
  else if (duplicate?.status === 'Terhambat')
    problem = 'Tugas ini masih terhambat. Pilih pekerjaan lain atau atasi hambatannya dahulu.'
  else if (duplicate?.deps.some((id) => tasks.some((t) => t.id === id && t.status !== 'Terverifikasi')))
    problem = 'Tugas ini masih menunggu prasyarat. Pilih pekerjaan lain.'
  else if (!input.title.trim()) problem = 'Tulis judul tugas.'
  else if (duplicate?.id === source.id) problem = 'Gunakan judul yang berbeda dari tugas sumber.'
  else if (!owner || !project.members.includes(owner.id)) problem = 'Pilih anggota proyek.'
  else if (!candidate.due || !Number.isFinite(margin) || candidate.due < start)
    problem = 'Tenggat paling awal adalah tanggal mulai tugas.'
  else if (candidate.due > project.due)
    problem = 'Perbarui jadwal proyek dahulu. Tenggat melewati akhir proyek.'
  else if (decisionDue > candidate.due && decisionDue >= actionDue(source) && start < actionDue(source))
    problem = 'Sepakati tinjauan sebelum tenggat tugas sumber.'
  else if (candidate.due >= actionDue(source) && start < actionDue(source))
    problem = 'Pilih tanggal sebelum tenggat tugas sumber.'
  else if (
    !Number.isFinite(Date.parse(input.recoveryOn || recoveryOn)) ||
    (input.recoveryOn || recoveryOn) < start
  )
    problem = 'Periksa tanggal perkiraan pulih.'
  else if (!(candidate.hours > 0) || !Number.isFinite(candidate.hours))
    problem = 'Estimasi harus lebih dari 0 jam.'
  else if (duplicate && affected(tasks, source.id, true).some((t) => t.id === duplicate.id))
    problem = 'Tugas itu masih bergantung pada sumber risiko. Pilih judul lain.'
  else if (!weeks.length) problem = 'Periksa rentang tanggal. Batas simulasi sepuluh tahun.'
  else if (!reviewer) problem = 'Pilih pengelola proyek terlebih dahulu.'
  const shortfall = weeks.find((w) => w.shortfall)?.shortfall ?? 0
  const atRisk = !problem && !duplicate && deadlineAtRisk(added, candidate)
  const warning =
    !problem &&
    (atRisk ||
      margin <= 0 ||
      shortfall > 0 ||
      weeks.some((w) => w.share > 0 && (w.after.overload || w.unavailable)) ||
      !owner?.capacity ||
      !candidate.required ||
      reviewer?.id === owner?.id)
  const projections = problem ? [] : forecast(added, source, recoveryOn)
  const ready = freed.filter(
    (t) =>
      ['Belum mulai', 'Dikerjakan', 'Perlu revisi'].includes(t.status) &&
      projections.some((r) => r.task.id === t.id && r.start === today()),
  )
  return {
    decisionDue,
    atRisk,
    shortfall,
    recoveryOn,
    forecast: projections,
    candidate,
    owner,
    duplicate,
    margin,
    freed,
    downstream,
    ready,
    matches,
    reviewer,
    weeks,
    unavailable,
    before: peak?.before,
    after: peak?.after,
    problem,
    warning,
    oldProgress: progress,
    newProgress: duplicate ? progress : Math.round((verified / (total + 1)) * 100),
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
      sourceId?: string
      acknowledged?: boolean
    }
  | { action: 'reject' | 'restore'; option: string }
  | { action: 'confirm' | 'reopen' | 'reviewed' }
  | { action: 'transfer'; to: string; name: string }
  | { action: 'dismiss'; reason: string; reviewOn: string }

export function decisionEvent(risk: Risk, decision: Decision): Change {
  const base = { projectId: risk.projectId, target: 'risks/' + risk.id }
  switch (decision.action) {
    case 'approve':
      return {
        ...base,
        taskId: decision.link,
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
    case 'transfer':
      return {
        ...base,
        kind: 'Keputusan',
        mentions: [decision.to],
        text: 'mengalihkan tinjauan ' + risk.title + ' kepada ' + decision.name,
      }
    case 'confirm':
      return { ...base, kind: 'Risiko', text: 'mengonfirmasi risiko ' + risk.title }
    case 'reopen':
      return { ...base, kind: 'Risiko', text: 'membuka kembali risiko ' + risk.title }
    case 'reviewed':
      return { ...base, kind: 'Keputusan', text: 'menuntaskan tinjauan terjadwal untuk ' + risk.title }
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
  if (!project || !user || !canManageProject(user, project))
    throw new Error('Hanya pengelola proyek yang bisa memutuskan tindakan.')
  if (db.archived || !['Perencanaan', 'Aktif'].includes(project.status))
    throw new Error('Aktifkan proyek sebelum mengubah risiko.')
  const risk = risksFor(db, project).find((r) => r.id === current.id)
  if (
    !risk ||
    risk.cleared ||
    (risk.status === 'Diabaikan' && !['reopen', 'transfer'].includes(decision.action))
  )
    throw new Error('Risiko ini sudah ditutup.')
  const now = Date.now()
  const updated = { ...risk, at: now, userId: actor.id }
  if (
    (decision.action === 'dismiss' || decision.action === 'reopen') &&
    risk.scheduledFor &&
    risk.reviewOwnerId !== actor.id
  )
    throw new Error('Alihkan tanggung jawab tinjauan sebelum mengubah jadwal.')
  if (['dismiss', 'reopen', 'reviewed'].includes(decision.action)) {
    updated.scheduledFor = undefined
    updated.reviewOwnerId = undefined
  }
  switch (decision.action) {
    case 'transfer': {
      const next = db.users.find(
        (u) => u.id === decision.to && !u.pending && canManageProject(u, project),
      )
      if (
        !risk.scheduledFor ||
        !next ||
        next.name !== decision.name ||
        next.id === risk.reviewOwnerId ||
        (user.role !== 'Owner' && risk.reviewOwnerId !== actor.id)
      )
        throw Error('Periksa kembali pengelola dan jadwal tinjauan.')
      updated.reviewOwnerId = next.id
      break
    }
    case 'reviewed':
      if (!risk.scheduledFor || risk.scheduledFor > today() || risk.reviewOwnerId !== actor.id)
        throw Error('Periksa jadwal dan penanggung jawab tinjauan.')
      updated.status = risk.taskId ? 'Tindakan direncanakan' : 'Dikonfirmasi'
      break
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
      updated.scheduledFor = decision.reviewOn
      updated.reviewOwnerId = actor.id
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
      const sourceId =
        risk.category === 'Beban kerja' && decision.sourceId && risk.related.includes(decision.sourceId)
          ? decision.sourceId
          : risk.source
      const source = db.tasks.find((t) => t.id === sourceId && t.projectId === project.id)
      updated.source = sourceId
      if (!source || risk.rejected?.includes(decision.option))
        throw new Error('Periksa kembali opsi ini.')
      if (!suggestions(risk, source).some((option) => option.title === decision.option))
        throw new Error('Saran berubah. Tinjau lagi sebelum menyetujui.')
      const simulation = simulate(db, project, source, { ...input, link: decision.link ?? input.link })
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
      const reviewer = simulation.reviewer
      if (!reviewer) throw new Error('Pilih pengelola proyek terlebih dahulu.')
      const taskId = uid()
      db.tasks.unshift({
        assignee: input.assignee,
        description: input.description.trim(),
        due: input.due,
        hours: input.hours,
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
        milestone: source.milestone ?? project.milestones[0] ?? '',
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

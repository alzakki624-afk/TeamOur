import {
  actionDue,
  completion,
  durationLabel,
  hiddenWorkload,
  load,
  priority,
  remaining,
} from '../insights/engine'
import {
  canCreateProject,
  canManageProject,
  dateLabel,
  effectiveReviewer,
  today,
  type Evidence,
  type Page,
  type Project,
  type Session,
  type Space,
  type Task,
  type User,
} from '../model'
import { visibleProjects } from '../store'
import { isWritable, needsRevision, validReviewer } from '../work/workflow'
import { readyToday } from '../work/schedule'

export type Finding = {
  id: string
  kind: 'risk' | 'check' | 'strength' | 'gap'
  area: 'progress' | 'deadline' | 'evidence' | 'dependency' | 'balance' | 'data' | 'project'
  title: string
  detail: string
  next: string
  projectId?: string
  projectName?: string
  target:
    | { page: Page; param?: string }
    | { panel: 'task' | 'create-task' | 'create-project' | 'edit-project'; id?: string }
}

type Totals = {
  tasks: number
  verified: number
  subtasks: number
  subtaskVerified: number
  overdue: number
  blocked: number
  waiting: number
}

export type Diagnosis = Totals & {
  projects: number
  overload: number
  summaries: (Totals & { id: string; name: string })[]
  findings: Finding[]
}

const taskLink = (task: Task): Finding['target'] => ({ panel: 'task', id: task.id })
const evidenceLink = (proof: Evidence): Finding['target'] => ({
  page: 'evidence',
  param: proof.taskId + '~' + proof.id,
})
const totals = (): Totals => ({
  tasks: 0,
  verified: 0,
  subtasks: 0,
  subtaskVerified: 0,
  overdue: 0,
  blocked: 0,
  waiting: 0,
})
type Note = (
  rank: number,
  key: string,
  kind: Finding['kind'],
  area: Finding['area'],
  title: string,
  detail: string,
  next: string,
  target: Finding['target'],
) => void

function index<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const id = key(item)
    const group = groups.get(id)
    if (group) group.push(item)
    else groups.set(id, [item])
  }
  return groups
}

// A status is a claim. Evidence can support that claim but cannot establish real-world quality.
function discrepancy(task: Task, latest: Evidence | undefined, pending: number) {
  const done = task.status === 'Terverifikasi'
  if (done && task.progress !== 100) return 'Progres belum 100% meski status sudah terverifikasi.'
  if (done && (task.required || task.criteria?.length || latest) && latest?.status !== 'Diterima')
    return 'Tugas terverifikasi tanpa persetujuan pada bukti terakhir.'
  if (done && latest?.correctedAt !== undefined) return 'Persetujuan terbaru sudah dikoreksi.'
  if (!done && latest?.status === 'Diterima')
    return 'Bukti terakhir diterima tetapi status tugas belum terverifikasi.'
  if (task.status === 'Ditinjau' ? pending !== 1 || latest?.status !== 'Menunggu' : pending > 0)
    return 'Antrean bukti tidak sesuai dengan status tugas. Setiap tugas yang ditinjau perlu satu kiriman terbaru yang menunggu keputusan.'
  if (needsRevision(task) && latest?.status !== 'Perlu revisi')
    return 'Catatan revisi terbaru belum ditemukan.'
  if (!latest) return
  if ((done || task.status === 'Ditinjau') && latest.userId !== task.assignee)
    return 'Pengirim bukti berbeda dari pelaksana yang tercatat.'
  if (latest.reviewer === latest.userId) return 'Pengirim dan peninjau bukti sama.'
  if (latest.reviewedAt !== undefined && latest.reviewedAt < latest.at)
    return 'Waktu keputusan mendahului pengiriman bukti.'
  if (
    done &&
    (task.criteria?.some((c) => !latest.criteria?.includes(c)) ||
      latest.criteria?.some((c) => !latest.acceptedCriteria?.includes(c)))
  )
    return 'Ada syarat hasil yang belum tercantum atau belum disetujui pada bukti terbaru.'
}

function reviewProject(
  project: Project,
  tasks: Task[],
  proofs: Map<string, Evidence[]>,
  users: Map<string, User>,
  me: User,
  archived: boolean,
  now: string,
  note: Note,
) {
  const stats = completion(tasks)
  const result = {
    ...totals(),
    id: project.id,
    name: project.name,
    tasks: stats.total,
    verified: stats.verified,
    subtasks: stats.subtaskTotal,
    subtaskVerified: stats.subtaskVerified,
  }
  const running = !archived && isWritable(project)
  const manage = !archived && canManageProject(me, project)
  const details: Finding['target'] = { page: 'project', param: project.id }
  const report: Finding['target'] = { page: 'reports', param: project.id }
  const members = new Set(project.members)
  const active = tasks.filter((t) => t.status !== 'Terverifikasi')
  if (!running) {
    const paused = !archived && project.status === 'Ditunda'
    note(
      8,
      'state',
      'check',
      'project',
      archived ? 'Ruang kerja diarsipkan' : 'Proyek ' + project.status.toLocaleLowerCase('id'),
      'Ada ' +
        active.length +
        ' tugas dan subtugas belum terverifikasi. Jadwal ini tidak dihitung sebagai beban aktif.',
      paused && manage ? 'Periksa jadwal sebelum mengaktifkan kembali proyek.' : 'Lihat catatan proyek.',
      paused && manage ? { panel: 'edit-project', id: project.id } : details,
    )
  }
  if (!tasks.length) {
    if (running)
      note(
        6,
        'empty',
        'gap',
        'project',
        'Belum ada tugas',
        'Progres dan kualitas hasil belum bisa dinilai.',
        manage
          ? 'Buat tugas pertama dengan tenggat dan pelaksana.'
          : 'Minta penugasan dari pengelola proyek.',
        manage ? { panel: 'create-task', id: project.id } : details,
      )
    return result
  }
  if (running && project.due < now && active.length)
    note(
      1,
      'late-project',
      'risk',
      'project',
      'Tenggat proyek terlewat',
      dateLabel(project.due) + '. Masih ada ' + active.length + ' tugas dan subtugas terbuka.',
      manage
        ? 'Tinjau lingkup dan tenggat bersama tim.'
        : 'Hubungi pengelola untuk menyepakati prioritas.',
      details,
    )
  if (running && !active.length)
    note(
      4,
      'handover',
      'check',
      'project',
      'Semua tugas terverifikasi',
      'Periksa hasil akhir dan serah terima sebelum menutup proyek.',
      manage ? 'Tinjau hasil sebelum mengubah status.' : 'Lihat hasil yang sudah diserahkan.',
      report,
    )
  if (project.status === 'Selesai' && active.length)
    note(
      1,
      'unfinished',
      'risk',
      'data',
      'Status selesai perlu diperiksa',
      active.length + ' tugas dan subtugas belum terverifikasi.',
      'Bandingkan status dengan daftar tugas.',
      details,
    )

  const byId = new Map(tasks.map((t) => [t.id, t]))
  const children = index(
    active.filter((t) => t.parentId),
    (t) => t.parentId!,
  )
  const dependents = new Map<string, Set<string>>()
  for (const t of active) {
    for (const id of t.deps) {
      if (id === t.id) continue
      const deps = dependents.get(id) ?? new Set()
      deps.add(t.id)
      dependents.set(id, deps)
    }
    if (
      t.parentId &&
      t.parentId !== t.id &&
      byId.has(t.parentId) &&
      byId.get(t.parentId)?.status !== 'Terverifikasi'
    ) {
      const deps = dependents.get(t.id) ?? new Set()
      deps.add(t.parentId)
      dependents.set(t.id, deps)
    }
  }
  let verifiedProofs = 0,
    proofRequired = 0,
    issues = 0
  let nextTask: Task | undefined
  for (const task of tasks) {
    const history = proofs.get(task.id) ?? []
    let latest: Evidence | undefined
    let pending = 0
    for (const proof of history) {
      if (!latest || proof.at > latest.at) latest = proof
      if (proof.status === 'Menunggu') pending++
    }
    const issue = discrepancy(task, latest, pending)
    const done = task.status === 'Terverifikasi'
    const review = task.status === 'Ditinjau'
    const own = task.assignee === me.id
    const person = users.get(task.assignee)
    const reviewer = users.get(effectiveReviewer(task, latest?.id, now))
    const proofTarget = latest ? evidenceLink(latest) : taskLink(task)
    if (issue) {
      issues++
      note(
        0,
        'proof-' + task.id,
        'risk',
        'data',
        'Periksa data ' + task.title,
        issue,
        'Cocokkan status, waktu dan riwayat bukti.',
        proofTarget,
      )
    }
    if (done && (task.required || task.criteria?.length)) {
      proofRequired++
      if (!issue && latest?.status === 'Diterima') verifiedProofs++
    }
    if (task.deps.some((id) => !byId.has(id)) || (task.parentId && !byId.has(task.parentId)))
      note(
        1,
        'link-' + task.id,
        'risk',
        'data',
        'Relasi tugas tidak lengkap',
        task.title + ' merujuk ke tugas yang tidak ada dalam proyek ini.',
        'Periksa tugas induk dan prasyarat.',
        taskLink(task),
      )
    if (!running || done) continue
    const deadline = actionDue(task)
    const late = deadline < now
    const held = task.status === 'Terhambat'
    if (late) result.overdue++
    if (held) result.blocked++
    const waiting = review && latest?.status === 'Menunggu'
    if (waiting) result.waiting++
    if (!person || person.pending || !members.has(person.id))
      note(
        1,
        'assignee-' + task.id,
        'risk',
        'data',
        'Pelaksana belum aktif',
        task.title + ' perlu pelaksana aktif di proyek ini.',
        manage ? 'Periksa penugasan.' : 'Beri tahu pengelola.',
        taskLink(task),
      )
    const badReviewer =
      (review || task.required || !!task.criteria?.length) &&
      (!reviewer ||
        !validReviewer(reviewer, project) ||
        reviewer.id === task.assignee ||
        (review && reviewer.id === latest?.userId))
    if (badReviewer)
      note(
        1,
        'reviewer-' + task.id,
        'risk',
        'data',
        'Peninjau perlu diganti',
        task.title + ' membutuhkan peninjau aktif yang berbeda dari pelaksana dan pengirim bukti.',
        manage ? 'Periksa peninjau yang berwenang.' : 'Beri tahu pengelola.',
        taskLink(task),
      )
    if (review) {
      if (waiting && !issue && !badReviewer) {
        const mine = reviewer?.id === me.id
        note(
          late ? 1 : mine ? 2 : 5,
          'review-' + task.id,
          late ? 'risk' : 'check',
          'evidence',
          late ? 'Tinjauan terlambat' : mine ? 'Menunggu tinjauan Anda' : 'Bukti menunggu keputusan',
          task.title +
            ' oleh ' +
            (person?.name ?? 'pelaksana') +
            '. Peninjau ' +
            reviewer?.name +
            ', tenggat ' +
            dateLabel(deadline) +
            '.',
          mine ? 'Periksa bukti dan syarat sebelum memutuskan.' : 'Lihat kiriman yang sedang ditinjau.',
          proofTarget,
        )
      }
      continue
    }
    const count = dependents.get(task.id)?.size ?? 0
    if (held || late) {
      const delay = late
        ? 'Tenggat ' + dateLabel(deadline) + ' sudah lewat.'
        : 'Tenggat ' + dateLabel(deadline) + '.'
      const affected = new Set([task.id])
      for (const id of affected) {
        for (const child of dependents.get(id) ?? []) affected.add(child)
      }
      const total = affected.size - 1
      const effect = count
        ? ' Ada ' +
          total +
          ' tugas menunggu. ' +
          count +
          ' terkait langsung' +
          (total > count ? ', ' + (total - count) + ' melalui tugas lain.' : '.')
        : ''
      note(
        count ? 1 : 2,
        'delay-' + task.id,
        'risk',
        held ? 'dependency' : 'deadline',
        task.title + (held ? ' terhambat' : ' terlambat'),
        delay + effect,
        held
          ? own || manage
            ? 'Tinjau hambatan dan perbarui status setelah teratasi.'
            : 'Periksa penyebab bersama pelaksana.'
          : own
            ? 'Perbarui progres dan sampaikan kendala.'
            : 'Tinjau sisa pekerjaan bersama pelaksana.',
        taskLink(task),
      )
    } else if (deadline === now) {
      note(
        own ? 2 : 4,
        'due-' + task.id,
        'check',
        'deadline',
        task.title + ' jatuh tempo hari ini',
        'Progres tercatat ' + task.progress + '%.',
        'Periksa sisa kerja dan prasyarat.',
        taskLink(task),
      )
    }
    if (needsRevision(task) && !issue) {
      const estimate =
        task.revisionHours === undefined
          ? 'Estimasi revisi belum diisi.'
          : 'Estimasi revisi ' + durationLabel(task.revisionHours) + '.'
      note(
        own ? 2 : 4,
        'revision-' + task.id,
        'check',
        'evidence',
        task.title + ' perlu revisi',
        estimate,
        own ? 'Baca catatan peninjau dan perbaiki hasil.' : 'Lihat catatan revisi.',
        proofTarget,
      )
    }
    if (task.progress === 100 && task.required && !needsRevision(task))
      note(
        2,
        'submit-' + task.id,
        'check',
        'evidence',
        task.title + ' belum terverifikasi',
        'Progres 100% belum sama dengan bukti yang diterima.',
        own ? 'Kirim bukti untuk diperiksa.' : 'Periksa kesiapan kiriman bersama pelaksana.',
        taskLink(task),
      )
    if (task.deps.some((id) => byId.get(id)?.status !== 'Terverifikasi') || children.has(task.id))
      continue
    if (
      (task.startedOn ?? task.start) <= now &&
      !held &&
      task.status === 'Dikerjakan' &&
      task.updated < Date.parse(now + 'T00:00:00') - 7 * 86400000
    )
      note(
        5,
        'stale-' + task.id,
        'check',
        'progress',
        'Progres belum diperbarui',
        task.title + ' tidak diperbarui selama lebih dari tujuh hari.',
        own ? 'Perbarui progres.' : 'Tanyakan perkembangan kepada pelaksana.',
        taskLink(task),
      )
    if (
      own &&
      readyToday(task, [], project) &&
      (!nextTask ||
        deadline < nextTask.due ||
        (deadline === nextTask.due && priority[task.priority] > priority[nextTask.priority]))
    )
      nextTask = task
  }
  if (nextTask)
    note(
      3,
      'next-' + nextTask.id,
      'check',
      'progress',
      'Langkah Anda berikutnya',
      nextTask.title +
        ' tidak menunggu prasyarat atau subtugas. Tenggat ' +
        dateLabel(nextTask.due) +
        '.',
      'Buka tugas dan periksa langkah kerja.',
      taskLink(nextTask),
    )
  if (proofRequired)
    note(
      7,
      'accuracy',
      verifiedProofs === proofRequired ? 'strength' : 'gap',
      'evidence',
      'Kesesuaian bukti',
      verifiedProofs +
        ' dari ' +
        proofRequired +
        ' tugas dan subtugas terverifikasi yang mewajibkan bukti memiliki persetujuan yang sesuai.',
      'Bandingkan hasil dengan syarat yang disepakati.',
      report,
    )
  if (stats.verified && !issues)
    note(
      7,
      'progress',
      'strength',
      'progress',
      'Hasil terverifikasi',
      stats.verified +
        ' dari ' +
        stats.total +
        ' tugas utama terverifikasi.' +
        (stats.subtaskTotal
          ? ' Subtugas dihitung terpisah, ' + stats.subtaskVerified + ' dari ' + stats.subtaskTotal + '.'
          : ''),
      'Lihat rincian hasil.',
      report,
    )
  if (!stats.verified && !proofRequired && running)
    note(
      8,
      'baseline',
      'gap',
      'progress',
      'Belum ada hasil utama terverifikasi',
      'Kualitas hasil belum bisa disimpulkan dari progres saja.',
      'Periksa syarat penyelesaian pada daftar tugas.',
      details,
    )
  return result
}

function assessLoad(db: Space, me: User, visible: Set<string>, scope: Project[], note: Note) {
  if (db.archived) return 0
  const open = scope.filter(isWritable)
  const participants = new Set(open.flatMap((p) => p.members))
  if (!participants.size) return 0
  const selected = new Set(open.map((p) => p.id))
  const manageable = new Set(open.filter((p) => canManageProject(me, p)).map((p) => p.id))
  const active = new Map(
    db.projects.filter((p) => visible.has(p.id) && isWritable(p)).map((p) => [p.id, p]),
  )
  const tasks = db.tasks.filter(
    (t) => active.has(t.projectId) && t.status !== 'Terverifikasi' && participants.has(t.assignee),
  )
  const assignments = index(
    tasks.filter((t) => remaining(t) > 0),
    (t) => t.assignee,
  )
  // Only anonymous hours are merged from projects outside the member's view.
  const hiddenLoad = db.hiddenLoad ?? hiddenWorkload(db, visible)
  let overload = 0
  let known = 0
  let unknown = 0
  let busiest: { id: string; percent: number } | undefined
  let lightest: { id: string; percent: number } | undefined
  for (const user of db.users) {
    if (user.pending || !participants.has(user.id)) continue
    const work = assignments.get(user.id) ?? []
    const projects = [...new Set(work.map((t) => t.projectId))].map((id) => active.get(id)!)
    const usage = load({ ...db, projects, tasks: work, hiddenLoad }, user)
    const own = usage.allocations.filter((row) => selected.has(row.task.projectId))
    if (!own.length) continue
    const canMove = own.some((row) => manageable.has(row.task.projectId))
    const target: Finding['target'] = { page: 'team', param: user.id }
    const demand = durationLabel(usage.rawHours) + ' lintas proyek untuk tujuh hari ke depan.'
    if (user.capacity <= 0 && usage.rawCapacity <= 0) {
      unknown++
      note(
        3,
        'capacity-' + user.id,
        'gap',
        'balance',
        'Kapasitas ' + user.name + ' belum diatur',
        'Jadwal memuat ' + demand,
        'Periksa ketersediaan anggota.',
        target,
      )
      continue
    }
    known++
    if (usage.overload) {
      overload++
      note(
        1,
        'overload-' + user.id,
        'risk',
        'balance',
        user.name + (usage.rawCapacity ? ' melebihi kapasitas' : ' tidak tersedia'),
        'Perlu ' +
          demand +
          ' Tersedia ' +
          durationLabel(usage.rawCapacity) +
          ', kurang ' +
          durationLabel(usage.rawHours - usage.rawCapacity) +
          '.',
        canMove ? 'Simulasikan pembagian ulang tugas.' : 'Periksa jadwal bersama pengelola.',
        target,
      )
    }
    if (usage.rawCapacity > 0) {
      const match = { id: user.id, percent: usage.percent }
      if (!busiest || usage.percent > busiest.percent) busiest = match
      if (!lightest || usage.percent < lightest.percent) lightest = match
    }
  }
  if (
    !overload &&
    !unknown &&
    busiest &&
    lightest &&
    busiest.percent >= 90 &&
    busiest.percent - lightest.percent >= 50
  )
    note(
      4,
      'spread',
      'check',
      'balance',
      'Pemakaian kapasitas berbeda jauh',
      'Rentang ' +
        lightest.percent +
        '% sampai ' +
        busiest.percent +
        '% dari kapasitas masing-masing dalam tujuh hari.',
      'Bandingkan keahlian dan jadwal sebelum mengalihkan tugas.',
      { page: 'team', param: busiest.id },
    )
  else if (known && !unknown && !overload)
    note(
      7,
      'capacity',
      'strength',
      'balance',
      'Beban terjadwal dalam kapasitas',
      known +
        ' dari ' +
        known +
        ' pelaksana dengan alokasi tujuh hari ini tidak melebihi kapasitas lintas proyek. Hanya pekerjaan yang memiliki estimasi dihitung.',
      'Lihat rincian jam kerja.',
      { page: 'team' },
    )
  return overload
}

export function diagnose(
  session: Pick<Session, 'db' | 'me' | 'projects'>,
  projectId?: string,
  subset?: ReadonlySet<string>,
): Diagnosis {
  const { db } = session
  const result: Diagnosis = { ...totals(), projects: 0, overload: 0, summaries: [], findings: [] }
  const users = new Map(db.users.map((u) => [u.id, u]))
  const me = users.get(session.me.id)
  if (!me || me.pending || me.role !== session.me.role) return result
  const allowed = new Set(session.projects.map((p) => p.id))
  const visible = visibleProjects(db, me).filter((p) => allowed.has(p.id))
  const scope = visible.filter(
    (p) => (projectId === undefined || p.id === projectId) && (!subset || subset.has(p.id)),
  )
  const ranked: { rank: number; finding: Finding }[] = []
  const add =
    (project?: Project): Note =>
    (rank, key, kind, area, title, detail, next, target) => {
      ranked.push({
        rank,
        finding: {
          id: JSON.stringify([project?.id, key]),
          kind,
          area,
          title,
          detail,
          next,
          target,
          ...(project ? { projectId: project.id, projectName: project.name } : {}),
        },
      })
    }
  if (!scope.length) {
    const create = projectId === undefined && canCreateProject(me, db)
    add()(
      0,
      'start',
      'gap',
      'project',
      projectId !== undefined ? 'Proyek tidak tersedia' : 'Belum ada proyek yang dapat diperiksa',
      'Pilih proyek yang dapat Anda akses.',
      create ? 'Buat proyek pertama.' : 'Periksa daftar proyek.',
      create ? { panel: 'create-project' } : { page: 'projects' },
    )
  }
  const now = today()
  const chosen = new Set(scope.map((p) => p.id))
  const tasks = index(
    db.tasks.filter((t) => chosen.has(t.projectId)),
    (t) => t.projectId,
  )
  const proofs = index(db.evidence, (e) => e.taskId)
  for (const project of scope) {
    const summary = reviewProject(
      project,
      tasks.get(project.id) ?? [],
      proofs,
      users,
      me,
      !!db.archived,
      now,
      add(project),
    )
    result.summaries.push(summary)
    result.projects++
    for (const key of Object.keys(totals()) as (keyof Totals)[]) result[key] += summary[key]
  }
  const running = new Map(scope.filter(isWritable).map((p) => [p.id, p]))
  if (!db.archived)
    for (const [id, risk] of Object.entries(db.risks)) {
      const project = running.get(risk.projectId)
      const scheduled = risk.scheduledFor ?? risk.reviewOn
      if (!project || risk.cleared || risk.status === 'Selesai' || !scheduled || scheduled > now)
        continue
      add(project)(
        1,
        'risk-' + id,
        'risk',
        'deadline',
        'Risiko perlu ditinjau kembali',
        risk.title + '. Jadwal tinjauan ' + dateLabel(scheduled) + '.',
        canManageProject(me, project)
          ? 'Periksa pemicu dan tentukan tindak lanjut.'
          : 'Lihat penanggung jawab risiko.',
        { page: 'risks', param: id },
      )
    }
  result.overload = assessLoad(
    db,
    me,
    new Set(visible.map((p) => p.id)),
    scope,
    add(scope.length === 1 ? scope[0] : undefined),
  )
  result.findings = ranked.sort((a, b) => a.rank - b.rank).map((r) => r.finding)
  return result
}

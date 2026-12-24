import { shared } from '../shared'
import { localMemberLabel } from '../access/localAccounts'
import { PriorityDetail } from './PriorityDetail'
import { usePresets } from './presets'
import {
  compareActions,
  needsAttention,
  pendingProofs,
  resolveScope,
  reviewQueue,
} from './dashboardActions'
import { riskMatches } from '../insights/riskSummary'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ListFilter,
  CalendarDays,
  ArrowUpRight,
  ClipboardList,
  Check,
  Bookmark,
  TriangleAlert,
  ChevronRight,
  CircleCheck,
  FileCheck2,
  FileText,
  FolderKanban,
  History,
  MessageSquareText,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  UsersRound,
  X,
  PanelsTopLeft,
  Scan,
  type LucideIcon,
} from 'lucide-react'
import { roleLabel, displayName } from '../labels'
import { Briefing } from './Briefing'
import { useApp } from '../app'
import { Avatar, Empty, ProjectPicker, Search, Sheet } from '../ui'
import {
  ago,
  canCreateProject,
  canManageProject,
  today,
  dateLabel,
  type Status,
  type Task,
} from '../model'
import {
  actionDue,
  load,
  stats,
  risksFor,
  affected,
  dueLabel,
  delaying,
  pendingRevision,
} from '../insights/engine'
import { read, remember } from '../store'
import '../styles/dashboard.css'

export function ActivityPanel({
  compact = false,
  preview = 6,
}: {
  compact?: boolean
  preview?: number
}) {
  const { db, events, go, showEvent, me, project } = useApp()
  const [query, search] = useState('')
  const user = (id: string) => [...db.users, ...(db.formerUsers ?? [])].find((u) => u.id === id)
  const limit = query.trim() ? 12 : preview
  const filtered = events
    .filter((e) => !project || e.projectId === project.id)
    .filter((e) =>
      ((user(e.userId)?.name ?? 'Sistem') + ' ' + e.text)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
  return (
    <div className="recent">
      <div className="feed-title">
        {!compact && <h2>Aktivitas proyek</h2>}
        <button
          className="text-link"
          onClick={() => {
            remember(
              'teamour.history.' + [db.id, me.id, 'activity', project?.id ?? ''].join('.'),
              JSON.stringify({
                query,
                filter: 'Semua',
                projectId: project?.id ?? '',
                period: 0,
                index: 1,
              }),
              true,
            )
            go('activity', project?.id)
          }}
        >
          Lihat semua
        </button>
      </div>
      <Search value={query} onChange={search} placeholder="Cari aktivitas" />
      {(query || filtered.length > preview) && (
        <small role="status">
          Menampilkan {Math.min(filtered.length, limit)} dari {filtered.length} hasil
        </small>
      )}
      <div className="feed">
        {filtered.slice(0, limit).map((event) => {
          const actor = user(event.userId)
          const file =
            event.kind === 'Bukti' && event.text.startsWith('mengirim')
              ? db.tasks.find((t) => t.id === event.taskId)
              : null
          return (
            <button className="feed-event" key={event.id} onClick={() => showEvent(event)}>
              <span className="feed-actor">
                <Avatar user={actor} size={34} />
                <b>{actor?.name ?? 'Sistem'}</b>
                <span>{ago(event.at)}</span>
                {!event.readBy.includes(me.id) && <i role="img" aria-label="Belum dibaca" />}
              </span>
              <span className="feed-desc">
                {event.text.charAt(0).toUpperCase() + event.text.slice(1)}
              </span>
              {file && (
                <span className="document-preview">
                  <span>
                    <FileText size={22} />
                    {db.evidence.find((e) =>
                      event.evidenceId
                        ? e.id === event.evidenceId
                        : e.taskId === file.id && e.at === event.at,
                    )?.type || 'Bukti'}{' '}
                    · {file.title}
                  </span>
                </span>
              )}
            </button>
          )
        })}
        {!filtered.length && (
          <Empty
            title={query ? 'Tidak ada hasil' : 'Belum ada aktivitas'}
            description={
              query ? 'Coba nama anggota atau tugas lain.' : 'Perubahan proyek Anda akan muncul di sini.'
            }
            action={
              query ? (
                <button className="btn" onClick={() => search('')}>
                  Hapus pencarian
                </button>
              ) : null
            }
          />
        )}
      </div>
    </div>
  )
}
function FocusCard({
  title,
  body,
  icon: Icon,
  onClick,
  variant,
}: {
  title: string
  body: string
  icon: LucideIcon
  onClick: () => void
  variant: string
}) {
  return (
    <button className="focus-card glass" onClick={onClick}>
      <span className={'focus-icon ' + variant}>
        <Icon size={26} />
      </span>
      <span className="focus-arrow">
        <ChevronRight size={18} />
      </span>
      <strong>{title}</strong>
      <span className="muted">{body}</span>
    </button>
  )
}
function Overview({ focused, changeView }: { focused: boolean; changeView: () => void }) {
  const { project, go, db, me, tasks, open, canManage: managerAccess } = useApp()
  const canManage = managerAccess && canManageProject(me, project)
  if (!project)
    return <Empty title="Pilih proyek" description="Pilih proyek dari daftar untuk melihat pekerjaan." />
  const s = stats(db, project)
  const day = today()
  const waiting = reviewQueue(tasks, me.id, pendingProofs(db.evidence))[0]
  const myBlock = tasks.filter((t) => t.assignee === me.id && t.status === 'Terhambat').sort(byDue)[0]
  const upcoming = tasks
    .filter((t) => t.assignee === me.id && (t.startedOn ?? t.start) > day && t.status === 'Belum mulai')
    .sort((a, b) => a.start.localeCompare(b.start))[0]
  const paused = project.status === 'Ditunda' || project.status === 'Diarsipkan' || !!db.archived
  const mine = tasks
    .filter(
      (t) =>
        t.assignee === me.id &&
        (t.startedOn ?? t.start) <= day &&
        !['Terverifikasi', 'Ditinjau', 'Terhambat'].includes(t.status) &&
        t.deps.every((id) => tasks.find((a) => a.id === id)?.status === 'Terverifikasi'),
    )
    .sort(
      (a, b) =>
        Number(pendingRevision(db, b)) - Number(pendingRevision(db, a)) || a.due.localeCompare(b.due),
    )[0]
  const source = tasks
    .filter(delaying)
    .map((task) => ({
      task,
      count: affected(
        tasks.filter((t) => t.status !== 'Terverifikasi'),
        task.id,
        true,
      ).length,
    }))
    .sort((a, b) => b.count - a.count || byDue(a.task, b.task))[0]
  const overloaded = db.users
    .filter((u) => project.members.includes(u.id))
    .map((u) => ({ ...u, ...load(db, u, project) }))
    .filter((u) => u.overload && u.projectHours > 0)
    .sort((a, b) => Number(!b.capacity) - Number(!a.capacity) || b.percent - a.percent)[0]
  const completed = project.status === 'Selesai'
  const metric = (label: string, value: string, detail: string, action: () => void, tone = '') => (
    <button className={tone} onClick={action}>
      <span>
        {label} <ArrowUpRight size={15} />
      </span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </button>
  )
  type Focus = [string, string, string, () => void]
  const person = (id: string) => db.users.find((u) => u.id === id)?.name ?? 'Tim'
  function focus(): Focus {
    if (!project) throw Error('Pilih proyek.')
    if (paused)
      return [
        db.archived ? 'Ruang ini diarsipkan' : 'Proyek ' + project.status.toLowerCase(),
        'Perubahan pekerjaan dijeda. Periksa status dan jadwal proyek.',
        'Buka proyek',
        () => go('project', project.id),
      ]
    if (completed)
      return [
        'Proyek selesai',
        'Tinjau capaian dan catatan evaluasi tim.',
        'Lihat laporan',
        () => go('reports'),
      ]
    if (!tasks.length)
      return [
        'Siapkan pekerjaan pertama',
        'Sepakati hasil yang diharapkan dan tanggal penyelesaian.',
        canManage ? 'Buat tugas' : 'Lihat proyek',
        () => (canManage ? open('create-task', project.id) : go('project', project.id)),
      ]
    if (!canManage && myBlock)
      return [
        myBlock.title + ' terhambat',
        'Hubungi ' + person(project.manager) + ' · Diperbarui ' + ago(myBlock.updated).toLowerCase(),
        'Tinjau hambatan',
        () => open('task', myBlock.id),
      ]
    if (!canManage && mine)
      return [
        mine.title,
        mine.progress + '% selesai · Tenggat ' + dueLabel(mine),
        pendingRevision(db, mine) ? 'Perbaiki hasil kerja' : 'Lanjutkan tugas',
        () => open('task', mine.id),
      ]
    if (!canManage && upcoming)
      return [
        upcoming.title,
        'Mulai ' + dateLabel(upcoming.start),
        'Lihat jadwal',
        () => go('timeline', project.id),
      ]
    if (waiting && (waiting.reviewDue ?? waiting.due) <= day)
      return [
        waiting.title + ' siap ditinjau',
        person(waiting.assignee) + ' · Batas tinjauan ' + dateLabel(waiting.reviewDue ?? waiting.due),
        'Tinjau kiriman',
        () => go('evidence', waiting.id),
      ]
    if (source && canManage)
      return [
        source.task.title.length > 40
          ? source.count
            ? source.count + ' tugas menunggu'
            : 'Periksa penghambat'
          : source.count
            ? source.count + ' tugas menunggu ' + source.task.title
            : source.task.title + ' perlu diperiksa',
        (source.task.title.length > 40 ? source.task.title.slice(0, 35).trimEnd() + '… · ' : '') +
          person(source.task.assignee) +
          ' · Tenggat ' +
          dueLabel(source.task),
        'Lihat dampak',
        () => go('intelligence', source.task.id),
      ]
    if (waiting)
      return [
        waiting.title + ' siap ditinjau',
        person(waiting.assignee) + ' · Tenggat ' + dueLabel(waiting),
        'Tinjau kiriman',
        () => go('evidence', waiting.id),
      ]
    return [
      s.verified + ' dari ' + s.total + ' tugas terverifikasi',
      project.name + ' · ' + project.status,
      'Buka papan',
      () => go('board', project.id),
    ]
  }
  const [title, description, cta, act] = focus()
  const name = me.name.split(' ')[0]
  const myLoad = load(db, me, project)
  const personal = myBlock ?? mine ?? upcoming
  const teamLoad = canManage ? overloaded : myLoad.overload ? { ...me, ...myLoad } : undefined
  const banner = (
    <div className="daily-copy">
      <h1>{name.length < 22 ? 'Halo, ' + name : 'Halo, Tim'}</h1>
      <h2 title={title}>{title.length > 64 ? title.slice(0, 60).trimEnd() + '…' : title}</h2>
      <p className="today-summary">{description}</p>
      <div className="daily-actions">
        <button className="btn primary" onClick={act}>
          {cta}
          <ArrowRight size={17} />
        </button>
        {canManage && !paused && !completed && !!tasks.length && (
          <button className="btn" onClick={() => open('create-task', project.id)}>
            <Plus size={17} />
            Buat tugas
          </button>
        )}
      </div>
    </div>
  )
  const priority = cta === 'Lihat dampak' ? source?.task : cta === 'Tinjau kiriman' ? waiting : personal
  const reason =
    cta === 'Lihat dampak' && source
      ? source.count
        ? 'Pekerjaan ini menahan ' +
          source.count +
          ' tugas berikutnya. Di antara hambatan yang ada, dampaknya paling luas.'
        : 'Pekerjaan terhambat. Periksa penanggung jawab dan tenggatnya.'
      : cta === 'Tinjau kiriman' && waiting
        ? 'Anda perlu memutuskan kiriman ini. Batas tinjauan ' +
          dateLabel(waiting.reviewDue ?? waiting.due) +
          '.'
        : myBlock
          ? 'Pekerjaan Anda tertahan. Periksa kendala bersama pengelola sebelum melanjutkan.'
          : mine
            ? 'Urutan mendahulukan revisi dan tenggat terdekat untuk tugas yang prasyaratnya terpenuhi.'
            : upcoming
              ? 'Belum ada tugas yang siap dimulai. Ini jadwal terdekat Anda.'
              : 'Ringkasan mengikuti status proyek dan jumlah tugas yang sudah terverifikasi.'
  const summary =
    tasks.length > 0 ? (
      <>
        <section aria-label="Ringkasan proyek" className="metrics glass">
          {metric('Kesehatan', s.health + '/100', s.healthLabel, () => go('project', project.id))}
          {metric('Terverifikasi', s.progress + '%', 'Target ' + s.plan + '%', () => go('reports'))}
          {metric(
            'Terhambat',
            String(s.blocked),
            'Dari ' + tasks.length + ' tugas',
            () => open('search', 'blocked'),
            s.blocked ? 'warn' : '',
          )}
          {metric(
            'Bukti masuk',
            String(s.pending),
            s.pending ? 'Menunggu tinjauan' : 'Tidak ada antrean',
            () => go('evidence'),
          )}
        </section>
        {focused && (
          <PriorityDetail
            title={title}
            reason={completed || paused ? description : reason}
            sourceId={completed || paused ? undefined : priority?.id}
          />
        )}
        <section className="focus-grid" aria-label="Langkah berikutnya">
          {canManage ? (
            <FocusCard
              title={personal ? 'Tugas saya' : me.role === 'Owner' ? 'Anggota dan akses' : 'Buka papan'}
              body={
                personal
                  ? personal.title + ' · ' + personal.progress + '%'
                  : me.role === 'Owner'
                    ? db.users.length + ' anggota di ruang ini'
                    : 'Lihat semua tugas'
              }
              icon={personal ? ClipboardList : me.role === 'Owner' ? UsersRound : FolderKanban}
              variant="proof"
              onClick={() =>
                personal
                  ? open('task', personal.id)
                  : me.role === 'Owner'
                    ? go('workspace')
                    : go('board', project.id)
              }
            />
          ) : (
            <FocusCard
              title="Hasil kerja"
              body={
                tasks.filter((t) => t.assignee === me.id && t.status === 'Ditinjau').length +
                ' kiriman saya ditinjau'
              }
              icon={FileCheck2}
              variant="proof"
              onClick={() => go('evidence', 'mine')}
            />
          )}
          <FocusCard
            title="Cek risiko"
            body={
              s.risks
                ? s.risks + ' risiko masih aktif'
                : Object.values(db.risks).some((r) => r.projectId === project.id)
                  ? 'Semua risiko selesai'
                  : 'Tidak ada risiko terdeteksi'
            }
            icon={ShieldAlert}
            variant={s.risks ? 'risk' : 'calm'}
            onClick={() => go('risks')}
          />
          <FocusCard
            title={canManage ? 'Beban 7 hari' : 'Beban saya'}
            body={
              teamLoad
                ? (canManage ? teamLoad.name + ' ' : '') +
                  (teamLoad.capacity
                    ? 'lebih ' +
                      Number((teamLoad.hours - teamLoad.capacity).toFixed(1)).toLocaleString('id-ID') +
                      ' jam'
                    : 'tidak tersedia')
                : canManage
                  ? 'Lihat kapasitas tim'
                  : myLoad.hours + ' dari ' + myLoad.capacity + ' jam'
            }
            icon={UsersRound}
            variant={teamLoad ? 'risk' : 'team'}
            onClick={() => go('team', canManage ? overloaded?.id : me.id)}
          />
        </section>
      </>
    ) : (
      <section className="empty-project card stack">
        <h2>Ringkasan belum tersedia</h2>
        <p className="muted">Progres dan risiko akan dihitung setelah ada tugas.</p>
        <button className="btn" onClick={() => go('project', project.id)}>
          Buka proyek <ChevronRight />
        </button>
      </section>
    )
  if (focused)
    return (
      <Briefing
        key={project.id}
        name={name.length < 22 ? name : 'Tim'}
        title={title.length > 64 ? title.slice(0, 60).trimEnd() + '…' : title}
        cta={cta}
        act={act}
        create={canManage && !paused && !completed && !!tasks.length}
        queue={<Attention focused />}
        summary={summary}
        activity={<ActivityPanel />}
        done={s.verified}
        plan={s.plan}
        blocked={s.blocked}
        changeView={changeView}
        progress={s.progress}
        total={s.total}
      />
    )
  return (
    <>
      <section className="salutation">{banner}</section>
      {!db.archived && <Attention />}
      {summary}
    </>
  )
}
const statuses: Status[] = [
  'Belum mulai',
  'Dikerjakan',
  'Ditinjau',
  'Perlu revisi',
  'Terhambat',
  'Terverifikasi',
]
export function GlobalSearch() {
  const { db, projects, close, open, go, sheet, selectProject, me, project: current } = useApp()
  const key = 'teamour.search.' + db.id + '.' + me.id
  const previous = history.state?.returnSearch
  const snapshot =
    previous?.account === ['teamour.project', db.id, me.id].join('.') ? previous.filters : undefined
  const saved = read(key, true).split('\n')
  const blocked = sheet?.id === 'blocked'
  const local = blocked || sheet?.id === 'project'
  const [q, change] = useState<string>(snapshot?.q ?? (local ? '' : saved[0] || ''))
  const [requestedProject, choose] = useState<string>(
    snapshot?.project ?? (local ? (current?.id ?? '') : saved[1] || ''),
  )
  const [requestedMember, filter] = useState<string>(snapshot?.member ?? (local ? '' : saved[2] || ''))
  const [state, status] = useState<string>(
    snapshot?.state ?? (blocked ? 'Terhambat' : local ? '' : saved[3] || ''),
  )
  const [filters, setFilters] = useState<boolean>(snapshot ? false : sheet?.id === 'project')
  const [limit, more] = useState(snapshot ? Number(previous.limit) || 8 : 8)
  const [requestedArchives, include] = useState<boolean>(
    snapshot?.archives ?? (!local && saved[4] === '1'),
  )
  const {
    project,
    member,
    archives,
    message: scopeNotice,
  } = resolveScope(
    { project: requestedProject, member: requestedMember, archives: requestedArchives },
    projects,
    db.users,
  )
  const [saving, setSaving] = useState(false)
  const [label, setLabel] = useState('')
  const { presets, message, announce, undo, remove, existing, savePreset, revert, busy } = usePresets(
    key + '.presets',
  )
  useEffect(() => {
    if (!scopeNotice) return
    choose(project)
    filter(member)
    include(archives)
    announce(scopeNotice)
  }, [scopeNotice, project, member, archives, announce])
  const criteria = [q, project, member, state, archives ? '1' : '0'].join('\n')
  const lastCriteria = useRef(criteria)
  const finder = useRef<HTMLDivElement>(null)
  const filterButton = useRef<HTMLButtonElement>(null)
  const nextFocus = useRef<{ kind: 'result' | 'chip'; index: number } | null>(null)
  useLayoutEffect(() => {
    const target = nextFocus.current
    if (!target || !finder.current) return
    nextFocus.current = null
    const isChip = target.kind === 'chip'
    const items = finder.current.querySelectorAll<HTMLButtonElement>(
      isChip ? '.active-filters button' : '[data-result]',
    )
    const index = isChip ? Math.min(target.index, items.length - 1) : target.index
    const button = items[index] ?? filterButton.current
    button?.focus()
  }, [criteria, filters, limit])
  useEffect(() => {
    if (criteria !== lastCriteria.current) {
      more(8)
      lastCriteria.current = criteria
    }
    if (!local) remember(key, criteria, true)
  }, [key, criteria, local])
  const term = q.trim().toLowerCase()
  const match = (value: string) => value.toLowerCase().includes(term)
  const index = useMemo(() => {
    const byProject = new Map<string, Task[]>()
    const byId = new Map(db.tasks.map((t) => [t.id, t]))
    const proofs = new Map<string, typeof db.evidence>()
    for (const t of db.tasks) {
      if (!byProject.has(t.projectId)) byProject.set(t.projectId, [])
      byProject.get(t.projectId)!.push(t)
    }
    for (const proof of db.evidence) {
      const projectId = byId.get(proof.taskId)?.projectId
      if (!projectId) continue
      if (!proofs.has(projectId)) proofs.set(projectId, [])
      proofs.get(projectId)!.push(proof)
    }
    const risks = new Map(projects.map((p) => [p.id, risksFor(db, p).filter((r) => r.active)]))
    return { byId, byProject, proofs, risks, people: new Map(db.users.map((u) => [u.id, u.name])) }
  }, [db, projects])
  function excerpt(...values: (string | undefined)[]) {
    if (!term) return
    const value = values.find((v) => v && match(v))
    if (!value) return
    const start = Math.max(value.toLowerCase().indexOf(term) - 27, 0)
    const end = Math.min(value.length, start + Math.max(86, term.length + 32))
    return (start ? '…' : '') + value.slice(start, end) + (end < value.length ? '…' : '')
  }
  const scope = projects.filter(
    (p) => (archives || p.status !== 'Diarsipkan') && (!project || p.id === project),
  )
  const people = db.users.filter((u) => !project || scope.some((p) => p.members.includes(u.id)))
  const chips: { key: string; label: string; clear: () => void }[] = []
  const selectedProject = projects.find((p) => p.id === project)
  const selectedMember = people.find((p) => p.id === member)
  if (selectedProject)
    chips.push({ key: 'project', label: selectedProject.name, clear: () => choose('') })
  if (selectedMember)
    chips.push({
      key: 'member',
      label: 'Anggota ' + displayName(selectedMember, people),
      clear: () => filter(''),
    })
  if (state) chips.push({ key: 'status', label: state, clear: () => status('') })
  if (archives)
    chips.push({
      key: 'archives',
      label: 'Arsip',
      clear: () => {
        include(false)
        if (selectedProject?.status === 'Diarsipkan') choose('')
      },
    })
  const results: {
    id: string
    title: string
    meta: string
    snippet?: string
    icon: LucideIcon
    action: () => void
  }[] = []
  if (!state && !member) {
    for (const p of scope)
      if (match(p.name) || match(p.description))
        results.push({
          id: p.id,
          title: p.name,
          meta: 'Proyek · ' + p.status,
          snippet: excerpt(p.description),
          icon: FolderKanban,
          action: () => go('project', p.id),
        })
    for (const u of people) {
      const role = roleLabel(project && scope[0]?.memberOnly?.includes(u.id) ? 'Member' : u.role)
      const roleProject =
        term && scope.find((p) => p.members.includes(u.id) && match(p.memberRoles?.[u.id] ?? ''))
      if (
        roleProject ||
        match(u.name) ||
        match(u.email) ||
        match(role) ||
        match(u.division ?? '') ||
        match(u.bio ?? '') ||
        u.skills?.some(match)
      )
        results.push({
          id: u.id,
          title: displayName(u, people),
          meta: roleProject ? roleProject.memberRoles![u.id] + ' · ' + roleProject.name : role,
          icon: UsersRound,
          action: () => {
            if (roleProject) selectProject(roleProject.id)
            else if (project) selectProject(project)
            go('team', u.id)
          },
        })
    }
  }
  for (const p of scope) {
    for (const t of index.byProject.get(p.id) ?? []) {
      if ((member && t.assignee !== member) || (state && t.status !== state)) continue
      const comments = term ? t.comments.filter((c) => c.id && match(c.text)) : []
      const snippet = excerpt(
        t.milestone,
        t.description,
        t.blocker,
        ...(t.criteria ?? []),
        ...t.comments.filter((c) => !c.id).map((c) => c.text),
      )
      const taskResult = !!snippet || match(t.title) || match(index.people.get(t.assignee) ?? '')
      if (taskResult)
        results.push({
          id: t.id,
          title: t.title,
          meta: p.name + ' / ' + t.status,
          snippet,
          icon: CircleCheck,
          action: () => open('task', t.id),
        })
      comments.forEach((comment, i) =>
        results.push({
          id: !taskResult && !i ? t.id : 'comment-' + t.id + '-' + comment.id,
          title: t.title,
          meta:
            p.name +
            ' / Komentar' +
            (comments.length > 1 ? ' ' + (i + 1) + ' dari ' + comments.length : ''),
          snippet: excerpt(comment.text),
          icon: MessageSquareText,
          action: () =>
            go(
              'board',
              p.id + '/catatan/' + t.id + '/' + comment.id + '?space=' + encodeURIComponent(db.id),
            ),
        }),
      )
    }
    if (q.trim() && !state)
      for (const proof of index.proofs.get(p.id) ?? []) {
        const task = index.byId.get(proof.taskId)
        if (
          !task ||
          (member && proof.userId !== member) ||
          ![
            proof.description,
            proof.note,
            proof.attachment?.name,
            ...(proof.attachments ?? []).map((a) => a.name),
            proof.type,
            task.title,
          ].some((s) => s && match(s))
        )
          continue
        results.push({
          id: 'ev-' + proof.id,
          title: task.title + ' · ' + proof.type,
          meta: 'Bukti ' + proof.status + ' / ' + p.name,
          snippet: excerpt(
            proof.description,
            proof.note,
            proof.attachment?.name,
            ...(proof.attachments ?? []).map((f) => f.name),
          ),
          icon: FileText,
          action: () => go('evidence', task.id + '~' + proof.id),
        })
      }
    if (!member && !state) {
      const risks = index.risks.get(p.id) ?? []
      const matches = riskMatches(db, index.byProject.get(p.id) ?? [], risks, term)
      for (const r of risks.filter((r) => !term || matches.has(r.id)))
        results.push({
          id: r.id,
          title: r.title,
          meta: 'Risiko / ' + p.name,
          snippet: !match(r.title) ? matches.get(r.id) : undefined,
          icon: ShieldAlert,
          action: () => {
            selectProject(p.id)
            go('risks', r.id)
          },
        })
    }
  }
  const score = (title: string) =>
    title.toLowerCase() === q.trim().toLowerCase()
      ? 0
      : title.toLowerCase().startsWith(q.trim().toLowerCase())
        ? 1
        : match(title)
          ? 2
          : 3
  if (q.trim()) results.sort((a, b) => score(a.title) - score(b.title))
  useEffect(() => {
    const prev = history.state?.returnSearch
    if (prev?.result) {
      const button = Array.from(document.querySelectorAll<HTMLElement>('[data-result]')).find(
        (b) => b.dataset.result === prev.result,
      )
      if (button) {
        button.focus({ preventScroll: true })
        button.closest('.sheet-body')!.scrollTop = prev.scroll
        return
      }
    }
    document
      .querySelector<HTMLElement>('.finder ' + (sheet?.id && !blocked ? '#filter-' + sheet.id : 'input'))
      ?.focus()
  }, [sheet?.id])
  return (
    <Sheet title={local && project ? 'Cari di proyek' : 'Cari di ruang kerja'} onClose={close} island>
      <div className="finder stack" ref={finder}>
        <Search
          value={q}
          onChange={change}
          placeholder={project ? 'Cari di proyek ini' : 'Cari di ruang kerja'}
        />
        <p className="muted small">
          {state
            ? 'Cari tugas berdasarkan judul, nama pelaksana atau isi tugas.'
            : member
              ? 'Cari tugas anggota atau ketik kata kunci untuk menyertakan bukti.'
              : 'Cari proyek, orang, tugas, komentar, bukti dan risiko aktif.'}
        </p>
        {presets.length > 0 && (
          <div className="saved-searches">
            {presets.map((p) => (
              <span key={p.label}>
                <button
                  onClick={() => {
                    choose(p.project)
                    change(p.q)
                    status(p.state)
                    filter(p.member)
                    include(p.archives)
                    setFilters(false)
                  }}
                >
                  {p.label}
                </button>
                <button
                  aria-label={'Hapus tampilan ' + p.label}
                  disabled={busy}
                  onClick={() => remove(p)}
                >
                  <X size={15} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="finder-tools">
          <button
            className="btn"
            ref={filterButton}
            aria-expanded={filters}
            onClick={() => setFilters(!filters)}
          >
            <SlidersHorizontal /> Filter {chips.length || ''}
          </button>
          <button className="btn ghost" aria-expanded={saving} onClick={() => setSaving(!saving)}>
            <Bookmark size={17} />
            Simpan tampilan
          </button>
        </div>
        {saving && (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              const name = label.trim().replace(/\s+/g, ' ')
              if (name && (await savePreset({ label: name, q, project, member, state, archives }))) {
                setSaving(false)
                setLabel('')
              }
            }}
          >
            <label className="field">
              Nama tampilan
              <input
                maxLength={40}
                required
                placeholder="Misalnya Revisi minggu ini"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </label>
            <button className="btn primary" disabled={!label.trim() || busy}>
              <Check />
              {existing(label) ? 'Perbarui tampilan' : 'Simpan'}
            </button>
            {existing(label) && (
              <p className="small">Nama sudah dipakai. Ganti nama untuk menyimpan tampilan terpisah.</p>
            )}
          </form>
        )}
        {message && (
          <p className="small" role="status">
            {message}
          </p>
        )}
        {undo && (
          <button className="text-link" disabled={busy} onClick={revert}>
            {undo.before ? 'Urungkan penyimpanan' : 'Urungkan penghapusan ' + undo.after?.label}
          </button>
        )}
        {!filters && chips.length > 0 && (
          <div className="active-filters">
            {chips.map((chip, index) => (
              <button
                key={chip.key}
                className="btn"
                aria-label={'Hapus filter ' + chip.label}
                onClick={() => {
                  nextFocus.current = { kind: 'chip', index }
                  chip.clear()
                }}
              >
                {chip.label} <X size={15} />
              </button>
            ))}
          </div>
        )}
        {filters && (
          <div className="filter-set">
            <label className="field">
              Proyek
              <select
                id="filter-project"
                value={project}
                onChange={(e) => {
                  choose(e.target.value)
                  if (
                    member &&
                    e.target.value &&
                    !projects.find((p) => p.id === e.target.value)?.members.includes(member)
                  ) {
                    filter('')
                    announce('Pilihan anggota dihapus karena tidak terdaftar di proyek ini.')
                  }
                }}
              >
                <option value="">Semua</option>
                {projects
                  .filter((p) => archives || p.status !== 'Diarsipkan')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              Status
              <select id="filter-status" value={state} onChange={(e) => status(e.target.value)}>
                <option value="">Semua</option>
                {statuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Anggota
              <select id="filter-member" value={member} onChange={(e) => filter(e.target.value)}>
                <option value="">Semua</option>
                {people.map((u) => (
                  <option key={u.id} value={u.id}>
                    {displayName(u, people)}
                  </option>
                ))}
              </select>
            </label>
            <label className="row">
              <input
                type="checkbox"
                checked={archives}
                onChange={(e) => {
                  include(e.target.checked)
                  if (
                    !e.target.checked &&
                    projects.find((p) => p.id === project)?.status === 'Diarsipkan'
                  )
                    choose('')
                }}
              />
              Sertakan proyek arsip
            </label>
            <button
              className="btn primary"
              onClick={() => {
                nextFocus.current = { kind: 'result', index: 0 }
                setFilters(false)
              }}
            >
              Lihat {results.length} hasil
            </button>
          </div>
        )}
        <div className="row">
          <b aria-live="polite">{results.length} hasil</b>
          {chips.length > 0 && (
            <button
              className="btn ghost"
              onClick={() => {
                filterButton.current?.focus()
                include(false)
                choose('')
                status('')
                filter('')
              }}
            >
              <X size={16} />
              Atur ulang filter
            </button>
          )}
        </div>
        {results.slice(0, limit).map(({ id, title, icon: Icon, meta, snippet, action }) => (
          <button
            className="member-account"
            key={id}
            data-result={id}
            onClick={(event) => {
              const returnSearch = {
                account: ['teamour.project', db.id, me.id].join('.'),
                id: sheet?.id,
                filters: { q, project, state, member, archives },
                limit,
                result: id,
                scroll: event.currentTarget.closest('.sheet-body')?.scrollTop ?? 0,
              }
              history.replaceState({ ...history.state, limit, returnSearch }, '', location.href)
              action()
            }}
          >
            <Icon />
            <span>
              {title}
              <small>{meta}</small>
              {snippet && <small>{snippet}</small>}
            </span>
            <ChevronRight />
          </button>
        ))}
        {limit < results.length && (
          <button
            className="btn"
            onClick={() => {
              nextFocus.current = { kind: 'result', index: limit }
              more(limit + 10)
            }}
          >
            Tampilkan lainnya
          </button>
        )}
        {!results.length && (
          <Empty
            title="Belum ada yang cocok"
            description="Ubah kata kunci atau hapus filter untuk memperluas pencarian."
          />
        )}
      </div>
    </Sheet>
  )
}

function byDue(a: Task, b: Task) {
  const rank = { Kritis: 0, Tinggi: 1, Sedang: 2, Rendah: 3 }
  return a.due.localeCompare(b.due) || rank[a.priority] - rank[b.priority] || a.id.localeCompare(b.id)
}

function Attention({ focused = false }: { focused?: boolean } = {}) {
  const { db, me, projects, go, open, canManage } = useApp()
  const [expanded, expand] = useState(false)
  const { project: current } = useApp()
  const scopeKey = ['teamour.scope', db.id, me.id, current?.id].join('.')
  const [all, setAll] = useState(() => !focused || read(scopeKey, true) === 'all')
  const scope = projects.filter(
    (p) => (all || p.id === current?.id) && ['Aktif', 'Perencanaan'].includes(p.status),
  )
  const tasks = db.tasks.filter((t) => scope.some((p) => p.id === t.projectId))
  const managed = new Set(scope.filter((p) => canManage && canManageProject(me, p)).map((p) => p.id))
  const proofs = pendingProofs(db.evidence)
  const waiting = reviewQueue(tasks, me.id, proofs)
  const verified = new Set(tasks.filter((t) => t.status === 'Terverifikasi').map((t) => t.id))
  const parents = new Set(tasks.filter((t) => t.parentId && !verified.has(t.id)).map((t) => t.parentId))
  const waitingForDeps = (task: Task) =>
    task.status === 'Belum mulai' && (parents.has(task.id) || task.deps.some((id) => !verified.has(id)))
  const day = today()
  const soon = today(2)
  const urgent = tasks
    .filter((t) => t.assignee === me.id || managed.has(t.projectId))
    .filter((t) => needsAttention(t, day, soon))
  const reviews = scope.flatMap((p) =>
    risksFor(db, p).filter(
      (r) => r.active && r.reviewOwnerId === me.id && r.scheduledFor && r.scheduledFor <= today(),
    ),
  )
  const [query, search] = useState('')
  const rows = [...waiting, ...reviews, ...urgent].sort(compareActions)
  const actionLabel = (task?: Task) =>
    !task
      ? 'Tinjau risiko'
      : task.status === 'Ditinjau'
        ? 'Tinjau bukti'
        : waitingForDeps(task)
          ? 'Menunggu tugas lain'
          : task.status
  const needle = query.trim().toLowerCase()
  const queue = rows.filter(
    (t) =>
      !needle ||
      [
        t.title,
        scope.find((p) => p.id === t.projectId)?.name,
        db.users.find((u) => u.id === ('assignee' in t ? t.assignee : me.id))?.name,
        'assignee' in t ? t.status : 'Tinjau risiko',
        'assignee' in t ? actionLabel(t) : '',
        'assignee' in t ? t.priority : t.severity,
      ]
        .join(' ')
        .toLowerCase()
        .includes(needle),
  )
  const showProject = !focused || (all && projects.length > 1)
  const excluded = !scope.length && current
  const emptyTitle = excluded
    ? 'Proyek ' + current.status.toLocaleLowerCase('id')
    : 'Antrean Anda kosong'
  const emptyHint = excluded
    ? 'Antrean hanya mencakup proyek aktif dan dalam perencanaan.'
    : 'Tidak ada tugas mendesak, hambatan atau tinjauan saat ini.'
  const projectLink = excluded && (
    <button className="text-link" onClick={() => go('board', current.id)}>
      Lihat tugas proyek
    </button>
  )
  const scopeControl =
    focused && projects.length > 1 ? (
      <select
        aria-label="Cakupan tindakan"
        value={all ? 'all' : 'one'}
        onChange={(e) => {
          remember(scopeKey, e.target.value, true)
          setAll(e.target.value === 'all')
          expand(false)
        }}
      >
        <option value="all">Aktif + rencana</option>
        <option value="one">Proyek ini</option>
      </select>
    ) : (
      <span className="muted small">{focused ? 'Proyek ini' : 'Aktif + rencana'}</span>
    )
  if (focused)
    return (
      <section className={'action-list ' + (rows.length ? 'priority-queue' : 'queue-ready')}>
        <div className="queue-tools">
          <Search
            value={query}
            onChange={(v) => {
              search(v)
              expand(false)
            }}
            placeholder="Cari tindakan"
          />
          {scopeControl}
        </div>
        {queue.length > 0 ? (
          <>
            <div className="action-columns" aria-hidden="true">
              <span>Pekerjaan ({queue.length})</span>
              <span>Pelaksana</span>
              <span>Tenggat</span>
              <span>Prioritas</span>
              <span>Status</span>
            </div>
            {queue.slice(0, expanded ? queue.length : 4).map((t) => {
              const task = 'assignee' in t ? t : undefined
              const review = task?.status === 'Ditinjau'
              const owner = db.users.find((u) => u.id === (task?.assignee ?? me.id))
              const date = 'assignee' in t ? actionDue(t) : t.scheduledFor!
              const late = date < today()
              const label = actionLabel(task)
              const level = 'assignee' in t ? t.priority : t.severity
              const status = review
                ? 'review'
                : !task || task.status === 'Terhambat' || waitingForDeps(task)
                  ? 'blocked'
                  : task.status === 'Perlu revisi'
                    ? 'revise'
                    : 'active'
              return (
                <button
                  className={'queue-item action-line ' + (review ? 'review-link' : '')}
                  key={(task ? 't' : 'r') + t.id}
                  onClick={() =>
                    !task ? go('risks', t.id) : review ? go('evidence', t.id) : open('task', t.id)
                  }
                >
                  <span className="action-task">
                    <strong>{t.title}</strong>
                    {showProject && <small>{scope.find((p) => p.id === t.projectId)?.name}</small>}
                  </span>
                  <span className="action-owner">
                    <Avatar user={owner} size={25} />
                    {owner ? displayName(owner, db.users) : 'Tim'}
                  </span>
                  <span className={'action-date' + (late ? ' late' : '')}>
                    <span className="sr-only">{review ? 'Batas tinjauan' : 'Tenggat'} </span>
                    {late ? 'Lewat ' : ''}
                    {dateLabel(date)}
                  </span>
                  <span className="action-priority">{level}</span>
                  <span className={'action-status ' + status}>
                    {label}
                    <ChevronRight size={15} />
                  </span>
                </button>
              )
            })}
            {queue.length > 4 && (
              <button className="text-link" onClick={() => expand(!expanded)}>
                {expanded ? 'Ringkas daftar' : 'Lihat ' + queue.length + ' pekerjaan'}
              </button>
            )}
          </>
        ) : (
          <div className="clear-queue">
            <CircleCheck size={20} />
            <div>
              <h2>{needle ? 'Tidak ada hasil' : emptyTitle}</h2>
              <p>{needle ? 'Coba judul tugas atau nama pelaksana.' : emptyHint}</p>
            </div>
            {!needle && projectLink}
            {needle && (
              <button className="text-link" onClick={() => search('')}>
                Hapus pencarian
              </button>
            )}
          </div>
        )}
      </section>
    )
  if (!queue.length)
    return (
      <section className="card queue-ready">
        <CircleCheck />
        <div>
          <h2>{emptyTitle}</h2>
          <p className="muted">{emptyHint}</p>
          {projectLink}
        </div>
      </section>
    )
  return (
    <section className="card priority-queue">
      <div className="feed-title">
        <h2>
          <span>Perlu perhatian</span> <small>{queue.length}</small>
        </h2>
        {scopeControl}
      </div>
      {queue.slice(0, expanded ? queue.length : 3).map((t) => {
        if (!('assignee' in t))
          return (
            <button className="queue-item" key={t.id} onClick={() => go('risks', t.id)}>
              <span className="queue-icon warn">
                <ShieldAlert size={18} />
              </span>
              <span>
                <strong>{t.title}</strong>
                <small>{scope.find((p) => p.id === t.projectId)?.name}</small>
              </span>
              <span className="warn">
                Tinjau risiko<small>{dateLabel(t.scheduledFor!)}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          )
        const review = t.status === 'Ditinjau',
          blocked = t.status === 'Terhambat' || waitingForDeps(t),
          Icon = review ? FileText : blocked ? TriangleAlert : ClipboardList
        return (
          <button
            className={'queue-item' + (review ? ' review-link' : '')}
            key={t.id}
            onClick={() => (review ? go('evidence', t.id) : open('task', t.id))}
          >
            <span className={'queue-icon ' + (blocked ? 'warn' : '')}>
              <Icon size={18} />
            </span>
            <span>
              <strong>{t.title}</strong>
              <small>
                {showProject && (scope.find((p) => p.id === t.projectId)?.name ?? '') + ' · '}
                {db.users.find((u) => u.id === t.assignee)?.name}
              </small>
            </span>
            <span
              className={blocked || (review ? (t.reviewDue ?? t.due) : t.due) < today() ? 'warn' : ''}
            >
              {actionLabel(t)}
              <small>
                {review && t.reviewDue
                  ? (t.reviewDue < today() ? 'Lewat ' : '') + dateLabel(t.reviewDue)
                  : review
                    ? ago(proofs.get(t.id)?.at ?? t.updated).toLowerCase()
                    : (t.due < day ? 'Lewat ' : '') + dateLabel(t.due)}
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
        )
      })}
      {queue.length > 3 && (
        <button className="text-link" onClick={() => expand(!expanded)}>
          {expanded ? 'Ringkas daftar' : 'Lihat ' + queue.length + ' pekerjaan'}
        </button>
      )}
    </section>
  )
}

export function Dashboard() {
  const { open, project, db, me, go, canManage, projects, param } = useApp()
  const key = ['teamour.view', db.id, me.id, 'focus'].join('.')
  const focused = !db.archived && (param === 'fokus' || (param !== 'lengkap' && read(key) !== 'off'))
  const changeView = () => {
    remember(key, focused ? 'off' : 'on')
    go('dashboard', focused ? 'lengkap' : 'fokus', true)
  }
  if (!project) {
    const first = projects.length === 0
    const canCreate = canCreateProject(me, db)
    return (
      <div className="home home-start">
        <section className="card start-guide">
          <img src="./mark.svg" alt="" />
          <span className="muted">{db.name}</span>
          <h1>{first ? 'Belum ada proyek' : 'Semua proyek diarsipkan'}</h1>
          <p>
            {db.archived
              ? 'Ruang kerja diarsipkan. Pemilik dapat memulihkannya di Ruang kerja.'
              : !first
                ? 'Buka daftar proyek untuk melihat arsip.'
                : canCreate
                  ? db.type === 'Organisasi'
                    ? 'Buat kegiatan, tentukan divisi, lalu bagi tugas sesuai jadwal relawan.'
                    : db.type === 'Usaha'
                      ? 'Tentukan hasil yang perlu diserahkan kepada pelanggan, jadwal dan penanggung jawabnya.'
                      : 'Tentukan hasil yang ingin dicapai tim dan pilih tenggat pertamanya.'
                  : 'Minta pengelola menambahkan Anda ke proyek untuk mulai bekerja.'}
          </p>
          <div className="daily-actions">
            {first && canCreate ? (
              <button className="btn primary" onClick={() => open('create-project')}>
                <Plus />
                Buat proyek
              </button>
            ) : (
              <button className="btn primary" onClick={() => go(first ? 'workspace' : 'projects')}>
                {first ? 'Lihat ruang kerja' : 'Lihat proyek'}
              </button>
            )}
            {first && me.role === 'Owner' && canManage && (
              <button className="btn" onClick={() => go('workspace', '~invite')}>
                <UsersRound />
                {shared ? 'Tambah anggota' : localMemberLabel}
              </button>
            )}
          </div>
        </section>
      </div>
    )
  }
  return (
    <div className={focused ? 'home home-brief' : 'home'} data-kind={db.type}>
      <div className="home-body">
        {!focused && (
          <header className="home-bar">
            <div className="phone-project">
              <ProjectPicker />
            </div>
            <button className="btn filter-project" onClick={() => open('search', 'project')}>
              <ListFilter size={18} /> Cari di proyek ini
            </button>
            {!db.archived && (
              <button
                type="button"
                className="btn switch-brief"
                onClick={changeView}
                title={
                  focused ? 'Kembali ke beranda lengkap' : 'Tampilkan pekerjaan utama dan lipat rincian'
                }
              >
                {focused ? <PanelsTopLeft size={17} /> : <Scan size={17} />}{' '}
                {focused ? 'Lengkap' : 'Fokus'}
              </button>
            )}
            {!focused && (
              <button
                className="btn home-history"
                aria-label="Aktivitas"
                onClick={() => open('activity')}
              >
                <History size={18} />
                <span>Aktivitas</span>
              </button>
            )}
          </header>
        )}
        <Overview focused={focused} changeView={changeView} />
      </div>
      {!focused && (
        <aside className="activity-panel glass">
          <div className="today-date">
            <CalendarDays size={17} />
            {new Date().toLocaleDateString('id-ID', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </div>
          <ActivityPanel preview={4} />
        </aside>
      )}
    </div>
  )
}

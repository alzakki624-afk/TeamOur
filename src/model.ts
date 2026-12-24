export type Role = 'Owner' | 'Project Manager' | 'Member'
export type Priority = 'Rendah' | 'Sedang' | 'Tinggi' | 'Kritis'
export type Status =
  'Belum mulai' | 'Dikerjakan' | 'Terhambat' | 'Ditinjau' | 'Perlu revisi' | 'Terverifikasi'
export type Mode = 'system' | 'clear' | 'tinted'
export type WorkspaceType = 'Usaha' | 'Organisasi' | 'Pendidikan' | 'Umum'
export interface User {
  photo?: string
  bio?: string
  pending?: boolean
  division?: string
  skills?: string[]
  dailyHours?: number[]
  hoursByDate?: Record<string, number>
  notifications?: {
    muted?: string[]
    quietStart?: number
    quietEnd?: number
    digest?: boolean
    readDue?: string[]
    snoozedDue?: Record<string, number>
  }
  unavailable?: string[]
  id: string
  name: string
  email: string
  role: Role
  capacity: number
}
export interface Project {
  handovers?: {
    id: string
    items: { id: string; title: string; version: number }[]
    sentAt: number
    sentBy: string
    receivedAt?: number
    receivedBy?: string
    note?: string
  }[]
  archivedAt?: number
  archivedHealth?: {
    asOf: string
    plan: number
    elapsed: number
    health: number
    healthLabel: string
    factors: { label: string; weight: number; value: number | null; reason: string }[]
  }
  memberOnly?: string[]
  plans?: import('./insights/planning').ProjectPlan[]
  review?: import('./insights/planning').ProjectReview
  closedManager?: string
  previousStatus?: 'Perencanaan' | 'Aktif' | 'Ditunda' | 'Selesai'
  createdBy?: string
  createdAt?: number
  template?: string
  category?: string
  id: string
  name: string
  description: string
  start: string
  due: string
  manager: string
  members: string[]
  memberRoles?: Record<string, string>
  priority: Priority
  status: 'Perencanaan' | 'Aktif' | 'Ditunda' | 'Selesai' | 'Diarsipkan'
  milestones: string[]
}
export interface TaskComment {
  evidenceId?: string
  id?: string
  kind?: 'Pertanyaan' | 'Balasan' | 'Terjawab' | 'Keputusan'
  replyTo?: string
  mentions?: string[]
  userId: string
  text: string
  at: number
}
export interface Task {
  startedOn?: string
  seriesExcept?: string[]
  delegation?: { evidenceId: string; by: string; to: string; until: string; reason: string }
  reviewDue?: string
  criteria?: string[]
  parentId?: string
  repeat?: 'Mingguan' | 'Bulanan'
  seriesId?: string
  verifiedAt?: number
  createdBy?: string
  createdAt?: number
  revisionPending?: boolean
  revisionHours?: number
  id: string
  projectId: string
  title: string
  description: string
  assignee: string
  reviewer: string
  priority: Priority
  start: string
  due: string
  status: Status
  hours: number
  progress: number
  required: boolean
  deps: string[]
  milestone: string
  blocker?: string
  updated: number
  comments: TaskComment[]
}
export function effectiveReviewer(task: Task, evidenceId?: string, date = today()) {
  const delegation = task.delegation
  return task.status === 'Ditinjau' &&
    delegation &&
    date <= delegation.until &&
    (!evidenceId || delegation.evidenceId === evidenceId)
    ? delegation.to
    : task.reviewer
}
export interface Evidence {
  criterionRefs?: string[]
  acceptedCriteria?: string[]
  correctedAt?: number
  criteria?: string[]
  attachments?: NonNullable<Evidence['attachment']>[]
  attachment?: { name: string; data: string; size: number }
  priorProgress?: number
  id: string
  taskId: string
  userId: string
  type: string
  url: string
  description: string
  at: number
  status: 'Menunggu' | 'Perlu revisi' | 'Diterima'
  reviewer?: string
  note?: string
  reviewedAt?: number
}
export interface EventLog {
  requestId?: string
  decisionText?: string
  simulated?: boolean
  commentId?: string
  changes?: string[]
  evidenceId?: string
  taskStatus?: Status
  mentions?: string[]
  recipients?: string[]
  snoozed?: Record<string, number>
  id: string
  userId: string
  at: number
  text: string
  kind: 'Proyek' | 'Tugas' | 'Bukti' | 'Risiko' | 'Keputusan' | 'Tim'
  projectId?: string
  taskId?: string
  readBy: string[]
  target?: string
}
export type Change = Pick<
  EventLog,
  | 'requestId'
  | 'commentId'
  | 'simulated'
  | 'changes'
  | 'decisionText'
  | 'text'
  | 'kind'
  | 'projectId'
  | 'taskId'
  | 'target'
  | 'taskStatus'
  | 'mentions'
  | 'evidenceId'
>
export type RiskCategory =
  'Ketergantungan' | 'Tenggat' | 'Beban kerja' | 'Aktivitas' | 'Bukti' | 'Penugasan' | 'Hambatan'
export interface RiskState {
  reviewOwnerId?: string
  scheduledFor?: string
  initialCause?: string
  triggerId?: string
  reviewOn?: string
  history?: { at: number; userId: string; text: string; taskId?: string }[]
  status: 'Terbuka' | 'Dikonfirmasi' | 'Tindakan direncanakan' | 'Selesai' | 'Diabaikan'
  reason?: string
  at: number
  userId: string
  title: string
  projectId: string
  decision?: string
  rejected?: string[]
  taskId?: string
  detectedAt?: number
  category?: RiskCategory
  severity?: Priority
  cause?: string
  source?: string
  related?: string[]
  cleared?: boolean
}
export function canCreateProject(me: User, db: Space) {
  return (
    !me.pending &&
    !db.archived &&
    db.users.some((u) => u.id === me.id && !u.pending && u.role === me.role)
  )
}

export function canManageProject(me: User, project?: Project) {
  if (me.pending) return false
  if (me.role === 'Owner') return true
  if (!project) return me.role === 'Project Manager'
  if (!project.members.includes(me.id) || project.memberOnly?.includes(me.id)) return false
  return me.role === 'Project Manager' || (project.manager === me.id && project.createdBy === me.id)
}
export type TeamRequest = {
  reason?: string
  replaces?: string[]
  skippedDates?: string[]
  schedule?: Record<string, number>
  assignments?: { taskId: string; assignee?: string; reviewer?: string }[]
  retainRiskIds?: string[]
  id: string
  by: string
  start: string
  result?: 'Disetujui' | 'Ditolak' | 'Ditarik'
  decidedBy?: string
  decidedAt?: number
} & (
  | { type: 'Cuti'; end: string; hours: number; excludedDates?: string[] }
  | { type: 'Serah terima'; projectId: string; from: string; to: string; work: string[] }
)
export interface Space {
  records?: import('./records').WorkspaceRecord[]
  defaultDailyHours?: number[]
  hiddenLoad?: Record<string, Record<string, number>>
  requests?: TeamRequest[]
  type?: WorkspaceType
  archived?: boolean
  formerUsers?: User[]
  cancelled?: { batchId?: string; task: Task; at: number; by: string; reason: string }[]
  id: string
  name: string
  description: string
  users: User[]
  projects: Project[]
  tasks: Task[]
  evidence: Evidence[]
  events: EventLog[]
  risks: Record<string, RiskState>
}
export type Page =
  | 'admin'
  | 'dashboard'
  | 'projects'
  | 'project'
  | 'board'
  | 'timeline'
  | 'members'
  | 'my-tasks'
  | 'evidence'
  | 'team'
  | 'workspace'
  | 'intelligence'
  | 'risks'
  | 'reports'
  | 'activity'
  | 'notifications'
  | 'settings'
  | 'profile'
export type Panel =
  | 'memberships'
  | 'site-help'
  | 'operations'
  | 'outcomes'
  | 'advice'
  | 'notifications'
  | 'task'
  | 'create-task'
  | 'edit-task'
  | 'create-project'
  | 'edit-project'
  | 'search'
  | 'account'
  | 'menu'
  | 'theme'
  | 'activity'
export interface Session {
  adviceRevision?: string
  events: EventLog[]
  db: Space
  me: User
  canManage: boolean
  project: Project | undefined
  projects: Project[]
  tasks: Task[]
  page: Page
  param: string
  go: (page: Page, param?: string, replace?: boolean) => void
  selectProject: (id: string) => void
  sheet: { type: Panel; id?: string } | null
  open: (type: Panel, id?: string) => void
  close: () => void
  save: (mutate: (draft: Space) => void, event?: Change, message?: string) => boolean
  toast: (text: string, error?: boolean) => void
  showEvent: (event: EventLog) => void
  mode: Mode
  setMode: (mode: Mode) => void
  theme: 'clear' | 'tinted'
  logout: () => void
  restore?: (space: Space, open?: boolean) => boolean
  spaces: { name: string; id: string }[]
  switchSpace: (id: string) => void
  createSpace: (name: string, description: string, type?: WorkspaceType, capacity?: number) => boolean
}
const hours = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 })
export const formatHours = (n: number) => (n > 0 && n < 0.01 ? '<0,01' : hours.format(n))
export const uid = () =>
  crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2)
export const today = (offset = 0) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export const dateLabel = (date: string) =>
  new Date(date + 'T12:00:00').toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
export function ago(time: number) {
  const now = new Date()
  const at = new Date(time)
  const minutes = Math.floor((now.getTime() - time) / 60000)
  if (at.toDateString() !== now.toDateString() && minutes >= 0) {
    const yesterday = new Date(now)
    yesterday.setDate(yesterday.getDate() - 1)
    if (at.toDateString() === yesterday.toDateString()) return 'Kemarin'
    return at.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: at.getFullYear() === now.getFullYear() ? undefined : 'numeric',
    })
  }
  return minutes < 1
    ? 'Baru saja'
    : minutes < 60
      ? minutes + ' menit lalu'
      : Math.floor(minutes / 60) + ' jam lalu'
}

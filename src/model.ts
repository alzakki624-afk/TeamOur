export type Role = 'Owner' | 'Project Manager' | 'Member'
export type Priority = 'Rendah' | 'Sedang' | 'Tinggi' | 'Kritis'
export type Status =
  'Belum mulai' | 'Dikerjakan' | 'Terhambat' | 'Ditinjau' | 'Perlu revisi' | 'Terverifikasi'
export type Mode = 'system' | 'clear' | 'tinted'
export type WorkspaceType = 'Usaha' | 'Organisasi' | 'Pendidikan' | 'Umum'
export interface User {
  unavailable?: string[]
  id: string
  name: string
  email: string
  role: Role
  capacity: number
}
export interface Project {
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
  priority: Priority
  status: 'Perencanaan' | 'Aktif' | 'Ditunda' | 'Selesai' | 'Diarsipkan'
  milestones: string[]
}
export interface Task {
  verifiedAt?: number
  createdBy?: string
  createdAt?: number
  revisionPending?: boolean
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
  comments: { userId: string; text: string; at: number }[]
}
export interface Evidence {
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
export type Change = Pick<EventLog, 'text' | 'kind' | 'projectId' | 'taskId' | 'target'>
export type RiskCategory =
  'Ketergantungan' | 'Tenggat' | 'Beban kerja' | 'Aktivitas' | 'Bukti' | 'Penugasan' | 'Hambatan'
export interface RiskState {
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
export interface Space {
  type?: WorkspaceType
  archived?: boolean
  formerUsers?: User[]
  cancelled?: { task: Task; at: number; by: string; reason: string }[]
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
export type Panel =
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
  reset: () => void
  restore?: (space: Space) => boolean
  startSpace?: (name: string, owner: string, type: WorkspaceType) => boolean
  spaces: { name: string; id: string }[]
  switchSpace: (id: string) => void
  createSpace: (name: string, description: string, type?: WorkspaceType) => boolean
}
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
  const minutes = Math.floor((Date.now() - time) / 60000)
  return minutes < 1
    ? 'Baru saja'
    : minutes < 60
      ? minutes + ' menit lalu'
      : minutes < 1440
        ? Math.floor(minutes / 60) + ' jam lalu'
        : minutes < 2880
          ? 'Kemarin'
          : new Date(time).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

import { useApp } from '../app'
import { diagnose } from '../knowledge/diagnostics'
import type { KnowledgeAction } from '../knowledge/answer'
import { canManageProject, type Page, type Session } from '../model'
import { isWritable } from '../work/workflow'

const destinations = {
  dashboard: ['Beranda', 'dashboard', 'dasbor'],
  intelligence: ['Pusat analisis', 'analisis'],
  board: ['Papan', 'papan tugas', 'papan proyek'],
  timeline: ['Linimasa', 'jadwal proyek', 'timeline'],
  project: ['Rincian proyek', 'detail proyek', 'proyek ini'],
  projects: ['Proyek', 'daftar proyek', 'semua proyek'],
  'my-tasks': ['Tugas saya'],
  team: ['Beban tim', 'tim'],
  reports: ['Laporan', 'laporan proyek'],
  risks: ['Risiko', 'risiko proyek'],
  evidence: ['Bukti', 'bukti tugas', 'bukti kerja'],
  activity: ['Aktivitas', 'aktivitas tim', 'riwayat aktivitas'],
  workspace: ['Ruang kerja', 'workspace'],
  settings: ['Pengaturan', 'setelan'],
  profile: ['Profil saya', 'profil'],
  notifications: ['Notifikasi', 'pemberitahuan'],
  search: ['Pencarian', 'pencarian global', 'cari'],
}

export function localAction(message: string): string | undefined {
  const text = message
    .trim()
    .toLowerCase()
    .replace(/[ \t]+/g, ' ')
    .replace(/^(?:tolong|mohon),? /, '')
    .replace(/[.!]$/, '')
  const create = /^(?:buat|buatkan|tambah|tambahkan) (tugas|proyek)(?: baru)?$/.exec(text)
  if (create) return create[1] === 'tugas' ? 'create-task' : 'create-project'
  const open = /^(?:buka|bukakan|lihat|tampilkan|pergi ke) (.+)$/.exec(text)
  if (!open) return
  return Object.entries(destinations).find(([, names]) =>
    names.some((name) => name.toLowerCase() === open[1]),
  )?.[0]
}

type Preview = { message: string; approve?: () => void }

function smartPreview(action: KnowledgeAction, session: Session): Preview {
  const { db, projects, me, go, open, canManage } = session
  const unavailable = { message: 'Data atau akses berubah. Periksa kembali temuan di Smart Knowledge.' }
  if (action.type === 'learn') return unavailable
  const finding =
    action.type === 'finding'
      ? diagnose(
          session,
          action.scope,
          action.subset ? new Set(action.subset) : undefined,
        ).findings.find((f) => f.id === action.id)
      : undefined
  if (
    action.type === 'finding' &&
    (!finding || JSON.stringify(finding.target) !== JSON.stringify(action.target))
  )
    return unavailable
  const target = action.type === 'task' ? { panel: 'task' as const, id: action.id } : finding?.target
  const id = action.type === 'task' ? action.projectId : finding?.projectId
  const p = projects.find((x) => x.id === id)
  if (!target || (id && !p)) return unavailable
  if ('panel' in target) {
    const panel = target.panel
    const key = target.id
    if (panel === 'task') {
      const task = db.tasks.find((t) => t.id === key && t.projectId === p?.id)
      if (!task || !p) return unavailable
      return {
        message: 'Buka tugas "' + task.title + '" di ' + p.name + '?',
        approve: () => open('task', task.id),
      }
    }
    if (!canManage || db.archived || me.role === 'Member') return unavailable
    if (panel === 'create-project') return preview(panel, session)
    if (
      !p ||
      p.id !== key ||
      !canManageProject(me, p) ||
      p.status === 'Diarsipkan' ||
      (panel === 'create-task' && !isWritable(p))
    )
      return unavailable
    return {
      message:
        'Buka formulir ' +
        (panel === 'create-task' ? 'tugas baru di ' : 'pengaturan proyek ') +
        p.name +
        '? Anda yang menentukan perubahan dan menyimpannya.',
      approve: () => open(panel, p.id),
    }
  }
  const { page, param } = target
  const labels: Partial<Record<Page, string>> = {
    project: 'rincian proyek',
    projects: 'daftar proyek',
    reports: 'laporan',
    evidence: 'bukti',
    team: 'beban tim',
    risks: 'risiko',
    workspace: 'ruang kerja',
  }
  if (!labels[page]) return unavailable
  const item =
    page === 'evidence'
      ? db.tasks.find((t) => t.id === param?.split('~')[0] && t.projectId === id)
      : undefined
  if (page === 'evidence' && !item) return unavailable
  const member = page === 'team' && param ? db.users.find((u) => u.id === param) : undefined
  const name = item?.title ?? member?.name ?? (page === 'team' ? db.name : (p?.name ?? db.name))
  return { message: 'Buka ' + labels[page] + ' untuk ' + name + '?', approve: () => go(page, param) }
}

function preview(action: string | KnowledgeAction, session: Session): Preview {
  const { db, me, sheet, go, open, canManage, project, projects } = session
  const user = db.users.find((member) => member.id === me.id)
  if (sheet?.type !== 'advice' || !user || user.pending || user.role !== me.role)
    return { message: 'Sesi tidak aktif. Masuk kembali untuk melanjutkan.' }
  if (typeof action !== 'string') return smartPreview(action, session)
  if (action === 'board' || action === 'timeline' || action === 'project') {
    if (!project || !projects.some((p) => p.id === project.id))
      return { message: 'Pilih proyek terlebih dahulu.' }
    return {
      message: 'Buka ' + destinations[action][0] + ' untuk ' + project.name + '?',
      approve: () => go(action, project.id),
    }
  }
  if (action === 'create-task' || action === 'create-project') {
    if (db.archived) return { message: 'Ruang kerja ini sudah diarsipkan dan hanya dapat dibaca.' }
    if (!canManage || user.role === 'Member')
      return {
        message: 'Hanya pemilik ruang atau pengelola proyek yang dapat membuat tugas dan proyek.',
      }
    if (action === 'create-project')
      return {
        message:
          'Buka formulir proyek baru di ' + db.name + '? Proyek baru dibuat setelah Anda menyimpannya.',
        approve: () => open('create-project'),
      }
    const target = projects.find((item) => item.id === project?.id)
    if (!target) return { message: 'Buka atau buat proyek terlebih dahulu untuk menambahkan tugas.' }
    if (!canManageProject(user, target))
      return { message: 'Anda tidak memiliki izin untuk membuat tugas di proyek ini.' }
    if (!isWritable(target))
      return {
        message: 'Proyek ini tidak menerima tugas baru. Pilih proyek yang aktif atau dalam perencanaan.',
      }
    return {
      message:
        'Buka formulir tugas untuk ' + target.name + '? Tugas baru dibuat setelah Anda menyimpannya.',
      approve: () => open('create-task', target.id),
    }
  }
  if (!Object.hasOwn(destinations, action)) return { message: 'Tindakan ini tidak tersedia di TeamOur.' }
  const destination = action as keyof typeof destinations
  return {
    message: 'Buka ' + destinations[destination][0] + ' di ' + db.name + '?',
    approve: () => {
      if (destination === 'notifications' || destination === 'search') open(destination)
      else go(destination)
    },
  }
}

export function AssistantActions({
  action,
  clear,
}: {
  action: string | KnowledgeAction
  clear: () => void
}) {
  const session = useApp()
  const { message, approve } = preview(action, session)
  return (
    <section className="assistant-permission" aria-label="Persetujuan tindakan">
      <p role="status">{message}</p>
      <div className="row">
        <button type="button" className="btn" onClick={clear}>
          Batalkan
        </button>
        {approve && (
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              const current = preview(action, session)
              if (!current.approve || current.message !== message) return
              clear()
              current.approve()
            }}
          >
            Izinkan dan buka
          </button>
        )}
      </div>
    </section>
  )
}

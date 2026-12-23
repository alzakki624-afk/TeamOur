import { useApp } from './app'
import { canManageProject, type Session } from './model'
import { isWritable } from './work/workflow'

const destinations = {
  dashboard: ['Dasbor', 'dashboard'],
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

function preview(action: string, session: Session): Preview {
  const { db, me, sheet, go, open, canManage, project, projects } = session
  const user = db.users.find((member) => member.id === me.id)
  if (sheet?.type !== 'advice' || !user || user.pending || user.role !== me.role)
    return { message: 'Sesi tidak aktif. Masuk kembali untuk melanjutkan.' }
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

export function AssistantActions({ action, clear }: { action: string; clear: () => void }) {
  const { message, approve } = preview(action, useApp())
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
              clear()
              approve()
            }}
          >
            Izinkan dan buka
          </button>
        )}
      </div>
    </section>
  )
}

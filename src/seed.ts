import {
  today,
  type Space,
  type User,
  type Task,
  type Project,
  type Evidence,
  type EventLog,
} from './model'

// The login form simulates access locally. It never transmits credentials.
export const demoCode = 'Demo-' + crypto.getRandomValues(new Uint32Array(1))[0].toString(36)

export function seed(): Space {
  const now = Date.now()
  const past = (hours: number) => now - hours * 3600000
  const users: User[] = ['Andi', 'Budi', 'Citra', 'Deni', 'Eka'].map((name, i) => ({
    id: name.toLowerCase(),
    name,
    email: name.toLowerCase() + '@teamour.id',
    capacity: name === 'Budi' ? 12 : 20,
    role: i === 0 ? 'Project Manager' : i === 4 ? 'Owner' : 'Member',
  }))
  const all = users.map((u) => u.id)
  const milestones = ['Perencanaan', 'Desain', 'Pengembangan', 'Pengujian', 'Peluncuran']
  function project(
    id: string,
    name: string,
    description: string,
    status: Project['status'],
    start: number,
    due: number,
    priority: Project['priority'],
  ): Project {
    return {
      id,
      name,
      description,
      status,
      start: today(start),
      due: today(due),
      manager: 'andi',
      members: all.slice(),
      createdBy: 'andi',
      createdAt: past(24 * Math.max(-start, 1)),
      priority,
      milestones: milestones.slice(),
    }
  }
  const projects = [
    project(
      'aurora',
      'Project Aurora',
      'Peluncuran platform digital Aurora, dari riset produk sampai pengujian dan rilis.',
      'Aktif',
      -9,
      11,
      'Tinggi',
    ),
    project(
      'komunitas',
      'Website Komunitas',
      'Situs kegiatan dan pendaftaran anggota komunitas.',
      'Perencanaan',
      4,
      32,
      'Sedang',
    ),
    project(
      'kampanye',
      'Kampanye Produk',
      'Materi peluncuran untuk kanal media sosial dan buletin.',
      'Ditunda',
      -4,
      26,
      'Sedang',
    ),
    project(
      'riset',
      'Arsip Riset',
      'Kumpulan catatan wawancara dan hasil riset pengguna.',
      'Diarsipkan',
      -31,
      -12,
      'Rendah',
    ),
  ]
  function task(
    id: string,
    title: string,
    description: string,
    assignee: string,
    status: Task['status'],
    hours: number,
    progress: number,
    start: number,
    due: number,
    stage: number,
    updated: number,
    deps: string[] = [],
    priority: Task['priority'] = 'Sedang',
  ): Task {
    return {
      id,
      projectId: 'aurora',
      title,
      description,
      assignee,
      reviewer: assignee === 'andi' ? 'eka' : 'andi',
      priority,
      status,
      hours,
      progress,
      start: today(start),
      due: today(due),
      milestone: milestones[stage],
      required: true,
      deps,
      updated: past(updated),
      verifiedAt: status === 'Terverifikasi' ? past(updated) : undefined,
      revisionPending: status === 'Perlu revisi',
      createdBy: 'andi',
      createdAt: past(216),
      comments: [],
    }
  }
  const tasks: Task[] = [
    task(
      'req',
      'Product Requirement',
      'Sepakati kebutuhan pengguna dan batas fitur peluncuran.',
      'andi',
      'Terverifikasi',
      8,
      100,
      -9,
      -8,
      0,
      195,
    ),
    task(
      'ui',
      'UI Specification',
      'Dokumentasikan komponen, ukuran dan perilaku layar.',
      'citra',
      'Terverifikasi',
      10,
      100,
      -8,
      -5,
      1,
      122,
      ['req'],
    ),
    task(
      'db',
      'Database Design',
      'Periksa skema penyimpanan, relasi pengguna dan proyek.',
      'deni',
      'Terverifikasi',
      12,
      100,
      -8,
      -6,
      1,
      145,
      ['req'],
    ),
    {
      ...task(
        'api',
        'Backend API',
        'Siapkan endpoint sesi, daftar proyek dan tugas.',
        'budi',
        'Terhambat',
        25,
        40,
        -6,
        2,
        2,
        2,
        ['db'],
        'Tinggi',
      ),
      blocker: 'Format respons autentikasi belum disepakati dengan tim frontend.',
    },
    task(
      'shell',
      'Frontend Shell',
      'Selesaikan navigasi utama serta tata letak desktop dan seluler.',
      'citra',
      'Dikerjakan',
      5,
      60,
      -4,
      3,
      2,
      25,
      ['ui'],
      'Tinggi',
    ),
    task(
      'integration',
      'Frontend Integration',
      'Hubungkan halaman proyek ke endpoint tim backend.',
      'citra',
      'Belum mulai',
      6,
      0,
      3,
      5,
      2,
      34,
      ['api'],
      'Tinggi',
    ),
    task(
      'auth',
      'Authentication Test',
      'Uji sesi masuk, keluar, dan akses sesuai peran.',
      'andi',
      'Belum mulai',
      18,
      0,
      3,
      5,
      3,
      62,
      ['api'],
      'Tinggi',
    ),
    task(
      'testing',
      'System Testing',
      'Uji alur utama di peramban desktop dan ponsel.',
      'deni',
      'Belum mulai',
      14,
      0,
      6,
      9,
      3,
      181,
      ['integration', 'auth'],
      'Tinggi',
    ),
    task(
      'docs',
      'Documentation',
      'Susun panduan penggunaan untuk anggota baru.',
      'eka',
      'Dikerjakan',
      10,
      40,
      -3,
      8,
      4,
      28,
      ['req'],
    ),
    task(
      'deploy',
      'Deployment',
      'Jalankan pemeriksaan rilis dan publikasikan versi stabil.',
      'budi',
      'Belum mulai',
      10,
      0,
      10,
      11,
      4,
      190,
      ['testing'],
      'Kritis',
    ),
    task(
      'copy',
      'Landing Copy',
      'Tulis tajuk, manfaat utama, dan ajakan untuk halaman depan.',
      'eka',
      'Perlu revisi',
      12,
      50,
      -3,
      4,
      2,
      5,
      ['req'],
    ),
    task(
      'plan',
      'Test Plan',
      'Petakan skenario pengujian untuk fitur utama.',
      'deni',
      'Ditinjau',
      6,
      100,
      -2,
      4,
      3,
      3,
      ['req'],
    ),
  ]
  const evidence: Evidence[] = tasks
    .filter((t) => ['Ditinjau', 'Perlu revisi', 'Terverifikasi'].includes(t.status))
    .reverse()
    .map((t) => {
      const waiting = t.status === 'Ditinjau',
        revision = t.status === 'Perlu revisi'
      return {
        id: 'ev-' + t.id,
        taskId: t.id,
        userId: t.assignee,
        priorProgress: 80,
        at: t.updated - (waiting ? 0 : 7200000),
        type: 'Dokumen',
        status: waiting ? 'Menunggu' : revision ? 'Perlu revisi' : 'Diterima',
        url: new URL(
          'bukti/' + t.id + '.html',
          typeof document === 'undefined' ? 'http://localhost/' : document.baseURI,
        ).href,
        description:
          t.id === 'plan'
            ? 'Skenario uji untuk akses akun, pembuatan proyek, dan pembagian tugas. Termasuk hasil yang diharapkan untuk setiap langkah.'
            : t.description,
        ...(waiting
          ? {}
          : {
              reviewer: t.reviewer,
              reviewedAt: t.updated,
              note: revision
                ? 'Perjelas manfaat untuk ketua tim pada paragraf pembuka.'
                : 'Hasil sudah sesuai dengan lingkup tugas.',
            }),
      }
    })
  const events: EventLog[] = []
  function log(userId: string, text: string, kind: EventLog['kind'], taskId: string, hours: number) {
    events.push({
      id: 'event-' + hours,
      userId,
      text,
      kind,
      taskId,
      at: past(hours),
      projectId: 'aurora',
      readBy: events.length < 4 ? [userId] : all.slice(),
    })
  }
  log('budi', 'menandai Backend API terhambat', 'Tugas', 'api', 2)
  log('deni', 'mengirim bukti Test Plan', 'Bukti', 'plan', 3)
  log('andi', 'meminta revisi Landing Copy', 'Bukti', 'copy', 5)
  log('citra', 'memperbarui Frontend Shell ke 60%', 'Tugas', 'shell', 25)
  log('eka', 'memperbarui Documentation ke 40%', 'Tugas', 'docs', 28)
  log('andi', 'menugaskan Frontend Integration kepada Citra', 'Tugas', 'integration', 34)
  log('andi', 'menyiapkan Authentication Test', 'Tugas', 'auth', 62)
  log('andi', 'menyetujui bukti UI Specification', 'Bukti', 'ui', 122)
  log('andi', 'menyetujui bukti Database Design', 'Bukti', 'db', 145)
  log('eka', 'menyetujui bukti Product Requirement', 'Bukti', 'req', 195)
  return {
    id: 'lab',
    name: 'Aurora Digital Lab',
    type: 'Usaha',
    description: 'Ruang kerja tim produk, desain, dan pengembangan Aurora.',
    users,
    projects,
    tasks,
    evidence,
    events,
    risks: {},
  }
}

import { canCreateProject, dateLabel, effectiveReviewer, today, type Session, type Task } from '../model'
import { reviewQueueCheck } from './reviewQueue'
import { shared } from '../shared'
import { diagnose, type Diagnosis, type Finding } from './diagnostics'
import { answerGuide } from './guides'

export type KnowledgeAction =
  | { type: 'finding'; scope?: string; subset?: string[]; id: string; target: Finding['target'] }
  | { type: 'task'; projectId: string; id: string }
  | { type: 'learn'; scope?: string; tab: 'analysis' | 'guides' | 'system' }

export type LocalReply = {
  text: string
  action?: string | KnowledgeAction
  sources?: string[]
}

export const category = {
  strength: 'Kekuatan',
  risk: 'Risiko',
  gap: 'Kekurangan',
  check: 'Perlu dicek',
}
export const area = {
  project: 'Proyek',
  deadline: 'Tenggat',
  balance: 'Beban tim',
  dependency: 'Ketergantungan',
  evidence: 'Bukti',
  data: 'Konsistensi data',
  progress: 'Progres',
}
export const findingAction = (f: Finding, scope?: string, subset?: string[]): KnowledgeAction => ({
  type: 'finding',
  id: f.id,
  subset,
  scope,
  target: f.target,
})
export function progress(d: Pick<Diagnosis, 'verified' | 'tasks'>) {
  return d.tasks
    ? d.verified +
        ' dari ' +
        d.tasks +
        ' tugas utama terverifikasi (' +
        Math.round((100 * d.verified) / d.tasks) +
        '%)'
    : 'Belum ada tugas utama untuk menilai progres'
}
export function totals(d: Diagnosis) {
  return (
    progress(d) +
    '. ' +
    (d.subtasks ? d.subtaskVerified + ' dari ' + d.subtasks + ' subtugas terverifikasi. ' : '') +
    'Termasuk subtugas, ' +
    d.overdue +
    ' lewat tenggat, ' +
    d.blocked +
    ' terhambat, ' +
    d.waiting +
    ' menunggu tinjauan. ' +
    d.overload +
    ' orang melebihi kapasitas minggu ini.'
  )
}
export const normalize = (v: string) =>
  v
    .toLocaleLowerCase('id')
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const hasName = (query: string, name: string) => {
  const value = normalize(name)
  return !!value && (' ' + query + ' ').includes(' ' + value + ' ')
}
export function priority(tasks: Task[], userId?: string) {
  const score = (t: Task) =>
    t.status === 'Terhambat' ? 0 : t.status === 'Perlu revisi' ? 1 : t.status === 'Ditinjau' ? 2 : 3
  const due = (t: Task) => (t.status === 'Ditinjau' && t.reviewDue ? t.reviewDue : t.due)
  const responsible = (t: Task) =>
    !!userId && (t.status === 'Ditinjau' ? effectiveReviewer(t) : t.assignee) === userId
  return tasks
    .filter((t) => t.status !== 'Terverifikasi')
    .sort(
      (a, b) =>
        +responsible(b) - +responsible(a) ||
        +(due(b) < today()) - +(due(a) < today()) ||
        score(a) - score(b) ||
        due(a).localeCompare(due(b)),
    )
}

function taskReply(s: Session, t: Task): LocalReply {
  const project = s.projects.find((p) => p.id === t.projectId)!
  const byId = new Map(s.db.tasks.filter((x) => x.projectId === project.id).map((x) => [x.id, x]))
  const deps = t.deps.map((id) => byId.get(id)).filter((x) => x?.status !== 'Terverifikasi')
  const review = t.status === 'Ditinjau'
  const person = s.db.users.find((u) => u.id === (review ? effectiveReviewer(t) : t.assignee))
  const next =
    t.status === 'Terverifikasi'
      ? 'Periksa bukti yang diterima.'
      : review
        ? 'Periksa bukti dan kriteria sebelum mengambil keputusan.'
        : t.status === 'Perlu revisi'
          ? 'Baca catatan peninjau, perbaiki hasil, lalu kirim bukti baru.'
          : t.status === 'Terhambat'
            ? 'Periksa penyebab hambatan. Catat solusinya sebelum melanjutkan.'
            : deps.length
              ? 'Periksa tugas prasyarat yang belum terverifikasi.'
              : 'Tinjau kriteria, perbarui progres, lalu kirim hasil ke peninjau.'
  const content = [
    '**' + t.title + '** · ' + project.name,
    t.status + ' · progres tercatat ' + t.progress + '% · tenggat ' + dateLabel(t.due) + '.',
    (review ? 'Peninjau' : 'Pelaksana') +
      ' saat ini ' +
      (person?.name ?? 'belum tersedia') +
      (review && t.reviewDue ? ' · tinjau sebelum ' + dateLabel(t.reviewDue) : '') +
      '.',
    deps.length
      ? 'Prasyarat belum tuntas: ' +
        deps
          .slice(0, 4)
          .map((x) => x?.title ?? 'referensi tidak ditemukan')
          .join(', ') +
        '.'
      : '',
    s.db.archived || ['Selesai', 'Diarsipkan', 'Ditunda'].includes(project.status)
      ? 'Status proyek ' + project.status + '. Periksa akses sebelum mengubah tugas.'
      : next,
  ].filter(Boolean)
  return {
    text: content.join('\n'),
    sources: [t.projectId],
    action: { type: 'task', projectId: t.projectId, id: t.id },
  }
}

export function checks(session: Session, isShared: boolean, online: boolean) {
  const { db, me, projects, events } = session
  const create = canCreateProject(me, db)
  const user = db.users.find((u) => u.id === me.id)
  const members = db.users.filter((u) => !u.pending)
  const active = projects.filter((p) => p.status === 'Aktif')
  const role = me.role === 'Owner' ? 'Pemilik' : me.role === 'Member' ? 'Anggota' : 'Pengelola proyek'
  const result = [
    {
      title: 'Akses ruang kerja',
      detail:
        role +
        ' · ' +
        members.length +
        ' anggota aktif. ' +
        (db.archived
          ? 'Ruang diarsipkan, hanya dapat dibaca.'
          : user?.pending
            ? 'Akun masih menunggu persetujuan.'
            : 'Peran berlaku untuk ruang ini. Izin mengelola tiap proyek bisa berbeda.'),
      next: 'Periksa anggota',
      action: 'workspace',
      attention: !!user?.pending || !user || !!db.archived,
    },
    {
      title: 'Proyek yang terlihat',
      detail:
        active.length +
        ' aktif dari ' +
        projects.length +
        ' proyek. ' +
        (!projects.length
          ? create
            ? 'Buat proyek untuk mulai membagi pekerjaan.'
            : 'Minta pengelola menambahkan Anda ke proyek.'
          : 'Proyek di luar akses akun dikecualikan.'),
      next: !projects.length && create ? 'Buat proyek' : 'Buka proyek',
      action: !projects.length && create ? 'create-project' : 'projects',
      attention: !active.length,
    },
    {
      title: 'Penyimpanan',
      detail: isShared
        ? 'Ruang menggunakan server tim. Riwayat obrolan tersimpan di peramban.'
        : 'Data ada di peramban ini. Simpan cadangan sebelum menghapus data situs.',
      next: 'Buka pengaturan',
      action: 'settings',
      attention: !isShared,
    },
    {
      title: 'Koneksi perangkat',
      detail: online
        ? 'Peramban melaporkan tersambung. Status penyedia AI belum diuji.'
        : 'Peramban melaporkan luring. Pemeriksaan lokal tetap bisa digunakan selama halaman terbuka.',
      attention: !online,
    },
    {
      title: 'Notifikasi',
      detail:
        (me.notifications?.muted?.length ?? 0) +
        ' kategori dibisukan. ' +
        (me.notifications?.quietStart != null ? 'Jam tenang diatur. ' : '') +
        (me.notifications?.digest ? 'Ringkasan aktif.' : 'Buka lonceng untuk memeriksa pembaruan.'),
      next: 'Buka notifikasi',
      action: 'notifications',
      attention: !!me.notifications?.muted?.length,
    },
    reviewQueueCheck(session),
    {
      title: 'Jejak aktivitas',
      detail:
        events.length +
        ' aktivitas tersedia untuk akun ini. ' +
        (events.length
          ? 'Gunakan riwayat untuk memeriksa perubahan.'
          : 'Data belum cukup untuk menilai pola kerja.'),
      next: 'Buka aktivitas',
      action: 'activity',
      attention: !events.length,
    },
  ]
  return result
}

export function knowledgeAnswer(message: string, s: Session): LocalReply | undefined {
  const q = normalize(message)
  if (!q || q.length > 700) return
  if (
    /\b(contoh|definisi|apa itu|tuliskan|rumus|konsep|pengertian|secara umum|di dunia|tips)\b/.test(q) &&
    !/\bteamour\b/.test(q)
  )
    return
  const evaluate =
    /\b(periksa|cek|diagnos\w*|audit|evaluasi|analisis|analisa|deteksi|kesehatan|kondisi|kendala|masalah|kelebihan|keunggulan|kekuatan|kelemahan|kekurangan|seimbang|keseimbangan|akurat|akurasi|kualitas|risiko|terlambat|kelebihan beban|terhambat|tenggat|menunggu|progres|progress|prioritas|status|siapa|berapa|bandingkan|portofolio|beban|hambatan|keterlambatan|keseimbangan|keakuratan|saran|solusi|evaluasikan|ringkas|rangkum|ringkasan|tinjau|tindakan|analisislah|tindak lanjut|apa yang harus|apa yang perlu|saya kerjakan|kelebihannya|kekurangannya)\b/.test(
      q,
    )
  const analysis =
    /\b(proyek\w*|project\w*|teamour|tim|ruang kerja|sistem|tugas\w*|prioritas saya|pekerjaan saya|beban saya|beban kerja|kelebihan beban|melebihi kapasitas|bukti saya|beranda|saya kerjakan|portofolio)\b/.test(
      q,
    )
  const how =
    /\b(cara|caranya|bagaimana caranya|gimana caranya|panduan|tutorial|langkah|tutorialnya|kenapa tidak bisa|mengapa tidak bisa)\b/.test(
      q,
    )
  const all =
    /\b(portofolio|bandingkan|(?:semua|seluruh|setiap|tiap|lintas|antar) (?:proyek|project)|(?:proyek|project) (?:semua|lainnya))\b/.test(
      q,
    )
  if (
    /^(smart knowledge|panduan fitur|fitur teamour|apa saja fitur teamour|bantu saya menggunakan teamour)$/.test(
      q,
    )
  )
    return {
      text: 'Cari fitur atau keluhan dalam Panduan. Setiap hasil menjelaskan langkah, akses yang diperlukan, dan halaman yang dituju.',
      action: { type: 'learn', tab: 'guides' },
    }
  if (
    !how &&
    /^(?:(?:tolong|coba) )?(?:(?:cek|periksa|analisis|bagaimana|siapa|berapa) )?(?:antrean (?:persetujuan|tinjauan|peninjau|bukti)|beban peninjau|bukti yang menunggu|peninjau tersibuk)(?: kita| tim| saat ini| di semua proyek)?$/.test(
      q,
    )
  ) {
    const row = reviewQueueCheck(s)
    return {
      text: row.detail,
      action: { type: 'learn', tab: 'system' },
      sources: s.projects.map((p) => p.id),
    }
  }
  if (
    !how &&
    evaluate &&
    /^(?:(?:tolong|coba|bantu) )?(?:periksa|cek|diagnosis|audit|analisis|deteksi|evaluasi|apa masalah|apa kekurangan|apa kelebihan|kondisi|kesehatan) (?:semua |seluruh )?(?:sistem|teamour|akses akun|fitur teamour)(?: ini| saya)?$/.test(
      q,
    )
  ) {
    const items = checks(s, shared, typeof navigator === 'undefined' || navigator.onLine)
    const alerts = items.filter((t) => t.attention)
    return {
      text: [
        alerts.length
          ? alerts.length + ' hal perlu diperhatikan dari ' + items.length + ' pemeriksaan.'
          : 'Tidak ada peringatan dari ' + items.length + ' pemeriksaan.',
        ...(alerts.length ? alerts : items.slice(0, 2)).map((t) => '**' + t.title + '**. ' + t.detail),
        'Pemeriksaan ini hanya mencakup data dan pengaturan yang terbaca oleh akun Anda.',
      ].join('\n\n'),
      action: { type: 'learn', tab: 'system' },
      sources: s.projects.map((p) => p.id),
    }
  }
  const direct =
    !how &&
    analysis &&
    /\b(cek|periksa|deteksi|evaluasi|analisis|bandingkan|ringkas|rangkum|tinjau|kelebihan beban|melebihi kapasitas)\b/.test(
      q,
    )
  const guide = direct ? undefined : answerGuide(message, s, shared)
  if (guide) return guide
  const visible = new Set(s.projects.map((p) => p.id))
  const named = s.projects.filter((p) => hasName(q, p.name))
  const candidates = named.length ? named : s.projects
  const namedTasks =
    !how && (evaluate || analysis || /^buka /.test(q))
      ? s.db.tasks.filter(
          (t) =>
            visible.has(t.projectId) &&
            (!named.length || named.some((p) => p.id === t.projectId)) &&
            hasName(q, t.title),
        )
      : []
  if (namedTasks.length === 1 && !all) return taskReply(s, namedTasks[0])
  if (namedTasks.length > 1 && !all)
    return {
      text: 'Ada beberapa tugas yang cocok. Gunakan pencarian untuk memilih tugas dan proyek yang tepat.',
      action: 'search',
    }
  if (
    how ||
    !(evaluate && (analysis || named.length)) ||
    /\b(contoh|definisi|apa itu|buatkan|tuliskan|rumus|konsep|pengertian|secara umum|di dunia|tips)\b/.test(
      q,
    )
  ) {
    return
  }
  if (
    named.length === 1 &&
    /\bbandingkan\b/.test(q) &&
    !/\b(semua|seluruh|lainnya|portofolio)\b/.test(q)
  )
    return {
      text: 'Hanya satu nama proyek yang cocok. Gunakan nama lengkap kedua proyek atau pilih semua proyek.',
      action: { type: 'learn', tab: 'analysis' },
    }
  const cross = all || named.length > 1
  const selected = cross ? undefined : (named[0] ?? s.project)
  if (
    !cross &&
    !named.length &&
    /\b(?:proyek|project) (?!ini\b|saya\b|kita\b|aktif\b|yang\b|saat\b|sekarang\b|di\b|terpilih\b|hari\b|dan\b|dengan\b|tersebut\b|berjalan\b|mana\b)\S/.test(
      q,
    )
  )
    return {
      text: 'Nama proyek belum cocok. Pilih proyek dari daftar yang dapat Anda akses.',
      action: { type: 'learn', tab: 'analysis' },
    }
  if (!candidates.length || (!cross && !selected))
    return {
      text:
        'Belum ada proyek yang dipilih. ' +
        (canCreateProject(s.me, s.db)
          ? 'Buat proyek atau pilih dari daftar.'
          : 'Minta pengelola memberi akses ke proyek.'),
      action: canCreateProject(s.me, s.db) && !s.projects.length ? 'create-project' : 'projects',
    }
  if (
    /\b(tugas saya|tugas pribadi|tugas untuk saya|prioritas saya|pekerjaan saya|saya kerjakan)\b/.test(q)
  ) {
    const allowed = new Set(
      candidates
        .filter(
          (p) =>
            !s.db.archived &&
            ['Aktif', 'Perencanaan'].includes(p.status) &&
            (!selected || selected.id === p.id),
        )
        .map((p) => p.id),
    )
    const own = priority(
      s.db.tasks.filter(
        (t) =>
          allowed.has(t.projectId) &&
          (t.status === 'Ditinjau' ? effectiveReviewer(t) : t.assignee) === s.me.id,
      ),
      s.me.id,
    )
    if (!own.length)
      return {
        text: 'Tidak ada tugas berjalan yang memerlukan tindakan Anda dalam cakupan ini.',
        action: 'my-tasks',
      }
    const result = taskReply(s, own[0])
    return {
      ...result,
      text:
        'Ada ' +
        own.length +
        ' tugas menunggu tindakan Anda. Periksa yang ini lebih dulu.\n\n' +
        result.text,
    }
  }
  const compareNames = named.length > 1 && !/\b(semua|seluruh|lainnya|portofolio)\b/.test(q)
  const d = diagnose(s, selected?.id, compareNames ? new Set(named.map((p) => p.id)) : undefined)
  const scoped = d.summaries.map((p) => p.id)
  let items = d.findings
  if (/\b(beban|seimbang|keseimbangan|kapasitas|ketimpangan)\b/.test(q))
    items = items.filter((f) => f.area === 'balance')
  else if (/\b(akurasi|keakuratan|akurat|konsistensi|bukti|tinjauan|peninjau)\b/.test(q))
    items = items.filter((f) => f.area === 'data' || f.area === 'evidence')
  else if (/\b(tenggat|terlambat|keterlambatan)\b/.test(q))
    items = items.filter((f) => f.area === 'deadline')
  else if (/\b(hambatan|ketergantungan|terhambat)\b/.test(q))
    items = items.filter((f) => f.area === 'dependency' || f.area === 'progress' || f.area === 'data')
  const good = /\b(kelebihan(?! beban)|kekuatan|keunggulan)\b/.test(q)
  const issue = /\b(kelemahan|kekurangan|masalah|risiko|kelebihan beban|melebihi kapasitas)\b/.test(q)
  if (good !== issue) items = items.filter((f) => (f.kind === 'strength') === good)
  const first = items[0]
  const strength = items.find((f) => f.kind === 'strength')
  const picks = items.slice(0, 3)
  if (strength && !picks.includes(strength) && picks.length === 3) picks[2] = strength
  const lines = [
    '**' +
      (selected?.name ??
        d.projects + (compareNames ? ' proyek yang dibandingkan' : ' proyek yang dapat diakses')) +
      '** · ' +
      dateLabel(today()),
    totals(d),
    ...(cross ? d.summaries.slice(0, 5).map((x) => x.name + ' · ' + progress(x)) : []),
    ...(cross && d.projects > 5 ? ['Lihat semua proyek di Smart Knowledge.'] : []),
    ...picks.map(
      (f) =>
        '**' +
        category[f.kind] +
        (cross && f.projectName ? ' · ' + f.projectName : '') +
        '**. ' +
        f.title +
        '\n' +
        f.detail +
        '\n' +
        f.next,
    ),
    ...(!items.length
      ? [
          'Tidak ada temuan untuk pertanyaan ini dari catatan yang tersedia. Periksa kelengkapan data sebelum menyimpulkan.',
        ]
      : []),
    'Sumber lokal · status tugas, bukti dan jadwal anggota. Kelengkapan catatan tidak membuktikan mutu hasil kerja.',
  ]
  return {
    text: lines.join('\n\n'),
    sources: scoped,
    action: first
      ? findingAction(first, selected?.id, compareNames ? scoped : undefined)
      : { type: 'learn', tab: 'analysis', scope: selected?.id },
  }
}

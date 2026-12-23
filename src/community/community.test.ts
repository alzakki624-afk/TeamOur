import { describe, expect, it } from 'vitest'
import { seed } from '../testSupport/fixture'
import { today } from '../model'
import {
  inboxItems,
  inboxFor,
  noteReadyTasks,
  setRead,
  markNotices,
  snoozeNotice,
  recipientsFor,
  isQuiet,
} from './inbox'
import {
  accountLabel,
  mergeMember,
  removeMember,
  responsibilities,
  transferOwner,
  matchesMember,
  validHours,
  spreadHours,
  leaveDays,
  setException,
} from './members'
import { rebaseDraft } from './useDraft'
import { updateSpace } from '../store'
import { load, workloadWeeks } from '../insights/engine'
import { draftsInTab, enqueue, mayRetry, rememberChange, sameSession } from './pending'

describe('Pusat perubahan', () => {
  it('menyamarkan alamat teknis ruang lokal, mempertahankan alamat biasa', () => {
    expect(accountLabel({ email: 'owner-123@local.invalid' })).toBe('Akun lokal')
    expect(accountLabel({ email: 'dina@example.com' })).toBe('dina@example.com')
  })
  it('mengisolasi salinan dan menolak percobaan ulang jika versi berubah', () => {
    const session = {
      userId: 'andi',
      pending: [],
      data: { revision: 'asal', spaces: [seed()] },
    }
    const data = { ...session.data, revision: 'baru' }
    const item = rememberChange(session, data, 'Gagal')
    expect(mayRetry(item, session)).toBe(true)
    expect(mayRetry(item, { ...session, data })).toBe(false)
    expect(mayRetry({ ...item, tooLarge: true }, session)).toBe(false)
    expect(sameSession({ ...session, userId: 'eka' }, item)).toBe(false)
    const other = { ...data.spaces[0], id: 'lain' }
    expect(sameSession({ ...session, data: { ...data, spaces: [other] } }, item)).toBe(false)
    const second = rememberChange(session, { ...data, revision: 'kedua' }, 'Gagal')
    const queue = enqueue(enqueue([item], second), { ...item, reason: 'Coba lagi' })
    expect(queue.map((entry) => entry.reason)).toEqual(['Coba lagi', 'Gagal'])
  })
  it('membaca draf kerja dan tim hanya untuk akun serta ruang saat ini', () => {
    const keys = [
      'satu.andi.task.api',
      'satu.andi.member.new',
      'satu.andix.space.edit',
      'lain.andi.space.edit',
    ]
    const storage = {
      length: keys.length,
      key: (i: number) => 'teamour.draft.' + keys[i],
      getItem: (key: string) =>
        JSON.stringify({
          value: { name: 'Satu' },
          base: {},
          ...(key.endsWith('new') ? { updated: 2 } : { savedAt: 1 }),
        }),
    }
    expect(draftsInTab(storage, 'satu', 'andi').map((d) => d.purpose)).toEqual([
      'member.new',
      'task.api',
    ])
  })
})

describe('Perubahan bersamaan dan siklus tim', () => {
  it('memuat ulang kolom yang bertabrakan tanpa membuang deskripsi lokal', () => {
    const base = { name: 'Tim', description: 'Lama', type: 'Umum' }
    const next = rebaseDraft(
      base,
      { ...base, name: 'Versi A', description: 'Baru' },
      { ...base, name: 'Versi B', type: 'Usaha' },
    )
    expect(next).toEqual({ name: 'Versi B', description: 'Baru', type: 'Usaha' })
  })
  it('mencari berdasarkan keterampilan dan divisi serta mempertahankan identitas saat mengoreksi nama', () => {
    const old = seed().users[1]
    const edit = mergeMember(
      old,
      { ...old, name: 'Sari', division: 'Acara', skills: ['Fotografi'] },
      old,
    )
    expect(edit.result.id).toBe(old.id)
    expect(matchesMember(edit.result, 'Acara foto')).toBe(true)
    expect(matchesMember(edit.result, 'Acara musik')).toBe(false)
  })
  it('membatasi ketelitian jam dan menghitung hari pilihan sekali saja', () => {
    expect(validHours(0.01)).toBe(false)
    expect(validHours(0.1)).toBe(true)
    expect(validHours(24.1, true)).toBe(false)
    expect(spreadHours(39.7).reduce((sum, v) => sum + v, 0)).toBeCloseTo(39.7)
    expect(leaveDays([today()], today())).toEqual([today()])
    expect(leaveDays([today()], today(1))).toEqual([today(), today(1)])
  })
  it('mengalokasikan semua jam di pekan pertama jika pekan kedua libur penuh', () => {
    const db = seed()
    const project = db.projects[0]
    const user = db.users[1]
    user.capacity = 14
    user.dailyHours = Array(7).fill(2)
    user.unavailable = Array.from({ length: 7 }, (_, i) => today(7 + i))
    const task = {
      ...db.tasks[0],
      status: 'Dikerjakan' as const,
      assignee: user.id,
      start: today(),
      due: today(13),
      hours: 12,
      progress: 0,
    }
    db.tasks = []
    const after = { ...db, tasks: [task] }
    const weeks = workloadWeeks(db, after, user, project, task)
    expect(weeks.map((w) => w.share)).toEqual([12, 0])
    expect(weeks.every((w) => !w.shortfall)).toBe(true)
    expect(weeks[0].after.overload).toBe(false)
    expect(load(after, user, project, 1).capacity).toBe(0)
  })
  it('mengganti cuti menjadi jam khusus tanpa kehilangan tanggal yang diubah orang lain', () => {
    const db = seed()
    const day = today(2)
    const base = { ...db.users[0], capacity: 14, dailyHours: Array(7).fill(2), unavailable: [day] }
    const edit = { ...base, ...setException(base, day, 3.5) }
    const concurrent = { ...base, ...setException(base, today(1), 4) }
    const { result, conflicts } = mergeMember(base, edit, concurrent)
    expect(conflicts).toEqual([])
    expect(result.unavailable).not.toContain(day)
    expect(load(db, result).capacity).toBe(17.5)
    const other = { ...base, ...setException(base, day, 2.5) }
    expect(mergeMember(base, edit, other).conflicts).toEqual(['jadwal ' + day])
  })
  it('menyimpan fungsi proyek tanpa mengganti hak akses', () => {
    const db = seed()
    const me = db.users.find((u) => u.role === 'Owner')!
    const next = updateSpace(db, me, (d) => {
      d.projects[0].memberRoles = { budi: 'Koordinator' }
    })
    expect(next.users).toEqual(db.users)
    expect(next.projects[0].memberRoles?.budi).toBe('Koordinator')
    next.tasks.forEach((t) => {
      t.status = 'Terverifikasi'
    })
    removeMember(next, 'budi')
    expect(next.projects[0].memberRoles?.budi).toBeUndefined()
  })
  it('mempertahankan identitas pengelola pada saat proyek ditutup', () => {
    const db = seed()
    db.projects.forEach((p) => {
      p.status = 'Selesai'
    })
    db.tasks.forEach((t) => {
      t.status = 'Terverifikasi'
    })
    removeMember(db, 'andi')
    expect(db.projects[0]).toMatchObject({ manager: 'eka', closedManager: 'andi' })
  })
  it('menyimpan kapasitas tanpa menimpa peran baru di tab lain', () => {
    const base = seed().users.find((u) => u.id === 'budi')!
    const change = mergeMember(base, { ...base, capacity: 27 }, { ...base, role: 'Project Manager' })
    expect(change.conflicts).toEqual([])
    expect(change.result).toMatchObject({ capacity: 27, role: 'Project Manager' })
  })
  it('menandai konflik di kolom sama, kecuali kedua tab menyimpan nilai yang sama', () => {
    const base = seed().users[0]
    expect(mergeMember(base, { ...base, capacity: 27 }, { ...base, capacity: 28 }).conflicts).toEqual([
      'kapasitas',
    ])
    expect(mergeMember(base, { ...base, capacity: 27 }, { ...base, capacity: 27 }).conflicts).toEqual([])
  })
  it('menggabungkan cuti yang diubah pada tanggal berbeda', () => {
    const base = { ...seed().users[0], unavailable: [today()] }
    const change = mergeMember(
      base,
      { ...base, unavailable: [today(1)] },
      { ...base, unavailable: [today(), today(2)] },
    )
    expect(change.result.unavailable).toEqual([today(1), today(2)])
  })
  it('menjaga minimal satu pemilik dan memindahkan kepemilikan tanpa mengubah anggota proyek', () => {
    const db = seed()
    const projects = structuredClone(db.projects)
    expect(() => removeMember(db, 'eka')).toThrow()
    transferOwner(db, 'eka', 'budi')
    expect(db.users.filter((u) => u.role === 'Owner').map((u) => u.id)).toEqual(['budi'])
    expect(db.users.find((u) => u.id === 'eka')?.role).toBe('Project Manager')
    expect(db.projects).toEqual(projects)
    expect(() => transferOwner(db, 'eka', 'citra')).toThrow()
  })
  it('menolak pelepasan dengan tugas aktif dan menyimpan identitas pada riwayat lama', () => {
    const db = seed()
    expect(() => removeMember(db, 'budi')).toThrow()
    db.tasks.forEach((t) => {
      t.status = 'Terverifikasi'
    })
    expect(responsibilities(db, 'budi').tasks).toHaveLength(0)
    removeMember(db, 'budi')
    expect(db.formerUsers?.some((u) => u.id === 'budi')).toBe(true)
    expect(db.projects.some((p) => p.members.includes('budi'))).toBe(false)
    expect(db.tasks.some((t) => t.assignee === 'budi')).toBe(true)
  })
})

describe('Kotak masuk', () => {
  it('menjaga kabar bagi kedua peninjau tetapi hanya memberi aksi kepada pengganti aktif', () => {
    const db = seed()
    const task = db.tasks.find((t) => t.id === 'plan')!
    const prior = db.users.find((u) => u.id === task.reviewer)!
    const next = db.users.find((u) => u.id === 'eka')!
    task.delegation = {
      evidenceId: 'bukti',
      to: next.id,
      by: prior.id,
      until: today(1),
      reason: 'Cuti',
    }
    const event = {
      ...db.events[0],
      userId: task.assignee,
      kind: 'Bukti' as const,
      taskId: task.id,
      projectId: task.projectId,
      evidenceId: 'bukti',
      mentions: [prior.id, next.id],
    }
    event.recipients = recipientsFor(event, db)
    expect(event.recipients).toEqual(expect.arrayContaining([prior.id, next.id]))
    expect(inboxItems([event], db, next)[0]?.action).toBe('Tinjau bukti')
    expect(inboxItems([event], db, prior)[0]?.action).not.toBe('Tinjau bukti')
    expect(responsibilities(db, next.id).tasks).toContain(task)
  })
  it('membedakan prasyarat selesai dari tugas yang baru dapat dimulai nanti', () => {
    const before = seed()
    const draft = structuredClone(before)
    const target = draft.tasks.find((t) => t.id === 'integration')!
    const pm = draft.users.find((u) => u.id === 'andi')!
    const me = draft.users.find((u) => u.id === target.assignee)!
    for (const t of draft.tasks) if (target.deps.includes(t.id)) t.status = 'Terverifikasi'
    noteReadyTasks(before, draft, pm)
    expect(
      inboxItems(draft.events, draft, me).find((i) => i.event.taskId === 'integration')?.action,
    ).toBe('Cek jadwal mulai')
  })
  it('menghormati ID sebutan dengan nama kembar dan nama awalan', () => {
    const db = seed()
    const [sari, putri, twin] = ['Sari', 'Sari Putri', 'Sari Putri'].map((name, i) => ({
      ...db.users[0],
      role: 'Member' as const,
      id: 'person' + i,
      name,
    }))
    db.users.push(sari, putri, twin)
    const event = {
      id: 'mention',
      kind: 'Tugas' as const,
      at: Date.now(),
      text: '@Sari Putri',
      readBy: [],
      userId: 'andi',
      mentions: [putri.id],
    }
    expect(recipientsFor(event, db)).toContain(putri.id)
    expect(recipientsFor(event, db)).not.toContain(twin.id)
    expect(inboxItems([event], db, sari)).toHaveLength(0)
  })
  it('menetapkan penerima saat peristiwa terjadi dan menjaga penerima lama setelah alih tugas', () => {
    const db = seed()
    const task = db.tasks.find((t) => t.id === 'api')!
    const old = db.users.find((u) => u.id === task.assignee)!
    const next = db.users.find((u) => u.id === 'citra')!
    const pm = db.users.find((u) => u.id === 'andi')!
    const change = updateSpace(db, pm, () => {}, {
      kind: 'Tugas',
      taskId: task.id,
      projectId: task.projectId,
      text: 'Memeriksa hasil',
    })
    const event = change.events[0]
    change.tasks.find((t) => t.id === task.id)!.assignee = next.id
    expect(inboxFor([event], change, old)).toContain(event)
    expect(inboxFor([event], change, next)).not.toContain(event)
  })
  it('mengingatkan tugas mandiri tanpa peristiwa serta mendukung baca, tunda dan selesai', () => {
    const db = seed()
    const user = db.users.find((u) => u.id === 'budi')!
    const task = db.tasks.find((t) => t.id === 'api')!
    task.due = today(1)
    const event = inboxFor([], db, user)[0]
    expect(event.taskId).toBe(task.id)
    markNotices(db, new Set([event.id]), user.id, true)
    expect(inboxFor([], db, user)[0].readBy).toContain(user.id)
    snoozeNotice(db, event, user.id, Date.now() + 30000)
    expect(inboxFor([], db, user)).toHaveLength(0)
    snoozeNotice(db, event, user.id)
    expect(inboxFor([], db, user)[0].readBy).not.toContain(user.id)
    task.status = 'Terverifikasi'
    expect(inboxFor([], db, user)).toHaveLength(0)
  })
  it('menghormati jam tenang lintas tengah malam dan menyisakan tindakan penting saat jenis dibisukan', () => {
    const db = seed()
    const me = db.users.find((u) => u.id === 'andi')!
    me.notifications = { quietStart: 21, quietEnd: 7, muted: ['Bukti', 'Tim'] }
    expect(isQuiet(me, new Date(2026, 0, 1, 22).getTime())).toBe(true)
    expect(isQuiet(me, new Date(2026, 0, 2, 6).getTime())).toBe(true)
    expect(isQuiet(me, new Date(2026, 0, 2, 7).getTime())).toBe(false)
    expect(inboxItems(db.events, db, me).some((n) => n.action === 'Tinjau bukti')).toBe(true)
    expect(inboxItems(db.events, db, me).some((n) => n.event.kind === 'Tim')).toBe(false)
  })
  it('mengabaikan aktivitas sendiri dan menampilkan peninjauan yang masih terbuka', () => {
    const db = seed()
    const me = db.users.find((u) => u.id === 'andi')!
    const notices = inboxItems(db.events, db, me)
    expect(notices.every((i) => i.event.userId !== me.id)).toBe(true)
    expect(notices.find((i) => i.event.taskId === 'plan')?.action).toBe('Tinjau bukti')
    db.tasks.find((t) => t.id === 'plan')!.status = 'Terverifikasi'
    expect(inboxItems(db.events, db, me).find((i) => i.event.taskId === 'plan')?.action).toBeUndefined()
  })
  it('menghormati pengingat pribadi dan sebutan pada catatan', () => {
    const db = seed()
    const user = db.users.find((u) => u.id === 'citra')!
    const event = { ...db.events[0], text: '@Citra periksa jadwal' }
    expect(inboxItems([event], db, user)[0]?.action).toBe('Anda disebut')
    const until = Date.now() + 60_000
    event.snoozed = { [user.id]: until }
    expect(inboxFor([event], db, user)).toHaveLength(0)
    expect(inboxItems([event], db, user, until)[0].until).toBeUndefined()
  })
  it('membatasi tandai dan urungkan hanya pada hasil yang dipilih', () => {
    const db = seed()
    const initial = structuredClone(db.events)
    const ids = new Set([db.events[0].id])
    setRead(db.events, ids, 'andi', true)
    expect(db.events[0].readBy).toContain('andi')
    expect(db.events.slice(1)).toEqual(initial.slice(1))
    setRead(db.events, ids, 'andi', false)
    expect(db.events).toEqual(initial)
  })
  it('hanya memberitahu saat seluruh prasyarat selesai dan tidak menduplikasi notifikasi', () => {
    const before = seed()
    const draft = structuredClone(before)
    const target = draft.tasks.find((t) => t.id === 'integration')!
    target.start = today()
    const pm = draft.users.find((u) => u.id === 'andi')!
    const me = draft.users.find((u) => u.id === target.assignee)!
    for (const t of draft.tasks) if (target.deps.includes(t.id)) t.status = 'Terverifikasi'
    noteReadyTasks(before, draft, pm)
    noteReadyTasks(draft, draft, pm)
    expect(
      draft.events.filter((e) => e.taskId === 'integration' && e.text.includes('siap dimulai')),
    ).toHaveLength(1)
    expect(
      inboxItems(draft.events, draft, me).find((i) => i.event.taskId === 'integration')?.action,
    ).toBe('Siap dimulai')
  })
})

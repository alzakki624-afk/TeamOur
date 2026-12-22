import { describe, expect, it } from 'vitest'
import { seed } from '../seed'
import { today } from '../model'
import { inboxItems, inboxFor, noteReadyTasks, setRead } from './inbox'
import { mergeMember, removeMember, responsibilities, transferOwner } from './members'

describe('Perubahan bersamaan dan siklus tim', () => {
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

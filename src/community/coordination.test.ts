import { describe, it, expect, vi, afterEach } from 'vitest'
import { seed } from '../testSupport/fixture'
import { ago, today, type TeamRequest, type EventLog } from '../model'
import { prepareTasks } from '../work/templates'
import { load } from '../insights/engine'
import { validateSpace } from '../validation'
import {
  canSeeRequestEvent,
  leavePreview,
  requestChange,
  signature,
  suggestedHours,
  type Leave,
} from './requests'
import { matchesMember, removeMember, responsibilities, transferOwner } from './members'
import { inboxItems, recipientsFor, noticeActor, noticePeriod } from './inbox'
import { filterCapacity, projectRole, suggestMove, spareHours, validMinimum } from './balance'
import { applyPersonal, personalUpdate } from './personal'

function team() {
  const db = seed()
  const [lead, member, other, backup, owner] = db.users
  const project = db.projects[0]
  db.projects = [project]
  db.evidence = []
  db.events = []
  db.risks = {}
  db.tasks = [
    {
      ...db.tasks[0],
      id: 't1',
      projectId: project.id,
      assignee: member.id,
      reviewer: lead.id,
      due: today(6),
      start: today(),
      progress: 0,
      hours: 2,
      required: true,
      status: 'Belum mulai',
      deps: [],
      comments: [],
    },
  ]
  const task = db.tasks[0]
  function leave(): Leave {
    return { type: 'Cuti', id: 'cuti', by: member.id, start: today(), end: today(2), hours: 0 }
  }
  function transfer(to = owner): TeamRequest {
    return {
      type: 'Serah terima',
      id: 'gantikan',
      by: lead.id,
      from: lead.id,
      to: to.id,
      projectId: project.id,
      start: today(),
      work: signature(db, project.id, lead.id),
    }
  }
  const decide = (r: TeamRequest, u = owner, fields: Partial<TeamRequest> = {}) =>
    requestChange(db, u, {
      ...r,
      result: 'Disetujui',
      decidedAt: Date.now(),
      decidedBy: u.id,
      ...fields,
    } as TeamRequest)
  return { db, lead, member, other, backup, owner, project, task, leave, transfer, decide }
}
afterEach(() => vi.useRealTimers())
describe('Konfirmasi jadwal dan kalender', () => {
  it('menggunakan pergantian tanggal lokal untuk label kemarin', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 23, 10))
    expect(ago(+new Date(2026, 11, 22, 23))).toBe('Kemarin')
    expect(ago(+new Date(2026, 11, 21, 14))).not.toBe('Kemarin')
    expect(ago(+new Date(2025, 11, 23, 10))).toContain('2025')
  })
  it('meminta persetujuan ketika jam baru membatalkan cuti yang sudah disetujui', () => {
    const { db, member, owner, leave, decide } = team()
    const r = leave()
    requestChange(db, member, r)
    decide(r)
    const second = { ...leave(), id: 'separuh', hours: 4 }
    requestChange(db, member, second)
    expect(() => decide(second)).toThrow(/konfirmasikan/)
    decide(second, owner, { replaces: [r.id] })
    expect(member.hoursByDate?.[today()]).toBe(4)
    validateSpace(db)
    second.replaces = ['tidak-ada']
    expect(() => validateSpace(db)).toThrow()
  })
  it('mengembalikan delegasi sebelum penerima cuti', () => {
    const { db, backup, lead, owner, task, leave, decide } = team()
    backup.role = 'Project Manager'
    task.status = 'Ditinjau'
    task.delegation = { to: backup.id, by: lead.id, until: today(2), reason: 'uji', evidenceId: 'u1' }
    const r = { ...leave(), by: backup.id }
    requestChange(db, backup, r)
    expect(() => decide(r)).toThrow(/Kembalikan delegasi/)
    decide(r, owner, { assignments: [{ taskId: task.id, reviewer: lead.id }] })
    expect(db.tasks[0].delegation).toBeUndefined()
    expect(db.tasks[0].reviewer).toBe(lead.id)
  })
  it('memisahkan urutan produksi antarpekan dan mengaitkan tahap yang berulang', () => {
    const p = { ...team().project, start: today(), due: today(13), template: 'pesanan-mingguan' }
    const tasks = prepareTasks(p, p.manager)
    expect(tasks).toHaveLength(6)
    expect(tasks[3].start).toBe(today(7))
    expect(tasks[3].deps).toEqual([])
    expect(tasks[3].seriesId).toBe(tasks[0].seriesId)
  })
})
describe('Keputusan jadwal dan alih peran', () => {
  it('melindungi jam yang berubah sambil menerapkan sisa tanggal dan mengganti pelaksana', () => {
    const { db, member, other, owner, leave, decide } = team()
    const r = leave()
    requestChange(db, member, r)
    member.hoursByDate = { [today(1)]: 6 }
    expect(leavePreview(member, r)[1]).toMatchObject({
      day: today(1),
      current: 6,
      skip: 'Jadwal berubah',
    })
    decide(r, owner, { assignments: [{ taskId: 't1', assignee: other.id }] })
    expect(db.tasks[0].assignee).toBe(other.id)
    expect(member.hoursByDate[today(1)]).toBe(6)
    expect(member.unavailable).toEqual([today(), today(2)])
    expect(r.skippedDates).toEqual([today(1)])
    validateSpace(db)
  })
  it('melewati tanggal kedaluwarsa tanpa menghapus riwayat', () => {
    vi.useFakeTimers()
    const { db, member, leave, decide } = team()
    const r = leave()
    requestChange(db, member, r)
    vi.advanceTimersByTime(86400000)
    decide(r)
    expect(member.unavailable).toEqual([today(), today(1)])
    expect(r.skippedDates).toEqual([today(-1)])
  })
  it('menolak seluruh rentang kedaluwarsa', () => {
    vi.useFakeTimers()
    const { db, member, leave, decide } = team()
    const r = leave()
    requestChange(db, member, r)
    vi.advanceTimersByTime(86400000 * 4)
    expect(() => decide(r)).toThrow(/lewat/)
    expect(member.unavailable).toBeUndefined()
  })
  it('menutup pengajuan ketika anggota atau penerima keluar', () => {
    const { db, lead, backup, leave, transfer } = team()
    backup.role = 'Project Manager'
    const leaveRequest = { ...leave(), by: backup.id }
    requestChange(db, backup, leaveRequest)
    const r = transfer(backup)
    requestChange(db, lead, r)
    removeMember(db, backup.id)
    expect(db.requests?.map((r) => r.result)).toEqual(['Ditolak', 'Ditolak'])
    validateSpace(db)
    db.users.push(backup)
    expect(() =>
      requestChange(db, backup, {
        ...r,
        result: 'Disetujui',
        decidedBy: backup.id,
        decidedAt: Date.now(),
      }),
    ).toThrow()
  })
  it('memerlukan alasan untuk penolakan dan membebaskan rentang setelah penarikan', () => {
    const { db, leave, member, owner, decide } = team()
    const r = leave()
    requestChange(db, member, r)
    expect(() => requestChange(db, member, { ...leave(), id: 'duplikat' })).toThrow(/Masih/)
    expect(() => decide(r, owner, { result: 'Ditolak' })).toThrow(/alasan/)
    decide(r, member, { result: 'Ditarik' })
    const next = { ...leave(), id: 'ulang' }
    requestChange(db, member, next)
    decide(next, owner, { result: 'Ditolak', reason: 'Sesuaikan hari pengiriman.' })
    expect(next.reason).toContain('pengiriman')
    validateSpace(db)
  })
  it('menolak status, pelaku, jam dan keputusan rusak dengan nomor pengajuan', () => {
    const { db, leave } = team()
    for (const fields of [
      { result: 'Terlambat' },
      { hours: 1.03 },
      { by: 'hilang' },
      { result: 'Disetujui' },
      { end: today(366) },
    ]) {
      db.requests = [{ ...leave(), ...fields } as TeamRequest]
      expect(() => validateSpace(db)).toThrow(/Pengajuan 1/)
    }
  })
  it('menolak beban penerima yang sedang cuti hingga ada pengganti', () => {
    const { db, lead, owner, other, transfer, task, project, decide } = team()
    task.assignee = lead.id
    task.reviewer = owner.id
    task.required = false
    task.hours = 7.2
    owner.unavailable = Array.from({ length: 7 }, (_, i) => today(i))
    const r = transfer()
    requestChange(db, lead, r)
    expect(() => decide(r)).toThrow(/7,2 jam/)
    expect(project.manager).toBe(lead.id)
    decide(r, owner, { assignments: [{ taskId: 't1', assignee: other.id }] })
    expect(project.manager).toBe(owner.id)
    expect(db.tasks[0].assignee).toBe(other.id)
  })
  it('catatan tidak mengubah tanggung jawab, perubahan beban harus ditinjau', () => {
    const { db, lead, project, task, transfer, decide } = team()
    const r = transfer()
    requestChange(db, lead, r)
    task.updated++
    task.comments.push({ userId: lead.id, text: 'Siap', at: Date.now() })
    expect(signature(db, project.id, lead.id)).toEqual(r.type === 'Serah terima' && r.work)
    task.hours++
    expect(() => decide(r)).toThrow(/berubah/)
  })
  it('menjaga janji risiko terbuka dan hanya mengalihkan pilihan yang aktif', () => {
    const { db, lead, owner, project, transfer, decide } = team()
    const risk = {
      projectId: project.id,
      at: Date.now(),
      userId: lead.id,
      title: 'Konfirmasi',
      status: 'Terbuka' as const,
      reviewOwnerId: lead.id,
      scheduledFor: today(1),
    }
    db.risks = {
      a: { ...risk },
      b: { ...risk },
      c: { ...risk, cleared: true },
      d: { ...risk, projectId: 'lain' },
    }
    const r = transfer()
    requestChange(db, lead, r)
    decide(r, owner, { retainRiskIds: ['b'] })
    expect(Object.values(db.risks).map((x) => x.reviewOwnerId)).toEqual([
      owner.id,
      lead.id,
      lead.id,
      lead.id,
    ])
    expect(responsibilities(db, lead.id).risks).toHaveLength(2)
  })
})
describe('Kotak masuk, jam kerja dan tim', () => {
  it('pemilik yang membisukan Tim melihat tepat satu tindakan hingga diputuskan', () => {
    const { db, lead, member, owner, leave, decide } = team()
    const r = leave()
    requestChange(db, member, r)
    owner.notifications = { muted: ['Tim'] }
    const e: EventLog = {
      kind: 'Tim',
      text: 'mengajukan jadwal',
      requestId: r.id,
      userId: member.id,
      id: 'minta',
      readBy: [member.id],
      at: Date.now(),
      target: 'workspace/req-' + r.id,
    }
    db.events = [e]
    expect(canSeeRequestEvent(e, db, lead)).toBe(false)
    expect(recipientsFor(e, db)).toEqual([owner.id])
    expect(inboxItems(db.events, db, lead)).toHaveLength(0)
    expect(inboxItems(db.events, db, owner).map((i) => [i.action, i.event.target])).toEqual([
      ['Tinjau jadwal', 'workspace/req-cuti'],
    ])
    decide(r)
    expect(inboxItems(db.events, db, owner)).toHaveLength(0)
  })
  it('memunculkan tindakan serah terima pada tanggal efektif', () => {
    vi.useFakeTimers()
    const { db, lead, owner, transfer } = team()
    const r = { ...transfer(), start: today(2) }
    requestChange(db, lead, r)
    expect(inboxItems([], db, owner)).toHaveLength(0)
    vi.advanceTimersByTime(2 * 86400000)
    expect(inboxItems([], db, owner)[0]).toMatchObject({
      action: 'Tinjau serah terima',
      event: { target: 'workspace/req-gantikan' },
    })
  })
  it('menampilkan versi bukti segera untuk peninjau baru', () => {
    const { db, owner, task } = team()
    task.reviewer = owner.id
    task.status = 'Ditinjau'
    task.reviewDue = today(4)
    db.evidence = [{ ...seed().evidence[0], id: 'v3', taskId: task.id, status: 'Menunggu' }]
    expect(inboxItems([], db, owner)[0]).toMatchObject({
      action: 'Tinjau bukti',
      event: { evidenceId: 'v3', taskId: 't1' },
    })
  })
  it('memeriksa jam tenang secara utuh dan membatalkan konflik', () => {
    const { db, owner } = team()
    owner.notifications = { quietStart: 21, quietEnd: 7 }
    const one = structuredClone(db),
      two = structuredClone(db)
    one.users[4].notifications!.quietStart = 6
    two.users[4].notifications!.quietEnd = 6
    const a = personalUpdate(db, one, owner.id)!,
      b = personalUpdate(db, two, owner.id)!
    applyPersonal(db, owner, a)
    expect(() => applyPersonal(db, owner, b)).toThrow(/perangkat/)
    expect(owner.notifications).toEqual({ quietStart: 6, quietEnd: 7 })
  })
  it('mencari label sesuai peran ruang dan pembatasan proyek', () => {
    const { lead, project } = team()
    project.memberOnly = [lead.id]
    expect(matchesMember(lead, 'pengelola proyek')).toBe(true)
    expect(matchesMember({ ...lead, role: projectRole(lead, project) }, 'anggota')).toBe(true)
    expect(projectRole(lead)).toBe('Project Manager')
  })
  it('mengecualikan akun tertunda saat menyaring waktu luang', () => {
    const { db, other, project } = team()
    other.pending = true
    const row = { user: other, work: [], usage: load(db, other, project) }
    expect(filterCapacity(row, 'free', '')).toBe(false)
    expect(filterCapacity(row, '', '1')).toBe(false)
    expect(filterCapacity(row, 'pending', '')).toBe(true)
  })
  it('meneruskan pencarian ke tugas dua jam jika tugas sepuluh jam tidak muat', () => {
    const { db, project, task, lead, member, other } = team()
    member.capacity = 6
    other.capacity = 3
    db.tasks = [
      { ...task, hours: 10 },
      { ...task, id: 't2', hours: 2 },
    ]
    const rows = [member, other].map((user) => ({
      user,
      work: db.tasks.filter((t) => t.assignee === user.id),
      usage: load(db, user, project),
    }))
    expect(suggestMove(db, lead, [project], rows, rows)?.task.id).toBe('t2')
  })
  it('memadukan nama, peran, divisi dan fungsi proyek dalam satu pencarian', () => {
    const { member } = team()
    member.division = 'Acara'
    expect(matchesMember(member, member.name + ' acara anggota logistik', 'Logistik')).toBe(true)
    expect(matchesMember(member, member.name + ' acara anggota logistik')).toBe(false)
  })
  it('membandingkan jam sebelum pembulatan tampilan dan menerima batas desimal tepat', () => {
    const { db, member, project } = team()
    const row = { user: member, work: [], usage: load(db, member, project) }
    Object.assign(row.usage, { capacity: 1.2, hours: 1.1, rawHours: 1.1, rawCapacity: 1.2 })
    expect(filterCapacity(row, 'free', '0.1')).toBe(true)
    row.usage = { ...row.usage, rawHours: 1.14 }
    expect(filterCapacity(row, 'free', '0.1')).toBe(false)
    expect(spareHours(row.usage)).toBeCloseTo(0.06)
    row.usage = { ...row.usage, rawHours: 1.2 }
    expect(filterCapacity(row, 'free', '')).toBe(false)
    expect(validMinimum('-1')).toBe(false)
    expect(validMinimum('0.01')).toBe(false)
    expect(validMinimum('168.1')).toBe(false)
    expect(validMinimum('168')).toBe(true)
  })
  it('menolak alih kepemilikan ke akun yang belum aktif', () => {
    const { db, owner, member } = team()
    member.pending = true
    expect(() => transferOwner(db, owner.id, member.id)).toThrow(/aktivasi/)
    expect(owner.role).toBe('Owner')
    expect(member.role).toBe('Member')
  })
  it('menamai pengingat dan menormalkan periode tautan riwayat', () => {
    const e = seed().events[0]
    expect(noticeActor({ ...e, id: 'due:t1' })).toBe('Pengingat')
    expect(noticeActor({ ...e, userId: '' })).toBe('Sistem')
    expect(noticeActor(e, 'Nana')).toBe('Nana')
    expect(noticePeriod('-1')).toBe(0)
    expect(noticePeriod('Infinity')).toBe(0)
    expect(noticePeriod('14')).toBe(14)
  })
  it('menyimpan pola dasar tanpa mengubah kapasitas anggota lain', () => {
    const { db, member } = team()
    expect(suggestedHours('Usaha')).toBe(40)
    expect(suggestedHours('Organisasi')).toBe(8)
    db.defaultDailyHours = [4, 0, 0, 0, 0, 0, 4]
    validateSpace(db)
    expect(member.dailyHours).toBeUndefined()
    db.defaultDailyHours[0] = 28
    expect(() => validateSpace(db)).toThrow(/Pola/)
  })
})

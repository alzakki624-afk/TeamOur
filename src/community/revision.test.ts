import { describe, expect, it, vi } from 'vitest'
import { seed } from '../testSupport/fixture'
import { today, canManageProject, type TeamRequest } from '../model'
import { updateSpace } from '../store'
import { validateSpace, copyWorkspace } from '../validation'
import { requestChange, signature } from './requests'
import { reassignClosedProjects } from './members'
import { markNotices, inboxItems, snoozeNotice } from './inbox'
import { personalUpdate, applyPersonal } from './personal'
import { beginSave, afterSave } from '../shared'
import { rememberChange, mayRetry, openUnsent, saveUnsent } from './pending'

it('Berkas perubahan privat mengikuti akun, ruang dan revisi server', () => {
  const data = { spaces: [seed()], revision: 'awal' }
  const session = { data, userId: 'andi', pending: [] }
  const original = rememberChange(session, { ...data, revision: 'baru' }, 'Sesi berakhir')
  const file = saveUnsent(original)
  const item = openUnsent(file, session)
  expect(mayRetry(item, session)).toBe(true)
  expect(mayRetry(item, { ...session, data: { ...data, revision: 'berbeda' } })).toBe(false)
  expect(() => openUnsent(file, { ...session, userId: 'eka' })).toThrow(/akun/)
  expect(() =>
    openUnsent(file, { ...session, data: { ...data, spaces: [{ ...data.spaces[0], id: 'lain' }] } }),
  ).toThrow(/ruang/)
  expect(() => openUnsent('{}', session)).toThrow(/Unduh/)
})
import { workloadWeeks } from '../insights/engine'

function example() {
  const db = seed()
  db.tasks = [
    {
      ...db.tasks[0],
      id: 'task1',
      deps: [],
      due: today(4),
      start: today(),
      priority: 'Sedang',
      hours: 6,
      progress: 0,
      status: 'Belum mulai',
      assignee: 'budi',
      reviewer: 'andi',
    },
  ]
  db.projects = [db.projects[0]]
  db.evidence = []
  db.risks = {}
  db.events = []
  return db
}
describe('Alur anggota dan jadwal', () => {
  it('mengalihkan pengelola pasif tanpa kehilangan identitas lama', () => {
    const db = example()
    db.tasks = []
    db.projects[0].status = 'Diarsipkan'
    db.users[0].role = 'Member'
    reassignClosedProjects(db, 'andi')
    db.projects[0].status = 'Aktif'
    expect(db.projects[0]).toMatchObject({ manager: 'eka', closedManager: 'andi' })
    expect(() => validateSpace(db)).not.toThrow()
  })
  it('menunggu persetujuan atas cuti tiga hari', () => {
    const db = example()
    const owner = db.users[4],
      member = db.users[1]
    const request: TeamRequest = {
      type: 'Cuti',
      id: 'abc',
      by: member.id,
      hours: 0,
      start: today(1),
      end: today(3),
    }
    const sent = updateSpace(db, member, (d) => requestChange(d, member, request), {
      kind: 'Tim',
      text: 'mengajukan cuti',
    })
    expect(sent.users[1].unavailable).toBeUndefined()
    const done = updateSpace(
      sent,
      owner,
      (d) =>
        requestChange(d, owner, {
          ...request,
          result: 'Disetujui',
          decidedBy: owner.id,
          decidedAt: Date.now(),
        }),
      { kind: 'Tim', text: 'menyetujui cuti' },
    )
    expect(done.users[1].unavailable).toEqual([today(1), today(2), today(3)])
  })
  it('memerlukan persetujuan penerima untuk mengganti koordinator dan peninjau', () => {
    const db = example(),
      p = db.projects[0],
      pm = db.users[0],
      owner = db.users[4]
    db.tasks[0].status = 'Ditinjau'
    const request: TeamRequest = {
      type: 'Serah terima',
      id: 'jabat',
      by: pm.id,
      from: pm.id,
      to: owner.id,
      projectId: p.id,
      start: today(),
      work: signature(db, p.id, pm.id),
    }
    requestChange(db, pm, request)
    const accepted = {
      ...request,
      result: 'Disetujui' as const,
      decidedBy: owner.id,
      decidedAt: Date.now(),
    }
    expect(() => requestChange(db, pm, accepted)).toThrow()
    expect(db.projects[0].manager).toBe(pm.id)
    requestChange(db, owner, accepted)
    expect(db.projects[0].manager).toBe(owner.id)
    expect(db.tasks[0].reviewer).toBe(owner.id)
  })
  it('membatasi kewenangan pengelola per proyek', () => {
    const db = example(),
      p = db.projects[0],
      pm = db.users[0]
    p.manager = 'eka'
    db.tasks[0].reviewer = 'eka'
    expect(canManageProject(pm, p)).toBe(true)
    p.memberOnly = ['andi']
    expect(canManageProject(pm, p)).toBe(false)
    expect(() =>
      updateSpace(db, pm, (d) => {
        d.projects[0].name = 'Nama baru'
      }),
    ).toThrow()
    db.tasks[0].assignee = 'andi'
    expect(
      updateSpace(db, pm, (d) => {
        d.tasks[0].progress = 10
      }).tasks[0].progress,
    ).toBe(10)
  })
  it('tidak meminjam waktu dari hari setelah tenggat', () => {
    const db = example(),
      task = db.tasks[0],
      person = db.users[1]
    person.capacity = 14
    task.due = today()
    const result = workloadWeeks({ ...db, tasks: [] }, db, person, db.projects[0], task)
    expect(result[0].shortfall).toBeCloseTo(4)
  })
})
describe('Penerima dan waktu pemberitahuan', () => {
  it('memberi kabar kepada kedua pihak dalam alih tugas massal dan ketika dibatalkan', () => {
    const db = example(),
      pm = db.users[0]
    const next = updateSpace(
      db,
      pm,
      (d) => {
        d.tasks[0].assignee = 'citra'
      },
      { kind: 'Tugas', projectId: db.projects[0].id, text: 'mengubah tugas' },
    )
    const event = next.events.find((e) => e.taskId === 'task1')
    expect(event?.recipients).toEqual(expect.arrayContaining(['budi', 'citra']))
    const cancelled = updateSpace(
      next,
      pm,
      (d) => {
        d.tasks = []
      },
      { kind: 'Tugas', taskId: 'task1', projectId: db.projects[0].id, text: 'membatalkan tugas' },
    )
    expect(cancelled.events[0].recipients).toContain('citra')
  })
  it('membuat aksi hanya untuk versi yang sedang ditinjau dan penerima delegasi aktif', () => {
    const db = example(),
      pm = db.users[0],
      owner = db.users[4]
    const task = db.tasks[0]
    task.status = 'Ditinjau'
    task.reviewDue = today()
    task.delegation = { evidenceId: 'baru', by: pm.id, to: owner.id, reason: 'Cuti', until: today(1) }
    db.evidence = [
      { ...seed().evidence[0], id: 'baru', taskId: task.id, userId: 'budi', status: 'Menunggu' },
    ]
    const event = {
      ...seed().events[0],
      kind: 'Bukti' as const,
      taskId: task.id,
      projectId: task.projectId,
      evidenceId: 'lama',
      userId: 'budi',
      recipients: ['andi', 'eka'],
    }
    expect(inboxItems([event], db, pm).some((n) => n.action === 'Tinjau bukti')).toBe(false)
    const notices = inboxItems([event], db, owner).filter((n) => n.action === 'Tinjau bukti')
    expect(notices.map((i) => i.event.evidenceId)).toEqual(['baru'])
  })
  it('memperbarui fase tenggat dan urutan notifikasi saat tunda berakhir', () => {
    vi.useFakeTimers()
    try {
      const db = example(),
        user = db.users[1]
      db.tasks[0].due = today(1)
      const initial = inboxItems([], db, user)[0].event
      markNotices(db, new Set([initial.id]), user.id, true)
      vi.advanceTimersByTime(86400000 * 2)
      expect(inboxItems([], db, user)[0].event.readBy).not.toContain(user.id)
      db.events = [
        { ...seed().events[0], at: Date.now() - 9 * 86400000, recipients: [user.id], userId: 'andi' },
      ]
      const until = Date.now() + 3600000
      snoozeNotice(db, db.events[0], user.id, until)
      expect(inboxItems(db.events, db, user, until)[0].event.at).toBe(until)
    } finally {
      vi.useRealTimers()
    }
  })
  it('menggabungkan penandaan dua notifikasi tanpa mengganti data pekerjaan', () => {
    const db = seed(),
      user = db.users[1]
    db.events.forEach((e) => (e.readBy = []))
    const updates = db.events.slice(0, 2).map((e) => {
      const copy = structuredClone(db)
      markNotices(copy, new Set([e.id]), user.id, true)
      return personalUpdate(db, copy, user.id)!
    })
    const next = structuredClone(db)
    next.tasks[0].title = 'Judul baru'
    updates.forEach((u) => applyPersonal(next, next.users[1], u))
    expect(next.events.slice(0, 2).every((e) => e.readBy.includes(user.id))).toBe(true)
    expect(next.tasks[0].title).toBe('Judul baru')
  })
  it('memisahkan konfirmasi dan efek setiap kiriman', () => {
    const results: string[] = []
    const a = beginSave()
    afterSave(() => results.push('satu'))
    const b = beginSave()
    afterSave(() => results.push('dua'))
    a(false)
    b(true)
    expect(results).toEqual(['dua'])
  })
})
describe('Integritas cadangan', () => {
  it('menolak pemilik ganda dan pelaksana aktif yang tidak ada', () => {
    const db = example()
    db.users[2].role = 'Owner'
    expect(() => validateSpace(db)).toThrow()
    db.users[2].role = 'Member'
    db.tasks[0].assignee = 'pergi'
    expect(() => validateSpace(db)).toThrow(/pelaksana/)
  })
  it('menyalin nama orang yang hanya tercatat di tugas batal', () => {
    const db = example(),
      p = db.projects[0]
    db.cancelled = [{ task: db.tasks[0], by: 'andi', reason: 'ditarik', at: Date.now() }]
    db.tasks = []
    p.members = p.members.filter((id) => id !== 'budi')
    expect(copyWorkspace(db, 'Salinan', p.id).formerUsers?.map((u) => u.id)).toContain('budi')
  })
})

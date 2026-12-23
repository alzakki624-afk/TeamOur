import { describe, expect, it } from 'vitest'
import { seed } from '../testSupport/fixture'
import { readArchive } from '../validation'
import { updateSpace } from '../store'
import { today, type EventLog, type TeamRequest } from '../model'
import { available, load } from '../insights/engine'
import { chartMemory } from '../home/ActivityGraph'
import { activityContext, activityTarget, compareNotices, inboxItems, matchesNoticeDate } from './inbox'
import {
  daysOf,
  lastLeaveDay,
  leaveConflicts,
  overlapDays,
  requestChange,
  requestDue,
  type Leave,
} from './requests'

function setup() {
  const db = seed()
  const [lead, member, , , owner] = db.users
  const project = db.projects[0]
  db.projects = [project]
  db.tasks = []
  db.events = []
  db.requests = []
  db.risks = {}
  db.evidence = []
  const leave: Leave = {
    id: 'leave',
    type: 'Cuti',
    by: member.id,
    start: today(),
    end: today(),
    hours: 0,
  }
  function approve(r: Leave) {
    requestChange(db, member, r)
    requestChange(db, owner, { ...r, result: 'Disetujui', decidedBy: owner.id, decidedAt: Date.now() })
  }
  return { db, lead, member, owner, project, leave, approve }
}

describe('Jadwal dan kapasitas tim', () => {
  it('menandai revisi setelah progres 100% tanpa membuat estimasi jam fiktif', () => {
    const { db, member, project, leave } = setup()
    const task = seed().tasks[0]
    Object.assign(task, {
      projectId: project.id,
      assignee: member.id,
      hours: 4,
      start: today(),
      startedOn: today(),
      due: today(),
      progress: 100,
      status: 'Perlu revisi',
    })
    db.tasks = [task]
    expect(load(db, member)).toMatchObject({ rawHours: 0, unestimated: [task] })
    expect(load(db, member, undefined, 1).unestimated).toEqual([])
    expect(leaveConflicts(db, leave)).toMatchObject([{ taskId: task.id, unestimated: true }])
    task.status = 'Ditinjau'
    expect(load(db, member).unestimated).toEqual([])
    expect(leaveConflicts(db, leave)).toEqual([])
  })
  it('menampilkan empat jam yang belum tertampung setelah simulasi cuti penuh', () => {
    const { db, member, project, leave, approve } = setup()
    member.hoursByDate = { [today()]: 4 }
    db.tasks = [
      {
        ...seed().tasks[0],
        projectId: project.id,
        assignee: member.id,
        hours: 4,
        start: today(),
        startedOn: today(),
        due: today(),
        progress: 0,
        status: 'Dikerjakan',
      },
    ]
    expect(leaveConflicts(db, leave)).toEqual([])
    approve(leave)
    expect(leaveConflicts(db, leave)).toMatchObject([{ taskId: db.tasks[0].id, shortfall: 4 }])
  })
  it('menjaga hari libur rutin atau menyertakannya sesuai pilihan', () => {
    for (const includeWeekend of [false, true]) {
      const { member, leave, approve } = setup()
      member.dailyHours = [0, 8, 8, 8, 8, 8, 0]
      const request = { ...leave, end: today(6), hours: 2 }
      if (!includeWeekend)
        request.excludedDates = daysOf(request).filter((d) => [0, 6].includes(new Date(d).getUTCDay()))
      const weekend = {
        ...leave,
        end: today(6),
        excludedDates: daysOf(request).filter((d) => ![0, 6].includes(new Date(d).getUTCDay())),
      }
      expect(overlapDays(request, weekend)).toBe(includeWeekend)
      approve(request)
      expect(available(member, today(), today(6))).toBe(includeWeekend ? 14 : 10)
    }
  })
  it('menerima hari ke-366 dan menolak ke-367', () => {
    const { leave } = setup()
    expect(lastLeaveDay(today())).toBe(today(365))
    expect(daysOf({ ...leave, end: today(365) })).toHaveLength(366)
    expect(() => daysOf({ ...leave, end: today(366) })).toThrow(/366/)
  })
  it('menyimpan serah terima sebagai informasi hingga tanggal efektif', () => {
    const { db, project, lead, owner } = setup()
    if (!project.members.includes(owner.id)) project.members.push(owner.id)
    const r: TeamRequest = {
      type: 'Serah terima',
      id: 'move',
      by: lead.id,
      from: lead.id,
      to: owner.id,
      projectId: project.id,
      work: [],
      start: today(3),
    }
    db.requests = [r]
    const event: EventLog = {
      id: 'new',
      kind: 'Proyek',
      userId: lead.id,
      requestId: r.id,
      mentions: [owner.id],
      projectId: project.id,
      readBy: [],
      at: Date.now(),
      text: 'Mengajukan serah terima',
    }
    expect(requestDue(r, owner)).toBe(false)
    expect(inboxItems([event], db, owner)[0].action).toBeUndefined()
    r.start = today()
    expect(requestDue(r, owner)).toBe(true)
    expect(inboxItems([event], db, owner)[0].action).toBe('Tinjau serah terima')
  })
})

it('mengurutkan waktu pengingat dan menyaring aktivitas pada tanggal lokal', () => {
  const event: EventLog = {
    id: 'old',
    userId: '',
    kind: 'Tim',
    readBy: [],
    at: Date.parse(today(-10) + 'T23:59:59'),
    text: 'Kabar lama',
  }
  const soon = { event, until: Date.now() + 3600000 }
  const later = {
    event: { ...event, id: 'new', at: Date.now() },
    until: Date.parse(today(7) + 'T17:30'),
  }
  expect([later, soon].sort(compareNotices)[0]).toBe(soon)
  expect(matchesNoticeDate(soon, Date.now())).toBe(true)
  expect(matchesNoticeDate({ event }, 0, today(-10))).toBe(true)
  expect(matchesNoticeDate({ event }, 0, today(-9))).toBe(false)
})

it('mengingatkan kembali bukti yang sudah dibaca ketika tenggat tugas mendekat', () => {
  const db = seed()
  const task = db.tasks.find((t) => t.id === 'plan')!
  const user = db.users.find((u) => u.id === task.reviewer)!
  const event = db.events.find((e) => e.taskId === task.id && e.kind === 'Bukti')!
  event.readBy.push(user.id)
  const reviews = () =>
    inboxItems([event], db, user).filter(
      (n) => n.action === 'Tinjau bukti' && n.event.taskId === task.id,
    )
  task.reviewDue = undefined
  task.due = today(1)
  expect(reviews()).toHaveLength(1)
  const reminder = reviews()[0].event
  expect(reminder.id).toBe('due:review-ev-plan:' + task.due + ':soon')
  expect(reminder.readBy).not.toContain(user.id)
  task.due = today()
  expect(reviews()[0].event.id).toBe('due:review-ev-plan:' + task.due + ':today')
  task.reviewDue = today(3)
  expect(reviews().map((n) => n.event.id)).toEqual([event.id])
})

it('tautan grafik mengunci ruang dan proyek asal, tautan lama mengikuti proyek terpilih', () => {
  const [day, query] = activityTarget(today(), 'studio', 'satu').split('?')
  const projects = [{ id: 'satu' }, { id: 'dua' }]
  expect(activityContext(day, query, 'studio', projects, 'dua')).toEqual({ day, projectId: 'satu' })
  expect(activityContext(day, query, 'studio', [projects[1]], 'dua')).toBeNull()
  expect(activityContext(day, query, 'salinan', projects, 'dua')).toBeNull()
  expect(activityContext(day, '', 'studio', projects, 'dua')).toEqual({ day, projectId: 'dua' })
  expect(activityContext('satu', '', 'studio', projects, 'dua')).toBeUndefined()
})

it('menyimpan pilihan grafik terpisah untuk setiap akun, ruang dan proyek', () => {
  const key = chartMemory('studio', 'andi', 'satu')
  expect(chartMemory('salinan', 'andi', 'satu')).not.toBe(key)
  expect(chartMemory('studio', 'eka', 'satu')).not.toBe(key)
  expect(chartMemory('studio', 'andi', 'dua')).not.toBe(key)
})

it('pemulihan menolak verifikasi dengan progres atau bukti yang tidak konsisten', () => {
  const db = seed()
  const restore = () => readArchive(JSON.stringify({ format: 'TeamOur/1', space: db }))
  expect(restore().spaces).toHaveLength(1)
  const t = db.tasks.find((t) => t.required && t.status === 'Terverifikasi')!
  t.progress = 65
  expect(restore).toThrow(/harus 100%/)
  t.progress = 100
  db.evidence = db.evidence.filter((e) => e.taskId !== t.id)
  expect(restore).toThrow(/Bukti yang diterima/)
})

it('peninjau baru menerima pemberitahuan sebelum bukti dikirim', () => {
  const db = seed()
  const t = db.tasks.find((t) => t.id === 'api')!
  const manager = db.users.find((u) => u.id === db.projects[0].manager)!
  const reviewer = db.users.find(
    (u) =>
      u.id !== t.assignee &&
      u.id !== manager.id &&
      u.id !== t.reviewer &&
      u.role !== 'Owner' &&
      db.projects[0].members.includes(u.id),
  )!
  reviewer.role = 'Project Manager'
  const updated = updateSpace(
    db,
    manager,
    (s) => {
      s.tasks.find((x) => x.id === t.id)!.reviewer = reviewer.id
    },
    { kind: 'Tugas', text: 'mengubah peninjau', taskId: t.id, projectId: t.projectId },
  )
  expect(updated.events.find((e) => e.text === 'mengubah peninjau')?.recipients).toContain(reviewer.id)
})

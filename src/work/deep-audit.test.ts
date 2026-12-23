import { describe, expect, it, vi } from 'vitest'
import { today, formatHours, type Session, type Task } from '../model'
import { readArchive, validateSpace } from '../validation'
import { seed } from '../testSupport/fixture'
import { scheduledHours } from '../insights/engine'
import { evidenceQueue, move, validateTask } from './workflow'
import {
  byActionDate,
  checkAllocation,
  pastActionDate,
  readyToday,
  remainingHours,
  scheduleWarnings,
  shiftSeries,
  timelineStart,
  timelineTargets,
  personLabel,
} from './schedule'
import { occurrences, prepareTasks } from './templates'
import { cancelTasks, cancellableSeries, restorePreview, restoreTasks } from './cancellations'

function fixture() {
  const db = seed()
  const project = db.projects[0]
  project.start = today()
  project.due = today(100)
  db.users.forEach((u) => (u.capacity = 14))
  const task: Task = {
    ...db.tasks[0],
    id: 'a',
    title: 'Desain',
    status: 'Belum mulai',
    assignee: 'budi',
    reviewer: 'andi',
    hours: 4,
    start: today(),
    due: today(2),
    verifiedAt: undefined,
    progress: 0,
    required: true,
    deps: [],
    comments: [],
  }
  db.projects = [project]
  db.tasks = []
  db.evidence = []
  db.events = []
  db.risks = {}
  return { db, project, task }
}

describe('Tenggat tindakan', () => {
  it('memakai tenggat tinjauan sampai peninjau mengambil keputusan', () => {
    const { task } = fixture()
    const review: Task = {
      ...task,
      status: 'Ditinjau',
      due: today(-1),
      start: today(-2),
      reviewDue: today(2),
    }
    const current = { ...task, id: 'b', due: today(1) }
    expect(pastActionDate(review, today())).toBe(false)
    expect(pastActionDate(review, today(3))).toBe(true)
    expect([review, current].sort(byActionDate)[0]).toBe(current)
    expect(timelineTargets([review, current], today()).nearest).toBe(current)
    expect(timelineTargets([review], today()).current).toBe(review)
    expect(pastActionDate({ ...review, status: 'Perlu revisi' }, today())).toBe(true)
    expect(pastActionDate({ ...review, status: 'Terverifikasi' }, today(3))).toBe(false)
  })

  it('menempatkan tugas yang mulai lebih awal pada hari kerja pertamanya', () => {
    const { task } = fixture()
    const early: Task = { ...task, status: 'Dikerjakan', start: today(1), startedOn: today() }
    expect(timelineStart(early)).toBe(today())
    expect(timelineTargets([early], today()).current).toBe(early)
  })
})

describe('Cadangan dan pemulihan', () => {
  it('D095 mendeteksi entri tanpa tugas dan menerima diskusi asli', () => {
    const { db, task } = fixture()
    expect(() =>
      readArchive(
        JSON.stringify({ format: 'TeamOur/1', space: { ...db, cancelled: [{ reason: 'batal' }] } }),
      ),
    ).toThrow(/pembatalan/)
    task.comments.push({ userId: 'andi', text: 'Siap?', at: Date.now() })
    db.tasks.push(task)
    cancelTasks(db, [task], 'andi', 'dijadwal ulang')
    const saved = readArchive(JSON.stringify({ format: 'TeamOur/1', space: db })).spaces[0]
    expect(saved.cancelled?.[0].task.comments).toEqual(task.comments)
    saved.cancelled!.push(saved.cancelled![0])
    expect(() => validateSpace(saved)).toThrow(/pembatalan/)
  })
  it('D096 satu dan hanya satu kiriman menunggu untuk tugas Ditinjau', () => {
    const { db, task } = fixture()
    task.status = 'Ditinjau'
    db.tasks.push(task)
    expect(() => validateSpace(db)).toThrow(/Menunggu/)
    db.evidence.push({
      id: 'bukti',
      taskId: 'a',
      userId: 'budi',
      type: 'Tautan',
      at: Date.now(),
      url: 'https://example.org',
      description: 'Cek',
      status: 'Menunggu',
    })
    expect(() => validateSpace(db)).not.toThrow()
    db.evidence.push({ ...db.evidence[0], id: 'ganda' })
    expect(() => validateSpace(db)).toThrow(/Menunggu/)
    db.evidence.pop()
    task.status = 'Dikerjakan'
    expect(() => validateSpace(db)).toThrow(/Menunggu/)
  })
  it('D097 pelaksana tidak boleh meninjau tugas wajib miliknya', () => {
    const { db, task } = fixture()
    task.assignee = 'andi'
    db.tasks.push(task)
    expect(() => validateSpace(db)).toThrow(/peninjau/)
    task.required = false
    expect(() => validateSpace(db)).not.toThrow()
  })
  it('D103 membedakan kesalahan jadwal dan presisi tiap tugas', () => {
    const { db, task } = fixture()
    db.tasks.push({ ...task, start: today(3) }, { ...task, id: 'b', title: 'Dokumentasi', hours: 0.001 })
    expect(() => validateSpace(db)).toThrow(/Desain.*tanggal.*Dokumentasi.*0,01/)
    db.tasks = [{ ...task, hours: 0.01 }]
    expect(() => validateSpace(db)).not.toThrow()
  })
  it('D124 menilai pembatalan yang dipulihkan saat cuti dan mengizinkan tanggal baru', () => {
    const { db, project, task } = fixture()
    db.users.find((u) => u.id === 'budi')!.unavailable = [today(), today(1), today(2)]
    db.tasks = [task]
    cancelTasks(db, [task], 'andi', 'Tunda')
    expect(restorePreview(db, project, [task]).warnings.join()).toContain('Tersedia 0 jam')
    const replacement = { ...task, start: today(3), due: today(5) }
    expect(restorePreview(db, project, [replacement]).warnings).toHaveLength(0)
    restoreTasks(db, project, [replacement])
    expect(db.tasks[0].start).toEqual(today(3))
    expect(() => restoreTasks(db, project, [replacement])).toThrow()
  })
  it('D125 membatalkan dan mengembalikan tujuh tugas tanpa mengubah tiga yang selesai', () => {
    const { db, project, task } = fixture()
    const rows = occurrences({ ...task, repeat: 'Mingguan' }, today(65))
    expect(rows.length).toBe(10)
    rows.slice(0, 3).forEach((t) => {
      t.status = 'Terverifikasi'
      t.progress = 100
    })
    db.tasks = rows
    const selected = [rows[3], ...cancellableSeries(db, rows[3])]
    expect(selected).toHaveLength(7)
    cancelTasks(db, selected, 'andi', 'Tunda', 'grup')
    expect(db.tasks).toEqual(rows.slice(0, 3))
    expect(() => validateSpace(db)).not.toThrow()
    expect(db.cancelled?.every((e) => e.batchId === 'grup')).toBe(true)
    restoreTasks(db, project, selected)
    expect(db.cancelled).toHaveLength(0)
    expect(db.tasks).toHaveLength(10)
    db.tasks.find((t) => t.id === rows[6].id)!.deps = [rows[4].id]
    expect(cancellableSeries(db, rows[3]).map((t) => t.id)).not.toContain(rows[4].id)
  })
})

describe('Jadwal, estimasi dan penugasan', () => {
  it('D098 & D101 menjaga pengecualian dan meminta keputusan saat bertabrakan', () => {
    const { task } = fixture()
    const list = occurrences({ ...task, repeat: 'Mingguan' }, today(35), [today(14)])
    const first = { ...list[0], start: today(7), due: today(9) }
    expect(scheduleWarnings(list, [first]).join()).toContain('Dua kejadian')
    const shifted = shiftSeries(list, list[0], first)
    expect(shifted.map((t) => t.start)).not.toContain(today(14))
    expect(scheduleWarnings(list, [first, ...shifted])).toEqual([])
    expect(shifted.map((t) => t.id)).toEqual(list.slice(1).map((t) => t.id))
  })
  it('D099 kekurangan dua jam setelah prasyarat selesai dan pulih jika tenggat bergeser', () => {
    const { db, project, task } = fixture()
    const a = { ...task, start: today(2), due: today(3) }
    const b = { ...task, id: 'b', assignee: 'citra', deps: ['a'], start: today(2), due: today(4) }
    expect(checkAllocation(db, project, [a, b]).warnings.join()).toContain('Kurang 2 jam')
    expect(checkAllocation(db, project, [a, { ...b, due: today(5) }]).warnings).toHaveLength(0)
  })
  it('D106 memperkirakan urutan yang muat jika prasyarat bisa selesai lebih awal', () => {
    const { db, project, task } = fixture()
    const next = { ...task, id: 'b', start: today(1), due: today(3), deps: ['a'] }
    expect(checkAllocation(db, project, [task, next]).warnings).toHaveLength(0)
    expect(checkAllocation(db, project, [task, { ...next, hours: 5 }]).warnings.join()).toContain(
      'Kurang 1 jam',
    )
  })
  it('D100 mulai lebih awal menjadwalkan pekerjaan tanpa mengganti janji awal', () => {
    const { db, project, task } = fixture()
    task.start = today(1)
    db.tasks.push(task)
    const me = db.users.find((u) => u.id === task.assignee)!
    const save: Session['save'] = (change) => {
      change(db)
      return true
    }
    const app = { db, projects: [project], me, save, toast: vi.fn() } as unknown as Session
    expect(readyToday(task, [task], project)).toBe(false)
    move(app, task, 'Dikerjakan')
    expect(task.start).toBe(today(1))
    expect(task.startedOn).toBe(today())
    expect(readyToday(task, [task], project)).toBe(true)
    expect(scheduledHours(db, me, today(), today())).toBeGreaterThan(0)
    move(app, task, 'Belum mulai')
    expect(task.startedOn).toBeUndefined()
  })
  it('D102 tidak membulatkan sisa kerja menjadi nol', () => {
    const { task } = fixture()
    const left = remainingHours({ ...task, hours: 0.01, progress: 99 })
    expect(left).toBe(0.0001)
    expect(formatHours(left)).toBe('<0,01')
  })
  it('D104 nol jam di jendela kerja tetap diperingatkan dan kapasitas negatif ditolak', () => {
    const { db, project, task } = fixture()
    const b = db.users.find((u) => u.id === 'budi')!
    b.capacity = -1
    expect(() => validateSpace(db)).toThrow(/anggota/)
    b.capacity = 0
    b.hoursByDate = { [today(6)]: 5 }
    expect(checkAllocation(db, project, [task]).warnings.join()).toContain('Tersedia 0 jam')
  })
  it('D105 menyalin jeda dan seri dengan ID mandiri dan pilihan untuk melepas pola', () => {
    const { project, task } = fixture()
    project.template = 'sumber'
    const list = occurrences({ ...task, repeat: 'Mingguan', reviewDue: today(4) }, today(30), [
      today(14),
    ])
    project.start = today(3)
    const result = prepareTasks(project, 'andi', list)
    expect(result[0].seriesId).not.toBe(list[0].seriesId)
    expect(result[0].seriesId).toEqual(result[1].seriesId)
    expect(result[0].reviewDue).toEqual(today(7))
    expect(result[0].seriesExcept).toEqual([today(17)])
    expect(
      prepareTasks(project, 'andi', list, {}, {}, { copySchedule: false })[0].repeat,
    ).toBeUndefined()
  })
  it('D115 mengizinkan pengelola menjadi pelaksana dan pengelola lain meninjau', () => {
    const { db, project } = fixture()
    project.template = 'Usaha'
    const first = prepareTasks(project, 'andi', [], { 0: 'andi' }, {}, { db })[0]
    expect(first.assignee).toEqual('andi')
    expect(first.reviewer).not.toEqual(first.assignee)
    expect(validateTask(first, project, db.users, [])).toBeUndefined()
  })
  it('D116 memilih kapasitas bulan depan untuk proyek bulan depan', () => {
    const { db, project, task } = fixture()
    db.tasks = [
      { ...task, assignee: 'citra', hours: 18 },
      { ...task, id: 'b', assignee: 'budi', hours: 14, start: today(30), due: today(36) },
    ]
    const target = {
      ...project,
      id: 'baru',
      members: ['andi', 'citra', 'budi'],
      start: today(30),
      due: today(50),
      template: 'Usaha',
    }
    expect(prepareTasks(target, 'andi', [], {}, {}, { db })[0].assignee).toBe('citra')
  })
  it('D121 menolak keputusan lebih awal dari tanggal penyerahan', () => {
    const { db, project, task } = fixture()
    expect(validateTask({ ...task, reviewDue: today(1) }, project, db.users, [])?.field).toBe(
      'reviewDue',
    )
    expect(validateTask({ ...task, reviewDue: task.due }, project, db.users, [])).toBeUndefined()
  })
  it('D107 & D113 pengirim dengan nama sama dan urutan menurut tenggat tinjauan', () => {
    const { db, task } = fixture()
    db.users[0].name = db.users[1].name
    expect(personLabel(db.users[0], db.users)).toContain(db.users[0].email)
    const tasks = [
      { ...task, reviewDue: today() },
      { ...task, id: 'b', reviewDue: today(1) },
    ]
    const evidence = tasks.map((t, i) => ({
      ...seed().evidence[0],
      taskId: t.id,
      id: 'e' + i,
      at: Date.now() + i,
      status: 'Menunggu' as const,
    }))
    expect(evidenceQueue(tasks, evidence).latest.map((e) => e.id)).toEqual(['e0', 'e1'])
  })
})

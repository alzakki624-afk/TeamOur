import { describe, it, expect, vi } from 'vitest'
import { seed } from '../testSupport/fixture'
import type { Session, Space, Task } from '../model'
import { updateSpace, visibleProjects } from '../store'
import { occurrences, prepareTasks, scheduleOrder } from './templates'
import {
  canWork,
  evidenceQueue,
  isWritable,
  move,
  review,
  setProgress,
  submitEvidence,
  transitionError,
  validateProject,
  validateTask,
} from './workflow'
import { beginSave, afterSave } from '../shared'
import { effectiveReviewer, today } from '../model'
import { correctApproval, correctionIssue } from './correction'
import { postComment, commentThreads } from './comments'

function session(db: Space, id: string) {
  const me = db.users.find((u) => u.id === id)!
  const save: Session['save'] = (mutate, event) => {
    Object.assign(db, updateSpace(db, me, mutate, event))
    return true
  }
  return {
    db,
    me,
    save,
    toast: vi.fn(),
    canManage: me.role !== 'Member' && !db.archived,
    projects: visibleProjects(db, me),
  } as unknown as Session
}
const proof = { url: 'https://example.org/bukti', type: 'Dokumen', description: 'Laporan akhir' }

function submitted(approved = true) {
  const db = seed()
  const base = db.tasks.find((t) => t.id === 'shell')!
  db.tasks = [{ ...base, deps: [], required: false, progress: 60, comments: [] }]
  db.evidence = []
  const worker = session(db, 'citra')
  const manager = session(db, 'andi')
  expect(submitEvidence(worker, db.tasks[0], proof)).toBe(true)
  if (approved) expect(review(manager, db.tasks[0], db.evidence[0])).toBe(true)
  return { db, worker, manager, task: db.tasks[0], item: db.evidence[0] }
}

describe('Koreksi persetujuan bukti', () => {
  it('membutuhkan alasan, konfirmasi, dan peninjau yang sama', () => {
    const { db, task, item, worker, manager } = submitted()
    expect(correctApproval(manager, task.id, item.id, ' ', true)).toBe(false)
    expect(correctApproval(manager, task.id, item.id, 'Data belum lengkap', false)).toBe(false)
    expect(correctApproval(worker, task.id, item.id, 'Pengirim', true)).toBe(false)
    expect(correctApproval(session(db, 'eka'), task.id, item.id, 'Pengelola lain', true)).toBe(false)
    expect(db.tasks[0].status).toBe('Terverifikasi')
  })
  it('mempertahankan riwayat dan mewajibkan kiriman baru meskipun bukti semula opsional', () => {
    const { db, task, item, worker, manager } = submitted()
    expect(correctApproval(manager, task.id, item.id, 'Lengkapi sumber data', true)).toBe(true)
    expect(db.tasks[0]).toMatchObject({ status: 'Perlu revisi', progress: 60, revisionPending: true })
    expect(db.tasks[0].verifiedAt).toBeUndefined()
    expect(db.evidence[0]).toMatchObject({
      status: 'Perlu revisi',
      reviewer: 'andi',
      reviewedAt: item.reviewedAt,
    })
    expect(db.events[0].text).toContain('Lengkapi sumber data')
    expect(db.events[0].evidenceId).toBe(item.id)
    expect(db.events.some((e) => e.evidenceId === item.id && e.text.includes('menyetujui'))).toBe(true)
    expect(correctApproval(manager, task.id, item.id, 'Ulang', true)).toBe(false)
    expect(move(worker, db.tasks[0], 'Terverifikasi')).toBe(false)
    expect(submitEvidence(worker, db.tasks[0], proof)).toBe(true)
    expect(review(manager, db.tasks[0], db.evidence[0])).toBe(true)
    expect(db.evidence[1].note).toContain('Lengkapi sumber data')
  })
  it('melarang proyek nonaktif, ruang diarsipkan, dan versi lama', () => {
    const { db, task, item } = submitted()
    const issue = () => correctionIssue(db, 'andi', task.id, item.id)
    for (const status of ['Perencanaan', 'Ditunda', 'Selesai', 'Diarsipkan'] as const) {
      db.projects[0].status = status
      expect(issue()).toBeTruthy()
    }
    db.projects[0].status = 'Aktif'
    db.archived = true
    expect(issue()).toBeTruthy()
    db.archived = false
    db.evidence.unshift({ ...item, id: 'latest', at: item.at + 1 })
    expect(issue()).toContain('terbaru')
  })
  it('memeriksa seluruh rantai penerus dan induk yang telah mulai', () => {
    const { db, task, item } = submitted()
    const issue = () => correctionIssue(db, 'andi', task.id, item.id)
    const child: Task = {
      ...task,
      id: 'first',
      title: 'Lanjutan',
      deps: [task.id],
      status: 'Belum mulai',
      progress: 0,
    }
    db.tasks.push(child)
    expect(issue()).toBeUndefined()
    db.tasks.push({
      ...child,
      id: 'second',
      title: 'Penerbitan',
      deps: [child.id],
      status: 'Dikerjakan',
    })
    expect(issue()).toContain('Penerbitan')
    db.tasks.pop()
    child.deps = []
    child.progress = 5
    task.parentId = child.id
    expect(issue()).toContain('Lanjutan')
  })
})

describe('Delegasi dan diskusi', () => {
  it('mengembalikan wewenang otomatis setelah masa delegasi dan hanya untuk versi terkait', () => {
    const { db, task, item, manager } = submitted(false)
    task.delegation = {
      to: 'eka',
      by: 'andi',
      evidenceId: item.id,
      until: today(),
      reason: 'Pengganti sementara',
    }
    expect(effectiveReviewer(task, item.id, today(1))).toBe('andi')
    expect(effectiveReviewer(task, 'lama')).toBe('andi')
    expect(effectiveReviewer(task, item.id)).toBe('eka')
    expect(review(manager, task, item)).toBe(false)
    expect(review(session(db, 'eka'), task, item)).toBe(true)
    expect(db.tasks[0].delegation).toBeUndefined()
    expect(db.tasks[0].reviewer).toBe('andi')
    expect(db.evidence[0].reviewer).toBe('eka')
  })
  it('mempertahankan isi pertanyaan saat dijawab dan membatasi keputusan kepada pengelola', () => {
    const db = seed(),
      worker = session(db, 'citra'),
      manager = session(db, 'andi')
    const task = () => db.tasks.find((t) => t.id === 'shell')!
    expect(postComment(worker, 'shell', 'Apakah sudah sesuai?', [], 'Pertanyaan')).toBe(true)
    const id = task().comments.at(-1)!.id!
    expect(postComment(manager, 'shell', 'Sudah.', [], 'Balasan', id)).toBe(true)
    expect(postComment(worker, 'shell', 'Selesai.', [], 'Terjawab', id)).toBe(true)
    expect(postComment(worker, 'shell', 'Selesai lagi.', [], 'Terjawab', id)).toBe(false)
    const thread = commentThreads(task()).find((t) => t.root.id === id)!
    expect(thread.answered).toBe(true)
    expect(thread.root.text).toBe('Apakah sudah sesuai?')
    expect(thread.replies).toHaveLength(2)
    expect(postComment(worker, 'shell', 'Ubah tenggat.', [], 'Keputusan')).toBe(false)
    expect(postComment(manager, 'shell', 'Tenggat tetap.', [], 'Keputusan')).toBe(true)
  })
})

describe('Tautan dan penguncian bukti', () => {
  it('tidak mengganti tujuan yang hilang dengan kiriman paling atas', () => {
    const db = seed()
    for (const target of ['api', 'tidak-ada']) {
      const q = evidenceQueue(db.tasks, db.evidence, target)
      expect(q.latest.length).toBeGreaterThan(0)
      expect(q.initial).toBeUndefined()
    }
    expect(evidenceQueue(db.tasks, db.evidence, 'plan', 'versi-lain').initial).toBeUndefined()
  })
  it('menjaga versi lama lewat ID sementara antrean hanya berisi kiriman terbaru', () => {
    const db = seed()
    const prior = db.evidence.find((e) => e.taskId === 'plan')!
    const newer = { ...prior, id: 'later', at: prior.at + 1000 }
    const q = evidenceQueue(db.tasks, [...db.evidence, newer], 'plan', prior.id)
    expect(q.initial).toBe(prior)
    expect(q.latest.find((e) => e.taskId === 'plan')).toBe(newer)
    db.evidence.unshift(newer)
    expect(
      review(
        session(db, 'andi'),
        db.tasks.find((t) => t.id === 'plan')!,
        prior,
      ),
    ).toBe(false)
  })
  it('mengunci penugasan ruang arsip dan proyek ditunda', () => {
    const db = seed()
    const task = db.tasks.find((t) => t.id === 'shell')!
    const member = session(db, task.assignee)
    db.archived = true
    expect(canWork(member, task)).toBe(false)
    db.archived = false
    db.projects[0].status = 'Ditunda'
    expect(isWritable(db.projects[0])).toBe(false)
    expect(setProgress(member, task, 70)).toBe(false)
    expect(submitEvidence(member, task, proof)).toBe(false)
    expect(canWork(session(db, 'andi'), task)).toBe(false)
    db.projects[0].status = 'Aktif'
    expect(canWork(member, task)).toBe(true)
  })
  it('mempertahankan kewajiban tinjauan ketika bukti opsional direvisi', () => {
    const db = seed(),
      owner = session(db, 'andi'),
      worker = session(db, 'citra')
    const task = () => db.tasks.find((t) => t.id === 'shell')!
    task().required = false
    expect(submitEvidence(worker, task(), proof)).toBe(true)
    expect(review(owner, task(), db.evidence[0], 'Tambahkan kesimpulan.')).toBe(true)
    expect(move(worker, task(), 'Terverifikasi')).toBe(false)
    expect(submitEvidence(worker, task(), proof)).toBe(true)
    expect(review(owner, task(), db.evidence[0])).toBe(true)
  })
  it('mencatat syarat lengkap dan ID bukti yang sama dalam keputusan dan kiriman', () => {
    const db = seed(),
      task = db.tasks.find((t) => t.id === 'shell')!,
      member = session(db, 'citra')
    task.criteria = ['Tanggal tercantum', 'Ada tanda tangan']
    expect(submitEvidence(member, task, { ...proof, criteria: [task.criteria[0]] })).toBe(false)
    expect(submitEvidence(member, task, { ...proof, criteria: task.criteria })).toBe(true)
    const item = db.evidence[0]
    expect(item.criteria).toEqual(task.criteria)
    expect(db.events[0].evidenceId).toBe(item.id)
    expect(review(session(db, 'andi'), task, item, undefined, [])).toBe(false)
    expect(review(session(db, 'andi'), task, item, undefined, item.criteria)).toBe(true)
    expect(db.evidence[0].acceptedCriteria).toEqual(item.criteria)
    expect(db.events[0].evidenceId).toBe(item.id)
  })
  it('menolak kelebihan jumlah atau ukuran lalu menerima tiga lampiran kecil', () => {
    const db = seed(),
      task = db.tasks.find((t) => t.id === 'shell')!,
      member = session(db, 'citra')
    const file = { name: 'catatan.pdf', data: 'data:application/pdf;base64,JVBERi0=', size: 5 }
    expect(
      submitEvidence(member, task, { ...proof, attachment: file, attachments: [file, file, file] }),
    ).toBe(false)
    expect(
      submitEvidence(member, task, {
        ...proof,
        attachment: file,
        attachments: [{ ...file, size: 250 * 1024 }],
      }),
    ).toBe(false)
    expect(
      submitEvidence(member, task, { ...proof, url: '', attachment: file, attachments: [file, file] }),
    ).toBe(true)
    expect(db.evidence[0].attachments).toHaveLength(2)
  })
  it('menunda pembersihan draf sampai simpanan dibenarkan', () => {
    const clear = vi.fn(),
      fail = beginSave()
    afterSave(clear)
    fail(false)
    expect(clear).not.toHaveBeenCalled()
    const commit = beginSave()
    afterSave(clear)
    expect(clear).not.toHaveBeenCalled()
    commit(true)
    expect(clear).toHaveBeenCalledTimes(1)
  })
})
describe('Jadwal, pengulangan dan relasi', () => {
  it('memeriksa awal dan akhir pada kedua formulir', () => {
    const db = seed(),
      project = db.projects[0],
      t = db.tasks.find((t) => t.id === 'shell')!
    expect(validateTask({ ...t, start: '2000-01-01' }, project, db.users, db.tasks)?.field).toBe('start')
    expect(validateTask({ ...t, due: '2100-01-01' }, project, db.users, db.tasks)?.field).toBe('due')
    expect(validateProject(project, db.users, [{ ...t, start: '2000-01-01' }])?.field).toBe('start')
    expect(validateProject(project, db.users, [{ ...t, due: '2100-01-01' }])?.field).toBe('due')
  })
  it('menjadwalkan pendahulu lebih dahulu walau urutan sumber terbalik', () => {
    const db = seed(),
      p = { ...db.projects[0], template: 'aurora' }
    const a = { ...db.tasks[0], title: 'A', id: 'A', deps: [] }
    const b = { ...a, title: 'B', id: 'B', deps: ['A'] }
    const [first, second] = prepareTasks(p, 'andi', [b, a])
    expect(first.title).toBe('A')
    expect(second.start > first.due).toBe(true)
    expect(second.deps).toEqual([first.id])
    expect(scheduleOrder([{ ...a, deps: ['B'] }, b])).toEqual([])
  })
  it('meratakan tugas templat dan menerima pilihan pengguna', () => {
    const db = seed(),
      p = { ...db.projects[0], template: 'Organisasi' }
    const tasks = prepareTasks(p, 'andi')
    expect(new Set(tasks.map((t) => t.assignee)).size).toBe(3)
    expect(prepareTasks(p, 'andi', [], { 0: 'citra' })[0].assignee).toBe('citra')
  })
  it('mengikuti tanggal akhir bulan dan mengecualikan satu kejadian', () => {
    const task: Task = { ...seed().tasks[0], start: '2028-01-31', due: '2028-01-31', repeat: 'Bulanan' }
    const series = occurrences(task, '2028-04-30', ['2028-03-31'])
    expect(series.map((t) => t.start)).toEqual(['2028-01-31', '2028-02-29', '2028-04-30'])
    expect(new Set(series.map((t) => t.id)).size).toBe(series.length)
    expect(occurrences({ ...task, repeat: 'Mingguan' }, '2028-02-15').map((t) => t.start)).toEqual([
      '2028-01-31',
      '2028-02-07',
      '2028-02-14',
    ])
  })
  it('mencegah siklus induk dan penutupan sebelum subtugas selesai', () => {
    const db = seed(),
      parent = db.tasks.find((t) => t.id === 'shell')!
    const child: Task = {
      ...parent,
      id: 'child',
      parentId: parent.id,
      deps: [],
      status: 'Belum mulai',
      progress: 0,
    }
    const tasks = [...db.tasks, child]
    expect(transitionError(tasks, parent, 'Ditinjau')).toMatch(/subtugas/)
    expect(validateTask({ ...child, deps: [parent.id] }, db.projects[0], db.users, tasks)?.field).toBe(
      'deps',
    )
    expect(validateTask({ ...parent, parentId: child.id }, db.projects[0], db.users, tasks)?.field).toBe(
      'parentId',
    )
    child.status = 'Terverifikasi'
    expect(transitionError(tasks, parent, 'Ditinjau')).toBeUndefined()
  })
})

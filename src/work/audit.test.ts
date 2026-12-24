import { describe, it, expect, vi } from 'vitest'
import { seed } from '../testSupport/fixture'
import { today, type Space, type Session, type Task } from '../model'
import { updateSpace, visibleProjects } from '../store'
import { reconcile } from './Draft'
import { occurrences, prepareTasks } from './templates'
import {
  bulkChange,
  checkAllocation,
  readyToday,
  remainingHours,
  scheduleWarnings,
  shiftSeries,
} from './schedule'
import {
  canReview,
  canWork,
  evidenceQueue,
  projectData,
  review,
  submitEvidence,
  validateProject,
  validateTask,
} from './workflow'
import { correctApproval } from './correction'
import { postComment } from './comments'
function session(db: Space, id: string) {
  const me = db.users.find((u) => u.id === id)!
  const save: Session['save'] = (change, event) => {
    Object.assign(db, updateSpace(db, me, change, event))
    return true
  }
  return {
    me,
    db,
    canManage: me.role !== 'Member',
    projects: visibleProjects(db, me),
    save,
    toast: vi.fn(),
  } as unknown as Session
}
function fixture() {
  const db = seed()
  const project = db.projects[0]
  project.due = today(60)
  const task: Task = {
    ...db.tasks.find((t) => t.id === 'shell')!,
    criteria: ['A', 'B'],
    deps: [],
    comments: [],
    start: today(),
    due: today(2),
    status: 'Belum mulai',
    progress: 0,
  }
  db.projects = [project]
  db.tasks = [task]
  db.evidence = []
  db.events = []
  db.risks = {}
  return { db, project, task }
}
function proof() {
  const { db, project, task } = fixture()
  expect(
    submitEvidence(session(db, 'citra'), task, {
      type: 'Dokumen',
      url: 'https://example.org/test',
      description: 'Hasil',
      criteria: task.criteria,
    }),
  ).toBe(true)
  return { db, project, task: db.tasks[0], item: db.evidence[0] }
}
describe('Ketepatan keputusan dan peran proyek', () => {
  it('tidak menggandakan bukti dari formulir lama atau mengubah keputusan versi lain', () => {
    const { db, task, item } = proof()
    const sender = session(db, task.assignee)
    const stale: Task = { ...task, status: 'Dikerjakan', progress: 30 }
    expect(submitEvidence(sender, stale, item)).toBe(false)
    expect(db.evidence).toHaveLength(1)
    db.evidence.unshift({ ...item, id: 'newer' })
    expect(review(session(db, 'andi'), task, item, undefined, ['A', 'B'])).toBe(false)
    expect(task.status).toBe('Ditinjau')
  })
  it('mengunci keanggotaan pengganti hanya selama delegasi aktif', () => {
    const { db, task, item } = proof()
    task.delegation = { evidenceId: item.id, by: 'andi', to: 'eka', until: today(1), reason: 'Bantuan' }
    const project = { ...db.projects[0], members: db.projects[0].members.filter((id) => id !== 'eka') }
    expect(validateProject(project, db.users, db.tasks)?.field).toBe('members')
    expect(canReview(session(db, 'eka'), task, item)).toBe(true)
    expect(canReview(session(db, 'andi'), task, item)).toBe(false)
    task.delegation.until = today(-1)
    expect(validateProject(project, db.users, db.tasks)).toBeUndefined()
    expect(canReview(session(db, 'andi'), task, item)).toBe(true)
  })
  it('mencatat koreksi pengganti oleh peninjau tetap tanpa mengubah identitas pemberi keputusan awal', () => {
    const { db, task, item } = proof()
    task.delegation = { evidenceId: item.id, by: 'andi', to: 'eka', until: today(1), reason: 'Bantuan' }
    expect(review(session(db, 'eka'), task, item, undefined, ['A', 'B'])).toBe(true)
    expect(correctApproval(session(db, 'eka'), task.id, item.id, 'Klarifikasi', true)).toBe(false)
    expect(correctApproval(session(db, 'andi'), task.id, item.id, 'Klarifikasi', true)).toBe(true)
    expect(db.evidence[0]).toMatchObject({
      reviewer: 'eka',
      correctedAt: expect.any(Number),
      status: 'Perlu revisi',
    })
    expect(db.events[0].userId).toBe('andi')
  })
  it('mengingat hasil tiap syarat dan menyaring kiriman saya', () => {
    const { db, task, item } = proof()
    expect(review(session(db, 'andi'), task, item, 'Lengkapi B', ['A'])).toBe(true)
    const persisted = JSON.parse(JSON.stringify(db)) as Space
    expect(
      evidenceQueue(persisted.tasks, persisted.evidence, undefined, undefined, 'citra').latest[0]
        .acceptedCriteria,
    ).toEqual(['A'])
    expect(
      evidenceQueue(persisted.tasks, persisted.evidence, undefined, undefined, 'budi').latest,
    ).toHaveLength(0)
  })
  it('menahan peninjauan saat proyek dijeda dan membatasi pengelola yang hanya menjadi anggota', () => {
    const { db, task, item } = proof()
    db.projects[0].status = 'Ditunda'
    expect(canReview(session(db, 'andi'), task, item)).toBe(false)
    db.projects[0].status = 'Aktif'
    db.projects[0].manager = 'eka'
    db.projects[0].memberOnly = ['andi']
    expect(canWork(session(db, 'andi'), task)).toBe(false)
    expect(validateTask(task, db.projects[0], db.users, db.tasks)?.field).toBe('reviewer')
  })
  it('mengizinkan anggota yang disebut membalas pada utasnya tanpa membuka penyuntingan', () => {
    const { db, task } = fixture()
    const app = session(db, 'budi')
    expect(postComment(session(db, 'andi'), task.id, 'Bagaimana?', ['budi'], 'Pertanyaan')).toBe(true)
    const root = db.tasks[0].comments[0].id
    expect(db.events[0].commentId).toBe(root)
    expect(canWork(app, task)).toBe(false)
    expect(postComment(app, task.id, 'Baik', [], 'Balasan', root)).toBe(true)
    expect(postComment(session(db, 'deni'), task.id, 'Lain', [], 'Balasan', root)).toBe(false)
  })
})
describe('Draf dan kalender', () => {
  it('menyimpan penghapusan kolom sesudah JSON dan mendeteksi benturan syarat', () => {
    const base = { parentId: 'induk', reviewDue: today(1), criteria: ['A'] }
    const saved = JSON.parse(
      JSON.stringify({ ...base, parentId: undefined, reviewDue: undefined, criteria: ['B'] }),
    )
    const result = reconcile(base, saved, { ...base, criteria: ['C'] })
    expect(result.conflicts).toEqual(['criteria'])
    expect(result.combined.parentId).toBeUndefined()
    expect(result.combined.reviewDue).toBeUndefined()
  })
  it('mempertahankan identitas pengelola saat selesai dan membersihkan fungsi mantan anggota', () => {
    const { project } = fixture()
    project.memberRoles = { budi: 'Penulis', andi: 'Koordinator' }
    const closed = projectData({ ...project, status: 'Selesai', members: ['andi', 'eka'] }, project)
    const changed = projectData({ ...closed, manager: 'eka' }, closed)
    expect(changed.closedManager).toBe('andi')
    expect(changed.memberRoles).toEqual({ andi: 'Koordinator' })
    expect(projectData({ ...changed, status: 'Aktif' }, changed).closedManager).toBeUndefined()
  })
  it('menyusun subtugas sebelum akhir induk dan mempertahankan pilihan orang walau urutan bergeser', () => {
    const { project, task } = fixture()
    const parent = { ...task, id: 'parent', title: 'Induk' }
    const child = { ...task, id: 'child', title: 'Sub', parentId: 'parent', deps: [task.id] }
    const successor = { ...task, id: 'next', title: 'Berikut', deps: ['parent'] }
    const extra = { ...task, id: 'extra', title: 'Lain', start: today(-1) }
    const result = prepareTasks(
      { ...project, template: 'source' },
      'andi',
      [successor, parent, task, extra, child],
      { child: 'deni' },
    )
    const byTitle = (title: string) => result.find((t) => t.title === title)!
    expect(byTitle('Sub').assignee).toBe('deni')
    expect(byTitle('Sub').due <= byTitle('Induk').due).toBe(true)
    expect(byTitle('Induk').due < byTitle('Berikut').start).toBe(true)
    expect(byTitle('Sub').parentId).toBe(byTitle('Induk').id)
  })
  it('menggeser hanya kejadian mendatang yang belum dimulai dan tetap mempertahankan tanggal yang dilewati', () => {
    const { task } = fixture()
    const rows = occurrences({ ...task, repeat: 'Mingguan' }, today(32), [today(), today(14)])
    expect(rows.map((t) => t.start)).toEqual([today(), today(7), today(21), today(28)])
    expect(new Set(rows.map((t) => t.seriesId)).size).toBe(1)
    rows[1].status = 'Terverifikasi'
    rows[2].status = 'Dikerjakan'
    const shifted = shiftSeries(rows, rows[0], { ...rows[0], start: today(1), due: today(3) })
    expect(shifted.map((t) => t.start)).toEqual([today(29)])
    expect(shifted[0].id).toBe(rows[3].id)
  })
  it('menguji batas tinjauan, jam kecil, akun belum aktif dan perubahan massal revisi opsional', () => {
    const { project, db, task } = fixture()
    expect(validateProject(project, db.users, [{ ...task, reviewDue: today(61) }])?.field).toBe('due')
    expect(validateTask({ ...task, hours: 0.00001 }, project, db.users, db.tasks)?.field).toBe('hours')
    expect(validateTask({ ...task, hours: 0.01 }, project, db.users, db.tasks)).toBeUndefined()
    task.required = false
    task.criteria = []
    task.status = 'Perlu revisi'
    const update = bulkChange(task, '', 'Kritis', project, db)
    expect(update.reason).toBeUndefined()
    expect(update.next.required).toBe(true)
    db.users.find((u) => u.id === task.assignee)!.pending = true
    expect(validateTask(update.next, project, db.users, db.tasks)?.field).toBe('assignee')
  })
  it('memeriksa penerus dan pendahulu dari kedua arah', () => {
    const { task } = fixture()
    const next = { ...task, id: 'next', deps: [task.id] }
    const later = { ...task, start: today(4), due: today(5) }
    expect(scheduleWarnings([task, next], [later])).toHaveLength(1)
    expect(scheduleWarnings([later], [next])).toHaveLength(1)
    expect(scheduleWarnings([later, next], [{ ...next, priority: 'Kritis' }])).toHaveLength(0)
  })
  it('memeriksa pekan mendatang dan menjelaskan pekerjaan yang dapat dimulai', () => {
    const { task, db, project } = fixture()
    task.hours = 5
    task.progress = 60
    expect(remainingHours(task)).toBe(2)
    expect(readyToday(task, [task], project)).toBe(true)
    expect(readyToday({ ...task, status: 'Terhambat' }, [task], project)).toBe(false)
    db.users.find((u) => u.id === task.assignee)!.unavailable = [today(8)]
    const future = { ...task, id: 'future', start: today(8), due: today(8) }
    expect(readyToday(future, [future], project)).toBe(false)
    expect(checkAllocation(db, project, [future]).warnings.join(' ')).toContain('Tersedia 0 jam')
  })
  it('menggabungkan tiga penugasan dalam rentang pendek walau pekan masih longgar', () => {
    const { task, db, project } = fixture()
    db.users.find((u) => u.id === task.assignee)!.capacity = 28
    const changes = [1, 2, 3].map((i) => ({
      ...task,
      id: String(i),
      title: 'Tugas ' + i,
      hours: 2,
      due: today(),
    }))
    db.tasks = []
    expect(checkAllocation(db, project, changes.slice(0, 2)).warnings).toHaveLength(0)
    expect(checkAllocation(db, project, changes).warnings.join(' ')).toContain('seluruh tugas')
    db.tasks = changes
    expect(checkAllocation(db, project, [{ ...changes[0], priority: 'Kritis' }]).warnings).toHaveLength(
      0,
    )
  })
})

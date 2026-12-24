import { describe, expect, it } from 'vitest'
import { seed } from '../testSupport/fixture'
import { today, type Space } from '../model'
import { diagnose } from './diagnostics'

function context(db: Space, id = 'andi') {
  return { db, me: db.users.find((u) => u.id === id)!, projects: db.projects }
}

describe('Smart Knowledge, pemeriksaan lokal', () => {
  it('membedakan status dan kesesuaian bukti tanpa mengubah proyek', () => {
    const db = seed()
    const copy = structuredClone(db)
    const outcome = diagnose(context(db))
    expect(outcome).toMatchObject({
      projects: 4,
      tasks: 12,
      verified: 3,
      blocked: 1,
      waiting: 1,
      overload: 1,
    })
    expect(outcome.summaries[0]).toMatchObject({
      id: 'aurora',
      tasks: 12,
      verified: 3,
      overdue: 0,
      blocked: 1,
      waiting: 1,
    })
    expect(outcome.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'strength',
          area: 'evidence',
          detail: expect.stringContaining('3 dari 3'),
        }),
        expect.objectContaining({
          kind: 'risk',
          area: 'dependency',
          detail: expect.stringContaining('4 tugas menunggu. 2 terkait langsung, 2 melalui tugas lain.'),
          target: { panel: 'task', id: 'api' },
        }),
        expect.objectContaining({
          kind: 'risk',
          area: 'balance',
          target: { page: 'team', param: 'budi' },
        }),
        expect.objectContaining({
          kind: 'check',
          area: 'evidence',
          target: { page: 'evidence', param: 'plan~ev-plan' },
        }),
      ]),
    )
    expect(new Set(outcome.findings.map((f) => f.id)).size).toBe(outcome.findings.length)
    expect(db).toEqual(copy)
  })
  it('menghitung subtugas di luar penyebut utama dan memeriksa tenggat tindakannya', () => {
    const db = seed()
    const task = db.tasks.find((t) => t.id === 'plan')!
    task.due = today(2)
    task.reviewDue = today(-1)
    task.parentId = 'docs'
    const out = diagnose(context(db), 'aurora')
    expect(out).toMatchObject({
      projects: 1,
      tasks: 11,
      subtasks: 1,
      verified: 3,
      overdue: 1,
      waiting: 1,
    })
    expect(out.findings).toContainEqual(
      expect.objectContaining({ title: 'Tinjauan terlambat', kind: 'risk' }),
    )
    expect(
      diagnose(context(db, 'eka'), 'aurora').findings.some(
        (f) => f.title === 'Langkah Anda berikutnya' && 'panel' in f.target && f.target.id === 'docs',
      ),
    ).toBe(false)
  })
  it('menghormati masa delegasi dan menautkan versi bukti yang tepat', () => {
    const db = seed()
    const task = db.tasks.find((t) => t.id === 'plan')!
    task.delegation = { by: 'andi', to: 'eka', until: today(1), evidenceId: 'ev-plan', reason: 'Cuti' }
    const mine = (id: string) =>
      diagnose(context(db, id), 'aurora').findings.find((f) => f.title === 'Menunggu tinjauan Anda')
        ?.target
    expect(mine('eka')).toEqual({ page: 'evidence', param: 'plan~ev-plan' })
    expect(mine('andi')).toBeUndefined()
    task.delegation!.until = today(-1)
    expect(mine('andi')).toEqual({ page: 'evidence', param: 'plan~ev-plan' })
  })
  it('tidak melaporkan kualitas palsu saat syarat, status dan versi kiriman tidak cocok', () => {
    const db = seed()
    db.evidence = db.evidence.filter((e) => e.taskId !== 'req')
    const proof = db.evidence.find((e) => e.taskId === 'ui')!
    proof.criteria = ['Diuji']
    const plan = db.evidence.find((e) => e.taskId === 'plan')!
    db.evidence.unshift({ ...plan, id: 'v2' })
    const out = diagnose(context(db), 'aurora')
    expect(out.waiting).toBe(1)
    expect(out.findings.filter((f) => f.area === 'data')).toHaveLength(3)
    expect(out.findings).toContainEqual(
      expect.objectContaining({
        kind: 'gap',
        area: 'evidence',
        detail: expect.stringContaining('1 dari 3'),
      }),
    )
    expect(out.findings.some((f) => f.title === 'Menunggu tinjauan Anda')).toBe(false)
  })
  it('menangani kapasitas tidak diketahui dan hari libur tanpa menganggap bebannya ringan', () => {
    const db = seed()
    const budi = db.users.find((u) => u.id === 'budi')!
    budi.capacity = 0
    const empty = diagnose(context(db), 'aurora')
    expect(empty.overload).toBe(0)
    expect(empty.findings.filter((f) => f.area === 'balance').map((f) => f.kind)).toEqual(['gap'])
    budi.capacity = 20
    budi.unavailable = Array.from({ length: 7 }, (_, i) => today(i))
    const off = diagnose(context(db), 'aurora')
    expect(off.overload).toBe(1)
    expect(off.findings.some((f) => f.title === 'Budi tidak tersedia')).toBe(true)
  })
  it('menggunakan jam agregat lintas proyek tanpa membocorkan nama, isi atau tautan privat', () => {
    const db = seed()
    const owner = db.users.find((u) => u.id === 'eka')!
    const person = db.users.find((u) => u.id === 'citra')!
    const session = context(db, person.id)
    const task = db.tasks.find((t) => t.assignee === person.id && t.status === 'Dikerjakan')!
    db.projects.push({
      ...db.projects[0],
      id: 'rahasia',
      name: 'Tertutup',
      members: [owner.id],
      manager: owner.id,
    })
    db.tasks.push({ ...task, id: 'terlarang', title: 'Sangat privat', hours: 120, projectId: 'rahasia' })
    const out = diagnose(session)
    expect(out.projects).toBe(4)
    expect(out.overload).toBe(2)
    expect(JSON.stringify(out)).not.toMatch(/rahasia|terlarang|Tertutup|Sangat privat/)
    const denied = diagnose(session, 'rahasia')
    expect(denied).toMatchObject({ projects: 0, tasks: 0, summaries: [] })
    expect(JSON.stringify(denied)).not.toMatch(/rahasia|terlarang|Tertutup|Sangat privat/)
    expect(diagnose({ ...session, me: { ...person, role: 'Owner' } }).findings).toEqual([])
    person.pending = true
    expect(diagnose(session).findings).toEqual([])
  })
  it('menghentikan rekomendasi penugasan setelah proyek dijeda atau ruang diarsipkan', () => {
    const db = seed()
    const empty = diagnose(context(db), 'komunitas')
    expect(empty.findings[0].target).toEqual({ panel: 'create-task', id: 'komunitas' })
    expect(diagnose(context(db, 'budi'), 'komunitas').findings[0].target).toEqual({
      page: 'project',
      param: 'komunitas',
    })
    db.projects[0].status = 'Ditunda'
    expect(diagnose(context(db), 'aurora')).toMatchObject({
      blocked: 0,
      overdue: 0,
      waiting: 0,
      overload: 0,
    })
    db.projects[0].status = 'Aktif'
    db.archived = true
    const closed = diagnose(context(db))
    expect(closed).toMatchObject({ blocked: 0, overdue: 0, waiting: 0, overload: 0 })
    expect(closed.findings.every((f) => 'page' in f.target)).toBe(true)
  })
  it('membuka pembuatan proyek bagi anggota aktif ketika ruang masih kosong', () => {
    const db = seed()
    db.projects = []
    expect(diagnose(context(db)).findings[0].target).toEqual({ panel: 'create-project' })
    expect(diagnose(context(db, 'citra')).findings[0].target).toEqual({ panel: 'create-project' })
    db.archived = true
    expect(diagnose(context(db, 'citra')).findings[0].target).toEqual({ page: 'projects' })
  })
  it('tidak menggandakan pelaksana yang kelebihan kapasitas pada dua proyek', () => {
    const db = seed()
    const task = db.tasks.find((t) => t.id === 'api')!
    db.tasks.push({ ...task, id: 'kedua', projectId: 'komunitas', deps: [] })
    const both = diagnose(context(db))
    expect(both).toMatchObject({ tasks: 13, overload: 1, blocked: 2 })
    expect(both.findings.filter((f) => f.kind === 'risk' && f.area === 'balance')).toHaveLength(1)
    expect(diagnose(context(db), 'komunitas')).toMatchObject({ tasks: 1, overload: 1, blocked: 1 })
  })
  it('menunjukkan tinjauan risiko yang sudah jatuh tempo dan menyembunyikan episode yang sudah tuntas', () => {
    const db = seed()
    db.risks.episode = {
      projectId: 'aurora',
      status: 'Terbuka',
      scheduledFor: today(),
      title: 'Prasyarat',
      userId: 'andi',
      at: Date.now(),
    }
    const hasRisk = () =>
      diagnose(context(db), 'aurora').findings.some(
        (f) => 'page' in f.target && f.target.page === 'risks' && f.target.param === 'episode',
      )
    expect(hasRisk()).toBe(true)
    db.risks.episode.cleared = true
    expect(hasRisk()).toBe(false)
  })
})

import { describe, expect, it, vi } from 'vitest'
import { seed } from '../testSupport/fixture'
import { today, type Session, type Space } from '../model'
import { updateSpace, visibleProjects } from '../store'
import { readArchive, validateArchiveSpace, validateSpace } from '../validation'
import { hiddenWorkload, load, remaining, scheduledHours } from '../insights/engine'
import { personalHours } from './schedule'
import { correctApproval } from './correction'
import { move, review, setProgress, setRevisionHours, submitEvidence } from './workflow'

function fixture() {
  const db = seed()
  const task = db.tasks.find((t) => t.id === 'ui')!
  const proof = db.evidence.find((p) => p.taskId === task.id)!
  return { db, task, proof }
}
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

describe('Verifikasi cadangan bukti', () => {
  it('menerima cadangan lama tanpa waktu keputusan atau identitas peninjau tambahan', () => {
    const { db, task, proof } = fixture()
    delete proof.reviewedAt
    delete proof.reviewer
    delete task.verifiedAt
    expect(readArchive(JSON.stringify({ format: 'TeamOur/1', space: db })).spaces).toHaveLength(1)
  })
  it('menentukan versi dari waktu kirim meski daftar tidak diurutkan', () => {
    const { db, task, proof } = fixture()
    const other = {
      ...proof,
      id: 'versi',
      url: 'https://example.org/bukti',
      at: proof.at + 1,
      status: 'Perlu revisi' as const,
    }
    db.evidence.push(other)
    expect(() => validateArchiveSpace(db)).toThrow(/terbaru/)
    other.at = proof.at - 10
    other.reviewedAt = proof.at - 5
    other.correctedAt = proof.at - 2
    expect(() => validateArchiveSpace(db)).not.toThrow()
    other.correctedAt = proof.at + 1
    expect(() => validateArchiveSpace(db)).toThrow(/Urutan waktu/)
    delete other.correctedAt
    task.verifiedAt = proof.at - 1
    expect(() => validateArchiveSpace(db)).toThrow(/Urutan waktu/)
  })
  it('menolak koreksi yang belum diikuti persetujuan versi baru', () => {
    const { db, proof } = fixture()
    proof.correctedAt = proof.reviewedAt
    expect(() => validateArchiveSpace(db)).toThrow(/dikoreksi/)
    delete proof.correctedAt
    db.events.push({
      ...db.events[0],
      id: 'koreksi',
      taskId: proof.taskId,
      kind: 'Bukti',
      evidenceId: proof.id,
      text: 'mengoreksi persetujuan bukti',
    })
    expect(() => validateArchiveSpace(db)).toThrow(/dikoreksi/)
  })
  it('memeriksa pelaksana, peninjau dan syarat persetujuan', () => {
    const { db, task, proof } = fixture()
    proof.userId = 'budi'
    expect(() => validateArchiveSpace(db)).toThrow(/Pengirim/)
    proof.userId = task.assignee
    proof.reviewer = task.assignee
    expect(() => validateArchiveSpace(db)).toThrow(/peninjau/)
    proof.reviewer = 'deni'
    expect(() => validateArchiveSpace(db)).toThrow(/peninjau/)
    proof.reviewer = task.reviewer
    task.criteria = ['Tata letak', 'Warna']
    expect(() => validateArchiveSpace(db)).toThrow(/Syarat/)
    proof.criteria = [...task.criteria]
    proof.acceptedCriteria = ['Tata letak']
    expect(() => validateArchiveSpace(db)).toThrow(/syarat/)
    proof.acceptedCriteria = [...proof.criteria]
    expect(() => validateArchiveSpace(db)).not.toThrow()
  })
  it('menerima keputusan pengganti, koreksi sah, lalu kiriman dan persetujuan ulang', () => {
    const db = seed()
    const task = db.tasks.find((t) => t.id === 'plan')!
    const proof = db.evidence.find((p) => p.taskId === task.id)!
    task.delegation = {
      evidenceId: proof.id,
      by: task.reviewer,
      to: 'eka',
      until: today(1),
      reason: 'Menggantikan',
    }
    expect(review(session(db, 'eka'), task, proof)).toBe(true)
    expect(() => validateArchiveSpace(db)).not.toThrow()
    expect(correctApproval(session(db, task.reviewer), task.id, proof.id, 'Lengkapi', true)).toBe(true)
    const get = () => db.tasks.find((t) => t.id === task.id)!
    expect(
      submitEvidence(session(db, task.assignee), get(), {
        type: 'Dokumen',
        url: 'https://example.org/baru',
        description: 'Perbaikan',
      }),
    ).toBe(true)
    expect(review(session(db, task.reviewer), get(), db.evidence[0])).toBe(true)
    expect(() => validateArchiveSpace(db)).not.toThrow()
  })
})

describe('Estimasi sisa revisi', () => {
  function revision() {
    const db = seed()
    const task = db.tasks.find((t) => t.id === 'copy')!
    const user = db.users.find((u) => u.id === 'citra')!
    task.assignee = user.id
    task.progress = 100
    task.due = today(1)
    task.deps = []
    db.tasks = [task]
    db.evidence = db.evidence.filter((p) => p.taskId === task.id)
    db.events = []
    db.risks = {}
    return { db, user, get: () => db.tasks[0] }
  }
  it('masuk ke alokasi, beban tersembunyi dan rencana pribadi tanpa menimpa jam awal', () => {
    const { db, user, get } = revision()
    expect(load(db, user).unestimated).toHaveLength(1)
    expect(setRevisionHours(session(db, user.id), get(), 2.25)).toBe(true)
    expect(load(db, user)).toMatchObject({ rawHours: 2.25, unestimated: [] })
    expect(scheduledHours(db, user, today(), today(1))).toBeCloseTo(2.25)
    expect(Object.values(hiddenWorkload(db, new Set())[user.id])).toEqual([2.25])
    expect(personalHours(get())).toBe(2.25)
    expect(personalHours(get(), 1)).toBe(1)
    expect(get()).toMatchObject({ progress: 100, hours: 12 })
    expect(setProgress(session(db, user.id), get(), 70)).toBe(true)
    expect(remaining(get())).toBe(2.25)
    expect(move(session(db, user.id), get(), 'Terhambat', 'Akses')).toBe(true)
    expect(remaining(get())).toBe(2.25)
    expect(setRevisionHours(session(db, user.id), get())).toBe(true)
    expect(remaining(get())).toBeCloseTo(3.6)
  })
  it('menolak angka tidak sah, tidak membolehkan anggota lain, menghapus estimasi saat kirim ulang', () => {
    const { db, user, get } = revision()
    expect(setRevisionHours(session(db, 'budi'), get(), 5)).toBe(false)
    for (const h of [NaN, Infinity, 0, -1, 0.001, 10000]) {
      expect(setRevisionHours(session(db, user.id), get(), h)).toBe(false)
      expect(() => validateSpace({ ...db, tasks: [{ ...get(), revisionHours: h }] })).toThrow(
        /Estimasi sisa revisi/,
      )
    }
    expect(setRevisionHours(session(db, user.id), get(), 1.5)).toBe(true)
    expect(
      submitEvidence(session(db, user.id), get(), {
        type: 'Dokumen',
        url: 'https://example.org/bukti',
        description: 'Terbaru',
      }),
    ).toBe(true)
    expect(get().revisionHours).toBeUndefined()
    expect(setRevisionHours(session(db, user.id), get(), 3)).toBe(false)
    expect(remaining(get())).toBe(0)
  })
})

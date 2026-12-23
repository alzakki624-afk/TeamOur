import { describe, it, expect } from 'vitest'
import { seed } from '../testSupport/fixture'
import { activeEntries, matchProjects, matchSop, type LibraryRecord } from '../knowledge/library'
import { accessKey, parsePriority, priorityPreview, commitPriority } from './priorities'
import { today, type Session, type Space } from '../model'
import { upsertChat } from '../chatHistory'
function state() {
  const db = seed()
  const me = db.users.find((u) => u.role === 'Owner')!
  return {
    db,
    me,
    canManage: true,
    sheet: { type: 'advice' },
    projects: db.projects,
    project: db.projects[0],
    save: (mutate: (d: Space) => void) => {
      mutate(db)
      return true
    },
  } as unknown as Session
}
describe('Persetujuan perubahan lokal', () => {
  it('Menolak perubahan jika hak, waktu atau status berubah', () => {
    const s = state()
    const task = s.db.tasks.find((t) => t.id === 'api')!
    const draft = priorityPreview(s, task.id, 'Rendah')!
    expect(draft).toBeDefined()
    const initial = task.priority
    expect(commitPriority({ ...s, canManage: false }, draft)).toBeUndefined()
    task.updated += 1
    expect(commitPriority(s, draft)).toBeUndefined()
    task.updated -= 1
    task.status = 'Ditinjau'
    expect(commitPriority(s, draft)).toBeUndefined()
    expect(task.priority).toBe(initial)
  })
  it('Menyimpan sekali, dapat diurungkan dan tidak terbawa pada izin baru', () => {
    const s = state()
    const task = s.db.tasks.find((t) => t.id === 'api')!
    const initial = task.priority
    const plan = priorityPreview(s, task.id, 'Rendah')!
    const cancel = commitPriority(s, plan)!
    expect(task.priority).toBe('Rendah')
    expect(commitPriority(s, plan)).toBeUndefined()
    expect(commitPriority(s, cancel)).toBeDefined()
    expect(task.priority).toBe(initial)
    expect(accessKey(s)).not.toEqual(accessKey({ ...s, me: { ...s.me, role: 'Member' } }))
    expect(parsePriority('Ubah prioritas tugas Kirim hasil jadi rendah')).toEqual({
      name: 'kirim hasil',
      priority: 'Rendah',
    })
  })
  it('Riwayat menyimpan sematan tanpa izin kirim', () => {
    const t = upsertChat([], {
      id: 'a',
      title: 'Pagi',
      updatedAt: 1,
      pin: { text: 'Simpan hasil', key: 'a' },
      turns: [],
    })
    expect(t[0].pin?.text).toBe('Simpan hasil')
    expect(t[0]).not.toHaveProperty('approval')
  })
})
describe('Catatan ruang', () => {
  const sop: LibraryRecord = {
    id: 'x',
    updatedAt: Date.now(),
    by: '1',
    value: {
      kind: 'sop',
      owner: 'Tim',
      title: 'Rilis dokumen',
      body: 'Periksa dahulu.',
      version: 2,
      expires: today(),
      audience: 'managers',
    },
  }
  it('Hanya menampilkan SOP berlaku untuk peran saat ini', () => {
    const s = state()
    expect(matchSop('SOP rilis dokumen', activeEntries([sop], s))).toContain('v2')
    expect(activeEntries([sop], { ...s, me: { ...s.me, role: 'Member' } })).toEqual([])
    expect(activeEntries([{ ...sop, value: { ...sop.value, expires: today(-1) } }], s)).toEqual([])
    expect(matchSop('SOP rilis dokumen', [])).not.toContain('Periksa dahulu')
  })
  it('Memisahkan nama serupa dan menghilangkan alias di luar akses', () => {
    const s = state()
    s.projects[0].name = 'Pesanan Februari'
    s.projects[1].name = 'Pesanan April'
    expect(matchProjects('Cek proyek Pesanan', s, [])).toHaveLength(2)
    const alias: LibraryRecord = {
      ...sop,
      value: { ...sop.value, kind: 'alias', title: 'PF', body: s.projects[0].id },
    }
    expect(matchProjects('Cek PF', s, [alias])).toEqual([s.projects[0]])
    expect(activeEntries([alias], { ...s, projects: s.projects.slice(1) })).toEqual([])
  })
})

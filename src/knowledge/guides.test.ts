import { describe, expect, it } from 'vitest'
import type { Session } from '../model'
import { seed } from '../seed'
import { answerGuide, featureGuides, findGuides } from './guides'

function session(userId = 'andi'): Session {
  const db = seed()
  const me = db.users.find((user) => user.id === userId)!
  // No navigation callbacks: guide resolution must never open a page by itself.
  return {
    db,
    me,
    project: db.projects.find((p) => p.id === 'aurora'),
    canManage: me.role !== 'Member',
  } as Session
}

describe('Panduan Smart Knowledge', () => {
  it('menyediakan langkah, batas akses dan tujuan yang dikenali untuk semua topik', () => {
    const allowed = new Set([
      'dashboard',
      'projects',
      'my-tasks',
      'team',
      'reports',
      'risks',
      'evidence',
      'activity',
      'workspace',
      'settings',
      'profile',
      'notifications',
      'search',
      'intelligence',
      'create-project',
      'create-task',
    ])
    const state = session()
    const copy = structuredClone(state)
    const guides = featureGuides(state, false)
    expect(guides.length).toBeGreaterThanOrEqual(40)
    expect(new Set(guides.map((g) => g.id)).size).toBe(guides.length)
    for (const g of guides) {
      expect(g.steps.length).toBeGreaterThanOrEqual(2)
      expect(g.keywords.length).toBeGreaterThan(1)
      expect(g.purpose).toBeTruthy()
      expect(g.note).toBeTruthy()
      if (g.action) expect(allowed.has(g.action)).toBe(true)
    }
    expect(state).toEqual(copy)
  })

  it.each([
    ['Gimana caranya menambahkan anggota ke proyek?', 'membership'],
    ['Kenapa nggak bisa mengirim bukti tugas?', 'evidence'],
    ['Bagaimana cara mengirim ulang bukti?', 'revision'],
    ['Mengapa tombol setujui bukti tidak muncul?', 'review'],
    ['Apa saya bisa mengoreksi persetujuan?', 'correct'],
    ['Bagaimana cara memindahkan sidebar ke kanan?', 'navigation'],
    ['Gimana cara mengatur kapasitas tim?', 'capacity'],
    ['Kenapa saya tidak bisa membuat tugas?', 'create-task'],
    ['Cara memulihkan salinan data', 'backup'],
    ['Cara upload screenshot', 'attachment'],
    ['Cara mengatur notifikasi', 'notifications'],
    ['Cara ganti foto profil', 'profile'],
    ['Cara menyelesaikan tugas saya', 'progress'],
    ['Lupa kata sandi', 'password'],
    ['Bagaimana cara menangani resiko?', 'risk'],
    ['Bagaimana cara melihat Beranda?', 'start'],
    ['Bagaimana cara melihat Dashboard?', 'start'],
  ])('menemukan panduan lokal untuk %s', (question, id) => {
    const state = session()
    const match = findGuides(question, state, false)[0]
    expect(match.id).toBe(id)
    expect(answerGuide(question, state, false)?.text).toContain(match.title)
  })

  it('menghormati peran anggota, pembatasan khusus proyek, dan ruang yang diarsipkan', () => {
    const create = (s: Session) => answerGuide('Cara membuat tugas', s, false)
    const pm = session()
    expect(create(pm)?.action).toBe('create-task')
    pm.project!.memberOnly = [pm.me.id]
    expect(create(pm)?.action).toBe('projects')
    expect(create(pm)?.text).toContain('hanya sebagai anggota')
    const member = session('citra')
    expect(create(member)?.action).toBe('projects')
    expect(answerGuide('Cara membuat proyek', member, false)?.action).toBe('projects')
    const archived = session()
    archived.db.archived = true
    expect(create(archived)?.action).toBe('projects')
    expect(create(archived)?.text).toContain('diarsipkan')
    const empty = session()
    empty.project = undefined
    expect(create(empty)?.action).toBe('projects')
    expect(create(empty)?.text).toContain('Pilih proyek')
  })

  it('membedakan undangan dan batas lampiran di akun demo, pribadi dan server', () => {
    const s = session('eka')
    const question = 'Cara menambahkan anggota'
    expect(answerGuide(question, s, false, false)?.text).toContain('Tambah akun demo')
    expect(answerGuide(question, s, false, true)?.text).toContain('Tambah anggota lokal')
    expect(answerGuide(question, s, true)?.text).toContain('Undangan akun')
    expect(answerGuide('Cara unggah bukti', s, false)?.text).toContain('250 KB')
    expect(answerGuide('Cara unggah bukti', s, true)?.text).toContain('2 MB')
    expect(answerGuide('Cara unggah foto ke AI', s, false)?.text).toContain('8 MB')
  })

  it('tidak mengambil alih pertanyaan bebas atau pemeriksaan kondisi proyek', () => {
    const s = session()
    for (const message of [
      'Apa kekurangan proyek saya?',
      'Berapa progres proyek?',
      'Apa itu bukti?',
      'Cara mengirim bukti di pengadilan',
      'Bagaimana cara membuat proyek Python?',
      'Bagaimana cara mengubah nama di paspor?',
      'Tolong buatkan laporan penjualan kedai kopi',
      'Buat puisi tentang notifikasi',
      'Buka proyek',
      '',
      'x'.repeat(800),
    ])
      expect(answerGuide(message, s, false), message).toBeUndefined()
    expect(findGuides('kataasing', s, false)).toEqual([])
    expect(findGuides('cara membuat kopi susu', s, false)).toEqual([])
    expect(findGuides('tugas', s, false).length).toBeLessThanOrEqual(5)
  })
})

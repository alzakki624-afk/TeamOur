import { describe, it, expect } from 'vitest'
import type { Session } from '../model'
import { seed } from '../seed'
import { visibleProjects } from '../store'
import { knowledgeAnswer, checks } from './answer'
function state(): Session {
  const db = seed()
  const me = db.users[0]
  const projects = visibleProjects(db, me)
  return { db, me, events: [], projects, project: projects[0], canManage: true } as unknown as Session
}
describe('Jawaban berbasis ruang kerja', () => {
  it.each([
    'Berapa umur saya?',
    'Berapa populasi Indonesia?',
    'Cek cuaca di sini',
    'Berikan contoh risiko proyek secara umum',
    'Untuk rapat koordinasi proyek, beri dua contoh pertanyaan tentang tenggat dan risiko.',
    'Jelaskan teori keseimbangan ekonomi',
    'Apa itu manajemen proyek?',
  ])('Percakapan umum tetap ke layanan percakapan: %s', (q) => {
    expect(knowledgeAnswer(q, state())).toBeUndefined()
  })
  it.each([
    ['Cek semua proyek', 'proyek yang dapat diakses'],
    ['Bagaimana kondisi proyek saya?', '3 dari 12'],
    ['Tolong cek beban tim', 'Budi'],
    ['Siapa yang kelebihan beban?', 'Budi'],
    ['Apa keunggulan proyek ini?', 'Kekuatan'],
    ['Apa yang harus saya kerjakan?', 'tugas menunggu tindakan Anda'],
    ['Cek portofolio', 'proyek yang dapat diakses'],
    ['Apa status tugas Backend API?', 'Terhambat'],
    ['Apa kelemahan proyek ini?', 'terhambat'],
    ['Periksa akurasi proyek', 'Kesesuaian bukti'],
    ['Tampilkan kelebihan proyek', 'Kekuatan'],
    ['Cek sistem', 'pemeriksaan'],
    ['Cek semua fitur TeamOur', 'pemeriksaan'],
    ['Cara mengubah foto profil', 'foto'],
    ['Bagaimana cara mengirim ulang bukti?', 'revisi'],
  ])('Menjawab tanpa jaringan: %s', (q, word) => {
    expect(knowledgeAnswer(q, state())?.text.toLowerCase()).toContain(word.toLowerCase())
  })
  it('Hanya membandingkan dua proyek yang disebut dan menjaga cakupan beban', () => {
    const s = state()
    const pair = s.projects.slice(0, 2)
    const r = knowledgeAnswer('Bandingkan ' + pair.map((p) => p.name).join(' dan '), s)!
    expect(r.sources).toEqual(pair.map((p) => p.id))
    expect(r.text).not.toContain(s.projects[2].name)
    expect(r.text).toContain('2 proyek yang dibandingkan')
    expect(knowledgeAnswer('Bandingkan ' + pair[0].name + ' dan ZZZ', s)?.text).toContain('satu nama')
  })
  it('Membandingkan semua proyek termasuk yang kosong dengan pembagi yang benar', () => {
    const s = state(),
      r = knowledgeAnswer('Bandingkan semua proyek', s)!
    expect(r.sources).toHaveLength(s.projects.length)
    expect(r.text).toContain('3 dari 12')
    expect(r.text).toContain('Belum ada tugas utama')
  })
  it('Tidak mengungkap proyek yang tidak dapat diakses meskipun ada di data lokal', () => {
    const s = state()
    const p = s.project!
    s.projects = s.projects.filter((x) => x.id !== p.id)
    s.project = s.projects[0]
    for (const input of [
      'Cek semua proyek',
      'Cek proyek Project Aurora',
      'Apa status tugas Backend API?',
    ]) {
      const r = knowledgeAnswer(input, s)
      expect(r?.text ?? '').not.toMatch(/Aurora|Backend API/)
      expect(r?.sources ?? []).not.toContain(p.id)
    }
  })
  it('Memberi langkah awal saat ruang kosong dan menjelaskan batas koneksi', () => {
    const s = state()
    s.projects = []
    s.project = undefined
    expect(knowledgeAnswer('Cek semua proyek', s)?.action).toBe('create-project')
    s.canManage = false
    expect(knowledgeAnswer('Cek semua proyek', s)?.action).toBe('projects')
    expect(checks(s, false, false).some((row) => row.attention && row.detail.includes('luring'))).toBe(
      true,
    )
  })
})

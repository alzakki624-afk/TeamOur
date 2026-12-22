import { describe, it, expect } from 'vitest'
import { taskMatch, projectMatch, matchesReviewDate, decisionDay } from './find'
import type { Task, Evidence, Project } from '../model'

describe('Pencarian tugas dan riwayat', () => {
  const task = {
    title: 'Pesanan baru',
    description: 'Bahan katun',
    milestone: 'Pengiriman',
    criteria: ['Label terang'],
    blocker: 'Harga',
    comments: [{ text: 'Kirim ke Jalan Baru' }],
    due: '2026-12-25',
    reviewDue: '2026-12-22',
  } as Task
  it('menampilkan potongan asal kata yang dicari', () => {
    expect(taskMatch(task, 'pesanan')).toBe('')
    expect(taskMatch(task, ' JaLaN ')).toBe('Komentar · Kirim ke Jalan Baru')
    expect(taskMatch(task, 'label')).toBe('Syarat · Label terang')
    expect(taskMatch(task, 'Andi', 'Andi')).toBe('Pelaksana · Andi')
    expect(taskMatch(task, 'kosong')).toBeUndefined()
  })
  it('menyertakan deskripsi proyek sebagai hasil', () => {
    const project = { name: 'April', description: 'Pesanan CV Laut' } as Project
    expect(projectMatch(project, 'april')).toBe('')
    expect(projectMatch(project, 'CV LAUT')).toBe('Pesanan CV Laut')
    expect(projectMatch(project, 'Mei')).toBeUndefined()
  })
  it('keputusan mengikuti waktu lokal meski tenggat berubah', () => {
    const item = {
      status: 'Perlu revisi',
      reviewedAt: new Date(2026, 11, 15, 0, 5).getTime(),
    } as Evidence
    expect(matchesReviewDate(item, task, '2026-12-15', '2026-12-22')).toBe(true)
    expect(matchesReviewDate(item, task, '2026-12-22', '2026-12-22')).toBe(false)
    expect(decisionDay({ ...item, correctedAt: new Date(2026, 11, 16, 0, 1).getTime() })).toBe(
      '2026-12-16',
    )
    expect(matchesReviewDate({ ...item, reviewedAt: undefined }, task, '2026-12-22', '2026-12-22')).toBe(
      false,
    )
  })
  it('tinjauan masih menunggu memakai tenggat tinjauan', () => {
    const item = { status: 'Menunggu' } as Evidence
    expect(matchesReviewDate(item, task, 'today', '2026-12-22')).toBe(true)
    expect(matchesReviewDate(item, task, 'late', '2026-12-23')).toBe(true)
    expect(matchesReviewDate(item, task, 'late', '2026-12-22')).toBe(false)
  })
})

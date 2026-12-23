import { describe, expect, it } from 'vitest'
import { seed } from '../testSupport/fixture'
import { today } from '../model'
import { sameBoardView } from './find'
import { personalGroup, personalHours } from './schedule'
import { evidenceQueue, latestSubmission } from './workflow'
import css from './work.css?raw'

describe('Papan, linimasa dan tugas pribadi', () => {
  it('lebar judul linimasa tidak mengubah ukuran font tombol', () => {
    expect(css).not.toMatch(/--(?:label|body|small|title)\s*:/)
  })

  it('penanda tampilan tersimpan mengikuti nilai, tanpa bergantung pada urutan kunci', () => {
    const current = { ready: true, query: 'pesanan', person: '', priority: 'Tinggi', list: true }
    const saved = { query: 'pesanan', ready: true, person: '', priority: 'Tinggi', list: true }
    expect(sameBoardView(current, saved)).toBe(true)
    expect(sameBoardView({ ...current, ready: false }, saved)).toBe(false)
    expect(sameBoardView({ ...current, query: '' }, saved)).toBe(false)
  })

  it('menampilkan bukti yang sama dengan antrean walaupun urutan salinan berubah', () => {
    const db = seed()
    const old = db.evidence[0]
    const latest = { ...old, id: 'baru', at: old.at + 1 }
    const other = { ...latest, id: 'lain', taskId: 'lain', at: latest.at + 1 }
    const items = [old, other, latest]
    expect(latestSubmission(items, old.taskId)).toBe(latest)
    expect(latestSubmission(items, old.taskId)).toBe(evidenceQueue(db.tasks, items, old.taskId).initial)
    expect(latestSubmission(items, 'kosong')).toBeUndefined()
  })

  it('tugas yang menunggu tinjauan atau selesai tidak menambah sisa kerja pribadi', () => {
    const task = seed().tasks[0]
    expect(personalHours({ ...task, status: 'Dikerjakan' }, 2)).toBe(2)
    expect(personalHours({ ...task, status: 'Ditinjau' }, 2)).toBe(0)
    expect(personalHours({ ...task, status: 'Terverifikasi' }, 2)).toBe(0)
  })

  it('membedakan tugas siap, terhambat, menunggu tinjauan, dan induk yang menunggu anak', () => {
    const task = { ...seed().tasks[0], start: today(), status: 'Belum mulai' as const, deps: [] }
    expect(personalGroup(task, [])).toBe('Siap dimulai')
    expect(personalGroup(task, [{ ...task, id: 'anak', parentId: task.id }])).toBe('Menunggu tugas lain')
    expect(personalGroup({ ...task, status: 'Ditinjau' }, [])).toBe('Menunggu tinjauan')
    expect(personalGroup({ ...task, status: 'Terhambat' }, [])).toBe('Terhambat')
  })
})

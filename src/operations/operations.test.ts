import { describe, it, expect } from 'vitest'
import { business } from './business'
import { organization, affordable, agenda } from './organization'
import { education } from './education'
import { quality, sample } from './quality'
import { services } from './services'
import { general, itinerary } from './general'
import {
  apply,
  run,
  defaults,
  type Case,
  type Context,
  type Data,
  type Field,
  type Tool,
  type Outcome,
  canStartFollowUp,
  validAnswer,
  validCase,
} from './engine'
const tools = [...business, ...organization, ...education, ...quality, ...services, ...general]
function context(tool: Tool, input: Data): Context {
  const item: Case = { title: 'Rapat', kind: tool.id, input, log: [] }
  return {
    id: 'r',
    input,
    item,
    log: item.log,
    actor: 'a',
    manager: true,
    tasks: [],
    other: [],
    replies: [],
  }
}
function action(outcome: Outcome, key: string) {
  const a = outcome.actions.find((x) => x.key === key)
  if (!a) throw Error('Tindakan tidak tersedia ' + key)
  return a
}
function populated(fields: Field[], index = 0): Data {
  return Object.fromEntries(
    fields.map((f) => {
      if (f.type === 'rows')
        return [
          f.key,
          Array.from({ length: f.min }, (_, i) => populated(f.fields, i) as Record<string, string>),
        ]
      if (f.type === 'date') return [f.key, '2035-10-15']
      if (f.type === 'time') return [f.key, f.key === 'end' ? '17:30' : '08:30']
      if (f.type === 'number' || f.type === 'amount')
        return [f.key, String(['reducible', 'late'].includes(f.key) ? 0 : f.key === 'minutes' ? 15 : 1)]
      if (f.type === 'select') return [f.key, f.options![0]]
      return [f.key, f.key + ' ' + index]
    }),
  )
}
describe('Alat per proyek', () => {
  it('menolak struktur jawaban dan catatan rusak sebelum dirender', () => {
    expect(validCase({ kind: 'route', title: 'A', input: { list: [null] }, log: [] })).toBe(false)
    expect(validAnswer({ key: 'quota', caseId: 'u', data: { name: {} } })).toBe(false)
  })
  it('menunggu persetujuan pelanggan sebelum tugas tambahan bisa dibuat', () => {
    const tool = business.find((t) => t.id === 'change')!
    const c = context(tool, populated(tool.fields))
    expect(canStartFollowUp(c.item)).toBe(false)
    const approval = action(run(tool, c), 'approval')
    c.log.push({
      at: 1,
      title: 'Keputusan',
      key: 'approval',
      data: apply(approval, { decision: 'Tambahan disetujui', ref: 'P-1' }),
    })
    expect(canStartFollowUp(c.item)).toBe(true)
    expect(run(tool, c).actions.length).toBe(0)
  })
  it('mencegah pemesanan ganda untuk ruang dengan rentang waktu beririsan', () => {
    const tool = services.find((t) => t.id === 'room')!
    const c = context(tool, {
      date: '2030-01-01',
      start: '09:00',
      end: '10:00',
      list: [{ name: 'A', capacity: '5', access: 'Ya', screen: 'Ya' }],
    })
    c.other = [
      {
        ...c.item,
        input: { ...c.input, start: '08:00', end: '09:30' },
        log: [{ at: 3, key: 'reserve', title: 'Disetujui', data: { room: 'A' } }],
      },
    ]
    expect(run(tool, c).actions.length).toBe(0)
    c.other[0].input.end = '09:00'
    expect(action(run(tool, c), 'booking').private).toBe(true)
  })
  it('menjaga pilihan suara di bawah pagu hingga pengumuman', () => {
    const tool = organization.find((t) => t.id === 'budget')!
    const c = context(tool, {
      cap: '10',
      list: [
        { name: 'A', cost: '6' },
        { name: 'B', cost: '5' },
      ],
    })
    const ballot = action(run(tool, c), 'ballot')
    expect(() => apply(ballot, { list: [{ name: 'A' }, { name: 'B' }] })).toThrow('melebihi pagu')
    expect(() => apply(ballot, { list: [{ name: 'A' }, { name: 'A' }] })).toThrow('berbeda')
    expect(canStartFollowUp(c.item)).toBe(false)
  })
  it('memakai tiga puluh pengenal terpisah', () => {
    expect(tools.length).toBe(30)
    expect(new Set(tools.map((t) => t.id)).size).toBe(30)
  })
  it.each(tools)('$name menolak isian kosong dan menghitung masukan nyata', (tool) => {
    expect(() => run(tool, context(tool, defaults(tool.fields)))).toThrow()
    const c = context(tool, populated(tool.fields))
    const result = run(tool, c)
    expect(result.headline).toBeTruthy()
    expect(JSON.stringify(result)).not.toMatch(/NaN|undefined|Infinity/)
  })
  it('mengikat alokasi bahan lintas catatan dan melepas cadangan', () => {
    const tool = business.find((t) => t.id === 'stock')!
    const c = context(tool, {
      material: 'Beras',
      unit: 'kg',
      stock: '9',
      list: [{ name: 'A', count: '10', portion: '0.5' }],
    })
    c.other = [{ ...c.item, log: [{ key: 'hold', data: {}, at: 6, title: 'Simpan' }] }]
    expect(run(tool, c).headline).toBe('Perlu tambahan 1 kg')
    expect(run(tool, c).actions).toHaveLength(0)
    c.other[0].log.push({ key: 'release', data: {}, at: 8, title: 'Lepas' })
    expect(run(tool, c).headline).toBe('Sisa setelah alokasi 4 kg')
  })
  it('mencegah pembukuan kuitansi ganda dan pemakaian melebihi pagu', () => {
    const tool = organization.find((t) => t.id === 'funding')!
    const c = context(tool, {
      receipt: 'A',
      total: '1000',
      list: [{ name: 'A', available: '1100', use: 'Buku', share: '800' }],
    })
    c.other = [{ ...c.item, log: [{ key: 'post', data: {}, at: 6, title: 'Simpan' }] }]
    expect(() => run(tool, c)).toThrow('sudah dibukukan')
    c.other[0].input = { ...c.input, receipt: 'B' }
    expect(() => run(tool, c)).toThrow('melebihi pagu')
  })
  it('memilih paket dukungan tinggi di bawah pagu dan menghindari biaya tambahan untuk hasil setara', () => {
    const items = [
      { name: 'A', cost: '6' },
      { name: 'B', cost: '4' },
      { name: 'C', cost: '5' },
    ]
    expect(affordable(items, 10, [['A', 'B'], ['B', 'C'], ['C']])).toEqual({
      cost: 9,
      selected: ['B', 'C'],
      score: 4,
    })
  })
  it('mempertahankan durasi wajib meski jadwal sudah terlalu penuh', () => {
    const r = agenda(
      [
        { name: 'Pembukaan', minutes: '45', reducible: '0' },
        { name: 'Jeda', minutes: '30', reducible: '10' },
      ],
      480,
      540,
      5,
    )
    expect(r.remaining).toBe(10)
    expect(r.lines[0]).toContain('08.05 - 08.50')
  })
  it('mengunci jawaban dan membandingkan penilaian setelah suara independen', () => {
    const tool = quality.find((t) => t.id === 'calibration')!
    const c = context(tool, { ref: 'Bukti', list: [{ name: 'Bahan' }, { name: 'Ukuran' }] })
    c.replies = ['a', 'b'].map((id, index) => ({
      id,
      by: id,
      updatedAt: index,
      value: { caseId: 'r', key: 'rating', data: { k0: 'Lolos', k1: index ? 'Revisi' : 'Lolos' } },
    }))
    const outcome = run(tool, c)
    expect(outcome.headline).toContain('50%')
    expect(outcome.actions.some((a) => a.key === 'rating')).toBe(false)
    expect(apply(action(outcome, 'align'), { guide: 'Syarat ukuran' })).toEqual({
      guide: 'Syarat ukuran',
      rate: '50%',
    })
  })
  it('mengambil sampel acak tanpa duplikasi', () => {
    expect(sample(['a', 'b', 'c'], 4, () => 0)).toEqual(['a', 'b', 'c'])
  })
  it('menolak kelebihan pembelian dan menghitung alokasi ulang tiap sesi', () => {
    const tool = general.find((t) => t.id === 'shopping')!
    const c = context(tool, {
      item: 'Kertas',
      unit: 'rim',
      list: [
        { name: 'A', qty: '2' },
        { name: 'B', qty: '3' },
      ],
    })
    const buy = action(run(tool, c), 'buy')
    expect(() => apply(buy, { count: '6', buyer: 'U' })).toThrow()
    c.log.push({ title: 'Pembelian', key: 'buy', data: apply(buy, { count: '3', buyer: 'U' }), at: 1 })
    expect(run(tool, c).notes).toEqual(['A · 2 dari 2 rim', 'B · 1 dari 3 rim'])
  })
  it('mencari urutan yang tidak membiarkan tujuan tutup', () => {
    const places = [
      { name: 'B', open: '10:00', end: '12:00', travel: '15', stay: '30' },
      { name: 'A', open: '08:00', end: '09:00', travel: '15', stay: '30' },
    ]
    expect(itinerary(places, 480, true).plan).toEqual([])
    expect(itinerary(places, 480).plan[0]).toContain('08.15 - 08.45 · A')
  })
})

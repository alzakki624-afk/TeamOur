import { describe, it, expect } from 'vitest'
import { workspaceSize, taskDifferences, prepareTaskMerge, type TaskSelection } from './syncPreview'
import { seed } from '../testSupport/fixture'
import { openUnsent, rememberChange, saveUnsent } from '../community/pending'
import { dailyActivity } from '../home/ActivityGraph'
import { type Snapshot } from '../shared'
import { today, type EventLog } from '../model'
const data = () => ({ revision: 'v1', spaces: [seed()] })
const session = (): Snapshot => ({ data: data(), userId: 'andi', pending: [] })
function conflict(progress?: number) {
  const base = session()
  const local = structuredClone(base.data)
  const server = structuredClone(base)
  local.revision = 'local'
  server.data.revision = 'remote'
  const draft = local.spaces[0].tasks.find((t) => t.id === 'shell')!
  draft.due = today(6)
  draft.assignee = 'deni'
  if (progress !== undefined) draft.progress = progress
  const remote = server.data.spaces[0].tasks.find((t) => t.id === draft.id)!
  remote.assignee = 'budi'
  remote.due = today(4)
  remote.comments.push({ userId: 'budi', at: Date.now(), text: 'Catatan baru' })
  const item = rememberChange(base, local, 'Konflik')
  const selection: TaskSelection = { revision: 'remote', taskId: draft.id, keys: ['due'] }
  return { server, draft, remote, item, selection }
}

describe('Pemulihan tugas privat per bidang', () => {
  it('mempertahankan pelaksana dan diskusi server saat hanya tenggat yang dipilih', () => {
    const { server, draft, remote, item, selection } = conflict()
    const before = structuredClone({ server, item })
    const { data } = prepareTaskMerge(item, server, selection)
    const space = data.spaces[0]
    expect(space.tasks.find((t) => t.id === draft.id)).toEqual({
      ...remote,
      due: draft.due,
      updated: expect.any(Number),
    })
    expect(space.events[0]).toMatchObject({ userId: 'andi', taskId: draft.id, kind: 'Tugas' })
    expect({ server, item }).toEqual(before)
    const both = prepareTaskMerge(item, server, { ...selection, keys: ['due', 'assignee'] })
    expect(both.data.spaces[0].tasks.find((t) => t.id === draft.id)).toMatchObject({
      assignee: draft.assignee,
      due: draft.due,
      comments: remote.comments,
    })
  })
  it('menolak progres di luar rentang sebelum menampilkan pratinjau penggabungan', () => {
    const { server, item, selection } = conflict(150)
    expect(() => prepareTaskMerge(item, server, { ...selection, keys: ['progress'] })).toThrow(
      /0 dan 100%/,
    )
  })
  it('memeriksa prioritas dan sisa revisi dari salinan lama meski tidak ada nilai awal', () => {
    const { server, draft, remote, item, selection } = conflict()
    delete item.taskBases
    Object.assign(draft, { priority: 'Luar biasa', revisionHours: -1 })
    remote.status = 'Perlu revisi'
    expect(() => prepareTaskMerge(item, server, { ...selection, keys: ['priority'] })).toThrow(
      /Prioritas/,
    )
    expect(() => prepareTaskMerge(item, server, { ...selection, keys: ['revisionHours'] })).toThrow(
      /Sisa revisi/,
    )
  })
  it('menolak pratinjau kedaluwarsa, akun atau ruang berbeda, dan tugas pindah proyek', () => {
    const { server, draft, item, selection } = conflict()
    const merge = () => prepareTaskMerge(item, server, selection)
    expect(() => prepareTaskMerge(item, { ...server, userId: 'eka' }, selection)).toThrow()
    expect(() => prepareTaskMerge(item, server, { ...selection, revision: 'lama' })).toThrow()
    draft.projectId = 'komunitas'
    expect(merge).toThrow()
    draft.projectId = 'aurora'
    item.data.spaces[0].id = 'lain'
    expect(merge).toThrow()
  })
  it('memvalidasi terhadap jadwal, akses dan status terbaru tanpa menulis data', () => {
    const { server, remote, item, selection } = conflict(75)
    const merge = () => prepareTaskMerge(item, server, selection)
    remote.reviewDue = today(5)
    expect(merge).toThrow(/tenggat tinjauan/)
    remote.reviewDue = today(7)
    server.userId = item.userId = remote.assignee
    expect(merge).toThrow()
    const result = prepareTaskMerge(item, server, { ...selection, keys: ['progress'] })
    expect(result.data.spaces[0].tasks.find((t) => t.id === remote.id)?.progress).toBe(75)
    server.userId = item.userId = 'andi'
    remote.status = 'Ditinjau'
    expect(merge).toThrow()
    expect(remote.due).toBe(today(4))
  })
  it('menolak bidang di luar daftar dan salinan dengan tugas ganda', () => {
    const { server, item, draft, selection } = conflict()
    expect(() => prepareTaskMerge(item, server, { ...selection, keys: [] })).toThrow()
    expect(() =>
      prepareTaskMerge(item, server, {
        ...selection,
        keys: ['comments' as never],
      }),
    ).toThrow()
    item.data.spaces[0].tasks.push(draft)
    expect(() => prepareTaskMerge(item, server, selection)).toThrow()
  })
})
describe('Tinjauan perubahan ruang', () => {
  it('mengabaikan suntingan rekan dan melindungi nilai di bidang yang tidak pernah diubah', () => {
    const { server, remote, item, selection } = conflict()
    remote.description = 'Arahan baru dari rekan'
    server.data.spaces[0].tasks[0].title = 'Nama baru di server'
    const restored = openUnsent(saveUnsent(item), server)
    const rows = taskDifferences(restored, server)
    expect(rows.map((r) => r.key)).toEqual(['due', 'assignee'])
    expect(rows[0]).toMatchObject({
      conflict: true,
      original: today(3),
      current: today(4),
      local: today(6),
    })
    expect(() => prepareTaskMerge(restored, server, { ...selection, keys: ['description'] })).toThrow(
      /bidang/,
    )
    const result = prepareTaskMerge(restored, server, selection)
    const latest = { ...server, data: result.data }
    expect(taskDifferences(item, latest).map((r) => r.key)).toEqual(['assignee'])
    expect(result.data.spaces[0].tasks.find((t) => t.id === remote.id)?.description).toBe(
      remote.description,
    )
  })
  it('menyimpan asal bidang kosong, membedakan edit satu sisi dan hasil yang sudah sama', () => {
    const base = session()
    const local = structuredClone(base.data)
    const remote = structuredClone(base)
    const draft = local.spaces[0].tasks.find((t) => t.id === 'shell')!
    const live = remote.data.spaces[0].tasks.find((t) => t.id === draft.id)!
    draft.reviewDue = today(6)
    draft.title = live.title = 'Perubahan serupa'
    const saved = openUnsent(saveUnsent(rememberChange(base, local, 'Koneksi gagal')), remote)
    expect(taskDifferences(saved, remote)).toEqual([
      expect.objectContaining({ key: 'reviewDue', original: 'Kosong', conflict: false }),
    ])
    live.reviewDue = today(7)
    expect(taskDifferences(saved, remote)[0].conflict).toBe(true)
    live.reviewDue = draft.reviewDue
    expect(taskDifferences(saved, remote)).toEqual([])
  })
  it('membuka berkas lama tanpa menganggap nilai asal diketahui dan menolak metadata rusak', () => {
    const { server, item } = conflict()
    const rows = item.taskBases!
    const malformed = (taskBases: unknown) =>
      openUnsent(
        JSON.stringify({ ...JSON.parse(saveUnsent(item)), item: { ...item, taskBases } }),
        server,
      )
    for (const bad of [
      null,
      {},
      [null],
      [...rows, ...rows],
      [{ ...rows[0], values: { due: {} } }],
      [{ ...rows[0], values: { comments: 'x' } }],
    ])
      expect(() => malformed(bad)).toThrow(/Unduh/)
    const legacy = openUnsent(saveUnsent({ ...item, taskBases: undefined }), server)
    expect(taskDifferences(legacy, server)[0]).toMatchObject({ original: undefined, conflict: false })
  })
  it('membedakan kolom kerja tanpa mencampurkan proyek atau akun lain', () => {
    const base = session(),
      next = structuredClone(base.data)
    next.revision = 'v2'
    const t = next.spaces[0].tasks[0]
    t.title = 'Perbarui identitas merek'
    const item = rememberChange(base, next, 'Versi berubah')
    expect(taskDifferences(item, base)).toEqual([
      expect.objectContaining({ field: 'Judul', local: t.title }),
    ])
    expect(taskDifferences(item, { ...base, userId: 'eka' })).toEqual([])
    base.data.spaces[0].tasks = []
    expect(taskDifferences(item, base)).toEqual([])
  })
  it('menghitung ukuran JSON yang disimpan tanpa beban tersembunyi', () => {
    const a = seed()
    const size = workspaceSize(a)
    expect(size).toBe(new TextEncoder().encode(JSON.stringify(a)).length)
    expect(workspaceSize({ ...a, hiddenLoad: { other: { day: 5 } } })).toBe(size)
  })
})
describe('Aktivitas harian', () => {
  it('memisahkan tengah malam dan mengisi hari kosong dengan nol', () => {
    const rows = [
      '2026-11-29T13:10',
      '2026-11-30T23:59',
      '2026-12-01T00:00',
      '2026-12-01T01:00',
      '2026-12-03T00:00',
    ].map((d) => ({ at: new Date(d).valueOf() }) as EventLog)
    expect(dailyActivity(rows, 3, '2026-12-02').map((row) => row.count)).toEqual([1, 2, 0])
  })
})

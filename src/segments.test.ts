import { describe, expect, it } from 'vitest'
import { seed } from './testSupport/fixture'
import { initialData, dataKey } from './store'
import { unpack, writeSnapshot, recoveryFile } from './segments'
import { copyWorkspace, parseBackup, readArchive } from './validation'

function setup() {
  const files = new Map<string, string>()
  const store = {
    getItem: (id: string) => files.get(id) ?? null,
    setItem: (id: string, value: string) => files.set(id, value),
    removeItem: (id: string) => files.delete(id),
  } as unknown as Storage
  const data = initialData(seed())
  const other = copyWorkspace(data.spaces[0], 'Salinan', 'aurora')
  other.id = 'extra'
  data.spaces.push(other)
  writeSnapshot(store, dataKey, '', data)
  const raw = store.getItem(dataKey)!
  return { data, files, store, raw }
}

describe('Penyimpanan bertahap dan cadangan', () => {
  it('membaca data lama serta salinan satu proyek', () => {
    const { data, store } = setup()
    expect(unpack(JSON.stringify(data), store)).toEqual(data)
    const backup = parseBackup(JSON.stringify({ format: 'TeamOur/1', space: data.spaces[1] }))
    expect(backup.projects.map((p) => p.id)).toEqual(['aurora'])
    expect(backup.tasks.every((t) => t.projectId === 'aurora')).toBe(true)
  })
  it('menulis ulang satu bagian saja saat memperbarui tugas', () => {
    const { data, files, store, raw } = setup()
    const original = new Set(files.keys())
    data.revision = crypto.randomUUID()
    data.spaces[0].tasks[0].title = 'Deskripsi produk'
    writeSnapshot(store, dataKey, raw, data)
    expect([...files.keys()].filter((k) => !original.has(k))).toHaveLength(1)
    expect(files.size).toBe(original.size)
    expect(unpack(store.getItem(dataKey)!, store)).toEqual(data)
  })
  it('membatalkan perubahan jika indeks gagal disimpan', () => {
    const { data, files, store, raw } = setup()
    const original = new Map(files)
    store.setItem = (key, value) => {
      if (key === dataKey) throw Error('penuh')
      files.set(key, value)
    }
    data.spaces[0].name = 'Baru'
    expect(() => writeSnapshot(store, dataKey, raw, data)).toThrow('penuh')
    expect(files).toEqual(original)
    expect(unpack(raw, store).spaces[0].name).toBe('Aurora Digital Lab')
  })
  it('mempertahankan bagian bukti lama ketika kiriman baru ditambahkan di awal', () => {
    const { data, files, store, raw } = setup()
    const evidence = data.spaces[0].evidence
    const previous = JSON.parse(raw).segments[0].filter((p: { proof?: string }) => p.proof)
    expect(previous.length).toBe(evidence.length)
    evidence.unshift({ ...evidence[0], id: 'new', url: 'https://example.org/hasil' })
    writeSnapshot(store, dataKey, raw, data)
    for (const part of previous) expect(files.has(part.key)).toBe(true)
    expect(unpack(store.getItem(dataKey)!, store)).toEqual(data)
  })
  it('menolak data lama dan tetap dapat mengunduh bagian yang terbaca', () => {
    const { data, files, store, raw } = setup()
    store.setItem(dataKey, 'lain')
    expect(() => writeSnapshot(store, dataKey, raw, data)).toThrow('Tab lain')
    expect(store.getItem(dataKey)).toBe('lain')
    files.delete(JSON.parse(raw).segments[0][1].key)
    expect(() => unpack(raw, store)).toThrow('tidak lengkap')
    expect(JSON.parse(recoveryFile(raw, store)).index.revision).toBe(data.revision)
  })
  it('memulihkan ruang sehat secara terpisah dari indeks unduhan darurat', () => {
    const { data, store, files, raw } = setup()
    expect(readArchive(recoveryFile(raw, store)).spaces).toEqual(data.spaces)
    files.delete(JSON.parse(raw).segments[0][1].key)
    const recovered = readArchive(recoveryFile(raw, store))
    expect(recovered.spaces.map((s) => s.id)).toEqual(['extra'])
    expect(recovered.errors[0]).toMatch(/Ruang 1.*tidak lengkap/)
    expect(readArchive(raw, store)).toEqual(recovered)
    expect(readArchive(JSON.stringify(data)).spaces).toHaveLength(2)
  })
  it('menyalin riwayat pelaku terkait tanpa memulihkan akses', () => {
    const space = setup().data.spaces[0]
    const person = { ...space.users[0], id: 'former', name: 'Lama' }
    space.formerUsers = [person, { ...person, id: 'stranger' }]
    space.events[0].projectId = 'aurora'
    space.events[0].userId = person.id
    const copy = copyWorkspace(space, 'Pilih proyek', 'aurora')
    expect(copy.formerUsers).toEqual([person])
    expect(copy.users.some((u) => u.id === person.id)).toBe(false)
  })
  it('menolak cadangan dengan siklus tugas dan tautan yang tidak didukung', () => {
    const { data } = setup()
    const space = data.spaces[0]
    const validate = () => parseBackup(JSON.stringify({ format: 'TeamOur/1', space }))
    space.evidence[0].id = 'proof-new'
    space.evidence[0].url = 'file:///missing'
    expect(validate).toThrow('bukti')
    space.tasks[0].deps = [space.tasks[0].id]
    expect(validate).toThrow('melingkar')
  })
})

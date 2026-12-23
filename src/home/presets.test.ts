import { expect, test } from 'vitest'
import { applyPreset } from './presets'
const a = { label: 'A', q: '', member: '', project: '', state: '', archives: false }
const b = { ...a, label: 'B' }
test('Urungkan B tidak mengembalikan A yang telah dihapus', () => {
  const saved = applyPreset([a], { after: b, position: 1 })!
  const without = applyPreset(saved, { before: a, position: 0 })!
  expect(applyPreset(without, { before: b, position: 1 })).toEqual([])
  expect(applyPreset(without, { after: a, position: 0 })).toEqual([a, b])
})
test('Menyimpan ulang menjaga perubahan tab lain dan mencegah tabrakan nama', () => {
  expect(applyPreset([b], { after: a, position: 0 })).toEqual([a, b])
  expect(applyPreset([{ ...a, label: 'a   ' }], { after: a, position: 0 })).toBeNull()
  expect(
    applyPreset([{ ...a, q: 'berubah' }], { before: a, after: { ...a, q: 'baru' }, position: 0 }),
  ).toBeNull()
})

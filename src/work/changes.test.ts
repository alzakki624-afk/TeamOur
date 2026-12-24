import { it, expect } from 'vitest'
import { seed } from '../testSupport/fixture'
import { submissionChanges } from './changes'
import type { Evidence } from '../model'

const base: Evidence = {
  ...seed().evidence[0],
  status: 'Perlu revisi',
  url: 'https://example.org/hasil',
  criteria: ['Lokasi', 'Dana'],
  acceptedCriteria: ['Dana'],
}
const first = { name: 'denah.pdf', size: 3, data: 'data:application/pdf;base64,QUJD' }
const second = { ...first, data: 'data:application/pdf;base64,REVG' }

it('tautan sama tidak dianggap sebagai jaminan isi sama dan kriteria lama tidak otomatis diterima', () => {
  const result = submissionChanges(base, {
    ...base,
    status: 'Menunggu',
    description: base.description + ' ',
  })
  expect(result).toEqual({ changes: [], sameFiles: false, sameLink: true, repeat: ['Lokasi'] })
})
it('membedakan nama baru dari isi baru meskipun ukuran sama', () => {
  const one = { ...base, attachment: first }
  expect(submissionChanges(one, { ...one, attachment: second }).changes).toEqual([
    'Isi berkas berubah · denah.pdf',
  ])
  expect(submissionChanges(one, { ...one, attachment: { ...first, name: 'versi2.pdf' } })).toMatchObject(
    {
      changes: ['Nama baru, isi sama · denah.pdf → versi2.pdf'],
      sameFiles: true,
    },
  )
})
it('mempertahankan berkas identik sebelum mencocokkan salinan yang berganti nama', () => {
  const old = { ...base, attachment: first, attachments: [{ ...first, name: 'lama.pdf' }] }
  const next = { ...base, attachment: { ...first, name: 'baru.pdf' }, attachments: [first] }
  expect(submissionChanges(old, next).changes).toEqual(['Nama baru, isi sama · lama.pdf → baru.pdf'])
  expect(submissionChanges({ ...base, attachment: first }, next).sameFiles).toBe(false)
})
it('mendeteksi berkas ganda dan syarat yang diganti tanpa perubahan palsu saat urutan berkas berubah', () => {
  const two = { ...base, attachment: first, attachments: [second] }
  expect(submissionChanges(two, { ...two, attachment: second, attachments: [first] }).changes).toEqual(
    [],
  )
  const diff = submissionChanges(two, {
    ...two,
    attachments: [],
    criteria: ['Dana', 'Pintu'],
    url: '',
    description: 'Revisi',
  })
  expect(diff.repeat).toEqual([])
  expect(diff.changes).toEqual([
    'Tidak dilampirkan lagi · denah.pdf',
    'Tautan dihapus',
    'Deskripsi diperbarui',
    'Syarat baru · Pintu',
    'Syarat dilepas · Lokasi',
  ])
})

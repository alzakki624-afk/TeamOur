import { describe, it, expect } from 'vitest'
import { readChatFile } from './chatFiles'

describe('Lampiran percakapan', () => {
  it('membaca dokumen UTF-8 dengan akhir baris Windows', async () => {
    expect(await readChatFile(new File(['Rapat\r\nTinjau draf'], 'catatan.txt'))).toMatchObject({
      kind: 'text',
      name: 'catatan.txt',
      text: 'Rapat\nTinjau draf',
    })
  })
  for (const [name, value, error] of [
    ['kode.txt', 'sk-' + 'a'.repeat(30), /kunci akses/],
    ['data.csv', 'abc\u0000', /teks biasa/],
    ['kosong.md', ' ', /Teks tidak ditemukan/],
    ['catatan.txt', 'x'.repeat(12001), /12.000/],
    ['proyek.docx', 'arsip rusak', /Word/],
    ['foto.jpg', 'isi teks', /Gambar/],
    ['bukti.pdf', 'teks biasa', /PDF/],
    ['video.mp4', 'abc', /Pilih gambar/],
  ] as const)
    it('menolak lampiran bermasalah ' + name, async () => {
      await expect(readChatFile(new File([value], name))).rejects.toThrow(error)
    })
})

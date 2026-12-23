import { describe, expect, it, vi } from 'vitest'
import {
  chatScope,
  clearChats,
  deleteChat,
  listChats,
  saveChat,
  upsertChat,
  type ChatThread,
} from './chatHistory'

const thread = (n: number): ChatThread => ({
  id: String(n),
  title: 'Agenda ' + n,
  updatedAt: n,
  turns: [{ question: 'Apa jadwalnya?', answer: 'Pukul 8 WIB.', withCounts: false }],
})

describe('Riwayat percakapan', () => {
  it('memisahkan akun, ruang, profil lokal dan server meski ada pemisah dalam ID', () => {
    const keys = [
      chatScope('a/b', 'c', false),
      chatScope('b', 'c/a', false),
      chatScope('b', 'c', false),
      chatScope('b', 'ruang', false),
      chatScope('b', 'ruang', true),
    ]
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys.at(-2)).toBe('local/ruang/b')
    expect(keys.at(-1)).toBe('shared/ruang/b')
    expect(() => chatScope('', 'ruang', false)).toThrow()
    expect(() => chatScope('a', '', true)).toThrow()
  })

  it('menyimpan 30 obrolan terbaru terlepas dari urutan jawaban tiba', () => {
    const list = Array.from({ length: 35 }, (_, i) => thread(35 - i)).reduce<ChatThread[]>(
      upsertChat,
      [],
    )
    expect(list).toHaveLength(30)
    expect(list[0]).toEqual(thread(35))
    expect(list.at(-1)).toEqual(thread(6))
  })

  it('memperbarui judul tanpa menggandakan atau mengubah riwayat lama', () => {
    const list = [thread(2), thread(1)]
    const next = upsertChat(list, { ...thread(1), title: '  Agenda rapat  ', updatedAt: 3 })
    expect(next.map((chat) => chat.title)).toEqual(['Agenda rapat', 'Agenda 2'])
    expect(list).toEqual([thread(2), thread(1)])
  })

  it('membatasi judul dan menahan 100 giliran paling baru', () => {
    const base = thread(7)
    const turns = Array.from({ length: 120 }, (_, i) => ({ ...base.turns[0], question: String(i) }))
    const [item] = upsertChat([], { ...base, title: 'a'.repeat(120), turns })
    expect(item.title).toHaveLength(80)
    expect(item.turns).toHaveLength(100)
    expect(item.turns[0].question).toBe('20')
    expect(item.turns.at(-1)?.question).toBe('119')
  })

  it('membuang data lampiran, izin dan metadata di luar teks tampilan', () => {
    const base = thread(2)
    const turn = {
      ...base.turns[0],
      projectId: 'ruang',
      grants: ['save'],
      uploads: [{ body: 'isi data pribadi' }],
      attachments: ['gambar.png', 'data:image/png;base64,bytes', 'blob:mock'],
    }
    const payload = { ...base, turns: [turn], token: 'private' }
    const [item] = upsertChat([], payload)
    expect(item).toEqual({ ...base, turns: [{ ...base.turns[0], attachments: ['gambar.png'] }] })
  })

  it('mempertahankan konteks yang telah diizinkan dan menyamarkan kunci', () => {
    const secret = 'sk-' + 'a'.repeat(26)
    const turn = { question: secret, answer: secret, withCounts: true, projectId: 'p', model: 'model' }
    const [item] = upsertChat([], { ...thread(1), turns: [turn], title: secret })
    expect(JSON.stringify(item)).not.toContain(secret)
    expect(item.turns[0]).toMatchObject({ withCounts: true, projectId: 'p', model: 'model' })
  })

  it('memberi tahu pemanggil bila penyimpanan tidak tersedia', async () => {
    vi.stubGlobal('indexedDB', undefined)
    const scope = chatScope('user', 'space', false)
    try {
      await expect(listChats(scope)).rejects.toThrow()
      await expect(saveChat(scope, thread(1))).rejects.toThrow()
      await expect(deleteChat(scope, '1')).rejects.toThrow()
      await expect(clearChats(scope)).rejects.toThrow()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

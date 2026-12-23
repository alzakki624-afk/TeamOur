import { describe, expect, it } from 'vitest'
import { seed } from '../testSupport/fixture'
import { readArchive, copyWorkspace } from '../validation'
import { teamAddress } from './teamAddress'

describe('Pemulihan terpisah dan perpindahan ke server tim', () => {
  const current = 'https://asal.example.org'
  it('menerima hanya alamat server HTTPS tanpa kode akun atau rute', () => {
    expect(teamAddress(' https://Tim.example.org:443/ ', current)).toBe('https://tim.example.org')
    expect(teamAddress('https://tim.example.org:8443', current)).toBe('https://tim.example.org:8443')
    for (const url of [
      current + '/',
      'http://tim.example.org',
      '//tim.example.org',
      'https://tim.example.org/#/undangan',
      'https://tim.example.org/?kode=1',
      'https://a:b@tim.example.org',
      'https://tim.example.org/abc/..',
      'https://tim.example.org\\kunci',
      'https://tim.example.org%2e',
    ])
      expect(teamAddress(url, current)).toBe('')
  })
  it('memulihkan format lama dan memilih catatan proyek tanpa mengubah arsip awal', () => {
    const space = seed()
    delete space.records
    const legacy = JSON.stringify({ format: 'TeamOur/1', space })
    const original = readArchive(legacy).spaces[0]
    expect(copyWorkspace(original, 'Ruang awal', '').tasks).toEqual(space.tasks)
    original.records = original.projects.slice(0, 2).map((p, i) => ({
      id: 'biaya-' + i,
      namespace: 'operations',
      by: original.users[0].id,
      projectId: p.id,
      updatedAt: Date.now(),
      value: { audience: 'managers', price: 1000 + i },
    }))
    const raw = JSON.stringify({ format: 'TeamOur/1', space: original })
    const source = readArchive(raw).spaces[0]
    const before = structuredClone(source)
    expect(() => copyWorkspace(source, 'Salinan', 'tidak-ada')).toThrow()
    const copy = copyWorkspace(source, 'Salinan', source.projects[0].id)
    expect(copy.records).toEqual([before.records![0]])
    copy.records![0].value = { price: 50 }
    expect(source).toEqual(before)
    expect(readArchive(raw).spaces[0]).toEqual(before)
  })
})

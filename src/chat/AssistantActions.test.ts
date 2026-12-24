import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { AssistantActions, localAction } from './AssistantActions'
import { AppContext } from '../app'
import type { Session } from '../model'
import { seed } from '../testSupport/fixture'

describe('Perintah lokal asisten', () => {
  it.each([
    ['Buka beranda', 'dashboard'],
    ['Buka daftar proyek', 'projects'],
    ['Lihat tugas saya', 'my-tasks'],
    ['Tampilkan beban tim', 'team'],
    ['Buka laporan', 'reports'],
    ['Buka risiko proyek', 'risks'],
    ['Buka bukti', 'evidence'],
    ['Lihat aktivitas tim', 'activity'],
    ['Buka ruang kerja', 'workspace'],
    ['  TOLONG, buka   pengaturan. ', 'settings'],
    ['Buka profil saya', 'profile'],
    ['Buka notifikasi', 'notifications'],
    ['Buka pencarian', 'search'],
    ['Buat tugas', 'create-task'],
    ['Tolong buatkan proyek baru!', 'create-project'],
  ])('%s', (text, action) => expect(localAction(text)).toBe(action))

  it.each([
    'Jangan buka laporan',
    'Tidak perlu buat tugas',
    'Bagaimana cara buka laporan?',
    'Dia bilang buka beranda.',
    'Buka laporan dan buat proyek',
    'Buka laporan\nbuat tugas',
    'Buat tugas untuk anggota',
    'Buka https://example.org',
    'Buka __proto__',
    'Hapus proyek',
    'Buka pengaturan?',
  ])('Mengabaikan %s', (text) => expect(localAction(text)).toBeUndefined())
})

function preview(action: string, update: (session: Session) => void = () => {}) {
  const db = seed()
  const session: Partial<Session> = {
    db,
    me: db.users[0],
    canManage: true,
    project: db.projects[0],
    projects: db.projects,
    sheet: { type: 'advice' },
    go: vi.fn(),
    open: vi.fn(),
    save: vi.fn(),
  }
  update(session as Session)
  const clear = vi.fn()
  const html = renderToStaticMarkup(
    createElement(
      AppContext.Provider,
      { value: session as Session },
      createElement(AssistantActions, { action, clear }),
    ),
  )
  expect(html).toContain('Batalkan')
  for (const callback of [clear, session.go, session.open, session.save])
    expect(callback).not.toHaveBeenCalled()
  return html
}

describe('Persetujuan pengguna', () => {
  it('Menunggu persetujuan dan menampilkan proyek yang dituju', () => {
    const html = preview('create-task')
    expect(html).toContain('Project Aurora')
    expect(html).toContain('Izinkan dan buka')
    expect(preview('create-project')).toContain('Izinkan dan buka')
    expect(preview('settings')).toContain('Izinkan dan buka')
  })
  it('Tidak mengganti proyek yang ditutup dengan proyek lain', () => {
    for (const status of ['Ditunda', 'Selesai', 'Diarsipkan'] as const)
      expect(
        preview('create-task', (s) => {
          s.project!.status = status
        }),
      ).not.toContain('Izinkan dan buka')
  })
  it('Menghormati sesi, izin anggota dan pembatasan proyek', () => {
    expect(
      preview('reports', (s) => {
        s.me.pending = true
      }),
    ).not.toContain('Izinkan dan buka')
    expect(
      preview('create-task', (s) => {
        s.project!.memberOnly = [s.me.id]
      }),
    ).not.toContain('Izinkan dan buka')
    expect(
      preview('create-project', (s) => {
        s.me = s.db.users[1]
        s.canManage = false
      }),
    ).toContain('Izinkan dan buka')
    expect(
      preview('create-task', (s) => {
        s.me = s.db.users[1]
        s.canManage = false
      }),
    ).not.toContain('Izinkan dan buka')
    expect(
      preview('create-project', (s) => {
        s.db.archived = true
      }),
    ).not.toContain('Izinkan dan buka')
    expect(preview('constructor')).not.toContain('Izinkan dan buka')
  })
})

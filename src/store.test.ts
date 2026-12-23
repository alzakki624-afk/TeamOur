import { expect, it } from 'vitest'
import { updateSpace, visibleProjects } from './store'
import { seed } from './testSupport/fixture'
import { rememberChange } from './community/pending'

it.each(['Owner', 'Project Manager', 'Member'])(
  'profil %s dapat diedit tanpa mengubah data kerja',
  (role) => {
    const db = seed()
    const me = db.users.find((user) => user.role === role)!
    me.notifications = { digest: true }
    db.archived = true
    const next = updateSpace(db, me, (draft) => {
      const user = draft.users.find((u) => u.id === me.id)!
      user.name = 'Sari Putri'
      user.bio = 'Spesialis desain produk'
      user.skills = ['Ilustrasi', 'Komunikasi']
    })
    expect(next.users.find((u) => u.id === me.id)).toEqual({
      ...me,
      name: 'Sari Putri',
      bio: 'Spesialis desain produk',
      skills: ['Ilustrasi', 'Komunikasi'],
    })
    expect(next.users.filter((u) => u.id !== me.id)).toEqual(db.users.filter((u) => u.id !== me.id))
    expect(next.events).toEqual(db.events)
    expect(next.risks).toEqual(db.risks)
    const pending = rememberChange(
      { userId: me.id, pending: [], data: { revision: 'awal', spaces: [db] } },
      { revision: 'baru', spaces: [next] },
      'Koneksi terputus',
    )
    expect(pending.label).toBe('Profil pribadi')
  },
)

it('pengaturan pribadi tidak mengizinkan perubahan akun lain, email atau jam kerja', () => {
  const db = seed()
  for (const me of db.users.filter((u) => u.role !== 'Owner')) {
    for (const change of [
      { name: '   ' },
      { name: 'A'.repeat(61) },
      { name: 'A\nB' },
      { bio: 'a'.repeat(161) },
      { bio: '   ' },
      { skills: ['a'.repeat(41)] },
      { skills: Array(13).fill('UX') },
      { role: 'Owner' },
      { email: 'other@example.org' },
      { capacity: 168 },
    ]) {
      expect(() =>
        updateSpace(db, me, (draft) => {
          Object.assign(
            draft.users.find((user) => user.id === me.id)!,
            change,
          )
        }),
      ).toThrow()
    }
    expect(() =>
      updateSpace(db, me, (draft) => {
        draft.users.find((u) => u.id !== me.id)!.name = 'Nama baru'
      }),
    ).toThrow()
  }
})

it('membatasi data member pada proyek yang diikuti', () => {
  const db = seed()
  const citra = db.users[2]
  db.projects[0].members = db.projects[0].members.filter((id) => id !== citra.id)
  expect(visibleProjects(db, citra).some((p) => p.id === 'aurora')).toBe(false)
  expect(() =>
    updateSpace(db, citra, (d) => {
      d.tasks.find((t) => t.id === 'shell')!.progress = 95
    }),
  ).toThrow()
})

it('menolak perubahan penugasan, kapasitas dan keputusan bukti oleh member', () => {
  const db = seed()
  const citra = db.users[2]
  expect(() =>
    updateSpace(db, citra, (d) => {
      d.tasks.find((t) => t.id === 'shell')!.assignee = 'budi'
    }),
  ).toThrow()
  expect(() =>
    updateSpace(db, citra, (d) => {
      d.users[2].capacity = 40
    }),
  ).toThrow()
  expect(() =>
    updateSpace(db, citra, (d) => {
      d.evidence[0].status = 'Diterima'
    }),
  ).toThrow()
  expect(db.users[2].capacity).toBe(20)
})

it('menyimpan data dan mencatat aktivitas tanpa mengubah salinan sebelumnya', () => {
  const db = seed()
  const citra = db.users[2]
  const next = updateSpace(
    db,
    citra,
    (d) => {
      d.tasks.find((t) => t.id === 'shell')!.progress = 80
    },
    { kind: 'Tugas', text: 'memperbarui progres', projectId: 'aurora', taskId: 'shell' },
  )
  expect(next.tasks.find((t) => t.id === 'shell')!.progress).toBe(80)
  expect(db.tasks.find((t) => t.id === 'shell')!.progress).toBe(60)
  expect(next.events[0]).toMatchObject({ kind: 'Tugas', userId: 'citra', readBy: ['citra'] })
})

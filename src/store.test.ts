import { expect, it } from 'vitest'
import { updateSpace, visibleProjects } from './store'
import { seed } from './seed'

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

import { it, expect } from 'vitest'
import { recordAccess, validateRecords, type WorkspaceRecord } from './records'
import { seed } from './testSupport/fixture'
const db = seed()
const [manager, member, other] = db.users
const entry: WorkspaceRecord = {
  by: manager.id,
  id: 'entry',
  projectId: db.projects[0].id,
  namespace: 'operations',
  value: { audience: 'managers' },
  updatedAt: 1,
}
it('harga terbatas pada pengelola, respons pribadi dapat ditinjau tetapi tidak ditulis ulang', () => {
  expect(recordAccess(db, manager, entry, true)).toBe(true)
  expect(recordAccess(db, member, entry)).toBe(false)
  const reply: WorkspaceRecord = {
    ...entry,
    by: member.id,
    namespace: 'operations-response',
    value: { choice: 1 },
  }
  expect(recordAccess(db, member, reply, true)).toBe(true)
  expect(recordAccess(db, other, reply)).toBe(false)
  expect(recordAccess(db, manager, reply)).toBe(true)
  expect(recordAccess(db, manager, reply, true)).toBe(false)
})
it('menolak catatan salah ruang, duplikat, dan objek tidak aman', () => {
  const check =
    (...records: WorkspaceRecord[]) =>
    () =>
      validateRecords({ ...db, records })
  expect(check(entry)).not.toThrow()
  expect(check(entry, entry)).toThrow()
  expect(check({ ...entry, projectId: 'missing' })).toThrow()
  expect(check({ ...entry, value: { nested: { constructor: 'x' } } })).toThrow()
  expect(check({ ...entry, value: { audience: 'everyone' } })).toThrow()
})

it('alias proyek tertutup tidak dibocorkan melalui pustaka ruang', () => {
  const member = db.users[1],
    p = db.projects[0]
  const space = { ...db, projects: [{ ...p, members: [db.users[0].id] }] }
  const alias: WorkspaceRecord = {
    ...entry,
    namespace: 'knowledge',
    projectId: undefined,
    value: { kind: 'alias', body: p.id, audience: 'all' },
  }
  expect(recordAccess(space, member, alias)).toBe(false)
  expect(recordAccess(space, db.users[0], alias, true)).toBe(true)
})
it('tolak arsip analisis yang salah format sebelum membuka laporan', () => {
  expect(() =>
    validateRecords({ ...db, records: [{ ...entry, namespace: 'baseline', value: { metrics: {} } }] }),
  ).toThrow()
})

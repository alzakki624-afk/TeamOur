import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyWorkspace, view } from './access.mjs'
import { closeDepartures, requestChange, signature } from '../src/community/requests.ts'
import { today } from '../src/model.ts'

function sample() {
  const users = ['Owner', 'Member', 'Project Manager', 'Project Manager'].map((role, i) => ({
    id: 'u' + i,
    email: 'orang' + i + '@example.com',
    name: 'Anggota ' + i,
    role,
    capacity: 20,
  }))
  const [owner, person, pm, next] = users
  const ids = new Set(users.map((u) => u.id))
  const project = {
    id: 'proyek',
    name: 'Perencanaan',
    description: '',
    priority: 'Tinggi',
    start: today(),
    due: today(7),
    status: 'Aktif',
    manager: pm.id,
    members: [...ids],
    milestones: [],
  }
  const db = {
    id: 'tim',
    type: 'Organisasi',
    description: '',
    name: 'Tim',
    users,
    projects: [project],
    tasks: [],
    events: [],
    evidence: [],
    risks: {},
  }
  const leave = { type: 'Cuti', id: 'jam', by: person.id, start: today(), end: today(2), hours: 0 }
  const transfer = {
    type: 'Serah terima',
    id: 'ganti',
    by: pm.id,
    from: pm.id,
    to: next.id,
    projectId: project.id,
    start: today(),
    work: signature(db, project.id, pm.id),
  }
  return { db, owner, person, pm, next, ids, leave, transfer }
}
test('Pengajuan jadwal dan aktivitasnya hanya terlihat pemilik serta pemohon', () => {
  const { db, owner, person, pm, ids, leave } = sample()
  const submitted = structuredClone(view(db, person))
  requestChange(submitted, person, leave)
  submitted.events = [
    {
      id: 'catat',
      text: 'mengajukan jadwal',
      at: Date.now(),
      kind: 'Tim',
      requestId: leave.id,
      userId: person.id,
      readBy: [person.id],
      target: 'workspace/req-' + leave.id,
    },
  ]
  const saved = applyWorkspace(db, person, submitted, ids)
  for (const u of [person, owner]) assert.equal(view(saved, u).events.length, 1)
  assert.deepEqual(view(saved, pm).events, [])
  assert.deepEqual(view(saved, pm).requests, [])
  const draft = structuredClone(view(saved, pm))
  draft.users[2].notifications = { muted: ['Tim'] }
  const changed = applyWorkspace(saved, pm, draft, ids)
  assert.deepEqual(changed.events, saved.events)
})
test('Penutupan serah terima ketika penerima keluar tidak membutuhkan akun lama', () => {
  const { db, owner, next, pm, ids, transfer } = sample()
  const submitted = structuredClone(view(db, pm))
  requestChange(submitted, pm, transfer)
  const saved = applyWorkspace(db, pm, submitted, ids)
  const draft = structuredClone(saved)
  draft.users = draft.users.filter((u) => u.id !== next.id)
  draft.formerUsers = [next]
  draft.projects[0].members = draft.projects[0].members.filter((id) => id !== next.id)
  closeDepartures(draft, next.id, Date.now())
  ids.delete(next.id)
  const closed = applyWorkspace(saved, owner, draft, ids)
  assert.equal(closed.requests[0].result, 'Ditolak')
  assert.equal(closed.requests[0].decidedBy, owner.id)
})
test('Pemilik dapat menolak usulan jika penerima tidak mempunyai akun', () => {
  const { db, owner, pm, next, ids, transfer } = sample()
  requestChange(db, pm, transfer)
  ids.delete(next.id)
  const draft = structuredClone(db)
  requestChange(draft, owner, {
    ...transfer,
    result: 'Ditolak',
    reason: 'Penerima belum aktif.',
    decidedBy: owner.id,
    decidedAt: Date.now(),
  })
  const saved = applyWorkspace(db, owner, draft, ids)
  assert.equal(saved.requests[0].reason, 'Penerima belum aktif.')
})
test('Pola kerja untuk anggota baru hanya dapat diatur pemilik', () => {
  const { db, owner, person, ids } = sample()
  const pattern = [0, 8, 8, 8, 8, 8, 0]
  const saved = applyWorkspace(db, owner, { ...db, defaultDailyHours: pattern }, ids)
  assert.deepEqual(saved.defaultDailyHours, pattern)
  const draft = structuredClone(view(db, person))
  draft.defaultDailyHours = pattern
  assert.throws(() => applyWorkspace(db, person, draft, ids), /diizinkan/)
})

test('Preferensi mantan anggota tetap privat saat rekan memuat dan menyimpan ruang', () => {
  const { db, person, next, ids } = sample()
  db.users.pop()
  db.projects[0].members.pop()
  next.notifications = { digest: true, readDue: ['due:rahasia'] }
  db.formerUsers = [next]
  const draft = structuredClone(view(db, person))
  assert.equal(draft.formerUsers[0].notifications, undefined)
  draft.users.find((u) => u.id === person.id).name = 'Mira'
  const updated = applyWorkspace(db, person, draft, ids)
  assert.deepEqual(updated.formerUsers, db.formerUsers)
  assert.equal(updated.users.find((u) => u.id === person.id).name, 'Mira')
})

test('Pengelola pengganti harus mengaktifkan akun sebelum menerima proyek', () => {
  const { db, owner, next, ids } = sample()
  ids.delete(next.id)
  const draft = structuredClone(db)
  draft.projects[0].manager = next.id
  assert.throws(() => applyWorkspace(db, owner, draft, ids), /Pengelola proyek belum aktif/)
  ids.add(next.id)
  assert.equal(applyWorkspace(db, owner, draft, ids).projects[0].manager, next.id)
})

test('Anggota dapat menyimpan profil di ruang arsip saat data JSON tidak memiliki daftar opsional', () => {
  const { db, person, ids } = sample()
  db.archived = true
  const draft = JSON.parse(JSON.stringify(view(db, person)))
  draft.users.find((u) => u.id === person.id).bio = 'Fotografer'
  const saved = applyWorkspace(db, person, draft, ids)
  assert.equal(saved.users.find((u) => u.id === person.id).bio, 'Fotografer')
  draft.projects[0].name = 'Tidak diizinkan'
  assert.throws(() => applyWorkspace(db, person, draft, ids), { status: 403 })
})

import { randomBytes } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { start } from './main.mjs'
test('Ruang organisasi menyimpan jam khusus dan tidak memakai kembali undangan lama', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'teamour-private-'))
  const service = await start({ port: 0, directory: folder })
  t.after(async () => {
    await new Promise((resolve) => service.server.close(resolve))
    await rm(folder, { recursive: true, force: true })
  })
  let cookie = ''
  async function call(path, data) {
    const response = await fetch(service.origin + '/api/' + path, {
      method: !data ? 'GET' : path === 'workspace' ? 'PUT' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-TeamOur': 'app',
        Origin: service.origin,
        Cookie: cookie,
      },
      body: data && JSON.stringify(data),
    })
    const result = await response.json()
    assert.equal(response.status, 200, result?.error)
    if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
    return result
  }
  const initial = await call('register', {
    token: service.setup,
    email: 'pemilik@example.org',
    password: randomBytes(24).toString('base64url'),
    name: 'Pemilik',
    workspace: 'Acara',
    type: 'Organisasi',
    capacity: '7.5',
  })
  assert.equal(initial.data.spaces[0].users[0].capacity, 7.5)
  const account = {
    id: 'anggota',
    name: 'Anggota',
    email: 'anggota@example.org',
    capacity: 8,
    role: 'Member',
  }
  async function edit(change) {
    const snapshot = await call('session')
    const space = snapshot.data.spaces[0]
    change(space)
    return call('workspace', { space, userId: snapshot.userId, revision: snapshot.data.revision })
  }
  await edit((space) => space.users.push(account))
  await call('invite', { id: account.id })
  assert.ok((await call('session')).invites[account.id])
  await edit((space) => {
    space.users.pop()
    space.formerUsers = [account]
  })
  const restored = await edit((space) => {
    space.users.push(account)
    space.formerUsers = []
  })
  assert.deepEqual(restored.pending, [account.id])
  assert.equal(restored.invites[account.id], undefined)
  assert.equal(restored.invitationLog[account.id].until, undefined)
  assert.ok(restored.invitationLog[account.id].revokedAt)
})

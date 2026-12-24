import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test, { after, before, beforeEach } from 'node:test'
import { requireThat } from './access.mjs'
import { testStore } from './cloud-fixture.mjs'
import { siteSupport, supportSchema } from './site-support.mjs'

const sender = randomUUID()
const peer = randomUUID()
const admin = randomUUID()
const request = { category: 'Sinkronisasi', message: 'Daftar belum diperbarui.' }
const reply = 'Silakan muat ulang halaman.'
let db

before(async () => {
  db = await testStore()
  await db.pool.query(supportSchema)
})
after(async () => db?.close())
beforeEach(async () => {
  await db.pool.query('TRUNCATE teamour_private.site_support, teamour_private.workspaces CASCADE')
  for (const [workspaceId, ids] of [
    ['team', [sender, peer]],
    ['staff', [admin]],
  ]) {
    const accounts = ids.map((serviceId, i) => ({
      id: 'user-' + i,
      serviceId,
      email: serviceId + '@example.org',
      verifiedAt: Date.now(),
    }))
    const users = accounts.map(({ id }, i) => ({
      id,
      name: 'Nama privat',
      role: i ? 'Member' : 'Owner',
    }))
    const state = {
      accounts,
      space: { users, projects: [{ name: 'Proyek internal' }] },
      support: [{ message: 'Tiket khusus ruang' }],
    }
    const sessions = accounts.map(({ id }) => [randomUUID(), { id, until: Date.now() + 60000 }])
    await db.store.mutate(workspaceId, async () => ({ record: { state, runtime: { sessions } } }), {
      create: true,
    })
  }
})

function run(accountId, method = 'GET', payload = {}, options = {}) {
  return siteSupport(db.pool, {
    accountId,
    method,
    payload,
    admin: accountId === admin,
    workspaceId: accountId === admin ? 'staff' : 'team',
    authorize(record) {
      assert.equal(record.state.space.projects, undefined)
      assert.equal(record.state.support, undefined)
      const actor = record.state.accounts.find((a) => a.serviceId === accountId)
      requireThat(record.runtime.sessions.some(([, s]) => s.id === actor.id && s.until > Date.now()))
    },
    ...options,
  })
}

test('Antrean situs terpisah dari bantuan ruang dan hanya pelapor yang melihat jawaban', async () => {
  const empty = { total: 0, rows: [] }
  assert.deepEqual(await run(admin), empty)
  assert.deepEqual(await run(sender, 'POST', { ...request, accountId: peer }), { ok: true })
  assert.deepEqual(await run(peer, 'GET', { accountId: sender, admin: true }), empty)
  const page = await run(admin)
  assert.deepEqual(page, await run(sender))
  assert.equal(page.total, 1)
  const [{ id, at }] = page.rows
  assert.ok(Number.isSafeInteger(at))
  assert.deepEqual(page.rows, [{ id, at, reference: sender, ...request }])
  await assert.rejects(run(peer, 'POST', { id, reply }), { status: 400 })
  await assert.rejects(run(admin, 'POST', { id: randomUUID(), reply }), { status: 404 })
  const close = () => run(admin, 'POST', { id, reply })
  const attempts = await Promise.allSettled([close(), close()])
  assert.deepEqual(attempts.find((r) => r.status === 'fulfilled').value, { ok: true })
  assert.equal(attempts.find((r) => r.status === 'rejected').reason.status, 409)
  assert.deepEqual(await run(admin), empty)
  const closed = await run(admin, 'GET', { closed: true })
  const [{ closedAt }] = closed.rows
  assert.ok(Number.isSafeInteger(closedAt) && closedAt >= at)
  assert.deepEqual(closed.rows, [{ ...page.rows[0], reply, closedAt }])
  assert.deepEqual(await run(sender), closed)
  assert.deepEqual(await run(peer), empty)
  assert.deepEqual((await db.store.read('team')).state.support, [{ message: 'Tiket khusus ruang' }])
})

test('Izin diperiksa ulang sebelum membaca, menulis atau menjawab laporan', async () => {
  const denied = { authorize: async () => false }
  await assert.rejects(run(sender, 'POST', request, denied), { status: 403 })
  await assert.rejects(run(sender, 'GET', {}, { workspaceId: 'staff' }), { status: 403 })
  await run(sender, 'POST', request)
  const [{ id }] = (await run(sender)).rows
  await assert.rejects(run(admin, 'GET', {}, denied), { status: 403 })
  await assert.rejects(run(admin, 'POST', { id, reply }, denied), { status: 403 })
  await db.store.mutate('team', async (record) => {
    delete record.state.accounts[0].verifiedAt
    record.state.accounts[1].suspendedAt = Date.now()
    return { record }
  })
  await assert.rejects(run(sender), { status: 403 })
  await assert.rejects(run(peer, 'POST', request), { status: 403 })
  assert.equal((await run(admin)).total, 1)
})

test('Kategori, panjang, simbol kontrol dan kunci akses diperiksa sebelum penyimpanan', async () => {
  await assert.rejects(run(sender, 'POST', { ...request, category: 'Tim' }), { status: 400 })
  await assert.rejects(run(admin, 'POST', { id: 'invalid', reply }), { status: 400 })
  for (const message of [
    1,
    '  1234  ',
    'x'.repeat(501),
    'teks\u202easing',
    'sk-' + 'x'.repeat(22),
    'a'.repeat(64),
    'https://example.org/#invite=' + 'x'.repeat(43),
    'password=contoh',
    'Hubungi nama@example.org',
  ])
    await assert.rejects(run(sender, 'POST', { ...request, message }), { status: 400 })
  assert.equal((await run(admin)).total, 0)
  await run(sender, 'POST', request)
  const [{ id }] = (await run(admin)).rows
  await assert.rejects(run(admin, 'POST', { id, reply: 'Bearer contoh' }), { status: 400 })
  assert.equal((await run(admin)).total, 1)
})

test('Batas tiga laporan terbuka per akun dan halaman 20 baris tetap terpisah', async () => {
  const submit = () => run(sender, 'POST', request)
  const attempts = await Promise.allSettled(Array.from({ length: 4 }, submit))
  assert.equal(attempts.filter((r) => r.status === 'fulfilled').length, 3)
  assert.equal(attempts.find((r) => r.status === 'rejected').reason.status, 429)
  await run(peer, 'POST', request)
  const [{ id }] = (await run(sender)).rows
  await run(admin, 'POST', { id, reply })
  await submit()
  await db.pool.query(
    `INSERT INTO teamour_private.site_support (account_id, category, message, reply, closed_at)
     SELECT $1, 'Akun', 'Tiket lama', 'Ditutup', statement_timestamp() FROM generate_series(1, 22)`,
    [sender],
  )
  for (const [actor, total] of [
    [sender, 26],
    [admin, 23],
  ]) {
    const closed = actor === admin
    const first = await run(actor, 'GET', { closed })
    const next = await run(actor, 'GET', { closed, offset: 20 })
    assert.equal(first.total, total)
    assert.equal(first.rows.length, 20)
    assert.equal(next.rows.length, total - 20)
    assert.equal(new Set([...first.rows, ...next.rows].map((r) => r.id)).size, total)
    assert.deepEqual(await run(actor, 'GET', { closed, offset: 40 }), { total, rows: [] })
  }
  assert.equal((await run(admin)).total, 4)
  assert.equal((await run(peer)).total, 1)
  for (const offset of [-1, 1.5, '0', Number.MAX_SAFE_INTEGER])
    await assert.rejects(run(admin, 'GET', { offset }), { status: 400 })
})

import assert from 'node:assert/strict'
import test, { after, before, beforeEach } from 'node:test'
import { CloudStoreError, createCloudStore } from './cloud-store.mjs'
import { testStore } from './cloud-fixture.mjs'

let store, pool, close
before(async () => {
  ;({ store, pool, close } = await testStore())
})
after(async () => close?.())
beforeEach(async () => {
  await pool.query('TRUNCATE teamour_private.workspaces, teamour_private.throttle CASCADE')
  await pool.query(
    'UPDATE teamour_private.registration SET paused = false, revision = 0, changed_at = NULL, actor = NULL',
  )
})

function workspace(id) {
  return {
    state: {
      space: { name: id },
      accounts: [{ id, email: id + '@example.org' }],
      usage: { total: 99 },
    },
    runtime: { sessions: [['session-' + id, { id, until: Date.now() + 600000 }]] },
  }
}
const create = (id, record = workspace(id)) =>
  store.mutate(id, async () => ({ record, result: id }), { create: true })

test('Ringkasan situs hanya berisi jumlah, dengan sesi aktif, cadangan dan kuota global hari ini', async () => {
  const zero = {
    workspaces: 0,
    accounts: 0,
    verified: 0,
    suspended: 0,
    sessions: 0,
    backedUpToday: 0,
    openTickets: 0,
    siteTickets: 0,
    aiUsed: 0,
  }
  assert.deepEqual(await store.siteStats(), zero)
  const a = workspace('a')
  const now = Date.now()
  a.state.accounts[0].verifiedAt = now
  a.state.accounts.push({ id: 'other', email: 'other@example.org', verifiedAt: now, suspendedAt: now })
  a.state.support = [{ message: 'privat' }, { closedAt: null }, { closedAt: now }]
  a.runtime.sessions.push(
    ['expired', { id: 'a', until: 1 }],
    ['blocked', { id: 'other', until: now + 600000 }],
    ['device', { id: 'a', until: now + 600000 }],
  )
  await create('a', a)
  await create('b')
  await pool.query("UPDATE teamour_private.backups SET day = day - 1 WHERE workspace_id = 'b'")
  const day = Math.floor(now / 86400000)
  for (const key of ['chat/a', 'ai-total/' + (day - 1), 'ai-total/' + day, 'ai-total/' + day])
    await store.throttle(key, 10, 600)
  assert.deepEqual(await store.siteStats(), {
    workspaces: 2,
    accounts: 3,
    verified: 2,
    suspended: 1,
    sessions: 3,
    backedUpToday: 1,
    openTickets: 2,
    siteTickets: 0,
    aiUsed: 2,
  })
  await pool.query(
    "UPDATE teamour_private.throttle SET expires_at = CURRENT_TIMESTAMP - interval '1 second'",
  )
  assert.equal((await store.siteStats()).aiUsed, 0)
})

test('Hanya satu perubahan per revisi dan jeda tidak menghalangi aktivasi anggota', async () => {
  await create('a')
  const next = createCloudStore(pool)
  const initial = await next.registrationState()
  assert.deepEqual(initial, { paused: false, revision: '0', changedAt: null })
  const attempts = await Promise.allSettled(
    [store, next].map((db, i) =>
      db.setRegistration({ paused: true, revision: initial.revision, actor: 'operator-' + i }),
    ),
  )
  const winner = attempts.findIndex((r) => r.status === 'fulfilled')
  assert.ok(winner >= 0)
  const stale = attempts[1 - winner].reason
  assert.ok(stale instanceof CloudStoreError)
  assert.equal(stale.statusCode, 409)
  const paused = attempts[winner].value
  assert.equal(typeof paused.revision, 'string')
  assert.notEqual(paused.revision, initial.revision)
  assert.ok(Number.isSafeInteger(paused.changedAt))
  assert.deepEqual(paused, { paused: true, revision: paused.revision, changedAt: paused.changedAt })
  assert.deepEqual(await next.registrationState(), paused)
  const audit = await pool.query('SELECT actor FROM teamour_private.registration')
  assert.deepEqual(audit.rows, [{ actor: 'operator-' + winner }])
  await assert.rejects(next.mutate('b', assert.fail, { create: true }), { statusCode: 403 })
  await store.mutate('a', async (record) => {
    record.state.accounts.push({ id: 'invited', email: 'invited@example.org' })
    return { record }
  })
  assert.equal(await store.findEmail('invited@example.org'), 'a')
  const reopened = await store.setRegistration({
    paused: false,
    revision: paused.revision,
    actor: 'operator',
  })
  assert.equal(reopened.paused, false)
  await assert.rejects(
    next.setRegistration({ paused: true, revision: initial.revision, actor: 'old' }),
    { statusCode: 409 },
  )
  assert.equal(await create('b'), 'b')
})

test('Otorisasi diperiksa lagi sebelum jeda dan permintaan pendaftaran berikutnya membaca hasil komit', async () => {
  await create('a')
  const initial = await store.registrationState()
  const change = { paused: true, revision: initial.revision, actor: 'operator', workspaceId: 'a' }
  const denied = new Error('Akses berakhir')
  await assert.rejects(
    store.setRegistration({
      ...change,
      authorize: async (record) => {
        assert.equal(record.state.accounts[0].id, 'a')
        throw denied
      },
    }),
    (error) => error === denied,
  )
  assert.deepEqual(await store.registrationState(), initial)
  const entered = Promise.withResolvers()
  const release = Promise.withResolvers()
  const pause = store.setRegistration({
    ...change,
    authorize: async (record) => {
      entered.resolve(record)
      await release.promise
    },
  })
  const record = await entered.promise
  const signup = create('b')
  release.resolve()
  assert.equal(record.runtime.sessions[0][0], 'session-a')
  await Promise.all([pause, assert.rejects(signup, { statusCode: 403 })])
  assert.equal(await store.read('b'), null)
})

test('Migrasi tabel pendaftaran berulang mempertahankan ruang dan pengaturan yang ada', async () => {
  await create('a')
  await pool.query('DROP TABLE teamour_private.registration')
  const migrated = createCloudStore(pool)
  const state = await migrated.registrationState()
  assert.deepEqual(state, { paused: false, revision: '0', changedAt: null })
  const updated = await migrated.setRegistration({
    paused: true,
    revision: state.revision,
    actor: 'operator',
  })
  await pool.query('ALTER TABLE teamour_private.workspaces DROP COLUMN poll_xid')
  const repeated = createCloudStore(pool)
  assert.deepEqual(await repeated.registrationState(), updated)
  assert.equal(await repeated.findEmail('a@example.org'), 'a')
})

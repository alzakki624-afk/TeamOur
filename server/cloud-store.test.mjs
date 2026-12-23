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
  await pool.query(
    'TRUNCATE teamour_private.workspaces, teamour_private.throttle, teamour_private.push CASCADE',
  )
})

function workspace(id) {
  const until = Date.now() + 600000
  return {
    state: {
      space: { name: id },
      accounts: [{ id: 'owner', email: id + '@example.org' }],
      invites: [{ email: 'pending@example.org', token: 'invite-' + id, until }],
    },
    runtime: {
      sessions: [['session-' + id, { id: 'owner', until }]],
      links: [['owner/verify', { hash: 'link-' + id, expiresAt: until }]],
    },
  }
}

function create(id, record = workspace(id), onlyIfEmpty = false) {
  return store.mutate(
    id,
    async (previous) => {
      assert.equal(previous, null)
      return { record, result: id }
    },
    { create: true, onlyIfEmpty },
  )
}

function conflict(error) {
  assert.ok(error instanceof CloudStoreError)
  assert.equal(error.statusCode, 409)
  assert.doesNotMatch(error.message, /example\.org|teamour_private|duplicate/i)
  return true
}

test('Pendaftaran pertama hanya boleh sekali, termasuk saat dua permintaan bersamaan', async () => {
  assert.equal(await store.isEmpty(), true)
  assert.equal(await store.read('a'), null)
  await assert.rejects(store.mutate('a', assert.fail), { statusCode: 404 })
  const attempts = await Promise.allSettled([
    create('a', workspace('a'), true),
    create('b', workspace('b'), true),
  ])
  assert.equal(attempts.filter((r) => r.status === 'fulfilled').length, 1)
  conflict(attempts.find((r) => r.status === 'rejected').reason)
  assert.equal(await store.isEmpty(), false)
  const registered = attempts.find((r) => r.status === 'fulfilled').value
  await assert.rejects(create(registered), conflict)
  assert.equal(await create('new'), 'new')
})

test('Indeks ruang terpisah, undangan lintas ruang, pembatalan, dan kedaluwarsa', async () => {
  const a = workspace('a')
  a.runtime.sessions.push(['inactive', { id: 'owner', until: 1 }])
  a.runtime.links.push(['owner/reset', { hash: 'expired', expiresAt: 1 }])
  a.state.invites.push({ token: 'old', until: 1 })
  await create('a', a)
  await create('b')
  const next = createCloudStore(pool)
  const { backupAt } = await store.read('a')
  assert.ok(Number.isFinite(backupAt))
  assert.deepEqual(await next.read('a'), { ...a, backupAt })
  assert.equal(await next.findEmail(' A@EXAMPLE.ORG '), 'a')
  assert.equal(await next.findEmail('pending@example.org'), null)
  assert.equal(await next.findEmail("' OR TRUE --"), null)
  assert.equal(await next.findSession('session-a'), 'a')
  assert.equal(await next.findLink('session-a'), null)
  assert.equal(await next.findLink('link-a'), 'a')
  assert.equal(await next.findLink('invite-a'), 'a')
  assert.equal(await next.findLink('invite-b'), 'b')
  assert.equal(await next.findSession('inactive'), null)
  assert.equal(await next.findLink('expired'), null)
  assert.equal(await next.findLink('old'), null)
  await next.mutate('a', async (record) => {
    record.state.accounts[0].email = 'new@example.org'
    record.state.invites = []
    record.runtime.sessions = []
    record.runtime.links = []
    return { record }
  })
  assert.equal(await store.findEmail('a@example.org'), null)
  assert.equal(await store.findEmail('new@example.org'), 'a')
  assert.equal(await store.findSession('session-a'), null)
  assert.equal(await store.findLink('link-a'), null)
  assert.equal(await store.findLink('invite-a'), null)
  assert.equal(await store.findLink('invite-b'), 'b')
})

test('Konflik email atau token membatalkan semua perubahan dan mempertahankan indeks asli', async () => {
  const first = workspace('a')
  const second = workspace('b')
  second.state.accounts[0].email = 'A@EXAMPLE.ORG'
  const results = await Promise.allSettled([create('a', first), create('b', second)])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  conflict(results.find((r) => r.status === 'rejected').reason)
  const winner = await store.findEmail('a@example.org')
  const other = winner === 'a' ? 'b' : 'a'
  assert.equal(await store.read(other), null)
  assert.equal(await store.findLink('invite-' + other), null)
  const original = workspace('third')
  await create('third', original)
  const { backupAt } = await store.read('third')
  for (const update of [
    (record) => (record.state.accounts[0].email = 'a@example.org'),
    (record) => (record.runtime.sessions[0][0] = 'session-' + winner),
    (record) => (record.state.invites[0].token = 'link-' + winner),
  ]) {
    await assert.rejects(
      store.mutate('third', async (record) => {
        update(record)
        return { record }
      }),
      conflict,
    )
    assert.deepEqual(await store.read('third'), { ...original, backupAt })
    assert.equal(await store.findSession('session-third'), 'third')
    assert.equal(await store.findEmail('third@example.org'), 'third')
    assert.equal(await store.findLink('invite-third'), 'third')
    assert.equal(await store.findSession('session-' + winner), winner)
  }
})

test('Kesalahan dan respons tanpa perubahan tidak meninggalkan data sementara', async () => {
  assert.equal(
    await store.mutate('a', async () => ({ record: null, result: false }), { create: true }),
    false,
  )
  assert.equal(await store.isEmpty(), true)
  await create('a')
  await assert.rejects(
    store.mutate('a', async (record) => {
      record.state.space.name = 'changed'
      throw new Error('aborted')
    }),
    /aborted/,
  )
  assert.equal((await store.read('a')).state.space.name, 'a')
  const increment = (repository) =>
    repository.mutate('a', async (record) => {
      record.state.count = (record.state.count ?? 0) + 1
      return { record }
    })
  await Promise.all([increment(store), increment(createCloudStore(pool))])
  assert.equal((await store.read('a')).state.count, 2)
})

test('Batas akses tetap berlaku setelah mulai ulang dan berakhir sesuai waktu basis data', async () => {
  const next = createCloudStore(pool)
  assert.equal(await store.throttle('disabled', 0, 60), false)
  const allowed = await Promise.all(
    [store, next, store, next].map((s) => s.throttle('email@example.org', 2, 60)),
  )
  assert.equal(allowed.filter(Boolean).length, 2)
  assert.equal(await next.throttle('another', 2, 60), true)
  const { rows } = await pool.query('SELECT digest FROM teamour_private.throttle')
  assert.ok(rows.every(({ digest }) => /^[0-9a-f]{64}$/.test(digest)))
  await pool.query(
    "UPDATE teamour_private.throttle SET expires_at = CURRENT_TIMESTAMP - interval '1 second'",
  )
  assert.equal(await store.throttle('email@example.org', 2, 60), true)
  assert.equal(await createCloudStore(pool).throttle('fresh', 2, 60), true)
  assert.equal((await pool.query('SELECT * FROM teamour_private.throttle')).rowCount, 2)
})

test('Menghapus sesi hanya memperbarui data sementara dan indeks sesi', async () => {
  await create('a')
  const previous = await store.read('a')
  await store.mutate('a', async (record) => {
    record.runtime.sessions = []
    return { record }
  })
  assert.equal(await store.findSession('session-a'), null)
  const current = await store.read('a')
  assert.deepEqual(current.state, previous.state)
  assert.equal(current.backupAt, previous.backupAt)
  assert.deepEqual(current.runtime.sessions, [])
  assert.equal(await store.findEmail('a@example.org'), 'a')
})

test('Inisialisasi serentak berbagi koneksi dan bisa dicoba lagi setelah gangguan', async () => {
  let calls = 0
  const next = createCloudStore({
    ...pool,
    async connect() {
      if (++calls === 1) throw new Error('offline')
      return pool.connect()
    },
  })
  await assert.rejects(next.init(), /offline/)
  await Promise.all([next.init(), next.init(), next.init()])
  assert.equal(calls, 2)
  assert.equal(await next.isEmpty(), true)
})

test('Cadangan harian menyimpan tujuh hari per ruang tanpa sesi dan token undangan', async () => {
  await create('a')
  await create('b')
  const saved = (await store.read('a')).backupAt
  assert.ok(Number.isFinite(saved))
  assert.equal(await store.backup(), 0)
  const { rows } = await pool.query("SELECT state FROM teamour_private.backups WHERE workspace_id = 'a'")
  assert.equal(rows.length, 1)
  assert.equal(rows[0].state.space.name, 'a')
  assert.equal(rows[0].state.snapshotVersion, 2)
  assert.equal(new Date(rows[0].state.savedAt).getTime(), saved)
  assert.deepEqual(rows[0].state.invites, [])
  assert.equal(rows[0].state.runtime, undefined)
  assert.doesNotMatch(JSON.stringify(rows), /invite-a|session-a|link-a/)
  await pool.query(`INSERT INTO teamour_private.backups (workspace_id, day, state)
                    SELECT workspace_id, day - offset_days, state
                    FROM teamour_private.backups CROSS JOIN generate_series(1, 9) offset_days`)
  await pool.query(
    "DELETE FROM teamour_private.backups WHERE day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date",
  )
  const rename = (name) =>
    store.mutate('a', async (record) => {
      record.state.space.name = name
      return { record }
    })
  await rename('first edit')
  await rename('second edit')
  const snapshots = await pool.query(
    "SELECT state FROM teamour_private.backups WHERE workspace_id = 'a' ORDER BY day DESC",
  )
  assert.equal(snapshots.rowCount, 7)
  assert.equal(snapshots.rows[0].state.space.name, 'first edit')
  assert.equal((await store.read('a')).state.space.name, 'second edit')
  assert.equal(await store.backup(), 1)
  const retained = await pool.query(`SELECT workspace_id, count(*)::int AS n, max(day) - min(day) AS span
                                    FROM teamour_private.backups GROUP BY workspace_id ORDER BY workspace_id`)
  assert.deepEqual(retained.rows, [
    { workspace_id: 'a', n: 7, span: 6 },
    { workspace_id: 'b', n: 7, span: 6 },
  ])
})

test('Teks yang tidak dapat dicadangkan ditolak tanpa mengganggu ruang lain', async () => {
  const unsupported = workspace('bad')
  unsupported.state.space.name += '\u0000'
  await assert.rejects(create('bad', unsupported), { statusCode: 400 })
  assert.equal(await store.read('bad'), null)
  await create('good')
  assert.ok((await store.read('good')).backupAt)
})

test('Kunci VAPID tersedia untuk semua instans dan terpisah dari data ruang', async () => {
  const next = createCloudStore(pool)
  const keys = (n) => () => ({ publicKey: 'public-' + n, privateKey: 'private-' + n, contact: 'owner' })
  const [a, b] = await Promise.all([store.getPushKeys(keys(1)), next.getPushKeys(keys(2))])
  assert.deepEqual(a, b)
  assert.deepEqual(Object.keys(a).sort(), ['privateKey', 'publicKey'])
  assert.deepEqual(await createCloudStore(pool).getPushKeys(assert.fail), a)
  const record = workspace('a')
  record.runtime.setup = 'owner-secret'
  record.runtime.env = { TEAMOUR_PUSH_PRIVATE: a.privateKey }
  await create('a', record)
  assert.doesNotMatch(JSON.stringify(await store.read('a')), /owner-secret|private-/)
  assert.equal((await pool.query('SELECT * FROM teamour_private.push')).rowCount, 1)
})

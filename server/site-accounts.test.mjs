import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import test, { after, before, beforeEach } from 'node:test'
import { testStore } from './cloud-fixture.mjs'
import { siteReference } from './site-admin.mjs'
import { changeAccount } from './site-accounts.mjs'

let store, pool, close, admin, target, options
before(async () => {
  ;({ store, pool, close } = await testStore())
})
after(async () => close?.())

function fixture(prefix, name) {
  const owner = {
    id: 'owner',
    serviceId: randomUUID(),
    email: prefix + '@example.org',
    verifiedAt: Date.now(),
  }
  const member = { id: 'member', serviceId: randomUUID(), email: prefix + '-member@example.org' }
  const until = Date.now() + 600000
  return {
    state: {
      revision: randomUUID(),
      accounts: [owner, member],
      space: {
        name: 'privat',
        users: [
          { id: owner.id, role: 'Owner', name },
          { id: member.id, role: 'Member', name: 'Anggota ' + prefix },
          { id: 'pending', role: 'Member', name: 'Undangan' },
        ],
      },
    },
    runtime: {
      sessions: [
        [prefix, { id: owner.id, until }],
        [prefix + '-other', { id: owner.id, until }],
        [prefix + '-expired', { id: owner.id, until: 1 }],
        [prefix + '-member', { id: member.id, until }],
      ],
      links: [['owner/recover', { purpose: 'recover', hash: prefix + '-link', expiresAt: until }]],
    },
  }
}

beforeEach(async () => {
  await pool.query('TRUNCATE teamour_private.workspaces, teamour_private.site_account_audit CASCADE')
  admin = fixture('admin', 'Elisa')
  target = fixture('target', 'Hendra')
  for (const [id, record] of [
    ['admin', admin],
    ['target', target],
  ])
    await store.mutate(id, async () => ({ record }), { create: true })
  options = {
    workspaceId: 'admin',
    actor: siteReference(admin.state.accounts[0]),
    authorize: (record) => record.state.accounts[0],
    target: target.state.accounts[0].serviceId,
    reason: 'Permintaan pengelola',
    action: 'suspend',
  }
})

test('Pencarian akun menyamarkan email, memisahkan sesi antar ruang dan membatasi halaman', async () => {
  const expected = {
    total: 1,
    rows: [
      {
        id: options.target,
        name: 'Hendra',
        email: 't***@example.org',
        verified: true,
        owner: true,
        suspended: false,
        siteSuspended: false,
        sessions: 2,
      },
    ],
  }
  await pool.query(
    "UPDATE teamour_private.lookup SET session_user_id = NULL WHERE kind = 'session' AND workspace_id = 'target'",
  )
  for (const query of ['eNdR', ' TARGET@example.org ', options.target])
    assert.deepEqual(await store.listAccounts({ query }), expected)
  for (const query of ['@example.org', '%', 'Undangan'])
    assert.deepEqual(await store.listAccounts({ query }), { total: 0, rows: [] })
  await store.mutate('admin', async (record) => {
    for (let i = 0; i < 18; i++) {
      const id = 'dummy-' + i
      record.state.accounts.push({ id, serviceId: randomUUID(), email: id + '@example.org' })
      record.state.space.users.push({ id, name: 'Tambahan', role: 'Member' })
    }
    return { record }
  })
  const first = await store.listAccounts({})
  const last = await store.listAccounts({ offset: 20 })
  assert.equal(first.total, 22)
  assert.equal(first.rows.length, 20)
  assert.equal(last.rows.length, 2)
  assert.equal(new Set([...first.rows, ...last.rows].map((row) => row.id)).size, 22)
  assert.deepEqual(await store.listAccounts({ offset: 40 }), { total: 22, rows: [] })
  for (const invalid of [{ offset: -1 }, { query: 33 }, { query: 'x'.repeat(255) }])
    await assert.rejects(store.listAccounts(invalid), { statusCode: 400 })
})

test('Penangguhan pemilik dapat dipulihkan tanpa menghidupkan sesi atau tautan lama', async () => {
  assert.deepEqual(await store.changeAccount(options), { ok: true })
  const suspended = (await store.listAccounts({ query: options.target })).rows[0]
  assert.equal(suspended.suspended, true)
  assert.equal(suspended.siteSuspended, true)
  assert.equal(suspended.sessions, 0)
  assert.equal(await store.findSession('target'), null)
  assert.equal(await store.findSession('target-member'), 'target')
  assert.equal(await store.findLink('target-link'), null)
  assert.equal(await store.findEmail('target@example.org'), 'target')
  await assert.rejects(store.changeAccount(options), { statusCode: 409 })
  await store.changeAccount({ ...options, action: 'restore' })
  const current = await store.read('target')
  assert.deepEqual(current.state.accounts, target.state.accounts)
  assert.notEqual(current.state.revision, target.state.revision)
  assert.equal(await store.findSession('target-other'), null)
  const audit = await store.accountAudit()
  assert.equal(audit.rows.length, 2)
  assert.deepEqual(audit.rows.map((row) => row.action).sort(), ['restore', 'suspend'])
  for (const row of audit.rows) {
    assert.ok(Number.isSafeInteger(row.at))
    assert.deepEqual(row, {
      target: options.target,
      action: row.action,
      reason: options.reason,
      at: row.at,
    })
  }
})

test('Akun sendiri, akses lama, status ruang dan masukan salah ditolak tanpa perubahan', async () => {
  for (const invalid of [
    { action: 'remove' },
    { reason: '   ' },
    { reason: 'a'.repeat(501) },
    { target: 'invalid' },
  ])
    await assert.rejects(store.changeAccount({ ...options, ...invalid }), { statusCode: 400 })
  await assert.rejects(store.changeAccount({ ...options, target: randomUUID() }), { statusCode: 409 })
  await assert.rejects(store.changeAccount({ ...options, target: admin.state.accounts[0].serviceId }), {
    statusCode: 403,
  })
  const denied = new Error('Sesi berakhir')
  await assert.rejects(
    store.changeAccount({
      ...options,
      authorize: () => {
        throw denied
      },
    }),
    (err) => err === denied,
  )
  await store.mutate('target', async (record) => {
    record.state.accounts[0].suspendedAt = Date.now()
    return { record }
  })
  await assert.rejects(store.changeAccount({ ...options, action: 'restore' }), { statusCode: 409 })
  assert.deepEqual(await store.accountAudit(), { rows: [] })
})

test('Logout dalam ruang sendiri hanya mencabut sesi sasaran dan gagal seluruhnya bila audit gagal', async () => {
  const logout = { ...options, action: 'logout', target: admin.state.accounts[1].serviceId }
  const failing = {
    async connect() {
      const client = await pool.connect()
      return {
        ...client,
        query(sql, params) {
          if (sql.includes('INSERT INTO teamour_private.site_account_audit')) throw Error('audit')
          return client.query(sql, params)
        },
      }
    },
  }
  await assert.rejects(changeAccount(failing, logout), /audit/)
  assert.equal(await store.findSession('admin-member'), 'admin')
  await store.changeAccount(logout)
  assert.equal(await store.findSession('admin-member'), null)
  assert.equal(await store.findSession('admin'), 'admin')
  assert.equal(await store.findSession('target-member'), 'target')
  assert.deepEqual((await store.read('admin')).state, admin.state)
  await assert.rejects(store.changeAccount(logout), { statusCode: 409 })
  assert.equal((await store.accountAudit()).rows.length, 1)
})

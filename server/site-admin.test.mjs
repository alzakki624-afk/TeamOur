import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test from 'node:test'
import { testStore } from './cloud-fixture.mjs'
import { createCloudStore } from './cloud-store.mjs'
import { createCloudApp } from './cloud.mjs'

const origin = 'https://teamour.example.org'
const account = (name) => ({
  name,
  email: name.toLowerCase() + '@example.org',
  password: randomBytes(24).toString('base64url'),
  workspace: 'Tim ' + name,
  type: 'Umum',
})

async function fixture(t) {
  const db = await testStore()
  t.after(db.close)
  const env = { VERCEL: '1' }
  const privateValues = new Set()
  const mail = []
  const sendMail = async (message) => {
    mail.push(message)
    return true
  }
  function device() {
    let cookie = ''
    return async (route, payload, status = 200, headers = {}) => {
      // Each HTTP request gets a fresh function, including the current environment and pin.
      const app = createCloudApp({ database: db.store, env: { ...env }, sendMail })
      const request = new Request(origin + '/api/' + route, {
        method: !payload ? 'GET' : route === 'workspace' ? 'PUT' : 'POST',
        headers: { origin, 'x-teamour': 'app', 'content-type': 'application/json', cookie, ...headers },
        body: payload && JSON.stringify(payload),
      })
      const response = await app(request)
      assert.equal(response.status, status, request.method + ' ' + route)
      assert.match(response.headers.get('cache-control'), /no-store/)
      if (status === 429) assert.equal(response.headers.get('retry-after'), '60')
      if (response.headers.has('set-cookie')) {
        cookie = response.headers.get('set-cookie').split(';')[0]
        privateValues.add(cookie.split('=')[1])
      }
      const data = await response.json()
      if (!response.ok) checkPrivacy(data)
      return data
    }
  }
  async function verify(api) {
    await api('verify-email', {})
    const token = new URL(mail.shift().url).hash.split('=')[1]
    privateValues.add(token)
    await api('confirm-email', { token })
  }
  async function owner(name) {
    const api = device()
    const user = account(name)
    const { userId, data } = await api('register', user)
    await api('admin', undefined, 403)
    await api('site-admin', undefined, 403)
    await verify(api)
    const { siteReference } = await api('admin')
    assert.match(siteReference, /^[a-f0-9]{64}$/)
    for (const value of [name, user.email, user.password, userId, data.spaces[0].id, siteReference])
      privateValues.add(value)
    return { api, user, userId, siteReference }
  }
  function checkPrivacy(data) {
    const text = JSON.stringify(data)
    for (const value of privateValues) assert.ok(!text.includes(value), 'Data privat masuk ke ringkasan')
    assert.ok(!/"(?:email|name|users|projects|token|siteReference|serviceId|password)":/i.test(text))
  }
  return { db, device, owner, verify, env, checkPrivacy, privateValues }
}

test('Hanya akun terverifikasi yang ditunjuk dapat mengelola pendaftaran lintas ruang', async (t) => {
  const { device, owner, env, checkPrivacy, privateValues } = await fixture(t)
  const admin = await owner('Dina')
  const other = await owner('Rudi')
  const guest = device()
  const { api, userId, siteReference } = admin
  assert.notEqual(siteReference, other.siteReference)
  await guest('site-admin', undefined, 401)
  await api('site-admin', undefined, 403)
  env.TEAMOUR_SITE_ADMIN_ID = siteReference + 'x'
  await api('site-admin', undefined, 403)
  assert.ok(!(await api('session')).accountInfo.siteAdmin)
  env.TEAMOUR_SITE_ADMIN_ID = siteReference
  const session = await api('session')
  assert.equal(session.accountInfo.siteAdmin, true)
  assert.ok(!JSON.stringify(session).includes(siteReference))
  assert.ok(!(await other.api('session')).accountInfo.siteAdmin)
  await other.api('site-admin', undefined, 403)

  const initial = await api('teamour?route=site-admin')
  checkPrivacy(initial)
  assert.deepEqual(initial.stats, {
    workspaces: 2,
    accounts: 2,
    verified: 2,
    suspended: 0,
    sessions: 2,
    backedUpToday: 2,
    openTickets: 0,
    siteTickets: 0,
    aiUsed: 0,
  })
  const { revision, paused, changedAt } = initial.registration
  assert.equal(paused, false)
  assert.equal(changedAt, null)
  assert.equal(typeof revision, 'string')
  const pause = { userId, paused: true, revision, confirm: 'JEDA' }
  await guest('site-admin', pause, 401)
  await other.api('site-admin', { ...pause, userId: other.userId }, 403)
  await api('site-admin', pause, 403, { origin: 'https://lain.example.org' })
  await api('site-admin', { ...pause, userId: other.userId }, 409)
  await api('site-admin', { ...pause, confirm: 'BUKA' }, 400)
  await api('site-admin', { ...pause, paused: 'true' }, 400)
  assert.deepEqual((await api('site-admin')).registration, initial.registration)
  assert.deepEqual(await api('site-admin', pause), { ok: true })

  const config = await guest('config')
  checkPrivacy(config)
  checkPrivacy(await guest('health'))
  assert.equal(config.registration, 'closed')
  const applicant = account('Sari')
  await guest('register', applicant, 403)
  const login = device()
  assert.equal((await login('login', other.user)).userId, other.userId)
  const message = 'Isi tiket privat dari tim kedua.'
  privateValues.add(message)
  await login('support', { userId: other.userId, topic: 'Akun', message })
  const current = await api('site-admin')
  checkPrivacy(current)
  assert.equal(current.stats.openTickets, 1)
  assert.equal(current.stats.sessions, 3)
  assert.equal(current.stats.workspaces, 2)
  assert.equal(current.registration.paused, true)
  assert.ok(Number.isSafeInteger(current.registration.changedAt))
  assert.notEqual(current.registration.revision, revision)

  const resume = { userId, paused: false, revision: current.registration.revision, confirm: 'BUKA' }
  await api('site-admin', { ...resume, revision }, 409)
  await api('site-admin', { ...resume, confirm: 'JEDA' }, 400)
  env.TEAMOUR_SITE_ADMIN_ID = other.siteReference
  await api('site-admin', undefined, 403)
  await api('site-admin', resume, 403)
  assert.ok(!(await api('session')).accountInfo.siteAdmin)
  assert.equal((await other.api('session')).accountInfo.siteAdmin, true)
  assert.equal((await guest('config')).registration, 'closed')
  const reopen = { ...resume, userId: other.userId }
  env.TEAMOUR_SIGNUPS_PER_HOUR = '0'
  assert.equal((await other.api('site-admin')).registration.canChange, false)
  await other.api('site-admin', reopen, 403)
  delete env.TEAMOUR_SIGNUPS_PER_HOUR
  assert.equal((await other.api('site-admin')).registration.canChange, true)
  assert.deepEqual(await other.api('site-admin', reopen), { ok: true })
  assert.equal((await guest('config')).registration, 'public')
  await guest('register', applicant)
  assert.equal((await other.api('site-admin')).stats.workspaces, 3)
})

test('Peralihan pemilik ruang tidak memindahkan peran admin situs', async (t) => {
  const { device, owner, verify, env, privateValues, checkPrivacy } = await fixture(t)
  const { api, siteReference, userId } = await owner('Tania')
  env.TEAMOUR_SITE_ADMIN_ID = siteReference
  const { data } = await api('session')
  const space = data.spaces[0]
  const user = account('Nina')
  const member = { id: 'nina', name: user.name, email: user.email, role: 'Member', capacity: 20 }
  space.users.push(member)
  const name = 'Proyek internal'
  space.projects.push({
    id: 'internal',
    name,
    description: '',
    manager: userId,
    members: [userId],
    status: 'Aktif',
    priority: 'Sedang',
    start: '2026-12-01',
    due: '2026-12-07',
    milestones: [],
  })
  await api('workspace', { userId, revision: data.revision, space })
  const invite = await api('invite', { id: member.id, email: member.email })
  const token = new URL(invite.url).hash.split('=')[1]
  const { revision } = (await api('site-admin')).registration
  await api('site-admin', { userId, paused: true, revision, confirm: 'JEDA' })
  const next = device()
  assert.equal((await next('config')).registration, 'closed')
  await next('register', { email: member.email, password: user.password, token })
  await verify(next)
  await next('admin', undefined, 403)
  await next('site-admin', undefined, 403)
  for (const value of [token, name, user.name, user.email]) privateValues.add(value)
  const summary = await api('site-admin')
  checkPrivacy(summary)
  assert.equal(summary.stats.accounts, 2)
  assert.equal(summary.stats.workspaces, 1)

  const latest = (await api('session')).data
  const update = latest.spaces[0]
  update.users.find((u) => u.id === userId).role = 'Project Manager'
  update.users.find((u) => u.id === member.id).role = 'Owner'
  const saved = await api('workspace', { userId, revision: latest.revision, space: update })
  assert.ok(saved.accountInfo.siteAdmin)
  await api('admin', undefined, 403)
  await api('site-admin')
  await api(
    'site-admin',
    { userId, paused: false, revision: summary.registration.revision, confirm: 'BUKA' },
    200,
  )
  const replacement = (await next('admin')).siteReference
  assert.match(replacement, /^[a-f0-9]{64}$/)
  assert.notEqual(replacement, siteReference)
  assert.ok(!(await next('session')).accountInfo.siteAdmin)
  await next('site-admin', undefined, 403)
})

test('Admin situs mengelola akses dan menjawab laporan khusus tanpa membaca ruang atau tiket tim', async (t) => {
  const { db, owner, env, device, checkPrivacy, privateValues } = await fixture(t)
  const { api, userId, siteReference } = await owner('Yani')
  const member = await owner('Andi')
  env.TEAMOUR_SITE_ADMIN_ID = siteReference
  const request = { userId: member.userId }
  assert.ok((await member.api('session')).accountInfo.siteHelp)
  await member.api('site-accounts/list', request, 403)
  await member.api('site-audit', undefined, 403)
  await member.api('site-inbox/list', request, 403)
  const message = 'Saya ingin mengakhiri semua sesi.'
  privateValues.add(message)
  await member.api('site-support', { ...request, category: 'Akun', message, blocked: true })
  // Simulate a previous installation whose support table predates rating timestamps.
  await db.pool.query('ALTER TABLE teamour_private.site_support DROP COLUMN rated_at')
  await createCloudStore(db.pool).init()
  assert.equal((await api('site-support/list', { userId })).total, 0)
  const initial = await api('site-admin')
  checkPrivacy(initial)
  assert.equal(initial.stats.siteTickets, 1)
  assert.equal(initial.support.pending, 1)
  assert.equal(initial.support.blocked, 1)
  assert.equal(initial.support.average, null)
  assert.equal(initial.support.rated, 0)
  assert.equal(initial.trend.length, 30)
  assert.equal(initial.trend.at(-1).opened, 1)
  assert.equal(initial.trend.at(-1).answered, 0)
  assert.equal(initial.trend.at(-1).rated, 0)
  assert.equal(initial.trend.at(-1).backups, 2)
  assert.equal(initial.trend.at(-7).backups, 0)
  assert.equal(initial.trend.at(-8).backups, null)
  const {
    rows: [ticket],
  } = await api('site-inbox/list', { userId, closed: false, blockedOnly: true })
  assert.equal(ticket.category, 'Akun')
  assert.equal(ticket.sender, member.user.name)
  assert.equal(ticket.rating, null)
  assert.equal(ticket.at, initial.support.oldestAt)
  assert.ok(!JSON.stringify(ticket).includes(member.user.email))
  const reply = 'Kami akan mengakhiri semua sesi Anda.'
  privateValues.add(reply)
  const vote = { ...request, id: ticket.id, rating: 5 }
  await member.api('site-support', vote, 409)
  await member.api('site-inbox', { ...request, id: ticket.id, reply }, 403)
  await api('site-inbox', { userId, id: ticket.id, reply })
  assert.equal((await member.api('site-support/list', request)).rows[0].reply, reply)
  await api('site-support', { ...vote, userId }, 404)
  assert.deepEqual(await member.api('site-support', vote), { ok: true })
  await member.api('site-support', { ...vote, rating: 1 }, 409)
  const answered = await api('site-admin')
  checkPrivacy(answered)
  assert.equal(answered.support.blocked, 0)
  assert.equal(answered.support.pending, 0)
  assert.equal(answered.support.closed, 1)
  assert.equal(answered.support.rated, 1)
  assert.equal(answered.support.average, 5)
  assert.deepEqual(answered.support.distribution, [0, 0, 0, 0, 1])
  assert.equal(answered.trend.at(-1).answered, 1)
  assert.equal(answered.trend.at(-1).rated, 1)
  assert.equal(answered.support.oldestAt, null)
  assert.ok(Number.isFinite(answered.support.medianMinutes))
  const users = await api('site-accounts/list', { userId, offset: 0, query: '' })
  assert.equal(users.total, 2)
  const other = users.rows.find((r) => !r.self)
  assert.equal(other.id, ticket.reference)
  assert.equal(other.sessions, 1)
  assert.ok(!JSON.stringify(users).includes(member.user.email))
  assert.equal((await api('site-accounts/list', { userId, query: ticket.reference })).total, 1)
  const action = {
    userId,
    target: other.id,
    action: 'logout',
    reason: 'Berdasarkan permintaan pemilik akun',
    confirm: 'KELUARKAN',
  }
  await api('site-accounts', { ...action, confirm: 'YA' }, 400)
  await api('site-accounts', { ...action, target: users.rows.find((r) => r.self).id }, 403)
  await api('site-accounts', action)
  assert.equal(await member.api('session'), null)
  await api('site-accounts', { ...action, action: 'suspend', confirm: 'TANGGUHKAN' })
  const retry = device()
  await retry('login', member.user, 403)
  await api('site-accounts', { ...action, action: 'restore', confirm: 'PULIHKAN' })
  await retry('login', member.user)
  assert.deepEqual(
    (await api('site-audit')).rows.map((r) => r.action),
    ['restore', 'suspend', 'logout'],
  )
  assert.equal((await api('site-admin')).stats.siteTickets, 0)
})

test('Cadangan manual memerlukan konfirmasi admin dan hanya melengkapi hari UTC yang belum tersimpan', async (t) => {
  const { db, owner, env, device } = await fixture(t)
  const { api, userId, siteReference, user } = await owner('Karina')
  const other = await owner('Agus')
  env.TEAMOUR_SITE_ADMIN_ID = siteReference
  const action = { userId, confirm: 'CADANGKAN' }
  const workspace = await db.store.findEmail(user.email)
  const otherWorkspace = await db.store.findEmail(other.user.email)
  const savedAt = async () =>
    (
      await db.pool.query('SELECT saved_at FROM teamour_private.backups WHERE workspace_id = $1', [
        workspace,
      ])
    ).rows[0].saved_at
  const original = await savedAt()
  await db.pool.query('UPDATE teamour_private.backups SET day = day - 1 WHERE workspace_id = $1', [
    otherWorkspace,
  ])
  await api('site-maintenance', undefined, 404)
  await device()('site-maintenance', action, 401)
  await other.api('site-maintenance', { ...action, userId: other.userId }, 403)
  await api('site-maintenance', action, 403, { origin: 'https://lain.example.org' })
  await api('site-maintenance', { ...action, userId: other.userId }, 409)
  await api('site-maintenance', { ...action, confirm: 'YA' }, 400)
  assert.equal((await api('site-admin')).stats.backedUpToday, 1)
  assert.deepEqual(await api('site-maintenance', action), { saved: 1 })
  assert.equal((await api('site-admin')).stats.backedUpToday, 2)
  await api('site-maintenance', action, 429)
  const expire = () =>
    db.pool.query("UPDATE teamour_private.throttle SET expires_at = expires_at - interval '61 seconds'")
  await expire()
  assert.deepEqual(await api('site-maintenance', action), { saved: 0 })
  assert.deepEqual(await savedAt(), original)

  // A session revoked between initial authorization and the transaction must not trigger a backup.
  await expire()
  await db.pool.query('UPDATE teamour_private.backups SET day = day - 2 WHERE workspace_id = $1', [
    otherWorkspace,
  ])
  const backup = db.store.siteBackup
  t.mock.method(db.store, 'siteBackup', async (options) => {
    await db.store.mutate(workspace, async (record) => {
      record.runtime.sessions = []
      return { record }
    })
    return backup(options)
  })
  await api('site-maintenance', action, 401)
  assert.equal((await db.store.siteStats()).backedUpToday, 1)
})

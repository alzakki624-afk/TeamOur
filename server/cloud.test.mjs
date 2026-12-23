import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createCloudApp } from './cloud.mjs'
import { testStore } from './cloud-fixture.mjs'

const base = 'https://teamour.example.org'
const password = () => randomBytes(24).toString('base64url')
const link = (item) => new URL(item.url).hash.split('=')[1]
const account = (name) => ({
  email: name.toLowerCase() + '@example.org',
  password: password(),
  name,
  workspace: 'Tim ' + name,
  type: 'Umum',
})

function device(options) {
  let cookie = ''
  return async (route, payload, status = 200, headers = {}) => {
    // A fresh function instance for every request. Only PostgreSQL carries state.
    const api = createCloudApp(options)
    const response = await api(
      new Request(base + '/api/' + route, {
        method: !payload ? 'GET' : route === 'workspace' ? 'PUT' : 'POST',
        headers: {
          origin: base,
          'x-teamour': 'app',
          'content-type': 'application/json',
          cookie,
          ...headers,
        },
        body: payload && JSON.stringify(payload),
      }),
    )
    const data = await response.json()
    assert.equal(response.status, status, route + ' ' + (data?.error || ''))
    assert.match(response.headers.get('cache-control'), /no-store/)
    if (response.headers.has('set-cookie')) {
      const value = response.headers.get('set-cookie')
      assert.match(value, /HttpOnly/)
      assert.match(value, /Secure/)
      cookie = value.split(';')[0]
    }
    return data
  }
}

test('Cloud memberikan petunjuk sebelum Neon terpasang dan membatasi akses pratinjau', async () => {
  const api = device({ env: {} })
  assert.equal((await api('config')).issue, 'database_missing')
  await api('health', undefined, 503)
  assert.equal((await device({ env: { VERCEL_ENV: 'preview' } })('config')).issue, 'preview_disabled')
  assert.equal((await device({ env: { TEAMOUR_SETUP_CODE: 'test' } })('config')).issue, 'setup_code')
})

test('Pendaftaran umum, isolasi dua tim, verifikasi, undangan sekali pakai dan pemulihan lintas perangkat', async (t) => {
  const db = await testStore()
  t.after(db.close)
  const sent = []
  const env = { CRON_SECRET: password(), GMAIL_USER: 'test@example.org' }
  const options = {
    database: db.store,
    env,
    sendMail: async (message) => {
      sent.push(message)
    },
  }
  const a = device(options),
    b = device(options),
    other = device(options),
    guest = device(options)
  const cfg = await a('teamour?route=config')
  assert.deepEqual(cfg, {
    ready: true,
    registration: 'public',
    ai: false,
    mail: true,
    push: true,
    backup: true,
    scheduledBackup: true,
  })
  assert.equal(await a('session'), null)
  const owner = account('Dina')
  await a('register', owner, 403, { origin: 'https://other.example.org' })
  const first = await a('register', owner)
  const second = await b('register', account('Rudi'))
  await b('register', { ...owner, email: owner.email.toUpperCase() }, 409)
  assert.equal((await a('session')).userId, first.userId)
  assert.equal((await b('session')).userId, second.userId)
  await other('login', owner)
  await other('admin', undefined, 403)
  await a('verify-email', {})
  assert.equal(sent[0].purpose, 'verify')
  const verify = { token: link(sent.shift()) }
  await guest('confirm-email', verify)
  await guest('confirm-email', verify, 400)
  const snapshot = await other('session')
  assert.equal(snapshot.accountInfo.operator, true)
  const revision = snapshot.data.revision
  const space = snapshot.data.spaces[0]
  const userId = snapshot.userId
  const member = { id: 'nina', name: 'Nina', email: 'nina@example.org', role: 'Member', capacity: 8 }
  space.users.push(member)
  const saved = await other('workspace', { space, revision, userId })
  await a('workspace', { space, revision, userId }, 409)
  assert.equal((await a('session')).data.revision, saved.data.revision)
  assert.deepEqual(
    await a('teamour?route=session&user=' + userId + '&revision=' + saved.data.revision),
    { unchanged: true },
  )
  assert.doesNotMatch(JSON.stringify(await b('session')), /Dina|Nina/)
  const invite = await a('invite', { id: member.id, email: member.email, deliver: true })
  assert.equal(invite.status.delivery, 'accepted')
  assert.equal(sent.shift().url, invite.url)
  const paused = device({ ...options, env: { ...env, TEAMOUR_SIGNUPS_PER_HOUR: '0' } })
  assert.equal((await paused('config')).registration, 'closed')
  await paused('register', account('Baru'), 403)
  const signup = { email: member.email, password: password(), token: link(invite) }
  const joined = await paused('register', signup)
  await guest('login', { email: signup.email, password: signup.password })
  assert.equal(joined.data.spaces[0].id, space.id)
  await b('register', signup, 400)
  await guest('admin', undefined, 403)
  await guest('support', { topic: 'Asisten', userId: joined.userId, message: 'Kolom pesan tertutup.' })
  assert.equal((await other('teamour?route=admin')).tickets[0].name, 'Nina')
  assert.equal((await b('support')).tickets.length, 0)
  await b('request-reset', { email: owner.email })
  const reset = { token: link(sent.shift()), password: password() }
  await guest('reset-password', reset)
  await guest('reset-password', reset, 400)
  assert.equal(await a('session'), null)
  assert.equal(await other('session'), null)
  await a('login', owner, 401)
  assert.equal((await a('login', { email: owner.email, password: reset.password })).userId, first.userId)
  await a('logout', {})
  assert.equal(await a('session'), null)
  await a('backup', undefined, 401)
  assert.equal(
    (await a('backup', undefined, 200, { authorization: 'Bearer ' + env.CRON_SECRET })).ok,
    true,
  )
})

test('Ruang tunggal dengan kode opsional tetap mendukung undangan setelah pendaftaran ditutup', async (t) => {
  const db = await testStore()
  t.after(db.close)
  const env = { TEAMOUR_SETUP_CODE: password() }
  const api = device({ env, database: db.store })
  const owner = account('Dina')
  assert.equal((await api('config')).registration, 'private')
  await api('register', owner, 403)
  await api('register', { ...owner, setupCode: env.TEAMOUR_SETUP_CODE })
  assert.equal((await api('config')).registration, 'closed')
  await api('register', { ...account('Sita'), setupCode: env.TEAMOUR_SETUP_CODE }, 409)
  assert.equal((await api('health')).scheduledBackup, false)
  await api('request-reset', { email: owner.email }, 503)
  await api('request-reset', { email: 'other@example.org' }, 503)
})

test('AI daring hanya untuk email terverifikasi dan menghitung kuota lintas instans', async (t) => {
  const db = await testStore()
  t.after(db.close)
  const key = password()
  const messages = []
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(new URL(url).origin, 'https://api.dattioai.com')
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'deepseek-v4-pro' }] })
    assert.equal(init.headers.Authorization, 'Bearer ' + key)
    calls++
    return Response.json({
      model: 'deepseek-v4-pro',
      choices: [{ message: { content: 'Jawaban dari pengujian.' } }],
    })
  })
  const env = { DATTIO_API_KEY: key, TEAMOUR_CHAT_PER_ACCOUNT: '1' }
  const api = device({
    env,
    database: db.store,
    sendMail: async (message) => {
      messages.push(message)
    },
  })
  const init = await api('register', account('Mira'))
  const query = {
    revision: init.data.revision,
    messages: [{ role: 'user', content: 'Bagaimana cara menyiapkan laporan?' }],
  }
  await api('chat', query, 403)
  assert.equal(calls, 0)
  await api('verify-email', {})
  await api('confirm-email', { token: link(messages.shift()) })
  query.revision = (await api('session')).data.revision
  assert.equal((await api('chat', { ...query, legacy: true })).text, 'Jawaban dari pengujian.')
  const { data, userId } = await api('session')
  const space = data.spaces[0]
  space.description = 'Perubahan setelah satu pesan'
  const changed = await api('workspace', { space, revision: data.revision, userId })
  query.revision = changed.data.revision
  await api('chat', query, 429)
  assert.equal(calls, 1)
})

test('Kunci lama memakai satu alamat dari server, termasuk saat otorisasi ditolak', async (t) => {
  const db = await testStore()
  t.after(db.close)
  const key = password()
  const mail = []
  const api = device({
    database: db.store,
    env: { DATTIO_API_KEY: key, DATTIO_LEGACY: '1' },
    sendMail: async (message) => {
      mail.push(message)
    },
  })
  await api('register', account('Sari'))
  await api('verify-email', {})
  await api('confirm-email', { token: link(mail.shift()) })
  const { revision } = (await api('session')).data
  const urls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    urls.push(url)
    assert.equal(init.redirect, 'error')
    if (url.endsWith('/models')) {
      assert.equal(init.headers, undefined)
      return Response.json({ data: [{ id: 'deepseek-v4-pro' }] })
    }
    assert.equal(init.headers.Authorization, 'Bearer ' + key)
    if (urls.length === 3) return new Response('private details', { status: 401 })
    return Response.json({
      model: 'deepseek-v4-pro',
      choices: [{ message: { content: '391' } }],
    })
  })
  const payload = { revision, legacy: false, messages: [{ role: 'user', content: '17 x 23?' }] }
  assert.equal((await api('chat-models', { revision })).models[0].available, true)
  const failure = await api('chat', payload, 503)
  assert.match(failure.error, /alamat API/)
  assert.doesNotMatch(failure.error, /private details/)
  assert.equal(urls.length, 3)
  assert.equal((await api('chat', payload)).text, '391')
  const host = 'https://bandelbanget.xyz/v1'
  assert.deepEqual(urls, [
    host + '/models',
    host + '/models',
    host + '/chat/completions',
    host + '/models',
    host + '/chat/completions',
  ])
})

test('Email lambat tidak mengunci ruang dan kegagalan kirim tidak mengaktifkan tautan', async (t) => {
  const db = await testStore()
  t.after(db.close)
  const started = Promise.withResolvers()
  const finish = Promise.withResolvers()
  let pending
  const deviceOptions = {
    env: {},
    database: db.store,
    sendMail: async (message) => {
      pending = message
      started.resolve()
      await finish.promise
      return false
    },
  }
  const api = device(deviceOptions)
  const user = account('Sari')
  const initial = await api('register', user)
  const verification = api('verify-email', {}, 503)
  await started.promise
  let timer
  try {
    const space = initial.data.spaces[0]
    space.description = 'Perubahan tetap tersimpan'
    const write = api('workspace', { space, userId: initial.userId, revision: initial.data.revision })
    const changed = await Promise.race([
      write,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('Penyimpanan terkunci oleh email')), 3500)
      }),
    ])
    assert.equal(changed.data.spaces[0].description, space.description)
  } finally {
    clearTimeout(timer)
    finish.resolve()
    await verification
  }
  await api('confirm-email', { token: link(pending) }, 400)
  assert.equal((await api('session')).accountInfo.verifiedAt, undefined)
  const visitor = device({
    ...deviceOptions,
    sendMail: async (m) => {
      pending = m
      return true
    },
  })
  await visitor('login', user)
  await visitor('verify-email', {})
  await visitor('confirm-email', { token: link(pending) })
  assert.ok((await visitor('session')).accountInfo.verifiedAt)
})

test('Batas akses terpisah per email, menolak permintaan besar dan memberi waktu tunggu saat database sibuk', async (t) => {
  const db = await testStore()
  t.after(db.close)
  const app = createCloudApp({ env: {}, database: db.store, sendMail: async () => true })
  const request = (route, payload) =>
    app(
      new Request(base + '/api/' + route, {
        method: 'POST',
        headers: { origin: base, 'x-teamour': 'app', 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    )
  const credentials = account('Tia')
  for (let i = 0; i < 3; i++)
    assert.equal((await request('request-reset', { email: credentials.email })).status, 200)
  const throttled = await request('request-reset', { email: credentials.email.toUpperCase() })
  assert.equal(throttled.status, 429)
  assert.equal(throttled.headers.get('retry-after'), '60')
  assert.equal((await request('request-reset', { email: 'other@example.org' })).status, 200)
  assert.equal((await request('register', { name: 'N'.repeat(32769) })).status, 413)
  assert.equal((await request('unknown', {})).status, 404)
  const busy = createCloudApp({
    env: {},
    database: {
      init: async () => {
        throw Error('sensitive error')
      },
    },
  })
  const result = await busy(new Request(base + '/api/session'))
  assert.equal(result.status, 503)
  assert.equal(result.headers.get('retry-after'), '5')
  assert.doesNotMatch(await result.text(), /sensitive/)
})

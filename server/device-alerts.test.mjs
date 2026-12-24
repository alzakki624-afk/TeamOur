import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deviceAlerts } from './device-alerts.mjs'

const user = { id: 'ri', role: 'Owner' }
const account = { id: 'ri', until: Date.UTC(2030, 1, 1) }
const config = {
  TEAMOUR_PUSH_PUBLIC: 'public-test',
  TEAMOUR_PUSH_PRIVATE: 'private-test',
  TEAMOUR_PUSH_CONTACT: 'mailto:test@example.org',
}
const subscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/contoh',
  keys: { auth: 'a'.repeat(22), p256dh: 'b'.repeat(87) },
}
const registration = { subscription, zone: 'Asia/Jakarta', userId: 'ri' }
const change = {
  id: 'event',
  userId: 't',
  kind: 'Tugas',
  recipients: ['ri'],
  readBy: [],
  text: 'Isi privat',
}
const now = new Date('2026-12-23T04:00:00Z')

test('Pendaftaran perangkat dibatasi ke akun aktif dan layanan yang didukung', () => {
  const me = { ...account }
  const disabled = deviceAlerts(new Map(), {})
  assert.equal(disabled.settings(me, user).available, false)
  assert.throws(() => disabled.settings(me, user, registration))
  const alerts = deviceAlerts(new Map(), config)
  assert.throws(() => alerts.settings(me, user, { ...registration, userId: 'lain' }))
  assert.throws(() =>
    alerts.settings(me, user, {
      ...registration,
      subscription: { ...subscription, endpoint: 'https://example.org/abc' },
    }),
  )
  assert.throws(() => alerts.settings(me, user, { ...registration, zone: 'tidak ada' }))
  const saved = alerts.settings(me, user, registration)
  assert.deepEqual(saved, { available: true, enabled: true, publicKey: 'public-test' })
  assert.equal(alerts.settings(me, user, { userId: 'ri', subscription: null }).enabled, false)
})

test('Kabar perangkat memperhatikan jam tenang, bisu, penerima, pengulangan dan akhir sesi', async () => {
  const me = { ...account }
  const calls = []
  const alerts = deviceAlerts(new Map([['me', me]]), config, async (...args) => calls.push(args))
  alerts.settings(me, user, registration)
  const emit = (event = change, options = {}, date = now) =>
    alerts.notify(
      { events: [] },
      { events: [event], users: [{ ...user, notifications: options }] },
      date,
    )
  await emit(change, { quietStart: 21, quietEnd: 7 }, new Date('2026-12-23T16:00:00Z'))
  await emit(change, { muted: ['Tugas'] })
  await emit({ ...change, recipients: [] })
  await emit({ ...change, simulated: true })
  await emit({ ...change, readBy: ['ri'] })
  assert.equal(calls.length, 0)
  await emit()
  await emit()
  assert.equal(calls.length, 1)
  assert.equal(calls[0][1], null)
  me.until = 1
  await emit(change, {}, new Date(+now + 60000))
  assert.equal(calls.length, 1)
})
test('Langganan usang dibersihkan dan kegagalan tidak menggagalkan penyimpanan pekerjaan', async () => {
  const me = { ...account }
  const alerts = deviceAlerts(new Map([['me', me]]), config, async () => {
    throw { statusCode: 410 }
  })
  alerts.settings(me, user, registration)
  await alerts.notify({ events: [] }, { users: [user], events: [change] }, now)
  assert.equal(alerts.settings(me, user).enabled, false)
})

test('Pengiriman lokal membekukan daftar penerima dan melewati sesi atau langganan yang berubah', async () => {
  const sessions = new Map()
  const calls = []
  const gate = Promise.withResolvers()
  const alerts = deviceAlerts(sessions, config, async ({ endpoint }) => {
    calls.push(endpoint)
    await gate.promise
  })
  function register(key, suffix = key) {
    const session = sessions.get(key) ?? { ...account }
    sessions.set(key, session)
    const endpoint = subscription.endpoint + suffix
    alerts.settings(session, user, { ...registration, subscription: { ...subscription, endpoint } })
    return endpoint
  }
  const endpoints = Array.from({ length: 12 }, (_, i) => register(i))
  const emit = (date) => alerts.notify({ events: [] }, { users: [user], events: [change] }, date)
  const first = emit(now)
  const retry = emit(new Date(+now + 1000))
  const reserved = [...sessions.values()].map((session) => session.push.last)
  const started = calls.length
  sessions.delete(8)
  register(9, 'baru')
  sessions.get(10).until = +now
  register('terlambat')
  gate.resolve()
  await Promise.all([first, retry])
  assert.deepEqual(reserved, Array(endpoints.length).fill(+now))
  assert.ok(started > 0 && started <= 8)
  assert.deepEqual(calls, [...endpoints.slice(0, 8), endpoints[11]])
})

test('Pengiriman cloud menunggu komit dan menandai waktu pengiriman sebelum antrean diproses', async () => {
  const session = { ...account }
  const queue = [],
    calls = []
  const alerts = deviceAlerts(new Map([['s', session]]), config, async (...args) => calls.push(args))
  alerts.settings(session, user, registration)
  const emit = () =>
    alerts.notify({ events: [] }, { users: [user], events: [change] }, now, (job) => queue.push(job))
  await emit()
  await emit()
  assert.equal(queue.length, 1)
  assert.equal(calls.length, 0)
  await queue[0].send()
  assert.equal(calls.length, 1)
})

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

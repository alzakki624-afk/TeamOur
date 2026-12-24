import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test, { after, before, beforeEach } from 'node:test'
import { requireThat } from './access.mjs'
import { testStore } from './cloud-fixture.mjs'
import { siteSupport, supportMetrics, supportSchema } from './site-support.mjs'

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
  assert.deepEqual(page.rows, [
    { id, at, reference: sender, ...request, blocked: false, rating: null, ratedAt: null },
  ])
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

test('Migrasi berulang mempertahankan laporan lama tanpa membagikan nama', async () => {
  // Model a pre-rating installation inside this test's in-memory database.
  const legacy = supportSchema.replaceAll('teamour_private.', 'legacy.')
  await db.pool.query('CREATE SCHEMA legacy; ' + legacy.split('ALTER TABLE')[0])
  await db.pool.query(
    `INSERT INTO legacy.site_support (account_id, category, message, reply, closed_at)
     VALUES ($1, 'Akun', 'Tiket lama', 'Sudah dijawab', statement_timestamp())`,
    [sender],
  )
  await db.pool.query(legacy)
  await db.pool.query(legacy)
  const { rows } = await db.pool.query(
    'SELECT message, reply, blocked, blocked_sender, rating, rated_at FROM legacy.site_support',
  )
  assert.deepEqual(rows, [
    {
      message: 'Tiket lama',
      reply: 'Sudah dijawab',
      blocked: false,
      blocked_sender: null,
      rating: null,
      rated_at: null,
    },
  ])
})

test('Hanya kendala yang ditandai pelapor menampilkan nama kepada admin situs', async () => {
  await assert.rejects(run(sender, 'POST', { ...request, blocked: 'true' }), { status: 400 })
  await assert.rejects(run(admin, 'GET', { blockedOnly: 1 }), { status: 400 })
  await run(sender, 'POST', { ...request, blocked: false, sender: 'Nama palsu' })
  await run(sender, 'POST', { ...request, blocked: true, sender: 'Nama palsu' })
  const current = await run(admin)
  assert.equal(current.total, 2)
  assert.equal(current.rows.find((item) => !item.blocked).sender, undefined)
  const flagged = await run(admin, 'GET', { blockedOnly: true })
  assert.equal(flagged.total, 1)
  const [ticket] = flagged.rows
  assert.equal(ticket.blocked, true)
  assert.equal(ticket.sender, 'Nama privat')
  const personal = await run(sender, 'GET', { blockedOnly: true })
  assert.equal(personal.total, 1)
  assert.equal(personal.rows[0].sender, undefined)
  assert.equal((await run(peer, 'GET', { blockedOnly: true })).total, 0)
  await run(admin, 'POST', { id: ticket.id, reply })
  assert.equal((await run(admin, 'GET', { blockedOnly: true })).total, 0)
  const closed = await run(admin, 'GET', { closed: true, blockedOnly: true })
  assert.equal(closed.rows[0].sender, 'Nama privat')
  await db.store.mutate('team', async (record) => {
    record.state.space.users[1].name = 'nama@example.org'
    return { record }
  })
  await run(peer, 'POST', { ...request, blocked: true })
  const masked = await run(admin, 'GET', { blockedOnly: true })
  assert.equal(masked.total, 1)
  assert.equal(masked.rows[0].sender, undefined)
  assert.doesNotMatch(JSON.stringify(masked), /example.org/)
})

test('Hanya pelapor dapat memberi satu nilai bulat 1 sampai 5 setelah jawaban', async () => {
  await run(sender, 'POST', request)
  const [{ id }] = (await run(sender)).rows
  const vote = { id, rating: 4 }
  await assert.rejects(run(sender, 'POST', vote), { status: 409 })
  await run(admin, 'POST', { id, reply })
  for (const rating of [0, 6, 2.5, '4', true, null])
    await assert.rejects(run(sender, 'POST', { id, rating }), { status: 400 })
  await assert.rejects(run(sender, 'POST', { id: 'invalid', rating: 1 }), { status: 400 })
  await assert.rejects(run(sender, 'POST', { id: randomUUID(), rating: 3 }), { status: 404 })
  await assert.rejects(run(peer, 'POST', { ...vote, accountId: sender }), { status: 404 })
  await assert.rejects(run(admin, 'POST', vote), { status: 403 })
  const attempts = await Promise.allSettled([run(sender, 'POST', vote), run(sender, 'POST', vote)])
  assert.deepEqual(attempts.find((r) => r.status === 'fulfilled').value, { ok: true })
  assert.equal(attempts.find((r) => r.status === 'rejected').reason.status, 409)
  await assert.rejects(run(sender, 'POST', { id, rating: 2 }), { status: 409 })
  const [rated] = (await run(sender)).rows
  assert.equal(rated.rating, 4)
  assert.ok(Number.isSafeInteger(rated.ratedAt) && rated.ratedAt >= rated.closedAt)
  assert.deepEqual((await run(admin, 'GET', { closed: true })).rows, [rated])
  assert.equal((await run(peer)).total, 0)
})

test('Ringkasan hanya memuat jumlah, distribusi, waktu dan kategori tanpa data pribadi', async () => {
  const categories = ['Akun', 'Sinkronisasi', 'Notifikasi', 'Asisten', 'Lainnya']
  const byCategory = categories.map((category) => ({ category, total: 0, blocked: 0 }))
  const { trend: empty, ...initial } = await supportMetrics(db.pool)
  assert.equal(empty.length, 30)
  assert.ok(empty.every((d) => d.opened === 0 && d.answered === 0 && d.rated === 0))
  assert.deepEqual(initial, {
    pending: 0,
    blocked: 0,
    closed: 0,
    rated: 0,
    average: null,
    distribution: [0, 0, 0, 0, 0],
    newestAt: null,
    oldestAt: null,
    medianMinutes: null,
    byCategory,
  })
  await db.pool.query(
    `INSERT INTO teamour_private.site_support
       (account_id, category, message, blocked, created_at, closed_at, reply, rating, rated_at)
     SELECT $1, category, 'Pesan privat', blocked, created,
            created + minutes * interval '1 minute',
            CASE WHEN minutes IS NOT NULL THEN 'Jawaban privat' END, rating,
            CASE WHEN rating IS NOT NULL THEN statement_timestamp() END
     FROM (VALUES
       ('Akun', true, '2026-03-10 00:00Z'::timestamptz, NULL::int, NULL::smallint),
       ('Akun', false, '2026-03-11 00:00Z', NULL, NULL),
       ('Notifikasi', false, '2026-03-12 00:00Z', NULL, NULL),
       ('Akun', true, '2026-03-01 00:00Z', 2, 5),
       ('Asisten', false, '2026-03-02 00:00Z', 8, 1),
       ('Lainnya', false, '2026-03-03 00:00Z', 12, 3),
       ('Notifikasi', false, '2026-03-04 00:00Z', 100, NULL)
     ) tickets(category, blocked, created, minutes, rating)`,
    [sender],
  )
  byCategory[0].total = 2
  byCategory[0].blocked = 1
  byCategory[2].total = 1
  const { trend, ...summary } = await supportMetrics(db.pool)
  assert.equal(trend.at(-1).rated, 3)
  assert.deepEqual(summary, {
    pending: 3,
    blocked: 1,
    closed: 4,
    rated: 3,
    average: 3,
    distribution: [1, 0, 1, 0, 1],
    newestAt: Date.parse('2026-03-12T00:00:00Z'),
    oldestAt: Date.parse('2026-03-10T00:00:00Z'),
    medianMinutes: 10,
    byCategory,
  })
})

test('Tren 30 hari memakai tanggal UTC setiap kejadian, termasuk jawaban atas laporan lama', async (t) => {
  await db.pool.query("SET TIME ZONE 'Asia/Bangkok'")
  t.after(() => db.pool.query('RESET TIME ZONE'))
  const day = 86400000
  const today = Math.floor(Date.now() / day) * day
  const start = today - 29 * day
  const iso = (time) => new Date(time).toISOString()
  await db.pool.query(
    `INSERT INTO teamour_private.site_support
       (account_id, category, message, created_at, closed_at, reply, rating, rated_at)
     SELECT $1, 'Akun', 'Pesan privat', opened, answered,
            CASE WHEN answered IS NOT NULL THEN 'Jawaban privat' END,
            CASE WHEN rated IS NOT NULL THEN 5 END, rated
     FROM (VALUES
       ($2::timestamptz, $3::timestamptz, $4::timestamptz),
       ($3, $4, $5), ($5, NULL, NULL), ($5, NULL, NULL)
     ) events(opened, answered, rated)`,
    [sender, iso(start - 1), iso(start), iso(today - 1), iso(today)],
  )
  // An infrequently updated workspace can retain older snapshots after others aged out.
  await db.pool.query(
    `INSERT INTO teamour_private.backups (workspace_id, day, state)
     VALUES ('team', $1::date - 6, '{}'::jsonb), ('team', $1::date - 7, '{}'::jsonb)`,
    [iso(today).slice(0, 10)],
  )
  const { trend } = await supportMetrics(db.pool)
  const expected = Array.from({ length: 30 }, (_, index) => ({
    day: iso(start + index * day).slice(0, 10),
    opened: 0,
    answered: 0,
    rated: 0,
    backups: index < 23 ? null : 0,
  }))
  expected[0].opened = 1
  expected[0].answered = 1
  expected[23].backups = 1
  expected[28].answered = 1
  expected[28].rated = 1
  expected[29].opened = 2
  expected[29].rated = 1
  expected[29].backups = 2
  assert.deepEqual(trend, expected)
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

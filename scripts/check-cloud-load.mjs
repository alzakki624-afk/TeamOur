import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempDisposableSync, realpathSync, writeFileSync, unlinkSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import pg from 'pg'
import { createCloudStore } from '../server/cloud-store.mjs'
import { createCloudApp } from '../server/cloud.mjs'
import { testStore } from '../server/cloud-fixture.mjs'

const poolSize = 6
const options = new Set(process.argv.slice(2))
for (const option of options)
  if (!['--postgres', '--one-room'].includes(option)) throw Error('Gunakan --postgres atau --one-room.')
const count = options.has('--one-room') ? 1 : 30
const size = 600 / count
const origin = 'https://teamour.invalid'
const list = (n, factory) => Array.from({ length: n }, (_, i) => factory(i))

// Seed only the in-memory test database or a new local cluster. Never reuse deployment settings.
async function seed(store, n) {
  const id = 'team-' + n
  const revision = randomUUID()
  const users = list(size, (i) => ({
    id: id + '-user-' + i,
    name: 'Pengguna ' + i,
    email: id + '-' + i + '@example.invalid',
    role: i === 0 ? 'Owner' : 'Member',
    capacity: 40,
  }))
  const project = {
    id: id + '-project',
    name: 'Peluncuran ' + n,
    description: '',
    priority: 'Sedang',
    manager: users[0].id,
    status: 'Aktif',
    milestones: [],
    members: users.map((u) => u.id),
    start: '2026-12-01',
    due: '2026-12-31',
  }
  const tasks = list(24, (i) => ({
    id: id + '-task-' + i,
    projectId: project.id,
    title: 'Persiapan ' + i,
    description: 'Cocokkan pesanan dengan catatan pengiriman dan tandai hasil pemeriksaan.',
    assignee: users[1 + (i % (size - 1))].id,
    reviewer: users[0].id,
    priority: 'Sedang',
    hours: 2,
    start: project.start,
    due: project.due,
    status: 'Belum mulai',
    required: true,
    progress: 0,
    deps: [],
    milestone: '',
    updated: Date.now(),
    comments: [],
  }))
  const space = {
    id,
    name: 'Tim ' + n,
    description: '',
    type: 'Umum',
    users,
    projects: [project],
    tasks,
    events: [],
    evidence: [],
    risks: {},
    cancelled: [],
  }
  const accounts = users.map(({ id, email }) => ({ id, email, serviceId: randomUUID() }))
  const clients = users.map((user) => ({
    team: id,
    user: user.id,
    revision,
    token: randomBytes(32).toString('base64url'),
  }))
  const until = Date.now() + 3600000
  const sessions = clients.map((c) => [
    createHash('sha256').update(c.token).digest('hex'),
    { id: c.user, until },
  ])
  await store.mutate(
    id,
    async () => ({
      record: { state: { space, accounts, revision, invites: [] }, runtime: { sessions } },
    }),
    { create: true },
  )
  return clients
}

function request(client, write = false) {
  const { user, token, revision } = client
  const headers = {
    'x-teamour': 'app',
    'content-type': 'application/json',
    origin,
    cookie: 'teamour_session=' + token,
  }
  if (!write) {
    const params = new URLSearchParams({ user, revision, personal: '' })
    return new Request(origin + '/api/session?' + params, { headers })
  }
  const space = structuredClone(client.snapshot)
  space.users.find((u) => u.id === user).bio = 'Catatan ' + user
  return new Request(origin + '/api/workspace', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ space, userId: user, revision }),
  })
}

async function measure(store) {
  const teams = []
  for (let n = 0; n < count; n++) teams.push(await seed(store, n))
  const clients = list(count * size, (i) => teams[i % count][Math.floor(i / count)])
  const handler = createCloudApp({ env: {}, database: store })
  const report = []
  async function wave(label, users, rounds = 1, write = false) {
    const elapsed = [],
      status = {}
    const batches = []
    for (let round = 0; round < rounds; round++) {
      const prepared = users.map((c) => request(c, write))
      const start = performance.now()
      const results = await Promise.all(
        prepared.map(async (req, i) => {
          const response = await handler(req)
          const body = await response.json()
          // Include time in the local queue, starting at the same instant for a whole wave.
          elapsed.push(performance.now() - start)
          status[response.status] = (status[response.status] || 0) + 1
          return { client: users[i], code: response.status, body }
        }),
      )
      batches.push(...results)
    }
    elapsed.sort((a, b) => a - b)
    const percentile = (p) => Number(elapsed[Math.ceil(elapsed.length * p) - 1].toFixed(1))
    const row = {
      skenario: label,
      serentak: users.length,
      permintaan: elapsed.length,
      p50_ms: percentile(0.5),
      p95_ms: percentile(0.95),
      maks_ms: percentile(1),
      status,
    }
    report.push(row)
    console.log(JSON.stringify(row))
    return batches
  }
  function checkFull(row) {
    const { client, code, body } = row
    assert.equal(code, 200, body?.error)
    assert.equal(body.userId, client.user)
    assert.equal(body.data.spaces.length, 1)
    const space = body.data.spaces[0]
    assert.equal(space.id, client.team)
    assert.equal(space.tasks.length, 24)
    assert.ok(space.tasks.every((task) => task.projectId === client.team + '-project'))
    assert.ok(space.users.every((u) => u.id.startsWith(client.team + '-user-')))
    return space
  }
  const warmup = await handler(request(clients[0]))
  assert.equal(warmup.status, 200)
  assert.deepEqual(await warmup.json(), { unchanged: true })
  for (const n of [10, 50, 100, 300, 600]) {
    const rows = await wave('Tanpa perubahan', clients.slice(0, n), 3)
    for (const row of rows) {
      assert.equal(row.code, 200, row.body?.error)
      assert.deepEqual(row.body, { unchanged: true })
    }
  }
  const writers = clients.slice(0, count * 4)
  for (const client of writers) client.revision = ''
  for (const row of await wave('Baca awal', writers)) {
    row.client.snapshot = checkFull(row)
    row.client.revision = row.body.data.revision
  }
  const edits = await wave('Simpan versi sama', writers, 1, true)
  const winners = new Set()
  const retry = []
  for (const [first] of teams) {
    const group = edits.filter((e) => e.client.team === first.team)
    const ok = group.filter((e) => e.code === 200)
    const conflicts = group.filter((e) => e.code === 409)
    assert.equal(ok.length, 1, 'Harus ada satu versi tersimpan per ruang.')
    assert.equal(conflicts.length, 3, 'Tiga penyunting lain harus melihat konflik.')
    assert.notEqual(ok[0].body.data.revision, ok[0].client.revision)
    checkFull(ok[0])
    winners.add(ok[0].client.user)
    retry.push(conflicts[0].client)
  }
  for (const row of await wave('Perubahan baru', clients)) {
    const space = checkFull(row)
    const saved = space.users.filter((u) => u.bio)
    assert.equal(saved.length, 1)
    assert.ok(winners.has(saved[0].id))
    assert.equal(saved[0].bio, 'Catatan ' + saved[0].id)
    row.client.revision = row.body.data.revision
    row.client.snapshot = space
  }
  for (const row of await wave('Simpan ulang sesudah muat', retry, 1, true)) {
    const space = checkFull(row)
    assert.equal(space.users.filter((u) => u.bio).length, 2)
    assert.equal(space.users.find((u) => u.id === row.client.user).bio, 'Catatan ' + row.client.user)
    assert.ok(space.users.some((u) => winners.has(u.id) && u.bio === 'Catatan ' + u.id))
  }
  console.log(
    'Lulus. ' +
      clients.length +
      ' sesi uji, ' +
      teams.length +
      ' ruang, ' +
      report.reduce((sum, r) => sum + r.permintaan, 0) +
      ' permintaan terukur.',
  )
}

// Local-only option. Never accept a connection URL or reuse a database service.
async function postgres() {
  assert.equal(process.platform, 'win32', 'Pengujian PostgreSQL asli ini memerlukan Windows.')
  const bin = 'C:/Program Files/PostgreSQL/18/bin'
  const host = '127.0.0.1'
  const user = 'u' + randomBytes(10).toString('hex')
  const password = randomBytes(32).toString('hex')
  const base = realpathSync(tmpdir())
  const tmp = mkdtempDisposableSync(join(base, 'teamour-qa-'))
  const dir = join(tmp.path, 'db')
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) =>
      /^(SystemRoot|SystemDrive|ComSpec|PATH|windir|TEMP|TMP|USERPROFILE|APPDATA|LOCALAPPDATA|USERNAME|ProgramFiles)$/i.test(
        k,
      ),
    ),
  )
  const run = (name, args) =>
    execFileSync(join(bin, name + '.exe'), args, {
      encoding: 'utf8',
      windowsHide: true,
      env,
      stdio: name === 'pg_ctl' ? 'ignore' : 'pipe',
    })
  const ctl = (...args) => run('pg_ctl', ['-D', dir, '-w', '-t', '45', ...args])
  let pool
  try {
    const passFile = join(tmp.path, 'setup.tmp')
    writeFileSync(passFile, password + '\n', { mode: 0o600, flag: 'wx' })
    try {
      run('initdb', [
        '-D',
        dir,
        '-A',
        'scram-sha-256',
        '-U',
        user,
        '--no-locale',
        '-E',
        'UTF8',
        '--pwfile=' + passFile,
      ])
    } finally {
      unlinkSync(passFile)
    }
    const probe = createServer()
    probe.listen(0, host)
    await once(probe, 'listening')
    const { port } = probe.address()
    await new Promise((resolve) => probe.close(resolve))
    ctl('-l', join(tmp.path, 'postgres.log'), '-o', '-h ' + host + ' -p ' + port, 'start')
    pool = new pg.Pool({
      user,
      password,
      host,
      port,
      database: 'postgres',
      ssl: false,
      max: poolSize,
      idleTimeoutMillis: 5000,
      connectionTimeoutMillis: 8000,
    })
    const verification = await pool.query(
      "SELECT current_setting('server_version') AS version, current_user AS who",
    )
    assert.ok(verification.rows[0].who === user, 'Klaster uji tidak dikenali.')
    console.log(
      'PostgreSQL lokal ' +
        verification.rows[0].version +
        ', maksimum ' +
        poolSize +
        ' koneksi, sesi disiapkan tanpa proses masuk.',
    )
    await measure(createCloudStore(pool))
  } finally {
    await pool?.end()
    if (existsSync(join(dir, 'postmaster.pid'))) ctl('-m', 'fast', 'stop')
    const resolved = realpathSync(tmp.path)
    assert.ok(
      resolved === tmp.path &&
        dirname(resolved) === base &&
        basename(resolved).startsWith('teamour-qa-'),
    )
    assert.ok(!existsSync(join(dir, 'postmaster.pid')))
    tmp.remove()
  }
}
if (options.has('--postgres')) await postgres()
else {
  const db = await testStore()
  try {
    console.log('PGlite lokal, satu koneksi, sesi disiapkan tanpa proses masuk.')
    await measure(db.store)
  } finally {
    await db.close()
  }
}

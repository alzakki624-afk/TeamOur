import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { start } from '../server/main.mjs'
import { restoreSnapshot, saveSnapshot } from '../server/snapshots.mjs'
import { validateArchiveSpace } from '../src/validation.ts'
import { today } from '../src/model.ts'

const credentials = { email: 'uji@example.org', password: randomBytes(20).toString('hex') }
const member = {
  id: 'member',
  role: 'Member',
  name: 'Penguji',
  email: 'tugas@example.org',
  capacity: 24,
}
const project = {
  id: 'work',
  name: 'Pengukuran',
  description: '',
  priority: 'Sedang',
  status: 'Aktif',
  milestones: [],
  start: today(),
  due: today(14),
}
const folder = await mkdtemp(join(tmpdir(), 'teamour-load-'))

function client(origin) {
  let cookie = ''
  return async function call(resource, payload) {
    const started = performance.now()
    const response = await fetch(origin + '/api/' + resource, {
      method: payload ? (resource === 'workspace' ? 'PUT' : 'POST') : 'GET',
      headers: {
        Cookie: cookie,
        Origin: origin,
        'X-TeamOur': 'app',
        'Content-Type': 'application/json',
      },
      body: payload ? JSON.stringify(payload) : undefined,
    })
    const value = await response.json()
    const ms = performance.now() - started
    if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
    const conflict = response.status === 409 && resource === 'workspace'
    assert.ok(response.ok || conflict, resource + ' ' + (value?.error ?? response.status))
    return { value, ms, conflict }
  }
}

function task(id, owner) {
  return {
    id,
    title: 'Pekerjaan ' + id,
    description: '',
    projectId: project.id,
    assignee: member.id,
    reviewer: owner,
    priority: 'Sedang',
    hours: 1,
    start: project.start,
    due: project.due,
    status: 'Belum mulai',
    required: true,
    progress: 0,
    deps: [],
    milestone: '',
    updated: Date.now(),
    comments: [],
  }
}
function p95(times) {
  return +times.sort((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1].toFixed(2)
}
const close = (server) => new Promise((resolve) => server.close(resolve))
async function bootstrap() {
  const { server, origin, setup } = await start({ port: 0, directory: folder })
  try {
    const owner = client(origin)
    const {
      value: { userId, data },
    } = await owner('register', {
      token: setup,
      ...credentials,
      name: 'Pemilik',
      workspace: 'Uji lokal',
      type: 'Usaha',
    })
    const space = data.spaces[0]
    space.users.push(member)
    space.projects.push({ ...project, manager: userId, members: [userId, member.id] })
    await owner('workspace', { userId, space, revision: data.revision })
    const {
      value: { url },
    } = await owner('invite', { id: member.id })
    const token = new URL(url).hash.split('=')[1]
    await client(origin)('register', {
      token,
      email: member.email,
      password: randomBytes(20).toString('hex'),
    })
    return JSON.parse(await readFile(await saveSnapshot(folder), 'utf8'))
  } finally {
    await close(server)
  }
}

async function stage(original, parallel, size) {
  const snapshot = structuredClone(original)
  const seed = snapshot.space
  const userId = seed.users[0].id
  const at = Date.now() - 1000
  for (let i = 0; i < size; i++) {
    const id = 'sample-' + i
    seed.tasks.push({ ...task(id, userId), progress: 100, status: 'Terverifikasi', verifiedAt: at + 1 })
    seed.evidence.push({
      id: 'e-' + i,
      taskId: id,
      userId: member.id,
      reviewer: userId,
      at,
      reviewedAt: at + 1,
      type: 'Dokumen',
      description: 'Catatan uji',
      url: 'https://example.org/' + i,
      status: 'Diterima',
    })
  }
  const source = join(folder, 'stage-' + parallel + '.json')
  await writeFile(source, JSON.stringify(snapshot), { mode: 0o600 })
  const directory = join(folder, 'data-' + parallel)
  await restoreSnapshot(source, directory)
  const { server, origin } = await start({ port: 0, directory })
  try {
    const clients = Array.from({ length: parallel }, () => client(origin))
    for (const call of clients) await call('login', credentials)
    let peak = process.memoryUsage.rss(),
      conflicts = 0,
      retries = 0
    const read = [],
      write = [],
      expected = new Set(seed.tasks.map((t) => t.id))
    const sample = () => (peak = Math.max(peak, process.memoryUsage.rss()))
    const get = async (call) => {
      const { value, ms } = await call('session')
      read.push(ms)
      sample()
      return value.data
    }
    const save = async (call, data, id) => {
      const space = data.spaces[0]
      space.tasks.push(task(id, userId))
      const { ms, conflict } = await call('workspace', { userId, revision: data.revision, space })
      write.push(ms)
      sample()
      return conflict
    }
    for (let n = 0; n < 5; n++) {
      const copies = await Promise.all(clients.map(get))
      const round = await Promise.all(
        clients.map(async (call, i) => {
          const id = 'add-' + n + '-' + i
          expected.add(id)
          return (await save(call, copies[i], id)) ? { id, call } : null
        }),
      )
      for (const missed of round.filter(Boolean)) {
        conflicts++
        const updated = await get(missed.call)
        retries++
        assert.equal(await save(missed.call, updated, missed.id), false)
      }
    }
    const final = (await get(clients[0])).spaces[0]
    validateArchiveSpace(final)
    assert.equal(final.tasks.length, expected.size)
    assert.deepEqual(new Set(final.tasks.map((t) => t.id)), expected)
    assert.deepEqual(final.evidence, seed.evidence)
    return {
      parallel,
      initialTasks: size,
      evidence: size,
      reads: read.length,
      writes: write.length,
      readP95ms: p95(read),
      writeP95ms: p95(write),
      peakRssMiB: +(peak / 1048576).toFixed(1),
      conflicts,
      retries,
      finalTasks: final.tasks.length,
      lostTasks: [...expected].filter((id) => !final.tasks.some((task) => task.id === id)).length,
      duplicateEvidence: final.evidence.length - new Set(final.evidence.map((e) => e.id)).size,
    }
  } finally {
    await close(server)
  }
}

try {
  const original = await bootstrap()
  const results = []
  for (const [parallel, size] of [
    [1, 25],
    [2, 100],
    [4, 250],
  ])
    results.push(await stage(original, parallel, size))
  console.log(
    JSON.stringify(
      {
        runs: results,
        scope:
          'Sesi pemilik paralel pada loopback. RSS proses klien dan server. Konflik diulang berurutan.',
      },
      null,
      2,
    ),
  )
} finally {
  await rm(folder, { recursive: true, force: true })
}

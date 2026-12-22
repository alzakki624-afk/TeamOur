import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { start } from './main.mjs'

const password = () => randomBytes(24).toString('base64url')
function browser(origin) {
  let cookie = ''
  return async (path, payload, status = 200) => {
    const res = await fetch(origin + '/api/' + path, {
      method: payload ? (path === 'workspace' ? 'PUT' : 'POST') : 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-TeamOur': 'app',
        Origin: origin,
        Cookie: cookie,
      },
      body: payload && JSON.stringify(payload),
    })
    const result = await res.json()
    assert.equal(res.status, status, path + ' ' + (result?.error ?? ''))
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0]
    return result
  }
}
function update(snapshot, change) {
  const space = structuredClone(snapshot.data.spaces[0])
  change(space)
  return { space, revision: snapshot.data.revision, userId: snapshot.userId }
}
test('two sessions, invitations, project isolation, optimistic conflicts and persistence', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'teamour-test-'))
  const service = await start({ port: 0, directory })
  let server = service.server
  const stop = () => new Promise((resolve) => server.close(resolve))
  t.after(async () => {
    await stop()
    await rm(directory, { recursive: true, force: true })
  })
  const owner = browser(service.origin)
  const member = browser(service.origin)
  const ownerLogin = { email: 'sari@example.org', password: password() }
  const initial = await owner('register', {
    ...ownerLogin,
    token: service.setup,
    name: 'Sari',
    workspace: 'Roti',
    type: 'Usaha',
  })
  const id = initial.userId
  const user = { id: 'test', name: 'Ali', role: 'Member', capacity: 20, email: 'ali@example.org' }
  const project = {
    name: 'Roti',
    description: '',
    manager: id,
    status: 'Aktif',
    milestones: [],
    priority: 'Sedang',
    start: '2026-12-01',
    due: '2026-12-07',
  }
  const before = await owner(
    'workspace',
    update(initial, (s) => {
      s.users.push(user)
      s.projects.push(
        { ...project, id: 'visible', members: [id, user.id] },
        { ...project, id: 'private', members: [id] },
      )
      s.tasks.push({
        id: 'job',
        projectId: 'visible',
        title: 'Siapkan adonan',
        description: '',
        assignee: user.id,
        reviewer: id,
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
      })
    }),
  )
  assert.deepEqual(before.pending, [user.id])
  const invite = async () => new URL((await owner('invite', { id: user.id })).url).hash.split('=')[1]
  const credentials = { email: user.email, password: password() }
  const cancelled = await invite()
  await owner('invite', { id: user.id, cancel: true })
  await member('register', { ...credentials, token: cancelled }, 400)
  const activation = { ...credentials, token: await invite() }
  const joined = await member('register', activation)
  await member('register', activation, 400)
  await member('invite', { id: user.id }, 403)
  assert.deepEqual(
    joined.data.spaces[0].projects.map((p) => p.id),
    ['visible'],
  )
  await member(
    'workspace',
    update(joined, (s) => (s.users[1].role = 'Project Manager')),
    403,
  )
  const change = update(joined, (s) =>
    Object.assign(s.tasks[0], { status: 'Dikerjakan', progress: 50, updated: Date.now() }),
  )
  await member('workspace', change)
  await member('workspace', change, 409)
  await owner(
    'workspace',
    update(before, (s) => (s.name = 'Nama lama')),
    409,
  )
  const current = await owner('session')
  assert.equal(current.data.spaces[0].tasks[0].progress, 50)
  assert.equal(current.data.spaces[0].projects.length, 2)
  assert.deepEqual(current.pending, [])
  await member('logout', {})
  assert.equal(await member('session'), null)
  await member('workspace', change, 401)
  await stop()
  const restart = await start({ port: 0, directory })
  server = restart.server
  assert.equal(restart.setup, null)
  const again = await browser(restart.origin)('login', credentials)
  assert.equal(again.userId, user.id)
  assert.equal(again.data.spaces[0].tasks[0].progress, 50)
})

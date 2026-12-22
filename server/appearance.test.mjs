import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { start } from './main.mjs'
import { encodeAdaptive, parseAdaptive } from '../src/appearance.ts'

function device(origin) {
  let cookie = ''
  return async (path, payload, status = 200) => {
    const response = await fetch(origin + '/api/' + path, {
      method: payload ? (path === 'workspace' ? 'PUT' : 'POST') : 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-TeamOur': 'app',
        Origin: origin,
        Cookie: cookie,
      },
      body: payload && JSON.stringify(payload),
    })
    const result = await response.json()
    assert.equal(response.status, status, path + ' ' + (result?.error ?? ''))
    if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
    return result
  }
}

test('Tampilan akun mengikuti perangkat kedua tanpa mengubah ruang atau terlihat di akun lain', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'teamour-appearance-'))
  const { server, origin, setup } = await start({ port: 0, directory })
  t.after(async () => {
    await new Promise((done) => server.close(done))
    await rm(directory, { recursive: true, force: true })
  })
  const owner = device(origin)
  const mobile = device(origin)
  const computer = device(origin)
  const initial = await owner('register', {
    email: 'sari@example.org',
    password: randomUUID(),
    token: setup,
    name: 'Sari',
    workspace: 'Acara',
    type: 'Organisasi',
  })
  const space = initial.data.spaces[0]
  const member = { id: 'eka', name: 'Eka', role: 'Member', capacity: 20, email: 'eka@example.org' }
  space.users.push(member)
  await owner('workspace', { space, revision: initial.data.revision, userId: initial.userId })
  const token = (await owner('invite', { id: member.id })).url.split('=')[1]
  const login = { email: member.email, password: randomUUID() }
  await mobile('register', { ...login, token })
  const first = await computer('login', login)
  assert.equal(first.appearance, undefined)
  const update = {
    revision: 0,
    mode: 'tinted',
    reading: encodeAdaptive({
      ...parseAdaptive(''),
      face: 'aptos-display',
      sidebar: 'right',
      favorite: 'reports',
      mobileMenu: 'left',
      glassTone: 'dark',
      blur: 35,
      light: 90,
      contrast: 110,
      opacity: 42,
    }),
    labels: { reports: 'Perkembangan' },
  }
  const payload = { userId: member.id, spaceId: space.id, update }
  await device(origin)('appearance', payload, 401)
  await owner('appearance', payload, 403)
  await mobile('appearance', { ...payload, spaceId: 'luar' }, 403)
  for (const changes of [
    { mode: 'bad' },
    { reading: 'bad' },
    { reading: update.reading.replace(':35:', ':999:') },
    { labels: { dashboard: 'Laporan' } },
    { labels: { settings: 'Ubah' } },
  ]) {
    await mobile('appearance', { ...payload, update: { ...update, ...changes } }, 400)
  }
  const saved = await mobile('appearance', payload)
  assert.deepEqual(saved, { ...update, revision: 1 })
  const query =
    'session?' +
    new URLSearchParams({
      revision: first.data.revision,
      user: member.id,
      personal: first.personalRevision,
    })
  const mirrored = await computer(query)
  assert.deepEqual(mirrored.appearance, saved)
  assert.deepEqual(first.data, mirrored.data)
  await computer('appearance', payload, 409)
  const changed = await computer('appearance', { ...payload, update: { ...saved, mode: 'clear' } })
  const check = await owner('session')
  assert.equal(check.appearance, undefined)
  assert.equal(JSON.stringify(check).includes('Perkembangan'), false)
  const draft = check.data.spaces[0]
  draft.name = 'Acara bulanan'
  await owner('workspace', { space: draft, revision: check.data.revision, userId: initial.userId })
  assert.deepEqual((await mobile('session')).appearance, changed)
})

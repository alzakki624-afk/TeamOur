import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { Readable } from 'node:stream'
import { createTeamHandler } from './team-handler.mjs'

async function transfer({ cloud = true, suspended = false } = {}) {
  const origin = 'https://teamour.example.org'
  const token = randomBytes(32).toString('base64url')
  const key = createHash('sha256').update(token).digest('hex')
  const space = {
    id: 'tim',
    name: 'Tim',
    description: '',
    type: 'Umum',
    users: [
      { id: 'dina', name: 'Dina', email: 'dina@example.org', role: 'Owner', capacity: 20 },
      { id: 'nina', name: 'Nina', email: 'nina@example.org', role: 'Member', capacity: 20 },
    ],
    projects: [],
    tasks: [],
    events: [],
    evidence: [],
    risks: {},
  }
  const accounts = space.users.map(({ id, email }) => ({ id, email, serviceId: 'service-' + id }))
  accounts[0].verifiedAt = Date.now()
  if (suspended) accounts[1].suspendedAt = Date.now()
  const update = structuredClone(space)
  update.users[0].role = 'Project Manager'
  update.users[1].role = 'Owner'
  const payload = { space: update, userId: 'dina', revision: 'before' }
  const app = createTeamHandler({
    getOrigin: () => origin,
    initialState: { space, accounts, invites: [], revision: payload.revision },
    runtime: { sessions: [[key, { id: payload.userId, until: Date.now() + 60000 }]] },
    operatorId: accounts[0].serviceId,
    cloud: cloud ? { payload, push: {} } : undefined,
  })
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(payload))]), {
    method: 'PUT',
    url: '/api/workspace',
    headers: {
      host: new URL(origin).host,
      origin,
      cookie: 'teamour_session=' + token,
      'content-type': 'application/json',
      'x-teamour': 'app',
    },
  })
  let status, result
  await app.handler(req, {
    setHeader() {},
    writeHead(code) {
      status = code
    },
    end(body) {
      result = JSON.parse(body)
    },
  })
  return { status, result, state: app.snapshot().state }
}

test('Akun yang ditangguhkan tidak dapat menerima kepemilikan', async () => {
  const { status, state } = await transfer({ suspended: true })
  assert.equal(status, 403)
  assert.equal(state.revision, 'before')
  assert.equal(state.space.users.find((u) => u.role === 'Owner').id, 'dina')
})

test('Cloud langsung mencabut status operator pemilik lama meski pemilik baru belum verifikasi', async () => {
  const { status, result, state } = await transfer()
  assert.equal(status, 200, result.error)
  assert.equal(state.space.users.find((u) => u.role === 'Owner').id, 'nina')
  assert.equal(result.accountInfo.operator, false)
})

test('Operator server mandiri tetap ditentukan oleh konfigurasi setelah alih kepemilikan', async () => {
  const { status, result } = await transfer({ cloud: false })
  assert.equal(status, 200, result.error)
  assert.equal(result.accountInfo.operator, true)
})

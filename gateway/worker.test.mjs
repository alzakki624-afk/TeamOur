import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import worker from './worker.mjs'

const origin = 'https://alzakki624-afk.github.io'
const message = { role: 'user', content: 'Apa warna langit?' }
function send(env, body = { messages: [message] }, from = origin, method = 'POST') {
  return worker.fetch(
    new Request('https://example.invalid/api/chat', {
      method,
      headers: { Origin: from, 'Content-Type': 'application/json', 'X-TeamOur': 'app' },
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    }),
    env,
  )
}

test('Asisten publik membatasi origin, menolak data berlebih dan tidak bergantung pada kunci dari klien', async () => {
  const preflight = await send({}, undefined, origin, 'OPTIONS')
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin)
  assert.equal((await send({}, undefined, 'https://example.org')).status, 403)
  assert.equal((await send({}, { messages: [message], token: 'client' })).status, 503)
  assert.equal(
    (
      await send(
        {},
        {
          messages: [message],
          attachments: [{ kind: 'image', dataUrl: 'https://example.org/test.jpg' }],
        },
      )
    ).status,
    400,
  )
  assert.equal((await send({}, { messages: [message], stats: { total: -1 } })).status, 400)
  assert.equal((await send({}, { messages: [message], other: 'a'.repeat(2700000) })).status, 400)
})

test('Chat demo memakai rahasia server dan membatasi enam permintaan per menit tanpa menyimpan isi pesan', async (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
  const env = {
    DB: {
      prepare: (query) => ({
        bind: (...args) => ({
          first: () => db.prepare(query).get(...args),
          run: () => db.prepare(query).run(...args),
        }),
      }),
    },
    DATTIO_API_KEY: 'unit-fixture-only',
    DATTIO_LEGACY: '1',
  }
  t.mock.method(Date, 'now', () => 1730000000000)
  const model = 'deepseek-v4-pro'
  const run = t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(new URL(url).hostname, 'bandelbanget.xyz')
    if (url.endsWith('/models')) return Response.json({ data: [{ id: model }] })
    assert.equal(opts.headers.Authorization, 'Bearer ' + env.DATTIO_API_KEY)
    return Response.json({ model, choices: [{ message: { content: 'Biru.' } }] })
  })
  for (let count = 0; count < 6; count++) {
    const r = await send(env)
    assert.equal(r.status, 200)
    assert.deepEqual(await r.json(), { model: 'DeepSeek V4 Pro', text: 'Biru.' })
  }
  assert.equal((await send(env)).status, 429)
  assert.equal(run.mock.calls.length, 12)
  assert.doesNotMatch(
    JSON.stringify(db.prepare('SELECT * FROM quota').all()),
    /unit-fixture|langit|Biru/,
  )
})

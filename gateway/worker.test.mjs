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

test('Chat memakai rahasia server dan membatasi enam permintaan per menit tanpa menyimpan isi pesan', async (t) => {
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
  const denied = await send(env)
  assert.equal(denied.status, 429)
  assert.ok(Number(denied.headers.get('Retry-After')) > 0)
  assert.equal(denied.headers.get('Access-Control-Expose-Headers'), 'Retry-After')
  assert.ok((await denied.json()).retryAt > Date.now())
  assert.equal(run.mock.calls.length, 12)
  assert.doesNotMatch(
    JSON.stringify(db.prepare('SELECT * FROM quota').all()),
    /unit-fixture|langit|Biru/,
  )
})

test('Status gerbang memisahkan konfigurasi dan ketersediaan tanpa memakai kuota', async () => {
  const health = (env, from = origin) =>
    worker.fetch(new Request('https://example.invalid/api/health', { headers: { Origin: from } }), env)
  const empty = await health({})
  assert.deepEqual(await empty.json(), { ok: true, chat: false })
  assert.equal(empty.headers.get('access-control-allow-origin'), origin)
  for (const from of ['http://localhost:5173', 'http://127.0.0.1:5195']) {
    assert.equal((await health({}, from)).headers.get('access-control-allow-origin'), from)
    assert.equal(
      (await send({}, undefined, from, 'OPTIONS')).headers.get('access-control-allow-origin'),
      from,
    )
  }
  assert.equal(
    (await health({}, 'https://example.org')).headers.has('access-control-allow-origin'),
    false,
  )
  assert.deepEqual(await (await health({ DB: {}, DATTIO_API_KEY: 'unit-fixture' })).json(), {
    ok: true,
    chat: true,
  })
})

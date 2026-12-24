import assert from 'node:assert/strict'
import test from 'node:test'
import { checkPublic } from '../scripts/check-public.mjs'

const production = 'https://teamour.vercel.app'
const pages = 'https://alzakki624-afk.github.io'
const flags = { mail: true, push: true, backup: true, scheduledBackup: true, pooled: true }
const config = { ...flags, ready: true, ai: true, registration: 'public', multiWorkspace: true }
const health = { ...flags, ok: true, chat: true }

function site(legacy = false) {
  const prefix = legacy ? '/TeamOur/' : '/'
  const home = (legacy ? pages : production) + prefix
  const calls = []
  const routes = new Map()
  function add(url, type, body, headers = {}) {
    routes.set(url, {
      body,
      headers: {
        'Content-Type': type,
        ...(!legacy && { 'X-Content-Type-Options': 'nosniff' }),
        ...headers,
      },
    })
  }
  add(
    home,
    'text/html; charset=utf-8',
    `<title>TeamOur</title><div id="root"></div>
    <script src="${prefix}assets/start-1.js"></script>
    <script type="module" src="./assets/main.js"></script>
    <link href="assets/main.css" rel="stylesheet">`,
    {
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
    },
  )
  add(
    home + 'assets/start-1.js',
    'text/javascript',
    legacy ? 'start()' : 'window.__TEAMOUR_SHARED__=true;window.__TEAMOUR_CLOUD__=true;',
  )
  add(home + 'assets/main.js', 'application/javascript', 'app()')
  add(home + 'assets/main.css', 'text/css', 'body {}')
  add(home + 'mark.svg', 'image/svg+xml', '<svg/>')
  add(home + 'preview-clear.webp', 'image/webp', 'preview')
  add(home + 'board-clear-phone.webp', 'image/webp', 'board')
  if (legacy) {
    add(
      'https://teamour.baku-hisap-part94.chatgpt.site/api/health',
      'application/json',
      JSON.stringify({ ok: true, chat: true }),
      { 'Access-Control-Allow-Origin': pages },
    )
  } else {
    for (const [name, data] of Object.entries({ config, health, session: null }))
      add(home + 'api/' + name, 'application/json', JSON.stringify(data), {
        'Cache-Control': 'private, no-store',
      })
  }

  async function request(target, options) {
    const url = String(target)
    calls.push(url)
    assert.equal(options.method, 'GET')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.ok(options.signal instanceof AbortSignal)
    assert.deepEqual(options.headers, legacy && !url.startsWith(home) ? { Origin: pages } : {})
    const route = routes.get(url)
    assert.ok(route, 'Permintaan di luar daftar')
    return new Response(route.body, { headers: route.headers, status: route.status })
  }
  return { routes, calls, request }
}

test('Pemeriksaan utama hanya membaca Vercel, seluruh aset awal dan tiga API tanpa masuk', async () => {
  const { request, calls, routes } = site()
  const result = await checkPublic(request)
  assert.deepEqual(calls, [...routes.keys()])
  assert.equal(result.site, production + '/')
  assert.equal(result.assets, 6)
  assert.match(result.digest, /^[\da-f]{64}$/)
  assert.equal(result.config, 'ok')
  assert.equal(result.health, 'ok')
  assert.equal(result.session, 'anonymous')
  assert.doesNotMatch(JSON.stringify(result), /registration|scheduledBackup|TEAMOUR/)
})

test('Pemeriksaan rilis memastikan keanggotaan lintas ruang aktif', async () => {
  const { request, routes } = site()
  routes.get(production + '/api/config').body = JSON.stringify({ ...config, multiWorkspace: false })
  await assert.rejects(checkPublic(request), /Keanggotaan lintas ruang/)
})

test('Mode pendaftaran sesuai pengaturan pemilik', async () => {
  for (const registration of ['private', 'closed']) {
    const { request, routes } = site()
    routes.get(production + '/api/config').body = JSON.stringify({ ...config, registration })
    await checkPublic(request)
  }
})

test('Pemeriksaan lama tetap dapat dipilih untuk GitHub Pages dan CORS gateway', async () => {
  const { request, calls, routes } = site(true)
  const result = await checkPublic(request, { legacy: true })
  assert.deepEqual(calls, [...routes.keys()])
  assert.equal(result.gateway, 'ok')
  routes.get(calls.at(-1)).headers['Access-Control-Allow-Origin'] = '*'
  await assert.rejects(checkPublic(request, { legacy: true }), /Origin/)
})

test('Pemeriksaan menolak aset dari luar situs sebelum mengirim permintaan', async () => {
  const { request, calls, routes } = site()
  routes.get(production + '/').body += '<script src="//external.invalid/assets/foreign.js"></script>'
  await assert.rejects(checkPublic(request), /asal aset/)
  assert.deepEqual(calls, [production + '/'])
})

test('Skrip konfigurasi saja tidak dapat menggantikan modul aplikasi', async () => {
  const { request, routes } = site()
  const page = routes.get(production + '/')
  page.body = page.body.replace(/<script type="module".*<\/script>/, '')
  await assert.rejects(checkPublic(request), /Modul aplikasi/)
})

test('Kesalahan layanan, header dan isi sensitif dilaporkan tanpa menampilkan respons', async () => {
  const secret = 'jangan-ditampilkan'
  for (const [path, change, expected] of [
    ['/', { 'Content-Security-Policy': "script-src 'unsafe-inline'" }, /Content-Security-Policy/],
    ['/', { 'X-Frame-Options': '' }, /X-Frame-Options/],
    ['/assets/start-1.js', { body: 'start()' }, /Mode Vercel/],
    ['/assets/main.js', { status: 404 }, /HTTP 404/],
    ['/assets/main.css', { 'Content-Type': 'text/css-invalid' }, /format/],
    ['/assets/main.js', { body: 'postgres://user:' + secret + '@database.invalid/db' }, /rahasia/],
    ['/api/config', { body: JSON.stringify({ ...config, ready: false }) }, /belum siap/],
    ['/api/config', { body: JSON.stringify({ ...config, registration: secret }) }, /pendaftaran/],
    ['/api/config', { body: JSON.stringify({ ...config, scheduledBackup: false }) }, /scheduledBackup/],
    ['/api/health', { body: JSON.stringify({ ...health, ok: false }) }, /belum siap/],
    ['/api/health', { body: JSON.stringify({ ...health, chat: false }) }, /percakapan/],
    ['/api/health', { body: JSON.stringify({ ...health, token: secret }) }, /Bidang API/],
    ['/api/config', { body: secret }, /JSON/],
    ['/api/config', { 'X-Content-Type-Options': '' }, /nosniff/],
    ['/api/health', { 'Cache-Control': 'public' }, /no-store/],
    ['/api/session', { 'Set-Cookie': 'session=' + secret }, /cookie/],
    ['/api/session', { body: JSON.stringify({ user: secret }) }, /anonim/],
  ]) {
    const { routes, request } = site()
    const route = routes.get(production + path)
    if ('body' in change || 'status' in change) Object.assign(route, change)
    else Object.assign(route.headers, change)
    await assert.rejects(checkPublic(request), (error) => {
      assert.match(error.message, expected)
      assert.ok(!String(error.stack).includes(secret) && !JSON.stringify(error).includes(secret))
      return true
    })
  }
})

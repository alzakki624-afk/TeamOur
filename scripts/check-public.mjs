#!/usr/bin/env node
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'

// The scheduled workflow downloads just this script. Keep it dependency-free.
const production = new URL('https://teamour.vercel.app/')
const pages = new URL('https://alzakki624-afk.github.io/TeamOur/')
const gateway = 'https://teamour.baku-hisap-part94.chatgpt.site/api/health'
const secrets =
  /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|postgres(?:ql)?:\/\/[^/\s]+:[^/\s]+@|\bsk-[\w-]{24,}/i
const formats = {
  css: /^text\/css$/i,
  js: /^(text|application)\/javascript$/i,
  webp: /^image\/webp$/i,
  svg: /^image\/svg\+xml$/i,
}

function checkPageHeaders(headers) {
  assert.ok(headers.get('X-Frame-Options') === 'DENY', 'Periksa X-Frame-Options')
  assert.ok(headers.get('Referrer-Policy') === 'no-referrer', 'Periksa Referrer-Policy')
  const policy = (headers.get('Content-Security-Policy') ?? '').split(';').map((s) => s.trim())
  for (const rule of ["script-src 'self'", "connect-src 'self'", "frame-ancestors 'none'"])
    assert.ok(policy.includes(rule), 'Periksa Content-Security-Policy ' + rule)
}

function checkCloud(config, health) {
  assert.ok(config?.ready === true && health?.ok === true, 'Layanan tim belum siap')
  assert.ok(['public', 'private', 'closed'].includes(config.registration), 'Periksa mode pendaftaran')
  assert.ok(config.ai === true && health.chat === true, 'Layanan percakapan belum siap')
  assert.ok(config.multiWorkspace === true, 'Keanggotaan lintas ruang belum siap')
  const flags = ['mail', 'push', 'backup', 'scheduledBackup', 'pooled']
  for (const key of flags)
    assert.ok(config[key] === true && health[key] === true, 'Periksa layanan ' + key)
  // Only known public fields are safe to expose. Never log the payload or unexpected keys.
  assert.ok(
    Object.keys(config).every((key) =>
      [...flags, 'ready', 'registration', 'ai', 'multiWorkspace'].includes(key),
    ) && Object.keys(health).every((key) => [...flags, 'ok', 'chat'].includes(key)),
    'Bidang API di luar konfigurasi publik',
  )
}

export async function checkPublic(request = fetch, { legacy = false } = {}) {
  const start = performance.now()
  const home = legacy ? pages : production
  async function read(target, format, label) {
    const isGateway = target === gateway
    const response = await request(target, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      headers: isGateway ? { Origin: home.origin } : {},
    })
    assert.equal(response.status, 200, label + ' HTTP ' + response.status)
    const headers = response.headers
    const type = headers.get('Content-Type')?.split(';')[0].trim()
    assert.ok(format.test(type), label + ' memiliki format yang salah')
    if (isGateway)
      assert.ok(
        headers.get('Access-Control-Allow-Origin') === home.origin,
        'Origin situs tidak diizinkan',
      )
    if (!legacy) {
      assert.ok(headers.get('X-Content-Type-Options') === 'nosniff', label + ' tanpa nosniff')
      if (target === home) checkPageHeaders(headers)
      if (target.pathname.startsWith('/api/')) {
        const cache = (headers.get('Cache-Control') ?? '').split(',').map((s) => s.trim())
        assert.ok(cache.includes('no-store'), label + ' tanpa no-store')
        assert.ok(!headers.has('Set-Cookie'), label + ' mengirim cookie ke pengunjung anonim')
      }
    }
    const bytes = Buffer.from(await response.arrayBuffer())
    assert.ok(bytes.length > 0, label + ' kosong')
    if (!target.pathname?.endsWith('.webp'))
      assert.ok(!secrets.test(bytes.toString()), label + ' berpotensi memuat rahasia')
    return bytes
  }
  async function json(target, label) {
    const bytes = await read(target, /^application\/json$/i, label)
    try {
      return JSON.parse(bytes.toString())
    } catch {
      assert.fail(label + ' bukan JSON yang valid')
    }
  }
  const document = await read(home, /^text\/html$/i, 'Halaman masuk')
  const html = document.toString()
  assert.ok(/<title>TeamOur\b/i.test(html), 'Judul aplikasi tidak ditemukan')
  assert.ok(/<div\s+id="root"/i.test(html), 'Elemen aplikasi tidak ditemukan')
  if (!legacy)
    assert.ok(
      /<script\b(?=[^>]*\btype=["']module["'])[^>]*\bsrc=["'](?:\.?\/)?assets\/[\w.-]+\.js["']/i.test(
        html,
      ),
      'Modul aplikasi tidak ditemukan',
    )
  const assets = []
  const links = /\b(?:src|href)=["']([^"']+\.(?:js|css))["']/g
  for (const [, path] of html.matchAll(links)) {
    const file = path.startsWith(home.pathname)
      ? path.slice(home.pathname.length)
      : path.replace(/^\.\//, '')
    assert.ok(/^assets\/[\w.-]+\.(?:js|css)$/.test(file), 'Periksa asal aset halaman')
    assets.push(file)
  }
  for (const type of ['js', 'css'])
    assert.ok(
      assets.some((file) => file.endsWith('.' + type)),
      'Aset ' + type + ' tidak ditemukan',
    )
  const files = new Set([...assets, 'mark.svg', 'preview-clear.webp', 'board-clear-phone.webp'])
  const hash = createHash('sha256').update(document)
  let cloud = false
  for (const file of files) {
    const ext = file.split('.').at(-1)
    const bytes = await read(new URL(file, home), formats[ext], 'Aset ' + ext)
    hash.update(bytes)
    if (file.startsWith('assets/start-') && file.endsWith('.js')) {
      const script = bytes.toString()
      cloud ||= script.includes('__TEAMOUR_SHARED__=true') && script.includes('__TEAMOUR_CLOUD__=true')
    }
  }
  if (legacy) {
    const status = await json(gateway, 'Gateway')
    assert.ok(status?.ok === true && status.chat === true, 'Gateway percakapan belum siap')
  } else {
    assert.ok(cloud, 'Mode Vercel belum aktif')
    const config = await json(new URL('/api/config', home), 'Konfigurasi')
    const health = await json(new URL('/api/health', home), 'Kesehatan')
    checkCloud(config, health)
    const session = await json(new URL('/api/session', home), 'Sesi')
    assert.ok(session === null, 'Sesi anonim berisi data')
  }
  return {
    at: new Date().toISOString(),
    site: home.href,
    assets: files.size,
    digest: hash.digest('hex'),
    elapsedMs: Math.round(performance.now() - start),
    ...(legacy ? { gateway: 'ok' } : { config: 'ok', health: 'ok', session: 'anonymous' }),
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      console.log(
        JSON.stringify(await checkPublic(fetch, { legacy: process.argv.includes('--legacy') })),
      )
      break
    } catch (error) {
      const message =
        error.code === 'ERR_ASSERTION' ? error.message : 'Gagal memuat layanan atau membaca respons.'
      console.error(new Date().toISOString(), 'Pemeriksaan', attempt, message)
      if (attempt === 2) process.exitCode = 1
      else await wait(20000)
    }
  }
}

#!/usr/bin/env node
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'

const home = new URL('https://alzakki624-afk.github.io/TeamOur/')
const gateway = 'https://teamour.baku-hisap-part94.chatgpt.site/api/health'

export async function checkPublic(request = fetch) {
  const start = performance.now()
  async function read(target, format, label) {
    const health = target === gateway
    const response = await request(target, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      headers: health ? { Origin: home.origin } : {},
    })
    assert.equal(response.status, 200, label + ' HTTP ' + response.status)
    assert.match(
      response.headers.get('Content-Type') ?? '',
      format,
      label + ' memiliki format yang salah',
    )
    if (health)
      assert.equal(
        response.headers.get('Access-Control-Allow-Origin'),
        home.origin,
        'Origin situs tidak diizinkan',
      )
    const bytes = Buffer.from(await response.arrayBuffer())
    assert.ok(bytes.length > 0, label + ' kosong')
    return bytes
  }
  const document = await read(home, /^text\/html/i, 'Halaman masuk')
  const html = document.toString()
  assert.match(html, /<title>TeamOur\b/i, 'Judul aplikasi tidak ditemukan')
  assert.match(html, /<div\s+id="root"/i, 'Elemen aplikasi tidak ditemukan')
  const assets = [
    ...html.matchAll(/\b(?:src|href)="(?:\.\/|\/TeamOur\/)?(assets\/[\w.-]+\.(?:js|css))"/g),
  ].map((match) => match[1])
  for (const type of ['js', 'css'])
    assert.ok(
      assets.some((file) => file.endsWith('.' + type)),
      'Aset ' + type + ' tidak ditemukan',
    )
  const files = new Set([...assets, 'mark.svg', 'preview-clear.webp', 'board-clear-phone.webp'])
  const hash = createHash('sha256').update(document)
  for (const file of files) {
    const format = file.endsWith('.css')
      ? /^text\/css/i
      : file.endsWith('.js')
        ? /^(text|application)\/javascript/i
        : file.endsWith('.webp')
          ? /^image\/webp/i
          : /^image\/svg\+xml/i
    hash.update(await read(new URL(file, home), format, file))
  }
  const status = JSON.parse((await read(gateway, /^application\/json/i, 'Gateway')).toString())
  assert.ok(status.ok === true && status.chat === true, 'Gateway percakapan belum siap')
  return {
    at: new Date().toISOString(),
    assets: files.size,
    digest: hash.digest('hex'),
    elapsedMs: Math.round(performance.now() - start),
    gateway: 'ok',
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      console.log(JSON.stringify(await checkPublic()))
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

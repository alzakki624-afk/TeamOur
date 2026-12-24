import { requestChat, validChatMessages, validChatAttachments } from '../src/dattio.mjs'

const home = 'https://alzakki624-afk.github.io/TeamOur/'
async function readJSON(req) {
  if (Number(req.headers.get('content-length')) > 2621440) return null
  const reader = req.body?.getReader()
  if (!reader) return null
  const decoder = new TextDecoder()
  let length = 0,
    text = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) return JSON.parse(text + decoder.decode())
    length += value.byteLength
    if (length > 2621440) {
      await reader.cancel()
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
}
async function reserve(db, ip, secret, now) {
  const day = Math.floor(now / 86400000)
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode([day, secret, ip].join(':')),
  )
  const id = Array.from(new Uint8Array(digest).slice(0, 12), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('')
  const take = (bucket, limit) =>
    db
      .prepare(
        'INSERT INTO quota (bucket,day,hits) VALUES (?, ?, 1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits < ? RETURNING hits',
      )
      .bind(bucket, day, limit)
      .first()
  const midnight = (day + 1) * 86400000
  if (!(await take(id + '-' + Math.floor(now / 60000), 6))) return (Math.floor(now / 60000) + 1) * 60000
  if (!(await take(id, 30))) return midnight
  const total = await take('day-' + day, 120)
  if (total?.hits === 1) await db.prepare('DELETE FROM quota WHERE day < ?').bind(day).run()
  return total ? 0 : midnight
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url)
    if (req.method === 'GET' && url.pathname === '/') return Response.redirect(home, 302)
    const origin = req.headers.get('Origin')
    const allowed =
      [new URL(home).origin, url.origin].includes(origin) ||
      /^https?:\/\/(localhost|127\.0\.0\.1):5(173|195)$/.test(origin)
    const headers = {
      'Cache-Control': 'no-store',
      Vary: 'Origin',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-TeamOur',
      'Access-Control-Expose-Headers': 'Retry-After',
      'Access-Control-Max-Age': '600',
    }
    const reply = (obj, status = 200) => Response.json(obj, { status, headers })
    if (url.pathname === '/api/health' && (req.method === 'GET' || req.method === 'OPTIONS')) {
      if (allowed) headers['Access-Control-Allow-Origin'] = origin
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
      return reply({ ok: true, chat: Boolean(env.DATTIO_API_KEY && env.DB) })
    }
    if (url.pathname !== '/api/chat') return reply({ error: 'Halaman tidak tersedia.' }, 404)
    if (!allowed) return reply({ error: 'Buka asisten dari TeamOur.' }, 403)
    headers['Access-Control-Allow-Origin'] = origin
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (
      req.method !== 'POST' ||
      req.headers.get('X-TeamOur') !== 'app' ||
      req.headers.get('Content-Type')?.split(';')[0] !== 'application/json'
    )
      return reply({ error: 'Format permintaan tidak didukung.' }, 400)
    const { messages, attachments, stats } = (await readJSON(req).catch(() => null)) ?? {}
    if (!validChatMessages(messages) || !validChatAttachments(attachments))
      return reply({ error: 'Periksa isi pesan dan lampiran.' }, 400)
    if (
      stats !== undefined &&
      !['total', 'selesai', 'terhambat', 'ditinjau', 'revisi'].every(
        (k) => Number.isSafeInteger(stats?.[k]) && stats[k] >= 0 && stats[k] <= 1000000,
      )
    )
      return reply({ error: 'Jumlah tugas tidak valid.' }, 400)
    if (!env.DATTIO_API_KEY || !env.DB) return reply({ error: 'Asisten sedang tidak tersedia.' }, 503)
    let stage = 'storage'
    const request = async (url, options) => {
      const kind = url.endsWith('/models') ? 'catalog' : 'chat'
      stage = kind + '-network'
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.any([req.signal, options.signal]),
      })
      stage = kind + '-' + response.status
      return response
    }
    try {
      const retryAt = await reserve(
        env.DB,
        req.headers.get('CF-Connecting-IP') || 'shared',
        env.DATTIO_API_KEY,
        Date.now(),
      )
      if (retryAt) {
        const seconds = Math.max(1, Math.ceil((retryAt - Date.now()) / 1000))
        headers['Retry-After'] = String(seconds)
        const when = seconds < 90 ? seconds + ' detik' : Math.ceil(seconds / 60) + ' menit'
        return reply(
          {
            error:
              'Batas percakapan tercapai. Coba lagi dalam ' + when + ' atau gunakan Smart Knowledge.',
            retryAt,
          },
          429,
        )
      }
      return reply(
        await requestChat(messages, {
          request,
          legacy: env.DATTIO_LEGACY === '1',
          attachments,
          stats,
          token: env.DATTIO_API_KEY,
        }),
      )
    } catch (e) {
      if (e.message === 'Tunggu sebentar, lalu kirim ulang pesan.')
        return reply({ error: e.message }, 429)
      if (e.message === 'Model gambar tidak tersedia.')
        return reply({ error: 'Gambar belum dapat dibaca. Coba lagi nanti atau kirim teks.' }, 503)
      console.error('TeamOur', stage, e.name === 'TimeoutError' ? 'timeout' : 'failure')
      return reply(
        {
          error:
            e.name === 'TimeoutError'
              ? 'Waktu menjawab habis. Coba lagi.'
              : 'Jawaban belum tersedia. Coba lagi sebentar lagi.',
        },
        502,
      )
    }
  },
}

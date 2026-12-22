import http from 'node:http'
import https from 'node:https'
import { randomBytes, randomUUID, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs'
import path from 'node:path'
import { homedir } from 'node:os'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { RequestError, requireThat, view, applyWorkspace } from './access.mjs'

const secret = () => randomBytes(32).toString('base64url')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const encode = promisify(scrypt)
const derive = (pass, salt) =>
  encode(pass, salt, 64, { N: 2 ** 16, r: 8, p: 1, maxmem: 96 * 1024 * 1024 })
const hour = 3600000
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist')
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
}
function page(res, pathname) {
  const target = pathname === '/' ? '/index.html' : pathname
  const type = mime[path.extname(target)]
  requireThat(
    type && /^\/(?:assets\/|bukti\/|licenses\/)?[\w.-]+$/.test(target),
    'Tidak ditemukan.',
    404,
  )
  let file
  try {
    file = readFileSync(path.join(dist, target))
  } catch {
    throw new RequestError(404, 'Berkas tidak ditemukan. Jalankan build terlebih dahulu.')
  }
  if (target === '/index.html') {
    const nonce = secret()
    file = file
      .toString()
      .replaceAll('<script', '<script nonce="' + nonce + '"')
      .replace('<head>', '<head><script nonce="' + nonce + '">window.__TEAMOUR_SHARED__=true</script>')
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
    )
  }
  res.writeHead(200, { 'Content-Type': type })
  res.end(file)
}
async function body(req) {
  requireThat(req.headers['content-type'] === 'application/json', 'Gunakan JSON.', 415)
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    requireThat(size <= 6 * 1024 * 1024, 'Data lebih besar dari 6 MB.', 413)
    chunks.push(chunk)
  }
  try {
    const obj = JSON.parse(Buffer.concat(chunks).toString())
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj
  } catch {
    /* Rejected below. */
  }
  throw new RequestError(400, 'Isi permintaan tidak valid.')
}

export async function start({
  port = 4280,
  host = '127.0.0.1',
  origin = '',
  directory = path.join(homedir(), '.teamour', 'shared'),
  tls,
} = {}) {
  if (host !== '127.0.0.1' && !tls) throw Error('Alamat jaringan memerlukan TLS dan origin HTTPS.')
  if (tls && (!origin || new URL(origin).protocol !== 'https:' || new URL(origin).origin !== origin))
    throw Error('Tentukan origin HTTPS lengkap tanpa garis miring akhir.')
  if (!tls && origin) throw Error('Gunakan TLS untuk origin khusus.')
  const disk = path.resolve(directory)
  if (disk === dist || disk.startsWith(dist + path.sep)) throw Error('Simpan data di luar dist.')
  mkdirSync(disk, { recursive: true, mode: 0o700 })
  const file = path.join(disk, 'workspace.json')
  let state = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : { space: null, accounts: [], revision: '', invites: [] }
  function persist(next) {
    const filename = file + '.' + randomUUID() + '.tmp'
    writeFileSync(filename, JSON.stringify(next), { flag: 'wx', mode: 0o600 })
    renameSync(filename, file)
    state = next
  }
  const setup = state.space ? null : secret()
  const created = Date.now()
  const sessions = new Map()
  const attempts = new Map()
  const cookie = (token, n) =>
    'teamour_session=' +
    token +
    '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' +
    n +
    (tls ? '; Secure' : '')
  function expire() {
    for (const [key, session] of sessions) if (session.until <= Date.now()) sessions.delete(key)
    for (const [key, at] of attempts) if (at.until <= Date.now()) attempts.delete(key)
  }
  const handler = async (req, res) => {
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    const send = (value) => {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(value))
    }
    try {
      requireThat(req.headers.host === new URL(origin).host, 'Host tidak sesuai.', 421)
      const url = new URL(req.url, origin)
      requireThat(url.origin === origin)
      if (req.method === 'GET' && !url.pathname.startsWith('/api/')) return page(res, url.pathname)
      expire()
      const route = req.method + ' ' + url.pathname
      const key = digest(
        (req.headers.cookie ?? '').match(/(?:^|;\s*)teamour_session=([\w-]+)/)?.[1] ?? '',
      )
      const payload =
        req.method === 'GET'
          ? {}
          : await (async () => {
              requireThat(req.headers.origin === origin && req.headers['x-teamour'] === 'app')
              return body(req)
            })()
      const me = state.space?.users.find((u) => u.id === sessions.get(key)?.id)
      function bundle(user) {
        return {
          userId: user.id,
          data: { revision: state.revision, spaces: [view(state.space, user)] },
          pending:
            user.role === 'Owner'
              ? state.space.users
                  .filter((u) => !state.accounts.some((a) => a.id === u.id))
                  .map((u) => u.id)
              : [],
        }
      }
      function login(id) {
        const token = secret()
        sessions.delete(key)
        sessions.set(digest(token), { id, until: Date.now() + 8 * hour })
        res.setHeader('Set-Cookie', cookie(token, 8 * 3600))
        send(bundle(state.space.users.find((u) => u.id === id)))
      }
      if (route === 'GET /api/session') {
        if (!me) return send(null)
        if (
          url.searchParams.get('revision') === state.revision &&
          url.searchParams.get('user') === me.id
        )
          return send({ unchanged: true })
        return send(bundle(me))
      }
      if (route === 'POST /api/logout') {
        sessions.delete(key)
        res.setHeader('Set-Cookie', cookie('', 0))
        return send(null)
      }
      if (route === 'POST /api/register' || route === 'POST /api/login') {
        const { email: raw, password, token } = payload
        const email = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
        requireThat(
          email.length <= 254 &&
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
            typeof password === 'string' &&
            password.length >= 12 &&
            password.length <= 256,
          'Isi email dan kata sandi 12 hingga 256 karakter.',
          400,
        )
        const ip = req.socket.remoteAddress
        const guard = attempts.get(ip) ?? { until: Date.now() + 60000, n: 0 }
        attempts.set(ip, guard)
        requireThat(++guard.n <= 12, 'Terlalu banyak percobaan. Coba lagi dalam satu menit.', 429)
        if (route === 'POST /api/login') {
          const account = state.accounts.find((a) => a.email === email)
          const hashed = await derive(password, account?.salt ?? secret())
          requireThat(
            account &&
              state.accounts.includes(account) &&
              timingSafeEqual(hashed, Buffer.from(account.hash, 'hex')),
            'Email atau kata sandi tidak cocok.',
            401,
          )
          return login(account.id)
        }
        requireThat(typeof token === 'string' && token.length === 43, 'Tautan tidak valid.', 400)
        const owner = setup && token === setup && !state.space && Date.now() < created + hour
        const invitation = state.invites.find(
          (i) => i.token === digest(token) && i.until > Date.now() && i.email === email,
        )
        requireThat(owner || invitation, 'Email tidak cocok atau tautan sudah tidak berlaku.', 400)
        const salt = secret()
        const hash = (await derive(password, salt)).toString('hex')
        let space = state.space
        const id = owner ? randomUUID() : invitation.id
        if (owner) {
          const { name, workspace, type } = payload
          requireThat(
            !space &&
              [name, workspace].every((s) => typeof s === 'string' && s.trim() && s.length <= 60) &&
              ['Usaha', 'Organisasi', 'Pendidikan', 'Umum'].includes(type),
            'Periksa nama dan jenis ruang kerja.',
            400,
          )
          space = {
            id: randomUUID(),
            name: workspace.trim(),
            description: '',
            type,
            users: [{ id, email, name: name.trim(), role: 'Owner', capacity: 40 }],
            projects: [],
            tasks: [],
            events: [],
            evidence: [],
            risks: {},
            cancelled: [],
          }
        } else
          requireThat(
            state.invites.includes(invitation) &&
              invitation.until > Date.now() &&
              space.users.some((u) => u.id === id && u.email === email),
          )
        requireThat(
          !state.accounts.some((a) => a.id === id || a.email === email),
          'Akun sudah aktif.',
          409,
        )
        persist({
          ...state,
          space,
          revision: randomUUID(),
          accounts: [...state.accounts, { id, email, salt, hash }],
          invites: state.invites.filter((i) => i.id !== id),
        })
        return login(id)
      }
      requireThat(me, 'Silakan masuk kembali.', 401)
      if (route === 'POST /api/invite') {
        requireThat(me.role === 'Owner' && !state.space.archived)
        const user = state.space.users.find((u) => u.id === payload.id)
        requireThat(
          user && !state.accounts.some((a) => a.id === user.id),
          'Pengguna tidak tersedia atau sudah aktif.',
          409,
        )
        const code = secret()
        const invitation = {
          id: user.id,
          email: user.email,
          until: Date.now() + 24 * hour,
          token: digest(code),
        }
        const invites = state.invites.filter((i) => i.id !== user.id && i.until > Date.now())
        if (!payload.cancel) invites.push(invitation)
        persist({ ...state, invites })
        return send(payload.cancel ? null : { url: origin + '/#invite=' + code })
      }
      if (route === 'PUT /api/workspace') {
        requireThat(
          payload.revision === state.revision && payload.userId === me.id,
          'Versi berubah. Periksa data terbaru sebelum mengulangi.',
          409,
        )
        const space = applyWorkspace(
          state.space,
          me,
          payload.space,
          new Set(state.accounts.map((a) => a.id)),
        )
        const active = new Set(space.users.map((u) => u.id))
        persist({
          space,
          revision: randomUUID(),
          accounts: state.accounts.filter((a) => active.has(a.id)),
          invites: state.invites.filter((i) => active.has(i.id)),
        })
        for (const [k, s] of sessions) if (!active.has(s.id)) sessions.delete(k)
        return send(bundle(space.users.find((u) => u.id === me.id)))
      }
      throw new RequestError(404, 'Tidak ditemukan.')
    } catch (e) {
      const recognized = e instanceof RequestError
      res.writeHead(recognized ? e.status : 500, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(
        JSON.stringify({
          error: recognized
            ? e.message
            : 'Perubahan tidak dapat diproses. Periksa data dan penyimpanan server.',
        }),
      )
    }
  }
  const server = tls ? https.createServer(tls, handler) : http.createServer(handler)
  server.requestTimeout = 30000
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, resolve)
  })
  origin ||= 'http://127.0.0.1:' + server.address().port
  return { server, origin, setup }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { TEAMOUR_PORT, TEAMOUR_HOST, TEAMOUR_ORIGIN, TEAMOUR_CERT, TEAMOUR_KEY, TEAMOUR_DATA } =
    process.env
  const tls =
    TEAMOUR_CERT || TEAMOUR_KEY
      ? { cert: readFileSync(TEAMOUR_CERT), key: readFileSync(TEAMOUR_KEY) }
      : undefined
  const { origin, setup } = await start({
    host: TEAMOUR_HOST,
    port: Number(TEAMOUR_PORT || 4280),
    origin: TEAMOUR_ORIGIN,
    tls,
    directory: TEAMOUR_DATA,
  })
  console.log('TeamOur siap di ' + origin)
  if (setup)
    console.log(
      'Buka tautan pribadi ini untuk membuat akun pemilik dalam satu jam. Jangan bagikan.\n' +
        origin +
        '/#setup=' +
        setup,
    )
}

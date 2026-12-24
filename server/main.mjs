import { scheduleSnapshots, upgradeAccounts } from './snapshots.mjs'
import { createTeamHandler } from './team-handler.mjs'
import { createMailer } from './mailer.mjs'
import { isCloudBuild } from './build-mode.mjs'
import { requireThat, RequestError } from './access.mjs'
import http from 'node:http'
import https from 'node:https'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

const secret = () => randomBytes(32).toString('base64url')
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist')
function checkPage(html) {
  requireThat(
    !isCloudBuild(html, (asset) => readFileSync(path.join(dist, asset), 'utf8')),
    'Folder dist berisi versi Vercel. Jalankan npm run build untuk server mandiri.',
    503,
  )
}
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
}
function page(res, pathname) {
  const target = pathname === '/' ? '/index.html' : pathname
  const type = mime[path.extname(target)]
  const allowed =
    type === 'audio/wav'
      ? /^\/sounds\/(?:tetes|ketuk)\.wav$/.test(target)
      : /^\/(?:assets\/|bukti\/|licenses\/)?[\w.-]+$/.test(target)
  requireThat(type && allowed, 'Tidak ditemukan.', 404)
  let file
  try {
    file = readFileSync(path.join(dist, target))
  } catch {
    throw new RequestError(404, 'Berkas tidak ditemukan. Jalankan build terlebih dahulu.')
  }
  if (target === '/index.html') {
    const html = file.toString()
    checkPage(html)
    const nonce = secret()
    file = html
      .replaceAll('<script', '<script nonce="' + nonce + '"')
      .replace(
        '<head>',
        '<head><script nonce="' +
          nonce +
          '">window.__TEAMOUR_SHARED__=true;window.__TEAMOUR_ADVICE__=' +
          Boolean(process.env.DATTIO_API_KEY?.trim()) +
          '</script>',
      )
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
    )
  }
  res.writeHead(200, { 'Content-Type': type })
  res.end(file)
}
export async function start({
  port = 4280,
  host = '127.0.0.1',
  origin = '',
  directory = path.join(homedir(), '.teamour', 'shared'),
  tls,
  sendMail,
  operatorId = process.env.TEAMOUR_OPERATOR_ID,
  accountLimit = process.env.TEAMOUR_CHAT_PER_ACCOUNT,
  serverLimit = process.env.TEAMOUR_CHAT_PER_SERVER,
} = {}) {
  if (sendMail !== undefined && typeof sendMail !== 'function')
    throw Error('Periksa fungsi sendMail di modul email.')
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
  if (state.accounts.some((a) => !a.serviceId)) {
    const before = path.join(disk, 'workspace.before-service-' + randomUUID() + '.json')
    writeFileSync(before, readFileSync(file), { flag: 'wx', mode: 0o600 })
    persist(upgradeAccounts(state))
  }
  function backupAt() {
    const times = Array.from(
      { length: 7 },
      (_, i) =>
        statSync(path.join(disk, 'snapshots', 'day-' + i + '.json'), { throwIfNoEntry: false })
          ?.mtimeMs ?? 0,
    )
    return Math.max(...times) || null
  }
  const { handler, setup } = createTeamHandler({
    initialState: state,
    write: persist,
    getOrigin: () => origin,
    secure: !!tls,
    page,
    backupAt,
    sendMail,
    operatorId,
    accountLimit,
    serverLimit,
  })
  const server = tls ? https.createServer(tls, handler) : http.createServer(handler)
  server.requestTimeout = 30000
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, resolve)
  })
  origin ||= 'http://127.0.0.1:' + server.address().port
  if (process.env.TEAMOUR_DAILY_BACKUP === '1') await scheduleSnapshots(server, disk)
  return { server, origin, setup }
}

const directRun =
  import.meta.main ??
  (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
if (directRun) {
  const index = path.join(dist, 'index.html')
  if (!existsSync(index)) throw Error('Halaman belum tersedia. Jalankan npm run build terlebih dahulu.')
  checkPage(readFileSync(index, 'utf8'))
  const { TEAMOUR_PORT, TEAMOUR_HOST, TEAMOUR_ORIGIN, TEAMOUR_CERT, TEAMOUR_KEY, TEAMOUR_DATA } =
    process.env
  const tls =
    TEAMOUR_CERT || TEAMOUR_KEY
      ? { cert: readFileSync(TEAMOUR_CERT), key: readFileSync(TEAMOUR_KEY) }
      : undefined
  const mailer = process.env.TEAMOUR_MAILER
  const sendMail = mailer
    ? (await import(pathToFileURL(path.resolve(mailer)).href)).sendMail
    : createMailer()
  if (mailer && typeof sendMail !== 'function')
    throw Error('Ekspor sendMail tidak ditemukan di modul email.')
  const { origin, setup } = await start({
    sendMail,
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

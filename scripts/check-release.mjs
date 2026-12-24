import { readFile, readdir, access } from 'node:fs/promises'
import { strict as assert } from 'node:assert'
import { createCloudApp } from '../server/vercel-runtime.mjs'

const read = (path) => readFile(path, 'utf8')
const config = JSON.parse(await read('vercel.json'))
assert.equal(await read('dist/licenses/TeamOur.txt'), await read('LICENSE'))
const policies = new Map(
  config.headers.flatMap(({ headers }) => headers.map(({ key, value }) => [key, value])),
)
assert.match(policies.get('Content-Security-Policy'), /script-src 'self';/)
assert.equal(policies.get('X-Frame-Options'), 'DENY')
assert.ok(
  config.rewrites.some(
    (item) => item.source === '/api/:route*' && item.destination === '/api/teamour?route=:route*',
  ),
)

// Reject accidental publication of credentials and private data without printing matched text.
for (const file of await readdir('dist', { recursive: true })) {
  const name = file.replaceAll('\\', '/')
  assert.doesNotMatch(
    name,
    /(?:^|\/)(?:\.env.*|\.git|server|output|Dokumen Pendukung|workspace.*\.json)$|\.(?:pem|key|zip|map|webm)$/i,
  )
  if (!/\.(?:html|css|js|json|txt)$/i.test(name)) continue
  const code = await read('dist/' + name)
  if (
    /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|postgres(?:ql)?:\/\/[^/\s]+:[^/\s]+@|\bsk-[\w-]{24,}/i.test(
      code,
    )
  )
    throw Error('Periksa rahasia di aset publik ' + name)
}

let boot = ''
for (const page of ['index.html', 'cek-deploy.html']) {
  const html = await read('dist/' + page)
  if (page === 'index.html') {
    assert.match(html, /name="teamour-cloud" content="true"/)
    assert.match(html, /id="retry-opening"/)
  }
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  assert.ok(scripts.length)
  for (const [, attrs, body] of scripts) {
    assert.equal(body.trim(), '')
    const src = attrs.match(/\bsrc="\.?\/(assets\/[\w.-]+\.js)"/)?.[1]
    assert.ok(src, 'Periksa asal skrip ' + page)
    await access('dist/' + src)
    if (page === 'index.html' && src.startsWith('assets/start-')) boot += await read('dist/' + src)
  }
}
assert.ok(boot.includes('__TEAMOUR_SHARED__=true') && boot.includes('__TEAMOUR_CLOUD__=true'))
const app = createCloudApp({ env: {} })
const setup = await app(new Request('https://check.invalid/api/teamour?route=config'))
assert.equal((await setup.json()).issue, 'database_missing')
const backup = await app(new Request('https://check.invalid/api/backup'))
assert.equal(backup.status, 401)
console.log('Pemeriksaan rilis lulus. Aset, skrip, mode server dan proteksi cadangan tersedia.')

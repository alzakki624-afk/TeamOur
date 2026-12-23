import { mkdtempDisposableSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

for (const line of readFileSync('SHA256SUMS.txt', 'utf8').trimEnd().split('\n')) {
  const [hash, name] = line.split('  ')
  assert.equal(createHash('sha256').update(readFileSync(name)).digest('hex'), hash, name)
}
for (const name of Object.keys(process.env))
  if (/^(DATTIO_|TEAMOUR_)/.test(name)) delete process.env[name]
const { start } = await import('./server/main.mjs')
const temp = mkdtempDisposableSync(join(tmpdir(), 'teamour-check-'))
try {
  const { server, origin, setup } = await start({ port: 0, directory: temp.path })
  try {
    assert.ok(setup)
    const get = (url) => fetch(origin + url, { redirect: 'error', signal: AbortSignal.timeout(5000) })
    assert.deepEqual(await (await get('/api/health')).json(), { ok: true })
    const html = await (await get('/')).text()
    assert.ok(html.includes('window.__TEAMOUR_SHARED__=true'))
    const assets = [...html.matchAll(/(?:src|href)="(?:\.)?(\/assets\/[\w.-]+)"/g)]
    assert.ok(assets.length)
    for (const [, asset] of assets) {
      const result = await get(asset)
      assert.equal(result.status, 200, asset)
      await result.arrayBuffer()
    }
    console.log('Lulus. Integritas paket, server privat, halaman, aset awal dan API kesehatan tersedia.')
  } finally {
    await new Promise((done) => server.close(done))
  }
} finally {
  temp.remove()
}

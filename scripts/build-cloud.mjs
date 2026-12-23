import { createHash } from 'node:crypto'
import { writeFile, readFile } from 'node:fs/promises'
import { build } from 'esbuild'

// Compile shared TypeScript validators for Node without shipping the front-end to the function.
await build({
  entryPoints: ['server/cloud.mjs'],
  outfile: 'server/vercel-runtime.mjs',
  bundle: true,
  packages: 'external',
  platform: 'node',
  target: 'node24',
  format: 'esm',
})

const entry = await import('../api/teamour.js')
if (typeof entry.default.fetch !== 'function') throw Error('Fungsi server belum tersedia.')
// Keep the app and the installation check compatible with script-src 'self'.
async function publishPage(name, html) {
  const files = []
  const safe = html.replace(/<script>([\s\S]*?)<\/script>/g, (_, body) => {
    const id = createHash('sha256').update(body).digest('hex').slice(0, 16)
    const src = 'assets/start-' + id + '.js'
    files.push(writeFile('dist/' + src, body))
    return '<script src="/' + src + '"></script>'
  })
  if (/<script\b(?![^>]*\bsrc=)/i.test(safe)) throw Error('Periksa kebijakan skrip pada ' + name)
  await Promise.all(files)
  await writeFile('dist/' + name, safe)
}

if (process.argv.includes('--page')) {
  const index = await readFile('dist/index.html', 'utf8')
  if (!index.includes('__TEAMOUR_CLOUD__=true') || !index.includes('__TEAMOUR_SHARED__=true'))
    throw Error('Mode Vercel belum aktif.')
  await publishPage('index.html', index)
  await publishPage('cek-deploy.html', await readFile('scripts/cek-deploy.html', 'utf8'))
}

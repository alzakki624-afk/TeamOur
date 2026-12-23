import { copyFile, readFile } from 'node:fs/promises'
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
if (process.argv.includes('--page')) {
  const index = await readFile('dist/index.html', 'utf8')
  if (!index.includes('__TEAMOUR_CLOUD__=true') || !index.includes('__TEAMOUR_SHARED__=true'))
    throw Error('Mode Vercel belum aktif.')
  await copyFile('scripts/cek-deploy.html', 'dist/cek-deploy.html')
}

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { build } from 'esbuild'
import { unzipSync, zipSync } from 'fflate'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
assert.match(version, /^\d+\.\d+\.\d+$/)
if (process.env.GITHUB_ACTIONS) assert.equal(process.env.GITHUB_REF, 'refs/tags/v' + version)
const out = process.argv[2] || 'tmp/release-' + version
const npm = join(out, 'npm')
if (existsSync(npm)) throw Error('Gunakan folder keluaran baru untuk rilis ini.')
const server = join(out, 'TeamOur-Server-' + version + '.zip')
execFileSync(process.execPath, ['scripts/package-team.mjs', 'dist', server], { stdio: 'inherit' })
const entries = unzipSync(readFileSync(server))
const manifest = JSON.parse(Buffer.from(entries['package.json']).toString('utf8'))
assert.equal(manifest.version, version)

// The public archive contains only the files from the static web application.
const web = Object.create(null)
for (const [path, content] of Object.entries(entries)) {
  if (!path.startsWith('dist/')) continue
  const name = path.slice(5)
  assert.match(name, /^(?:(?:(?:assets|licenses)\/)?[\w-][\w.-]+|sounds\/(?:tetes|ketuk)\.wav)$/)
  web[name] = content
}
assert.ok(web['index.html'] && web['licenses/NOTICE.txt'])
const archive = 'TeamOur-Web-' + version + '.zip'
const bytes = zipSync(web, { level: 6 })
writeFileSync(join(out, archive), bytes)
const hash = createHash('sha256').update(bytes).digest('hex')
writeFileSync(join(out, 'SHA256SUMS.txt'), hash + '  ' + archive + '\n')

// Bundle shared TypeScript before installation in node_modules.
for (const [path, content] of Object.entries(entries)) {
  if (!path.startsWith('dist/') && !['LICENSE', 'SERVER-LICENSES.txt', 'env.example'].includes(path))
    continue
  const target = join(npm, path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content)
}
await build({
  entryPoints: ['server/main.mjs'],
  outfile: join(npm, 'server/main.mjs'),
  banner: { js: '#!/usr/bin/env node' },
  bundle: true,
  platform: 'node',
  packages: 'external',
  target: 'node24',
  format: 'esm',
})
const pkg = {
  name: '@alzakki624-afk/teamour',
  version,
  description: 'Server mandiri TeamOur untuk penugasan, pemeriksaan bukti dan pelacakan progres tim.',
  private: true,
  homepage: 'https://alzakki624-afk.github.io/TeamOur/',
  license: manifest.license,
  type: 'module',
  engines: { node: '>=24.4.0 <25' },
  bin: { teamour: 'server/main.mjs' },
  exports: './server/main.mjs',
  files: ['server/main.mjs', 'dist', 'env.example', 'LICENSE', 'SERVER-LICENSES.txt'],
  dependencies: manifest.dependencies,
}
writeFileSync(join(npm, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')
writeFileSync(
  join(npm, 'README.md'),
  [
    '# TeamOur ' + version,
    '',
    pkg.description,
    '',
    '[Vercel (kerja tim)](https://teamour.vercel.app/) · [GitHub Pages (latihan lokal)](' +
      pkg.homepage +
      ')',
    '',
    'Paket ini hanya untuk instalasi lokal. Gunakan Node.js 24.4 atau versi lebih baru dalam lini 24.',
    'Setelah memasang paket, jalankan `npx --no-install teamour` di terminal privat.',
    'Ikuti tautan penyiapan pemilik di terminal. Jangan membagikan tautan atau log tersebut.',
    'Server lokal memakai http://127.0.0.1:4280 dan direktori data ~/.teamour/shared secara bawaan.',
    'Untuk menyetel penyimpanan lain, tetapkan TEAMOUR_DATA di lingkungan proses sebelum menjalankan server.',
    'Gunakan satu proses untuk setiap direktori data.',
    '',
    '[Penjelasan sistem](https://github.com/alzakki624-afk/TeamOur/blob/v' +
      version +
      '/docs/PENJELASAN-SISTEM.md)',
    '',
  ].join('\n'),
)
console.log(archive, hash)

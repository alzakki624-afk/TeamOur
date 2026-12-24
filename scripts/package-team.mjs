import { readFileSync, readdirSync, lstatSync, writeFileSync, mkdirSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { zipSync } from 'fflate'
import ts from 'typescript'
import { isCloudBuild } from '../server/build-mode.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const [input, output] = process.argv.slice(2)
if (!input || !output || !output.endsWith('.zip'))
  throw Error('node scripts/package-team.mjs dist arsip.zip')
const built = path.resolve(input)
const files = Object.create(null)
const json = (value) => JSON.stringify(value, null, 2) + '\n'
const read = (name) => {
  if (!lstatSync(name).isFile()) throw Error('Bukan berkas biasa ' + name)
  return readFileSync(name)
}
const fromRoot = (name) => read(path.join(root, name))
function add(name, data) {
  const bytes = Buffer.from(data)
  if (
    /sk-qwen-[a-z\d]{14,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[a-z0-9]{30,}/i.test(
      bytes.toString('latin1'),
    )
  )
    throw Error('Periksa kembali isi berkas ' + name)
  files[name] = new Uint8Array(bytes)
}

// Trace runtime imports only. Type-only imports disappear when Node runs TypeScript.
const runtime = new Set()
function source(name) {
  if (files[name]) return
  if (!/^(server|src)\/[\w/-]+\.(mjs|ts)$/.test(name) || /(?:testSupport|fixtures)/i.test(name))
    throw Error('Modul di luar distribusi ' + name)
  const text = fromRoot(name).toString('utf8')
  add(name, text)
  const js = name.endsWith('.ts') ? stripTypeScriptTypes(text) : text
  for (const { fileName } of ts.preProcessFile(js, true, true).importedFiles) {
    if (fileName.startsWith('node:')) continue
    if (fileName.startsWith('.')) source(path.posix.join(path.posix.dirname(name), fileName))
    else runtime.add(fileName)
  }
}
source('server/main.mjs')
add('LICENSE', fromRoot('LICENSE'))
for (const name of ['check.mjs', 'maintenance.mjs', 'env.example'])
  add(name, fromRoot('server/package/' + name))

const guide = fromRoot('docs/PENJELASAN-SISTEM.md').toString('utf8')
const instructions = guide.match(/<!-- server:start -->([\s\S]+?)<!-- server:end -->/)?.[1]?.trim()
if (!instructions) throw Error('Petunjuk untuk paket server tidak ditemukan.')
add('README.md', '# TeamOur - Server mandiri\n\n' + instructions + '\n')

const lock = JSON.parse(fromRoot('package-lock.json')).packages
const manifest = {
  name: 'teamour-private',
  version: lock[''].version,
  license: lock[''].license,
  private: true,
  type: 'module',
  engines: { node: '>=24' },
  scripts: {
    start: 'node --env-file-if-exists=.env.local server/main.mjs',
    test: 'node check.mjs',
    data: 'node --env-file-if-exists=.env.local maintenance.mjs',
  },
  dependencies: {},
}
const packages = {
  '': {
    name: manifest.name,
    version: manifest.version,
    license: manifest.license,
    engines: manifest.engines,
    dependencies: manifest.dependencies,
  },
}
const notices = []
function include(name) {
  const key = 'node_modules/' + name
  if (packages[key]) return
  const entry = lock[key]
  if (!entry?.integrity || !entry.resolved.startsWith('https://registry.npmjs.org/') || entry.dev)
    throw Error('Dependensi belum terkunci ' + name)
  packages[key] = entry
  const packagePath = path.join(root, key)
  const license = readdirSync(packagePath).find((f) => /^(licen[sc]e|copying)(\..*)?$/i.test(f))
  notices.push(
    [
      name,
      entry.version,
      entry.license,
      entry.resolved,
      license ? read(path.join(packagePath, license)).toString('utf8') : '',
    ].join('\n'),
  )
  for (const sub of Object.keys(entry.dependencies ?? {})) {
    if (lock[key + '/node_modules/' + sub]) throw Error('Periksa versi subdependensi ' + sub)
    include(sub)
  }
}
for (const name of runtime) {
  include(name)
  manifest.dependencies[name] = packages['node_modules/' + name].version
}
add('package.json', json(manifest))
add(
  'package-lock.json',
  json({ name: manifest.name, version: manifest.version, lockfileVersion: 3, requires: true, packages }),
)
add('SERVER-LICENSES.txt', notices.join('\n\n'))
for (const name of readdirSync(built, { recursive: true })) {
  const relative = name.replaceAll('\\', '/')
  if (
    !/^(index\.html|teamour-notices\.js|[\w-]+\.(?:webp|svg)|assets\/[\w.-]+\.(?:js|css|woff2)|licenses\/[\w.-]+\.txt|sounds\/(?:tetes|ketuk)\.wav)$/.test(
      relative,
    )
  )
    continue
  add('dist/' + relative, read(path.join(built, name)))
}
for (const name of [
  'index.html',
  'teamour-notices.js',
  'licenses/NOTICE.txt',
  'licenses/TeamOur.txt',
  'mark.svg',
])
  if (!files['dist/' + name]) throw Error('Berkas aplikasi belum lengkap ' + name)
if (!Buffer.from(files['dist/licenses/TeamOur.txt']).equals(files.LICENSE))
  throw Error('Lisensi aplikasi berbeda dari lisensi paket. Bangun ulang aplikasi.')
const readPage = (name) => Buffer.from(files['dist/' + name]).toString('utf8')
if (isCloudBuild(readPage('index.html'), readPage))
  throw Error('Bangun versi mandiri dengan npm run build sebelum membuat paket privat.')
const hash = (value) => createHash('sha256').update(value).digest('hex')
add(
  'SHA256SUMS.txt',
  Object.entries(files)
    .map(([name, data]) => hash(data) + '  ' + name + '\n')
    .join(''),
)
const zip = zipSync(files, { level: 6 })
mkdirSync(path.dirname(path.resolve(output)), { recursive: true })
writeFileSync(output, zip)
console.log(output, Object.keys(files).length + ' berkas', zip.byteLength + ' byte', hash(zip))

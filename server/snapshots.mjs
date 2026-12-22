import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { validateSpace, validateArchiveSpace } from '../src/validation.ts'

function validate(snapshot, checkSpace = validateSpace) {
  checkSpace(snapshot.space)
  if (
    !snapshot.revision ||
    !Array.isArray(snapshot.accounts) ||
    !snapshot.accounts.some((a) =>
      snapshot.space.users.some((u) => u.id === a.id && u.role === 'Owner'),
    ) ||
    snapshot.accounts.some((a) => !a.id || !a.email || !a.hash || !a.salt)
  )
    throw Error('Salinan akun belum lengkap.')
}

// One slot per weekday. Rename only after the whole snapshot can be read and validated.
export async function saveSnapshot(dataDirectory, now = new Date()) {
  const original = JSON.parse(await readFile(path.join(dataDirectory, 'workspace.json'), 'utf8'))
  validate(original)
  const folder = path.join(dataDirectory, 'snapshots')
  await mkdir(folder, { recursive: true, mode: 0o700 })
  const destination = path.join(folder, 'day-' + now.getUTCDay() + '.json')
  const temp = destination + '.' + randomUUID() + '.tmp'
  await writeFile(temp, JSON.stringify({ ...original, invites: [], savedAt: now.toISOString() }), {
    flag: 'wx',
    mode: 0o600,
  })
  validate(JSON.parse(await readFile(temp, 'utf8')))
  await rename(temp, destination)
  return destination
}

export async function restoreSnapshot(source, emptyDirectory) {
  const snapshot = JSON.parse(await readFile(source, 'utf8'))
  validate(snapshot, validateArchiveSpace)
  if (!snapshot.savedAt) throw Error('Berkas bukan salinan layanan.')
  await mkdir(emptyDirectory, { recursive: true, mode: 0o700 })
  await writeFile(
    path.join(emptyDirectory, 'workspace.json'),
    JSON.stringify({ ...snapshot, revision: randomUUID(), invites: [] }),
    { flag: 'wx', mode: 0o600 },
  )
}

export function scheduleSnapshots(server, directory) {
  let busy = false
  const save = async () => {
    if (busy) return
    busy = true
    try {
      await saveSnapshot(directory)
    } catch (e) {
      if (e.code !== 'ENOENT')
        console.error('Cadangan harian gagal. Periksa data dan ruang penyimpanan server.')
    } finally {
      busy = false
    }
  }
  const timer = setInterval(save, 86400000)
  timer.unref()
  server.once('close', () => clearInterval(timer))
  return save()
}

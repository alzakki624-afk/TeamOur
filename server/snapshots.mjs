import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { validateSpace, validateArchiveSpace } from '../src/validation.ts'

const snapshotVersion = 2

function validate(snapshot, checkSpace = validateSpace) {
  checkSpace(snapshot.space)
  if (![1, snapshotVersion].includes(snapshot.snapshotVersion ?? 1))
    throw Error('Versi cadangan belum didukung.')
  if (
    !snapshot.revision ||
    !Array.isArray(snapshot.accounts) ||
    !snapshot.accounts.some((a) =>
      snapshot.space.users.some((u) => u.id === a.id && u.role === 'Owner'),
    ) ||
    snapshot.accounts.some(
      (a) =>
        !a.id ||
        !a.email ||
        !a.hash ||
        !a.salt ||
        !snapshot.space.users.some(
          (u) => u.id === a.id && u.email.toLowerCase() === a.email.toLowerCase(),
        ),
    )
  )
    throw Error('Salinan akun belum lengkap.')
  for (const key of ['id', 'email', 'serviceId']) {
    const values = snapshot.accounts
      .filter((a) => a[key])
      .map((a) => (key === 'email' ? a.email.toLowerCase() : a[key]))
    if (new Set(values).size !== values.length)
      throw Error('Identitas akun ganda. Periksa cadangan asli.')
  }
}

export function upgradeAccounts(data) {
  return {
    ...data,
    accounts: data.accounts.map((a) => (a.serviceId ? a : { ...a, serviceId: randomUUID() })),
  }
}

async function inspect(source) {
  const snapshot = JSON.parse(await readFile(source, 'utf8'))
  validate(snapshot, validateArchiveSpace)
  if (!snapshot.savedAt) throw Error('Berkas bukan salinan layanan.')
  const { space, accounts } = snapshot
  const summary = {
    from: snapshot.snapshotVersion ?? 1,
    to: snapshotVersion,
    accounts: accounts.length,
    idsToAssign: accounts.filter((a) => !a.serviceId).length,
    members: space.users.length,
    projects: space.projects.length,
    tasks: space.tasks.length,
    evidence: space.evidence.length,
  }
  return { snapshot, summary }
}

export async function inspectSnapshot(source) {
  return (await inspect(source)).summary
}

// One slot per weekday. Rename only after the whole snapshot can be read and validated.
export async function saveSnapshot(dataDirectory, now = new Date()) {
  const original = JSON.parse(await readFile(path.join(dataDirectory, 'workspace.json'), 'utf8'))
  validate(original)
  const folder = path.join(dataDirectory, 'snapshots')
  await mkdir(folder, { recursive: true, mode: 0o700 })
  const destination = path.join(folder, 'day-' + now.getUTCDay() + '.json')
  const temp = destination + '.' + randomUUID() + '.tmp'
  await writeFile(
    temp,
    JSON.stringify({ ...original, snapshotVersion, invites: [], savedAt: now.toISOString() }),
    {
      flag: 'wx',
      mode: 0o600,
    },
  )
  validate(JSON.parse(await readFile(temp, 'utf8')))
  await rename(temp, destination)
  return destination
}

export async function restoreSnapshot(source, emptyDirectory) {
  const { snapshot, summary } = await inspect(source)
  await mkdir(emptyDirectory, { recursive: true, mode: 0o700 })
  await writeFile(
    path.join(emptyDirectory, 'workspace.json'),
    JSON.stringify({
      ...upgradeAccounts(snapshot),
      snapshotVersion,
      revision: randomUUID(),
      invites: [],
    }),
    { flag: 'wx', mode: 0o600 },
  )
  return summary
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

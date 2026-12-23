import path from 'node:path'
import { homedir } from 'node:os'
import { existsSync, realpathSync } from 'node:fs'
import { saveSnapshot, inspectSnapshot, restoreSnapshot } from './server/snapshots.mjs'

const [action, input, destination] = process.argv.slice(2)
if (action === 'save' && !input) {
  console.log(await saveSnapshot(process.env.TEAMOUR_DATA || path.join(homedir(), '.teamour', 'shared')))
} else if (action === 'check' && input && !destination) {
  console.log(await inspectSnapshot(input))
} else if (action === 'restore' && input && destination) {
  const dest = path.resolve(destination)
  const parent = realpathSync(path.dirname(dest))
  const relative = path.relative(realpathSync('.'), parent)
  if (
    existsSync(dest) ||
    (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))
  )
    throw Error('Gunakan direktori baru di luar folder aplikasi.')
  console.log(await restoreSnapshot(input, dest))
} else throw Error('npm run data -- save | check <sumber> | restore <sumber> <folder-baru>')

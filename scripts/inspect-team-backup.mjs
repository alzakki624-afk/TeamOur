import { inspectSnapshot } from '../server/snapshots.mjs'

const source = process.argv[2]
if (!source) throw Error('Sertakan lokasi cadangan server.')
const summary = await inspectSnapshot(source)
console.log(JSON.stringify(summary, null, 2))

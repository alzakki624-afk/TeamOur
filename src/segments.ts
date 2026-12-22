import type { Data } from './store'
import { uid } from './model'

import { isManifest, parts, type Manifest, type Part } from './validation'
export { unpack } from './validation'

const prefix = 'teamour.part.'
const chunk = 64
// Write the index last. Interrupted saves keep all pieces of the previous snapshot.
export function writeSnapshot(storage: Storage, key: string, raw: string, next: Data) {
  const old: Data | Manifest = raw ? JSON.parse(raw) : { revision: '', spaces: [] }
  const prior = isManifest(old) ? old.segments : []
  const retired = new Set(isManifest(old) ? parts(old) : [])
  const created: string[] = []
  function put(value: unknown, previous?: Part) {
    const body = JSON.stringify(value)
    if (previous && storage.getItem(previous.key) === body) {
      retired.delete(previous.key)
      return previous
    }
    const id = prefix + uid()
    storage.setItem(id, body)
    created.push(id)
    return { key: id }
  }
  try {
    const split =
      !!prior.length ||
      next.spaces.length > 1 ||
      next.spaces.some(
        (s) =>
          s.tasks.length > chunk || s.events.length > chunk || s.evidence.some((e) => !!e.attachment),
      )
    const root = split
      ? {
          revision: next.revision,
          segments: next.spaces.map((s, index) => {
            const prev = prior[index]
            const proofs = new Map(prev?.filter((p) => p.proof).map((p) => [p.proof, p] as const))
            const list: Part[] = [put({ ...s, tasks: [], evidence: [], events: [] }, prev?.[0])]
            for (const field of ['tasks', 'evidence', 'events'] as const) {
              const size = field === 'evidence' ? 1 : chunk
              for (let i = 0; i < s[field].length; i += size) {
                const proof = field === 'evidence' ? s.evidence[i].id : undefined
                const old = proof ? proofs.get(proof) : prev?.[list.length]
                const part = put({ field, items: s[field].slice(i, i + size) }, old)
                list.push(proof ? { ...part, proof } : part)
              }
            }
            return list
          }),
        }
      : next
    const encoded = JSON.stringify(root)
    if ((storage.getItem(key) ?? '') !== raw) throw Error('Tab lain sudah menyimpan perubahan.')
    storage.setItem(key, encoded)
  } catch (error) {
    for (const id of created) storage.removeItem(id)
    throw error
  }
  for (const id of retired) storage.removeItem(id)
}

export function recoveryFile(raw: string, storage: Storage) {
  try {
    const file = JSON.parse(raw)
    if (!isManifest(file)) return raw
    return JSON.stringify({
      index: file,
      parts: Object.fromEntries(parts(file).map((key) => [key, storage.getItem(key)])),
    })
  } catch {
    return raw
  }
}

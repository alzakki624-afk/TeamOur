import type { Space } from './model'
import { uid } from './model'
import { parseBackup } from './validation'

export type Version = { id: string; space: string; at: number; raw: string }
function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('teamour.backups', 2)
    request.onupgradeneeded = () => {
      const db = request.result
      const table = db.objectStoreNames.contains('versions')
        ? request.transaction!.objectStore('versions')
        : db.createObjectStore('versions', { keyPath: 'id' })
      if (!table.indexNames.contains('space')) table.createIndex('space', 'space')
    }
    request.onblocked = () => reject(new Error('Tutup tab cadangan lain lalu coba lagi.'))
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

export async function versions(space: string) {
  const db = await database()
  try {
    const data = await new Promise<Version[]>((resolve, reject) => {
      const request = db.transaction('versions').objectStore('versions').index('space').getAll(space)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => resolve(request.result)
    })
    return data.sort((a, b) => b.at - a.at)
  } finally {
    db.close()
  }
}

export async function saveVersion(space: Space) {
  const raw = JSON.stringify({ format: 'TeamOur/1', space })
  parseBackup(raw)
  const old = await versions(space.id)
  if (old[0]?.raw === raw) return old
  const db = await database()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('versions', 'readwrite')
      tx.onabort = () => reject(tx.error)
      tx.oncomplete = () => resolve()
      const table = tx.objectStore('versions')
      table.put({ id: uid(), space: space.id, at: Date.now(), raw })
      for (const row of old.slice(4)) table.delete(row.id)
    })
  } finally {
    db.close()
  }
  return versions(space.id)
}

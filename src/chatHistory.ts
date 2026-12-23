export type ChatTurn = {
  question: string
  answer: string
  withCounts: boolean
  projectId?: string
  model?: string
  context?: string
  sources?: string[]
  recorded?: number
  attachments?: string[]
}

export type ChatThread = {
  id: string
  title: string
  updatedAt: number
  turns: ChatTurn[]
  pin?: { text: string; key: string }
}

const limit = 30
const table = 'threads'
const message = 'Riwayat tidak dapat diakses di peramban ini.'

export function chatScope(userId: string, spaceId: string, shared: boolean) {
  if (!userId || !spaceId) throw Error('Akun atau ruang kerja belum dipilih.')
  return [shared ? 'shared' : 'local', spaceId, userId].map(encodeURIComponent).join('/')
}

function clean(text: string) {
  return text.replace(/\bsk-[a-z\d-]{18,}/gi, '[kunci disembunyikan]')
}

// Only copy display text. Raw attachments, action grants and request data stay out of history.
function transcript({ id, title, updatedAt, turns, pin }: ChatThread): ChatThread {
  return {
    id,
    ...(pin && typeof pin.text === 'string' && typeof pin.key === 'string'
      ? { pin: { text: clean(pin.text).slice(0, 900), key: pin.key } }
      : {}),
    title: clean(title).trim().slice(0, 80) || 'Obrolan baru',
    updatedAt,
    turns: turns
      .slice(-100)
      .map(
        ({
          question,
          answer,
          withCounts,
          projectId,
          model,
          context,
          attachments,
          sources,
          recorded,
        }) => {
          const turn: ChatTurn = { question: clean(question), answer: clean(answer), withCounts }
          if (withCounts && projectId) turn.projectId = projectId
          if (model) turn.model = model
          if (typeof context === 'string') turn.context = context
          if (
            model === 'TeamOur' &&
            Array.isArray(sources) &&
            sources.every((id) => typeof id === 'string')
          )
            turn.sources = sources
          if (model === 'TeamOur' && typeof recorded === 'number') turn.recorded = recorded
          const labels = attachments
            ?.filter((label) => typeof label === 'string' && !/^\s*(data|blob):/i.test(label))
            .map((label) => clean(label).slice(0, 120))
          if (labels?.length) turn.attachments = labels
          return turn
        },
      ),
  }
}

export function upsertChat(list: ChatThread[], thread: ChatThread) {
  return [transcript(thread), ...list.filter((other) => other.id !== thread.id)]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, limit)
}

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('teamour.chat', 1)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(table, { keyPath: ['scope', 'id'] })
      store.createIndex('recent', ['scope', 'updatedAt'])
    }
    request.onerror = () => reject(new Error(message))
    request.onsuccess = () => resolve(request.result)
  })
}

async function transaction(mode: IDBTransactionMode, run: (store: IDBObjectStore) => void) {
  const db = await database()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(table, mode)
      tx.onabort = () => reject(new Error(message))
      tx.oncomplete = () => resolve()
      run(tx.objectStore(table))
    })
  } finally {
    db.close()
  }
}

// In a compound IndexedDB key, an array sorts after any number or string.
const range = (scope: string) => IDBKeyRange.bound([scope], [scope, []])

export async function listChats(scope: string, cutOff = 0): Promise<ChatThread[]> {
  let rows: ChatThread[] = []
  await transaction(cutOff ? 'readwrite' : 'readonly', (store) => {
    const request = store.index('recent').getAll(range(scope))
    request.onsuccess = () => {
      rows = request.result.filter((row: ChatThread) => {
        if (row.updatedAt >= cutOff) return true
        store.delete([scope, row.id])
        return false
      })
    }
  })
  return rows.reverse().map(transcript)
}

export function saveChat(scope: string, thread: ChatThread) {
  const row = transcript(thread)
  return transaction('readwrite', (store) => {
    store.put({ scope, ...row })
    const keys = store.index('recent').getAllKeys(range(scope))
    keys.onsuccess = () => {
      for (const key of keys.result.slice(0, -limit)) store.delete(key)
    }
  })
}

export function deleteChat(scope: string, id: string) {
  return transaction('readwrite', (store) => store.delete([scope, id]))
}

export function clearChats(scope: string) {
  return transaction('readwrite', (store) => store.delete(range(scope)))
}

import { ApiError } from '../shared'

type Options = {
  cloud: boolean
  signedIn: () => boolean
  read: (signal: AbortSignal) => Promise<void>
  onFailure: (error: unknown) => void
}

export function watchSession({ cloud, signedIn, read, onFailure }: Options) {
  const interval = cloud ? 12000 : 4000
  let timer: ReturnType<typeof setTimeout> | undefined
  let request: AbortController | undefined
  let stopped = false
  let failures = 0
  let serverDelay = 0
  let retryAt = 0
  let lastCheck = 0
  const available = () => !stopped && !document.hidden && navigator.onLine !== false

  function cancel() {
    clearTimeout(timer)
    request?.abort()
    request = undefined
  }

  function schedule(delay: number) {
    clearTimeout(timer)
    if (!available()) return
    const wait = Math.ceil(Math.max(delay, retryAt - Date.now()))
    timer = setTimeout(
      () => {
        if (!cloud || signedIn() || failures || !lastCheck) void poll()
      },
      Math.min(wait, 2147483647),
    )
  }

  function failed(error: unknown) {
    const min = Math.min(30000, 2000 * 2 ** Math.min(failures, 4))
    failures++
    if (error instanceof ApiError && error.retryAt)
      serverDelay = Math.max(serverDelay, error.retryAt + Math.random() * 1000)
    retryAt = Math.max(Date.now() + min + Math.random() * min, serverDelay)
    onFailure(error)
  }

  async function poll() {
    if (request || !available()) return
    if (retryAt > Date.now()) return schedule(0)
    const current = new AbortController()
    request = current
    clearTimeout(timer)
    try {
      await read(current.signal)
      if (current.signal.aborted) return
      failures = 0
      retryAt = 0
      lastCheck = Date.now()
    } catch (error) {
      if (!current.signal.aborted) failed(error)
    } finally {
      if (request === current) {
        request = undefined
        schedule(failures ? 0 : interval * (1 + Math.random() / 4))
      }
    }
  }

  function resume() {
    if (!available()) return cancel()
    if (request) return
    // Spread reconnects across clients. Focus and visibility often fire together.
    schedule(Math.max(Math.random() * 1000, lastCheck + 1000 - Date.now()))
  }

  function offline() {
    cancel()
    onFailure(Error('Perangkat sedang luring. Sinkronisasi berlanjut saat tersambung.'))
  }

  document.addEventListener('visibilitychange', resume)
  window.addEventListener('focus', resume)
  window.addEventListener('online', resume)
  window.addEventListener('offline', offline)
  if (navigator.onLine === false) offline()
  else void poll()

  return {
    // A new login or a confirmed write invalidates any in-flight session snapshot.
    restart() {
      cancel()
      failures = 0
      retryAt = serverDelay
      lastCheck = Date.now()
      schedule(interval * (1 + Math.random() / 4))
    },
    async refresh() {
      cancel()
      await poll()
    },
    async inspect<T>(fetchSnapshot: () => Promise<T>) {
      if (retryAt > Date.now())
        throw Error(
          'Tunggu ' + Math.ceil((retryAt - Date.now()) / 1000) + ' detik sebelum memeriksa lagi.',
        )
      cancel()
      try {
        return await fetchSnapshot()
      } catch (error) {
        failed(error)
        schedule(0)
        throw error
      }
    },
    stop() {
      stopped = true
      cancel()
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('focus', resume)
      window.removeEventListener('online', resume)
      window.removeEventListener('offline', offline)
    },
  }
}

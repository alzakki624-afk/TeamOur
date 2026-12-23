import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '../shared'
import { watchSession } from './sessionPolling'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-01T00:00:00Z'))
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
  vi.stubGlobal('navigator', { onLine: true })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms)
function deferred() {
  let resolve!: () => void
  let reject!: (error: Error) => void
  const promise = new Promise<void>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { promise, resolve, reject }
}
function setup(cloud = true) {
  const read = vi.fn(async (_signal: AbortSignal) => {})
  const signedIn = vi.fn(() => true)
  const onFailure = vi.fn()
  const start = () => watchSession({ cloud, signedIn, read, onFailure })
  return { read, signedIn, onFailure, start }
}

describe('Pemeriksaan sesi', () => {
  it('menghitung jeda sejak permintaan selesai, tanpa tumpang tindih bahkan saat fokus kembali', async () => {
    const { read, start } = setup()
    const response = deferred()
    read.mockReturnValueOnce(response.promise)
    const watcher = start()
    window.dispatchEvent(new Event('focus'))
    await tick(16000)
    expect(read).toHaveBeenCalledTimes(1)
    response.resolve()
    await tick(13499)
    expect(read).toHaveBeenCalledTimes(1)
    await tick(1)
    expect(read).toHaveBeenCalledTimes(2)
    watcher.stop()
    window.dispatchEvent(new Event('focus'))
    await tick(60000)
    expect(read).toHaveBeenCalledTimes(2)
  })
  it('menghentikan pemeriksaan saat luring atau tersembunyi dan menggabungkan pemicu pemulihan', async () => {
    const { read, start, onFailure } = setup()
    const watcher = start()
    await tick(1)
    Object.assign(document, { hidden: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await tick(60000)
    Object.assign(navigator, { onLine: false })
    window.dispatchEvent(new Event('offline'))
    expect(onFailure).toHaveBeenCalledOnce()
    Object.assign(document, { hidden: false })
    document.dispatchEvent(new Event('visibilitychange'))
    await tick(60000)
    expect(read).toHaveBeenCalledOnce()
    Object.assign(navigator, { onLine: true })
    window.dispatchEvent(new Event('online'))
    window.dispatchEvent(new Event('focus'))
    await tick(499)
    expect(read).toHaveBeenCalledOnce()
    await tick(1)
    expect(read).toHaveBeenCalledTimes(2)
    watcher.stop()
  })
  it('menunda percobaan ulang bertahap dan kembali ke jadwal biasa setelah pulih', async () => {
    const { read, start, onFailure } = setup(false)
    for (let i = 0; i < 6; i++) read.mockRejectedValueOnce(new Error('Server sibuk'))
    const watcher = start()
    let count = 1
    for (const delay of [3000, 6000, 12000, 24000, 45000, 45000, 4500]) {
      await tick(delay - 1)
      expect(read).toHaveBeenCalledTimes(count)
      await tick(1)
      expect(read).toHaveBeenCalledTimes(++count)
    }
    expect(onFailure).toHaveBeenCalledTimes(6)
    watcher.stop()
  })
  it('menghormati Retry-After walaupun fokus berubah atau pengguna menekan Periksa', async () => {
    const { read, start } = setup()
    read.mockRejectedValueOnce(new ApiError('Tunggu', 429, '20'))
    const watcher = start()
    await tick(4000)
    await watcher.refresh()
    window.dispatchEvent(new Event('focus'))
    await expect(watcher.inspect(async () => null)).rejects.toThrow('Tunggu')
    await tick(16499)
    expect(read).toHaveBeenCalledOnce()
    await tick(1)
    expect(read).toHaveBeenCalledTimes(2)
    watcher.stop()
  })
  it('menghentikan jeda berkala setelah keluar dan melanjutkannya setelah masuk lagi', async () => {
    const { read, start, signedIn } = setup()
    signedIn.mockReturnValue(false)
    const watcher = start()
    await tick(60000)
    expect(read).toHaveBeenCalledOnce()
    signedIn.mockReturnValue(true)
    watcher.restart()
    await tick(13500)
    expect(read).toHaveBeenCalledTimes(2)
    watcher.stop()
  })
  it('membatalkan permintaan yang tertinggal setelah penyimpanan baru dan mengabaikan kegagalannya', async () => {
    const { read, start, onFailure } = setup()
    const pending = deferred()
    read.mockReturnValueOnce(pending.promise)
    const watcher = start()
    watcher.restart()
    expect(read.mock.calls[0][0].aborted).toBe(true)
    pending.reject(new Error('Balasan lama'))
    await tick(13500)
    expect(onFailure).not.toHaveBeenCalled()
    expect(read).toHaveBeenCalledTimes(2)
    watcher.stop()
  })
  it('membaca tanggal Retry-After meski server membalas HTML tanpa membocorkan isinya', async () => {
    const retryAt = Date.now() + 40000
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response('<h1>Internal details</h1>', {
          status: 503,
          headers: { 'Retry-After': new Date(retryAt).toUTCString() },
        }),
    )
    await expect(api('session')).rejects.toMatchObject({
      status: 503,
      retryAt,
      message: 'Server belum tersedia. Coba lagi nanti.',
    })
  })
})

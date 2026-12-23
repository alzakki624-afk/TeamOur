import { useEffect, useRef, useState } from 'react'
import { chatEndpoint } from '../chat/chatRequest'
import { shared } from '../shared'
export function HealthCheck({ localOnly }: { localOnly: boolean }) {
  const [result, tell] = useState('')
  const [busy, wait] = useState(false)
  const request = useRef<AbortController | null>(null)
  const url = shared
    ? '/api/health'
    : location.origin === 'https://alzakki624-afk.github.io'
      ? new URL('/api/health', chatEndpoint).href
      : ''
  useEffect(() => {
    if (localOnly) tell('')
    return () => request.current?.abort()
  }, [localOnly])
  async function check() {
    if (!url || busy || localOnly) return
    const active = new AbortController()
    request.current = active
    wait(true)
    tell('')
    try {
      const response = await fetch(url, {
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: AbortSignal.any([active.signal, AbortSignal.timeout(7500)]),
      })
      if (response.status === 429)
        return tell('Batas permintaan tercapai. Tunggu sebelum memeriksa lagi.')
      if (!response.ok) throw Error()
      const data = await response.json()
      if (data.ok !== true) throw Error()
      if (!active.signal.aborted)
        tell(
          (shared ? 'Server tim' : 'Gerbang percakapan') +
            ' terjangkau. ' +
            (data.chat === true
              ? 'Percakapan dikonfigurasi.'
              : data.chat === false
                ? 'Percakapan belum diaktifkan.'
                : 'Status percakapan belum diketahui.') +
            ' Ketersediaan model dan sisa kuota belum diuji.',
        )
    } catch {
      if (!active.signal.aborted) tell('Layanan tidak dapat dijangkau. Panduan lokal tetap tersedia.')
    } finally {
      wait(false)
    }
  }
  return (
    <section className="sk-library">
      <strong>Koneksi layanan</strong>
      <p className="small muted">
        {localOnly
          ? 'Mode lokal aktif. Pemeriksaan jaringan dimatikan.'
          : url
            ? 'Pemeriksaan hanya menghubungi layanan tanpa isi proyek dan pesan.'
            : 'Pemeriksaan tersedia di situs publik atau server tim.'}
      </p>
      {!localOnly && url && (
        <button className="btn" onClick={check} disabled={busy}>
          {busy ? 'Memeriksa...' : 'Periksa koneksi'}
        </button>
      )}
      {result && !localOnly && <p role="status">{result}</p>}
    </section>
  )
}

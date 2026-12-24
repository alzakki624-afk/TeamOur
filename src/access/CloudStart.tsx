import { useEffect, useState } from 'react'
import { api } from '../shared'
import { Brand } from '../ui'

export type CloudConfig = {
  registration: 'public' | 'private' | 'closed'
  multiWorkspace?: boolean
  mail: boolean
  ai: boolean
  push: boolean
  ready: boolean
  issue?: string
}

function Guidance({ issue }: { issue: string }) {
  switch (issue) {
    case 'database_missing':
    case 'database_unavailable':
      return (
        <>
          <h1>Database belum terhubung</h1>
          <p>
            {issue === 'database_missing'
              ? 'Hubungkan database PostgreSQL dari Neon ke proyek TeamOur di Vercel.'
              : 'Pastikan database PostgreSQL aktif dan bisa diakses dari Vercel.'}
          </p>
          <p>
            Di pengaturan proyek, periksa <strong>Environment Variables</strong>. Pastikan{' '}
            <code>DATABASE_URL</code> atau <code>POSTGRES_URL</code> tersedia untuk lingkungan ini.
            Setelah mengubah pengaturan, jalankan <strong>Redeploy</strong>.
          </p>
        </>
      )
    case 'setup_code':
      return (
        <>
          <h1>Periksa kode penyiapan</h1>
          <p>
            Di Vercel, atur <code>TEAMOUR_SETUP_CODE</code> sepanjang 16 hingga 128 karakter untuk
            pendaftaran privat, lalu jalankan <strong>Redeploy</strong>.
          </p>
        </>
      )
    case 'preview_disabled':
      return (
        <>
          <h1>Buka situs utama TeamOur</h1>
          <p>
            Akses dinonaktifkan untuk pratinjau ini. Gunakan alamat <strong>Production</strong> dari
            proyek Vercel. Untuk menguji pratinjau, gunakan database pengujian terpisah.
          </p>
        </>
      )
    case 'settings':
      return (
        <>
          <h1>Periksa pengaturan proyek</h1>
          <p>
            Minta pengelola memeriksa <strong>Environment Variables</strong> dan log proyek TeamOur di
            Vercel. Jalankan <strong>Redeploy</strong> setelah mengubah pengaturan.
          </p>
        </>
      )
    default:
      return (
        <>
          <h1>TeamOur belum bisa terhubung</h1>
          <p>
            Periksa koneksi internet dan coba lagi. Jika masalah berlanjut, minta pengelola memeriksa
            layanan API di Vercel.
          </p>
        </>
      )
  }
}

export function CloudStart({ onReady }: { onReady: (config: CloudConfig) => void }) {
  const [issue, setIssue] = useState('')
  useEffect(() => {
    if (issue) return
    const request = new AbortController()
    api<CloudConfig>('config', undefined, request.signal)
      .then((config) => {
        if (request.signal.aborted) return
        if (!config.ready) return setIssue(config.issue || 'settings')
        if (!['public', 'private', 'closed'].includes(config.registration)) return setIssue('settings')
        window.__TEAMOUR_ADVICE__ = config.ai === true
        onReady(config)
      })
      .catch(() => {
        if (!request.signal.aborted) setIssue('connection')
      })
    return () => request.abort()
  }, [issue, onReady])
  if (!issue)
    return (
      <main className="splash">
        <p role="status">Menghubungkan ke TeamOur...</p>
      </main>
    )
  return (
    <main className="atmosphere private-entry">
      <section className="card stack cloud-setup">
        <Brand />
        <div className="stack" role="alert">
          <Guidance issue={issue} />
        </div>
        <button type="button" className="btn primary" onClick={() => setIssue('')}>
          Coba lagi
        </button>
        <a href="/cek-deploy.html">Periksa instalasi</a>
      </section>
    </main>
  )
}

import { useEffect, useState, type FormEvent } from 'react'
import { RefreshCw, ShieldCheck } from 'lucide-react'
import { useServiceAccount } from '../access/SharedAccess'
import { useApp } from '../app'
import { api } from '../shared'
import { Sheet } from '../ui'

type Report = {
  stats: {
    workspaces: number
    accounts: number
    verified: number
    suspended: number
    sessions: number
    openTickets: number
    aiUsed: number
    backedUpToday: number
  }
  registration: { paused: boolean; canChange: boolean; revision: string; changedAt: number | null }
  services: {
    mail: boolean
    ai: boolean
    pooled: boolean
    scheduledBackup: boolean
    accountLimit: number
    serverLimit: number
    signupLimit: number
  }
  checkedAt: number
}

const dateTime = (stamp: number) =>
  new Date(stamp).toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
const explain = (error: unknown) =>
  error instanceof Error && error.name === 'Error' ? error.message : 'Periksa koneksi dan perbarui data.'

function SiteReport({ close }: { close: () => void }) {
  const { me } = useApp()
  const [report, setReport] = useState<Report>()
  const [version, reload] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirm, setConfirm] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setReport(undefined)
    setError('')
    setConfirm('')
    api<Report>('site-admin', undefined, signal)
      .then((data) => {
        if (!signal.aborted) setReport(data)
      })
      .catch((err) => {
        if (!signal.aborted) setError(explain(err))
      })
    return () => controller.abort()
  }, [version, me.id])

  async function changeRegistration(event: FormEvent) {
    event.preventDefault()
    if (saving || !report?.registration.canChange) return
    setError('')
    setNotice('')
    setSaving(true)
    const { paused, revision } = report.registration
    try {
      await api('site-admin', { userId: me.id, paused: !paused, revision, confirm })
      setNotice(paused ? 'Pembuatan ruang baru dibuka kembali.' : 'Pembuatan ruang baru dijeda.')
      reload((n) => n + 1)
    } catch (err) {
      setConfirm('')
      setError(explain(err))
      setReport(undefined)
    } finally {
      setSaving(false)
    }
  }

  const paused = report?.registration.paused
  const word = paused ? 'BUKA' : 'JEDA'
  const loading = !report && !error
  return (
    <Sheet title="Admin situs" onClose={close}>
      <div className="stack">
        <p className="muted small">
          Ringkasan semua ruang kerja. Data pribadi, isi proyek, dan isi laporan bantuan tetap di ruang
          masing-masing.
        </p>
        <button
          className="btn ghost"
          disabled={saving || loading}
          onClick={() => {
            setNotice('')
            reload((n) => n + 1)
          }}
        >
          <RefreshCw />
          {loading ? 'Memuat ringkasan...' : 'Perbarui data'}
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {report && (
          <>
            <Metrics {...report} />
            <section className="cm-inset stack">
              <h3>Pembuatan ruang baru</h3>
              <p className="small">
                {report.registration.canChange
                  ? paused
                    ? 'Dijeda'
                    : 'Terbuka'
                  : 'Dibatasi oleh konfigurasi server'}
                {report.registration.changedAt &&
                  ' · Terakhir diubah ' + dateTime(report.registration.changedAt)}
              </p>
              <p className="muted small">
                Selama jeda, pengguna tetap bisa masuk dan menerima undangan ke ruang yang sudah ada.
              </p>
              {report.registration.canChange && (
                <details className="cm-rights">
                  <summary>{paused ? 'Buka kembali pendaftaran' : 'Jeda pendaftaran'}</summary>
                  <form className="stack" onSubmit={changeRegistration}>
                    <label className="field">
                      Ketik {word} untuk mengonfirmasi perubahan di seluruh situs
                      <input
                        autoComplete="off"
                        value={confirm}
                        maxLength={4}
                        disabled={saving}
                        onChange={(e) => setConfirm(e.target.value)}
                        required
                      />
                    </label>
                    <button className="btn" type="submit" disabled={confirm !== word || saving}>
                      {saving
                        ? 'Menyimpan...'
                        : paused
                          ? 'Buka pembuatan ruang baru'
                          : 'Jeda pembuatan ruang baru'}
                    </button>
                  </form>
                </details>
              )}
            </section>
          </>
        )}
      </div>
    </Sheet>
  )
}

function Metrics({ stats, services, checkedAt }: Report) {
  const flags = [
    ['Email', services.mail],
    ['Asisten daring', services.ai],
    ['Cadangan terjadwal', services.scheduledBackup],
    ['Koneksi Neon pooled', services.pooled],
  ] as const
  return (
    <>
      <section className="cm-rights">
        <dl
          style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,8.5rem),1fr))', gap: '0.5rem' }}
        >
          {[
            ['Ruang kerja', stats.workspaces],
            ['Akun', stats.accounts],
            ['Terverifikasi', stats.verified],
            ['Ditangguhkan', stats.suspended],
            ['Sesi aktif', stats.sessions],
            ['Laporan terbuka', stats.openTickets],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="small">{label}</dt>
              <dd style={{ fontSize: '1.25rem', fontWeight: 700 }}>{value.toLocaleString('id-ID')}</dd>
            </div>
          ))}
        </dl>
        <p className="small muted">
          Diperiksa {dateTime(checkedAt)}. Satu akun dapat memiliki beberapa sesi aktif.
        </p>
      </section>
      <section className="cm-inset stack">
        <h3>Hari ini (UTC)</h3>
        <label className="field">
          Cadangan ruang · {stats.backedUpToday} dari {stats.workspaces}
          <progress max={Math.max(1, stats.workspaces)} value={stats.backedUpToday} />
        </label>
        <label className="field">
          Permintaan AI · {stats.aiUsed} dari {services.serverLimit}
          <progress max={services.serverLimit} value={stats.aiUsed} />
        </label>
        <p className="small muted">
          Termasuk cadangan saat data berubah. Kuota dihitung saat permintaan AI diterima, meski penyedia
          gagal menjawab.
        </p>
        <details className="cm-rights">
          <summary>Konfigurasi layanan</summary>
          {flags.map(([name, enabled]) => (
            <p className="small" key={name}>
              {name} · {enabled ? 'Terkonfigurasi' : 'Perlu diperiksa'}
            </p>
          ))}
          <p className="small">AI per akun per hari · {services.accountLimit}</p>
          <p className="small">Ruang baru per IP per jam · {services.signupLimit}</p>
          <p className="muted small">
            Konfigurasi ini tidak menguji pengiriman email atau respons penyedia.
          </p>
        </details>
      </section>
    </>
  )
}

export function SiteAdmin() {
  const account = useServiceAccount()
  const [open, show] = useState(false)
  if (!account?.siteAdmin) return null
  return (
    <>
      <button className="btn" aria-haspopup="dialog" onClick={() => show(true)}>
        <ShieldCheck />
        Admin situs
      </button>
      {open && <SiteReport close={() => show(false)} />}
    </>
  )
}

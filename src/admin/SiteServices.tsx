import { useState, type FormEvent } from 'react'
import { CircleCheck, CirclePause, DatabaseBackup, TriangleAlert } from 'lucide-react'
import { useApp } from '../app'
import { api } from '../shared'
import { siteTime, siteError } from './SiteHelp'
import { type Report } from './siteReport'
import { Usage } from './SiteOverview'
export function Services({ report, refresh }: { report: Report; refresh: () => void }) {
  const { me } = useApp()
  const { services, stats, registration } = report
  const [busy, save] = useState(false)
  const [error, fail] = useState('')
  const [message, say] = useState('')
  const [confirm, setConfirm] = useState('')
  const [action, choose] = useState<'backup' | 'registration'>()
  const [reviewed, setReviewed] = useState(registration.revision)
  const stale = action === 'registration' && registration.revision !== reviewed
  const word = action === 'backup' ? 'CADANGKAN' : registration.paused ? 'BUKA' : 'JEDA'
  const label = registration.paused ? 'Buka pendaftaran' : 'Jeda pendaftaran'
  const missing = Math.max(0, stats.workspaces - stats.backedUpToday)
  function start(next?: typeof action) {
    setReviewed(registration.revision)
    choose(next)
    setConfirm('')
    fail('')
    say('')
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !action || confirm !== word || stale) return
    save(true)
    fail('')
    try {
      let result = ''
      if (action === 'backup') {
        const { saved } = await api<{ saved: number }>('site-maintenance', { userId: me.id, confirm })
        result = saved
          ? saved + ' ruang berhasil dicadangkan.'
          : 'Semua ruang sudah memiliki cadangan hari ini.'
      } else {
        await api('site-admin', {
          userId: me.id,
          paused: !registration.paused,
          revision: registration.revision,
          confirm,
        })
        result = registration.paused ? 'Pendaftaran kembali terbuka.' : 'Pendaftaran ruang baru dijeda.'
      }
      start()
      say(result)
      refresh()
    } catch (err) {
      fail(siteError(err))
      setConfirm('')
      refresh()
    } finally {
      save(false)
    }
  }
  const confirmation = (
    <form className="stack" onSubmit={submit}>
      <label className="field">
        Ketik {word} untuk melanjutkan
        <input
          autoFocus
          autoComplete="off"
          required
          value={confirm}
          disabled={busy}
          maxLength={word.length}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </label>
      {stale && (
        <p role="alert">Pengaturan telah berubah. Batalkan dan periksa kembali sebelum melanjutkan.</p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="ops-controls">
        <button className="btn" disabled={busy || stale || confirm !== word}>
          {busy ? 'Memproses...' : action === 'backup' ? 'Jalankan pencadangan' : label}
        </button>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => start()}>
          Batal
        </button>
      </div>
    </form>
  )
  return (
    <>
      {message && (
        <p className="ops-success" role="status">
          {message}
        </p>
      )}
      <div className="ops-grid ops-services">
        <section className="card ops-card">
          <h2>
            <DatabaseBackup /> Cadangan ruang kerja
          </h2>
          <h3>
            {missing ? missing + ' ruang belum dicadangkan hari ini' : 'Cadangan hari ini lengkap'}
          </h3>
          <p>
            Server menyimpan salinan data setiap tim untuk pemulihan. Lengkapi salinan yang belum ada
            untuk hari ini (UTC) tanpa menimpa salinan sebelumnya.
          </p>
          {action === 'backup' ? (
            confirmation
          ) : (
            <button className="btn" disabled={busy || !missing} onClick={() => start('backup')}>
              Lengkapi cadangan
            </button>
          )}
        </section>
        <section className="card ops-card">
          <h2>
            <CirclePause /> Pendaftaran ruang baru
          </h2>
          <h3>
            {!registration.canChange
              ? 'Dibatasi oleh server'
              : registration.paused
                ? 'Dijeda'
                : 'Terbuka'}
          </h3>
          <p>
            Jeda jika ada lonjakan pendaftaran yang mencurigakan. Pengguna tetap bisa masuk dan menerima
            undangan ke ruang yang sudah ada.
          </p>
          {registration.changedAt && <small>Diubah {siteTime(registration.changedAt)}</small>}
          {registration.canChange &&
            (action === 'registration' ? (
              confirmation
            ) : (
              <button className="btn" disabled={busy} onClick={() => start('registration')}>
                {label}
              </button>
            ))}
        </section>
        <section className="card ops-card">
          <h2>Koneksi dan konfigurasi</h2>
          {(
            [
              ['Database Neon', true],
              ['Koneksi bersama Neon', services.pooled],
              ['Email verifikasi', services.mail],
              ['Asisten daring', services.ai],
              ['Cadangan terjadwal', services.scheduledBackup],
            ] as const
          ).map(([label, ok], i) => (
            <div className="ops-line" key={label}>
              <span>{label}</span>
              <b className={ok ? 'ops-ok' : 'ops-warn'}>
                {ok ? <CircleCheck /> : <TriangleAlert />}
                {!i ? 'Terbaca' : ok ? 'Diatur' : 'Periksa'}
              </b>
            </div>
          ))}
          <p>
            Database terbaca saat pembaruan terakhir. Status diatur berarti pengaturan tersedia.
            Pengiriman email dan jawaban AI perlu diuji terpisah.
          </p>
        </section>
        <section className="card ops-card">
          <h2>Pemakaian hari ini (UTC)</h2>
          <Usage report={report} />
          <p>Permintaan dihitung saat diterima, termasuk ketika penyedia gagal menjawab.</p>
        </section>
        <section className="card ops-card">
          <h2>Aturan server</h2>
          <p>
            Server menjalankan aturan TeamOur dan menyimpan perubahan agar bisa dibuka di perangkat lain.
          </p>
          <div className="ops-line">
            Permintaan asisten per akun per hari <b>{services.accountLimit}</b>
          </div>
          <div className="ops-line">
            Ruang baru per alamat IP per jam <b>{services.signupLimit}</b>
          </div>
        </section>
        <section className="card ops-card">
          <h2>Ruang kerja</h2>
          <p>
            Setiap ruang berisi anggota dan pekerjaan satu tim. Panel ini hanya menampilkan jumlah
            keseluruhan.
          </p>
          <div className="ops-line">
            Laporan internal yang terbuka <b>{stats.openTickets}</b>
          </div>
          <p>
            Pengelola tim menjawab laporan internal. Admin situs menerima laporan yang dikirim ke Bantuan
            admin situs.
          </p>
        </section>
      </div>
    </>
  )
}

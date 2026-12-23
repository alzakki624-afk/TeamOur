import { useState } from 'react'
import { ExternalLink, Server } from 'lucide-react'
import { Sheet } from '../ui'
import { teamAddress } from './teamAddress'

export function TeamServerEntry() {
  const [open, show] = useState(false)
  const [input, change] = useState('')
  const [target, confirm] = useState('')
  const [error, fail] = useState(false)
  const close = () => {
    show(false)
    change('')
    confirm('')
    fail(false)
  }
  return (
    <section className="card stack" aria-label="Akses server tim">
      <h2>Bekerja bersama tim</h2>
      <p className="small muted">
        Akun ini hanya ada di peramban Anda. Gunakan akun terpisah untuk masuk ke server tim. Data lokal
        tidak ikut dikirim.
      </p>
      <div>
        <button className="btn" type="button" aria-haspopup="dialog" onClick={() => show(true)}>
          <Server size={16} aria-hidden />
          Buka server tim
        </button>
      </div>
      {open && (
        <Sheet title="Buka server tim" onClose={close}>
          <form
            className="stack"
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              const address = teamAddress(input, window.location.origin)
              confirm(address)
              fail(!address)
            }}
          >
            <p>
              Gunakan alamat HTTPS dari pengelola tim yang Anda kenal. Jika menerima tautan undangan,
              buka langsung dari pesan pengirim.
            </p>
            <label className="field">
              Alamat server tim
              <input
                type="url"
                required
                maxLength={512}
                autoComplete="off"
                spellCheck={false}
                placeholder="https://tim.contoh.id"
                value={input}
                aria-invalid={error}
                aria-describedby={error ? 'team-address-error' : undefined}
                onChange={(e) => {
                  change(e.target.value)
                  confirm('')
                  fail(false)
                }}
              />
            </label>
            {error && (
              <p id="team-address-error" role="alert">
                Masukkan alamat server lain dengan HTTPS, tanpa jalur, sandi, atau kode undangan.
              </p>
            )}
            {!target ? (
              <button className="btn" type="submit">
                Periksa alamat
              </button>
            ) : (
              <div className="stack" aria-live="polite">
                <strong style={{ overflowWrap: 'anywhere' }}>{target}</strong>
                <p className="small muted">
                  Cocokkan alamat dengan pengelola sebelum melanjutkan. Jika perlu salinan, unduh
                  cadangan secara terpisah.
                </p>
                <a
                  href={target}
                  target="_blank"
                  rel="noopener noreferrer"
                  referrerPolicy="no-referrer"
                  className="btn"
                >
                  <ExternalLink size={16} aria-hidden />
                  Buka di tab baru
                </a>
              </div>
            )}
          </form>
        </Sheet>
      )}
    </section>
  )
}

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Building2, Check, Link2, MailOpen, Plus, RefreshCw } from 'lucide-react'
import { useApp } from '../app'
import { roleLabel } from '../labels'
import { api } from '../shared'
import { Sheet } from '../ui'
import { invitationToken, useServiceAccount, useSaving } from './SharedAccess'
import '../styles/memberships.css'

type Entry = { id: string; name: string; type: string; role: string }
type Invite = Entry & { owner: string; until: number; reference: string }
type Directory = {
  spaces: (Entry & { current: boolean; primary: boolean })[]
  invitations: Invite[]
  verified: boolean
  canCreate: boolean
}
type Mode = 'list' | 'create' | 'link'

export function Memberships() {
  const { close, go, me } = useApp()
  const service = useServiceAccount()
  const [data, show] = useState<Directory>()
  const [mode, setMode] = useState<Mode>('list')
  const [reload, retry] = useState(0)
  const [error, report] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const title = useRef<HTMLHeadingElement>(null)
  const saving = useSaving()
  const disabled = busy || saving || loading
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    report('')
    api<Directory>('memberships', undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) show(result)
      })
      .catch((err) => {
        if (!controller.signal.aborted) report(err.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [reload])
  function navigate(next: Mode) {
    setMode(next)
    report('')
    requestAnimationFrame(() => title.current?.focus())
  }
  async function move(action: 'switch-space' | 'create-space' | 'join', payload: object) {
    if (!service?.move || disabled) return
    setBusy(true)
    report('')
    try {
      await service.move(action, payload)
    } catch (err) {
      report(err instanceof Error ? err.message : 'Tidak dapat membuka ruang. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet
      title="Ruang &amp; undangan"
      accountHeader={<strong className="space-directory-title">Ruang &amp; undangan</strong>}
      onClose={close}
    >
      <div className="space-directory">
        <div className="space-heading">
          {mode !== 'list' && (
            <button
              className="icon-btn"
              aria-label="Kembali ke daftar ruang"
              disabled={busy}
              onClick={() => navigate('list')}
            >
              <ArrowLeft />
            </button>
          )}
          <h3 tabIndex={-1} ref={title}>
            {mode === 'create' ? 'Buat ruang kerja' : mode === 'link' ? 'Gabung lewat tautan' : me.name}
          </h3>
          {mode === 'list' && (
            <button
              className="icon-btn"
              aria-label="Perbarui daftar ruang"
              disabled={disabled}
              onClick={() => retry(reload + 1)}
            >
              <RefreshCw />
            </button>
          )}
        </div>
        {loading && <p role="status">Memeriksa keanggotaan...</p>}
        {data && mode === 'list' && (
          <>
            <section className="space-group" aria-label="Ruang Anda">
              {data.spaces.map((space) => (
                <button
                  key={space.id}
                  className="space-option"
                  aria-current={space.current || undefined}
                  disabled={disabled || space.current}
                  onClick={() => move('switch-space', { id: space.id })}
                >
                  <Building2 />
                  <span>
                    <strong>{space.name}</strong>
                    <small>
                      {roleLabel(space.role)} · {space.type}
                      {space.primary ? ' · Ruang utama' : ''}
                    </small>
                  </span>
                  {space.current ? <Check aria-label="Ruang aktif" /> : <ArrowRight />}
                </button>
              ))}
            </section>
            {data.verified ? (
              <>
                <section className="space-group" aria-label="Undangan masuk">
                  <h3>Undangan masuk</h3>
                  {!data.invitations.length && (
                    <p className="muted">Belum ada undangan untuk {me.email}.</p>
                  )}
                  {data.invitations.map((invite) => (
                    <article className="space-invitation" key={invite.reference}>
                      <div className="space-heading">
                        <MailOpen />
                        <strong>{invite.name}</strong>
                      </div>
                      <p>
                        {invite.owner} mengundang Anda sebagai {roleLabel(invite.role)}.
                      </p>
                      <small>
                        Berlaku hingga{' '}
                        {new Date(invite.until).toLocaleString('id-ID', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </small>
                      <button
                        className="btn primary"
                        disabled={disabled}
                        onClick={() => move('join', { id: invite.id, reference: invite.reference })}
                      >
                        Terima undangan <ArrowRight />
                      </button>
                    </article>
                  ))}
                </section>
                <div className="space-actions">
                  <button className="btn" disabled={disabled} onClick={() => navigate('link')}>
                    <Link2 />
                    Gabung lewat tautan
                  </button>
                  {data.canCreate && (
                    <button className="btn" disabled={disabled} onClick={() => navigate('create')}>
                      <Plus />
                      Buat ruang kerja
                    </button>
                  )}
                </div>
              </>
            ) : (
              <section className="space-group">
                <h3>Verifikasi email Anda</h3>
                <p className="muted">
                  Verifikasi {me.email} agar bisa menerima undangan atau membuat ruang lain.
                </p>
                <button className="btn primary" onClick={() => go('profile')}>
                  Buka profil <ArrowRight />
                </button>
              </section>
            )}
          </>
        )}
        {mode === 'create' && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              const form = new FormData(e.currentTarget)
              const workspace = String(form.get('workspace') ?? '').trim()
              if (!workspace) return report('Isi nama ruang kerja.')
              void move('create-space', { workspace, type: form.get('type') })
            }}
          >
            <p className="muted">
              Anda menjadi pemilik ruang baru. Proyek dan anggota ruang lain tetap terpisah.
            </p>
            <label className="field">
              Nama ruang kerja
              <input required name="workspace" maxLength={60} placeholder="Contoh, Tim Acara" />
            </label>
            <label className="field">
              Jenis ruang kerja
              <select name="type">
                {['Umum', 'Usaha', 'Organisasi', 'Pendidikan'].map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
            </label>
            <button className="btn primary" disabled={disabled}>
              Buat dan buka ruang
            </button>
          </form>
        )}
        {mode === 'link' && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              const token = invitationToken(String(new FormData(e.currentTarget).get('link') ?? ''))
              if (!token) return report('Gunakan tautan TeamOur atau kode lengkap dari pemilik ruang.')
              void move('join', { token })
            }}
          >
            <p className="muted">Gunakan undangan yang ditujukan ke {me.email}.</p>
            <label className="field">
              Tautan atau kode undangan
              <input
                name="link"
                required
                maxLength={1024}
                autoComplete="off"
                spellCheck={false}
                placeholder="Tempel undangan dari pemilik"
              />
            </label>
            <button className="btn primary" disabled={disabled}>
              Terima dan bergabung
            </button>
          </form>
        )}
        {busy && <p role="status">Membuka ruang kerja...</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  )
}

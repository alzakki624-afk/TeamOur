import { useEffect, useState, type FormEvent } from 'react'
import { Search } from 'lucide-react'
import { useApp } from '../app'
import { api } from '../shared'
import { SiteList, siteError, siteTime } from './SiteHelp'

type Account = {
  id: string
  name: string
  email: string
  verified: boolean
  suspended: boolean
  siteSuspended: boolean
  owner: boolean
  sessions: number
  self: boolean
}
type Entry = { target: string; action: string; reason: string; at: number }
const actions = {
  suspend: {
    label: 'Tangguhkan akses',
    word: 'TANGGUHKAN',
    warning: 'Semua sesi akan berakhir. Akun tidak dapat masuk sampai admin situs memulihkan akses.',
    done: 'Akses ditangguhkan dan semua sesi diakhiri.',
  },
  restore: {
    label: 'Pulihkan akses',
    word: 'PULIHKAN',
    warning: 'Pengguna dapat masuk kembali dengan kata sandinya.',
    done: 'Akses dipulihkan.',
  },
  logout: {
    label: 'Akhiri semua sesi',
    word: 'KELUARKAN',
    warning: 'Pengguna akan keluar dari semua perangkat dan dapat langsung masuk kembali.',
    done: 'Semua sesi diakhiri.',
  },
}
type Action = keyof typeof actions

function AuditTrail({ version }: { version: number }) {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<Entry[]>()
  const [error, setError] = useState('')
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const { signal } = controller
    setRows(undefined)
    setError('')
    api<{ rows: Entry[] }>('site-audit', undefined, signal)
      .then((result) => {
        if (!signal.aborted) setRows(result.rows)
      })
      .catch((err) => {
        if (!signal.aborted) setError(siteError(err))
      })
    return () => controller.abort()
  }, [open, version])
  return (
    <details className="cm-rights" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Riwayat tindakan</summary>
      {open && (
        <div className="stack">
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : !rows ? (
            <p role="status">Memuat riwayat...</p>
          ) : (
            !rows.length && <p className="muted small">Belum ada tindakan.</p>
          )}
          {rows?.map((entry, index) => (
            <article className="cm-inset small" key={index}>
              <strong>
                {actions[entry.action as Action]?.label ?? entry.action} · {siteTime(entry.at)}
              </strong>
              <p className="muted">Referensi akun · {entry.target}</p>
              <p style={{ whiteSpace: 'pre-wrap' }}>{entry.reason}</p>
            </article>
          ))}
        </div>
      )}
    </details>
  )
}

function AccountRow({
  account,
  busy,
  setBusy,
  saved,
}: {
  account: Account
  busy: boolean
  setBusy: (busy: boolean) => void
  saved: (text: string) => void
}) {
  const { me } = useApp()
  const [action, setAction] = useState<Action>()
  const [reason, setReason] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const selection = action && actions[action]
  const allowed: Action[] = account.self
    ? []
    : account.suspended
      ? account.siteSuspended
        ? ['restore']
        : []
      : account.sessions
        ? ['logout', 'suspend']
        : ['suspend']
  const note = reason.trim().replace(/[\r\n\t]+/g, ' ')
  const valid = selection && confirm === selection.word && [...note].length >= 5 && note.length <= 500

  function choose(next?: Action) {
    setAction(next)
    setReason('')
    setConfirm('')
    setError('')
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !action || !allowed.includes(action) || !selection || !valid) return
    setBusy(true)
    setError('')
    try {
      await api('site-accounts', {
        userId: me.id,
        target: account.id,
        action,
        reason: note,
        confirm,
      })
      saved(account.name + ' · ' + selection.done)
    } catch (err) {
      setConfirm('')
      setError(siteError(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <article className="cm-inset stack" style={{ gap: '0.75rem' }}>
      <div className="cm-team-tools">
        <strong>
          {account.name}
          {account.self && ' · Anda'}
        </strong>
        <span className={account.suspended ? 'badge badge-amber' : 'badge badge-green'}>
          {account.suspended ? 'Ditangguhkan' : 'Aktif'}
        </span>
      </div>
      <div>
        <p className="small">
          {account.email} · {account.verified ? 'Terverifikasi' : 'Belum terverifikasi'}
        </p>
        <p className="small">
          {account.owner && 'Pemilik ruang · '}
          {account.sessions} sesi aktif
        </p>
      </div>
      <p className="muted small">
        Referensi akun ·{' '}
        <code style={{ userSelect: 'all', overflowWrap: 'anywhere' }}>{account.id}</code>
      </p>
      {account.suspended && !account.siteSuspended && (
        <p className="small muted">Hanya operator ruang yang dapat memulihkan penangguhan ini.</p>
      )}
      {!!allowed.length && (
        <details
          className="cm-rights"
          onToggle={(event) => {
            if (!event.currentTarget.open && !busy) choose()
          }}
        >
          <summary>Kelola akses {account.name}</summary>
          {action && selection ? (
            <form className="stack" onSubmit={submit}>
              <strong>
                {selection.label} · {account.name}
              </strong>
              <p className="small">{selection.warning}</p>
              {action === 'suspend' && account.owner && (
                <p className="cm-warning small">
                  Akun ini satu-satunya pemilik ruang. Selama ditangguhkan, pemilik tidak dapat mengelola
                  anggota dan proyek.
                </p>
              )}
              <label className="field">
                Alasan tindakan (5 sampai 500 karakter)
                <textarea
                  name="reason"
                  required
                  minLength={5}
                  maxLength={500}
                  disabled={busy}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              <label className="field">
                Ketik {selection.word} untuk konfirmasi
                <input
                  name="confirm"
                  required
                  autoComplete="off"
                  spellCheck={false}
                  disabled={busy}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                />
              </label>
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
              <div className="cm-session">
                <button type="button" className="btn ghost" disabled={busy} onClick={() => choose()}>
                  Batal
                </button>
                <button
                  type="submit"
                  className={action === 'restore' ? 'btn primary' : 'btn danger'}
                  disabled={busy || !valid}
                >
                  {busy ? 'Menyimpan...' : selection.label}
                </button>
              </div>
            </form>
          ) : (
            <div className="cm-session">
              {allowed.map((item) => (
                <button
                  type="button"
                  className="btn"
                  key={item}
                  disabled={busy}
                  onClick={() => choose(item)}
                >
                  {actions[item].label}
                </button>
              ))}
            </div>
          )}
        </details>
      )}
    </article>
  )
}

export function AccountTools({
  initialQuery = '',
  onChanged,
}: {
  initialQuery?: string
  onChanged?: () => void
}) {
  const { me } = useApp()
  const [input, setInput] = useState(initialQuery)
  const [query, search] = useState(initialQuery)
  const [busy, setBusy] = useState(false)
  const [version, reload] = useState(0)
  const [notice, notify] = useState('')

  function filter(text: string) {
    if (busy) return
    notify('')
    setInput(text)
    search(text)
    if (query === text) reload((n) => n + 1)
  }
  function saved(text: string) {
    onChanged?.()
    notify(text)
    reload((n) => n + 1)
  }
  function saving(value: boolean) {
    if (value) notify('')
    setBusy(value)
  }
  return (
    <section className="stack">
      <h3>Akun pengguna</h3>
      <p className="small muted">
        Cari berdasarkan sebagian nama, alamat email lengkap atau referensi akun dari laporan. Periksa
        referensi sebelum mengubah akses.
      </p>
      <form
        className="cm-availability"
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          filter(input.trim())
        }}
      >
        <label className="field">
          Cari akun
          <input
            type="search"
            autoComplete="off"
            spellCheck={false}
            maxLength={254}
            disabled={busy}
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
        </label>
        <button type="submit" className="btn" disabled={busy}>
          <Search /> Cari
        </button>
        {(input || query) && (
          <button type="button" className="btn ghost" disabled={busy} onClick={() => filter('')}>
            Hapus pencarian
          </button>
        )}
      </form>
      <AuditTrail key={me.id} version={version} />
      {notice && (
        <p role="status" className="small">
          {notice}
        </p>
      )}
      <SiteList<Account>
        key={me.id + '/' + query}
        source={{ path: 'site-accounts/list', query }}
        version={version}
        busy={busy}
        empty={query ? 'Tidak ada akun yang cocok.' : 'Belum ada akun.'}
      >
        {(account) => (
          <AccountRow key={account.id} account={account} busy={busy} setBusy={saving} saved={saved} />
        )}
      </SiteList>
    </section>
  )
}

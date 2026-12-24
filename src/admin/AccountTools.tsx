import { useEffect, useRef, useState, type FormEvent } from 'react'
import { BadgeCheck, ChevronDown, Search } from 'lucide-react'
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

function AuditTrail({ version, refreshVersion }: { version: number; refreshVersion?: number }) {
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
  }, [open, version, refreshVersion])
  return (
    <details className="card dir-audit" onToggle={(event) => setOpen(event.currentTarget.open)}>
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
              <p className="muted">Akun · …{entry.target.slice(-8)}</p>
              <p style={{ whiteSpace: 'pre-wrap' }}>{entry.reason}</p>
            </article>
          ))}
        </div>
      )}
    </details>
  )
}

export type Drafts = Map<string, { action: Action; reason: string }>

function AccountRow({
  drafts,
  account,
  busy,
  setBusy,
  saved,
}: {
  account: Account
  drafts: Drafts
  busy: boolean
  setBusy: (busy: boolean) => void
  saved: (text: string) => void
}) {
  const { me } = useApp()
  const [action, setAction] = useState<Action | undefined>(drafts.get(account.id)?.action)
  const [reason, setReason] = useState(drafts.get(account.id)?.reason || '')
  const [expanded, expand] = useState(false)
  const [pending, setPending] = useState(false)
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
    drafts.delete(account.id)
    setAction(next)
    setReason('')
    setConfirm('')
    setError('')
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !action || !allowed.includes(action) || !selection || !valid) return
    setBusy(true)
    setPending(true)
    setError('')
    try {
      await api('site-accounts', {
        userId: me.id,
        target: account.id,
        action,
        reason: note,
        confirm,
      })
      choose()
      expand(false)
      saved(account.name + ' · ' + selection.done)
    } catch (err) {
      setConfirm('')
      setError(siteError(err))
    } finally {
      setPending(false)
      setBusy(false)
    }
  }
  return (
    <article className="dir-account">
      <div className="dir-account-line">
        <div className="dir-person">
          <span aria-hidden="true" className="dir-initial">
            {Array.from(account.name.trim())[0]?.toUpperCase()}
          </span>
          <div>
            <strong>
              {account.name}
              {account.self && ' · Anda'}
            </strong>
            <div className="dir-email small muted">
              {account.email}
              {account.verified ? (
                <span className="dir-verified" title="Email terverifikasi">
                  <BadgeCheck aria-hidden="true" />
                  <span className="sr-only">Terverifikasi</span>
                </span>
              ) : (
                <span className="dir-unverified">Belum terverifikasi</span>
              )}
            </div>
          </div>
        </div>
        <span className="dir-role">{account.owner ? 'Pemilik ruang' : 'Anggota'}</span>
        <span className="dir-sessions">
          {account.sessions} <span>sesi aktif</span>
        </span>
        <span className={account.suspended ? 'dir-state paused' : 'dir-state'}>
          {account.suspended ? 'Ditangguhkan' : 'Aktif'}
        </span>
        {allowed.length ? (
          <button
            type="button"
            className="btn dir-manage"
            disabled={busy}
            aria-label={'Kelola akses ' + account.name}
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            {expanded ? 'Tutup' : action ? 'Lanjutkan' : 'Kelola'}
            <ChevronDown aria-hidden="true" />
          </button>
        ) : (
          <span className="small muted dir-manage">{account.self ? 'Akun Anda' : 'Akses tim'}</span>
        )}
      </div>
      {account.suspended && !account.siteSuspended && (
        <p className="small muted">Hanya pengelola ruang yang dapat memulihkan akses ini.</p>
      )}
      {!!allowed.length && expanded && (
        <div className="dir-reply">
          <div className="small muted">
            Referensi akun · <code>{account.id}</code>
          </div>
          {action && selection && allowed.includes(action) ? (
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
                  onChange={(event) => {
                    setReason(event.target.value)
                    drafts.set(account.id, { action, reason: event.target.value })
                  }}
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
                  {pending ? 'Menyimpan...' : selection.label}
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
        </div>
      )}
    </article>
  )
}

type AccountProps = {
  draftStore?: Drafts
  initialQuery?: string
  selection?: number
  onChanged?: () => void
  refreshVersion?: number
}
export function AccountTools(props: AccountProps) {
  const { me, db } = useApp()
  return <AccountDirectory key={JSON.stringify([me.id, db.id])} {...props} />
}
function AccountDirectory({
  initialQuery = '',
  selection,
  onChanged,
  refreshVersion,
  draftStore,
}: AccountProps) {
  const localDrafts = useRef<Drafts>(new Map()).current
  const drafts = draftStore ?? localDrafts
  const [input, setInput] = useState(initialQuery)
  const [query, search] = useState(initialQuery)
  const [busy, setBusy] = useState(false)
  const [version, reload] = useState(0)
  const [notice, notify] = useState('')

  useEffect(() => {
    setInput(initialQuery)
    search(initialQuery)
    notify('')
  }, [selection, initialQuery])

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
    <div className="stack">
      <section className="card dir-panel">
        <h2>Akun pengguna</h2>
        <form
          className="dir-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault()
            filter(input.trim())
          }}
        >
          <label className="field">
            <span className="sr-only">Cari akun</span>
            <input
              type="search"
              placeholder="Nama, email atau ID"
              title="Cari dengan nama, alamat email lengkap atau ID akun"
              autoComplete="off"
              spellCheck={false}
              maxLength={254}
              disabled={busy}
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
          </label>
          <button type="submit" className="btn primary" disabled={busy}>
            <Search aria-hidden="true" /> Cari
          </button>
          {(input || query) && (
            <button type="button" className="btn ghost" disabled={busy} onClick={() => filter('')}>
              Hapus pencarian
            </button>
          )}
        </form>
        {notice && (
          <p role="status" className="small">
            {notice}
          </p>
        )}
        <SiteList<Account>
          key={query}
          source={{ path: 'site-accounts/list', query }}
          version={version}
          refreshVersion={refreshVersion}
          busy={busy}
          empty={query ? 'Tidak ada akun yang cocok.' : 'Belum ada akun.'}
          headers={
            <div className="dir-account-line dir-columns" aria-hidden="true">
              <span>Pengguna</span>
              <span>Peran</span>
              <span>Sesi aktif</span>
              <span>Status</span>
              <span>Akses</span>
            </div>
          }
        >
          {(account) => (
            <AccountRow
              key={account.id}
              account={account}
              drafts={drafts}
              busy={busy}
              setBusy={saving}
              saved={saved}
            />
          )}
        </SiteList>
      </section>
      <AuditTrail version={version} refreshVersion={refreshVersion} />
    </div>
  )
}

import {
  useEffect,
  useRef,
  useState,
  createContext,
  useContext,
  type ReactNode,
  type FormEvent,
} from 'react'
import {
  Building2,
  Check,
  Copy,
  Eye,
  EyeOff,
  Link2,
  LogOut,
  UserPlus,
  UserRound,
  UsersRound,
} from 'lucide-react'
import '../styles/join.css'
import { createPortal } from 'react-dom'
import {
  prepareTaskMerge,
  taskDifferences,
  spaceLimit,
  workspaceSize,
  type TaskSelection,
} from './syncPreview'
import { getMode } from '../display/adaptive'
import { ReadingPreferences } from '../display/ReadingPreferences'
import {
  api,
  beginSave,
  cloud,
  requestLimit,
  requestLimitMB,
  type SharedSession,
  type Snapshot as BaseSnapshot,
} from '../shared'
import { DisplayContext, useApp } from '../app'
import { Brand, Sheet } from '../ui'
import { ThemeButton, capacityLimits, spaceNameLimit } from './Welcome'
import { AccessPreview } from './AccessPreview'
import { CloudStart, type CloudConfig } from './CloudStart'
import { watchSession } from './sessionPolling'
import { read, remember } from '../store'
import { suggestedHours } from '../community/requests'
import { personalUpdate } from '../community/personal'
import {
  enqueue,
  mayRetry,
  rememberChange,
  sameSession,
  saveUnsent,
  openUnsent,
  type Unsent,
} from '../community/pending'

export type { SharedSession }
type Invitation = {
  existing?: boolean
  delivery?: 'accepted' | 'manual'
  issuedAt?: number
  until?: number
  revokedAt?: number
  activatedAt?: number
  history?: { action: string; at: number; until?: number }[]
}
type Snapshot = BaseSnapshot & {
  personalRevision?: string
  accountInfo?: {
    verifiedAt?: number
    mailEnabled: boolean
    multiWorkspace?: boolean
    linked?: boolean
    operator?: boolean
    siteAdmin?: boolean
    siteHelp?: boolean
  }
  invitationLog?: Record<string, Invitation>
}
type WorkspaceMove = (route: 'join' | 'switch-space' | 'create-space', payload: object) => Promise<void>
const Account = createContext<
  (NonNullable<Snapshot['accountInfo']> & { move?: WorkspaceMove }) | undefined
>(undefined)
export const useServiceAccount = () => useContext(Account)
const SyncCenter = createContext<{ count: number; issue: string; open: () => void } | undefined>(
  undefined,
)
export function useSyncCenter() {
  return useContext(SyncCenter)
}
const Invites = createContext<{
  active: Record<string, number>
  log: Record<string, Invitation>
  refresh: () => Promise<void>
}>({
  active: {},
  log: {},
  refresh: async () => {},
})
const Pending = createContext<string[]>([])
const Saving = createContext(false)
export function useSaving() {
  return useContext(Saving)
}
export function usePending() {
  return useContext(Pending)
}
export function useActiveInviteCount() {
  const invites = useContext(Invites)
  return Object.values(invites.active).filter((until) => until > Date.now()).length
}
const describe = (error: unknown) =>
  error instanceof Error && error.name === 'Error'
    ? error.message
    : 'Koneksi terputus. Periksa server dan coba lagi.'

function CompareCopies({
  item,
  session,
  disabled,
  send,
}: {
  item: Unsent
  session: Snapshot
  disabled: boolean
  send: (selection: TaskSelection) => void
}) {
  const [visible, show] = useState(false)
  const [selected, select] = useState('')
  const [keys, choose] = useState<TaskSelection['keys']>([])
  const [warnings, preview] = useState<string[]>()
  const [error, fail] = useState('')
  const rows = visible ? taskDifferences(item, session) : []
  const tasks = new Map(rows.map((r) => [r.taskId, r.task]))
  const taskId = selected || rows[0]?.taskId
  const differences = rows.filter((r) => r.taskId === taskId)
  const safe = differences.filter((r) => r.editable && r.original !== undefined && !r.conflict)
  const conflictCount = differences.filter((r) => r.conflict).length
  const selection = { revision: session.data.revision, taskId, keys }
  function review() {
    fail('')
    try {
      preview(prepareTaskMerge(item, session, selection).warnings)
    } catch (err) {
      fail(describe(err))
    }
  }
  return (
    <details onToggle={(e) => show(e.currentTarget.open)}>
      <summary style={{ paddingBlock: 12, cursor: 'pointer' }}>Bandingkan tugas dengan server</summary>
      {visible && (
        <div className="stack small">
          <p className="muted">
            {item.taskBases
              ? 'Hanya bidang yang Anda ubah dan masih berbeda yang ditampilkan.'
              : 'Salinan lama tanpa nilai awal. Perbedaan bisa berasal dari rekan tim. Periksa setiap pilihan.'}{' '}
            Komentar, lampiran, tugas baru dan tugas yang dihapus tidak dibandingkan.
          </p>
          {!rows.length && (
            <p>
              Tidak ada bidang tugas yang perlu digabungkan. Periksa perubahan lain sebelum menghapus
              salinan.
            </p>
          )}
          {tasks.size > 1 && (
            <label className="field">
              Tugas yang berbeda ({tasks.size})
              <select
                value={taskId}
                disabled={disabled || !!warnings}
                onChange={(e) => {
                  select(e.target.value)
                  choose([])
                  fail('')
                }}
              >
                {[...tasks].map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {conflictCount > 0 && (
            <p role="status">
              {conflictCount} bidang berubah di kedua versi. Pilih salinan hanya jika Anda ingin
              mengganti nilai server.
            </p>
          )}
          {!warnings && safe.length > 0 && differences.length > 1 && (
            <button
              className="btn"
              disabled={disabled}
              onClick={() => {
                choose(safe.map((r) => r.key))
                fail('')
              }}
            >
              Pilih hanya yang tidak bentrok ({safe.length})
            </button>
          )}
          {warnings && <strong>Pratinjau hasil penggabungan</strong>}
          {differences.map((r) => (
            <div className="cm-inset" key={r.key}>
              <strong>
                {r.task} · {r.field}
              </strong>
              {r.conflict && (
                <p>
                  <b>Berubah di kedua versi</b> · Semula {r.original}
                </p>
              )}
              {warnings ? (
                <p>
                  {keys.includes(r.key) ? (
                    <>
                      <b>Dari salinan</b> {r.current} → {r.local}
                    </>
                  ) : (
                    <>
                      <b>Tetap di server</b> {r.current}
                    </>
                  )}
                </p>
              ) : (
                <>
                  <p>
                    <b>Server</b> {r.current}
                  </p>
                  {r.editable ? (
                    <label className="cm-dates">
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={keys.includes(r.key)}
                        aria-label={'Gunakan salinan ' + r.field + ' untuk ' + r.task}
                        onChange={(e) => {
                          choose(e.target.checked ? [...keys, r.key] : keys.filter((k) => k !== r.key))
                          fail('')
                        }}
                      />
                      Gunakan salinan · {r.local}
                    </label>
                  ) : (
                    <p>
                      <b>Salinan</b> {r.local} · Hanya baca
                    </p>
                  )}
                </>
              )}
            </div>
          ))}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {warnings ? (
            <>
              {warnings.map((message, i) => (
                <p key={i}>{message}</p>
              ))}
              <p>Hanya {keys.length} bidang pilihan yang diterapkan. Salinan asli tetap di tab ini.</p>
              <div className="cm-dates">
                <button className="btn" disabled={disabled} onClick={() => preview(undefined)}>
                  Ubah pilihan
                </button>
                <button className="btn primary" disabled={disabled} onClick={() => send(selection)}>
                  Kirim bidang pilihan
                </button>
              </div>
            </>
          ) : (
            differences.some((r) => r.editable) && (
              <button className="btn" disabled={disabled || !keys.length} onClick={review}>
                Pratinjau penggabungan
              </button>
            )
          )}
        </div>
      )}
    </details>
  )
}

function AccessTheme({ children }: { children?: ReactNode }) {
  const [mode, set] = useState(() => getMode(read('teamour.mode')))
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const theme = mode === 'system' ? (dark ? 'tinted' : 'clear') : mode
  const [open, show] = useState(false)
  const [temporary, warn] = useState(false)
  const close = () => show(false)
  function choose(value: string) {
    const next = getMode(value)
    set(next)
    warn(!remember('teamour.mode', next))
  }
  useEffect(() => {
    const scheme = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => setDark(scheme.matches)
    function sync(event: StorageEvent) {
      if (event.key === 'teamour.mode' || event.key === null) {
        set(getMode(read('teamour.mode')))
        warn(false)
      }
    }
    apply()
    addEventListener('storage', sync)
    scheme.addEventListener('change', apply)
    return () => {
      scheme.removeEventListener('change', apply)
      removeEventListener('storage', sync)
    }
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  return (
    <DisplayContext.Provider value={{ mode, theme, setMode: choose, open: () => show(true) }}>
      {children ?? <ThemeButton />}
      {open &&
        createPortal(
          <Sheet
            title="Tampilan adaptif"
            onClose={close}
            footer={
              <button type="button" className="btn primary" onClick={close}>
                Selesai
              </button>
            }
          >
            <label className="field">
              Tema aplikasi
              <select value={mode} onChange={(e) => choose(e.target.value)}>
                <option value="system">Ikuti perangkat</option>
                <option value="clear">Clear (Terang)</option>
                <option value="tinted">Tinted (Gelap)</option>
              </select>
            </label>
            {temporary && (
              <p role="alert" className="error">
                Tema hanya berlaku sampai halaman dimuat ulang.
              </p>
            )}
            <ReadingPreferences onResetMode={() => choose('system')} />
          </Sheet>,
          document.body,
        )}
    </DisplayContext.Provider>
  )
}

const timestamp = (at: number) =>
  new Date(at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })

function ChangeEmail({ close }: { close: () => void }) {
  const { me } = useApp()
  const [sent, setSent] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    fail('')
    const form = new FormData(e.currentTarget)
    const email = String(form.get('email')).trim().toLowerCase()
    if (email === me.email.toLowerCase()) return fail('Gunakan alamat yang berbeda.')
    setBusy(true)
    try {
      await api('change-email', { userId: me.id, email, password: form.get('password') })
      setSent(email)
    } catch (err) {
      fail(describe(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet title="Ubah email" onClose={close}>
      {sent ? (
        <div className="stack">
          <p role="status">
            Buka tautan yang dikirim ke <strong>{sent}</strong> dalam 15 menit. Anda tetap bisa masuk
            dengan alamat lama sampai perubahan dikonfirmasi.
          </p>
          <button className="btn primary" onClick={close}>
            Tutup
          </button>
        </div>
      ) : (
        <form className="stack" onSubmit={submit}>
          <p className="muted">Email saat ini · {me.email}</p>
          <label className="field">
            Email baru
            <input type="email" name="email" required maxLength={254} autoComplete="email" />
          </label>
          <PasswordField label="Kata sandi saat ini" current />
          <p className="small muted">
            Setelah mengonfirmasi email baru, Anda perlu masuk lagi di semua perangkat.
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="btn primary" disabled={busy}>
            {busy ? 'Mengirim...' : 'Kirim tautan konfirmasi'}
          </button>
        </form>
      )}
    </Sheet>
  )
}

export function EmailVerification() {
  const info = useContext(Account)
  const [message, notify] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [changing, change] = useState(false)
  if (info?.verifiedAt)
    return (
      <>
        <p className="small muted">Email terverifikasi · {timestamp(info.verifiedAt)}</p>
        {info.linked ? (
          <p className="small muted">Untuk mengubah email, pilih ruang utama di Ruang &amp; undangan.</p>
        ) : info.mailEnabled ? (
          <button className="btn" aria-haspopup="dialog" onClick={() => change(true)}>
            Ubah email
          </button>
        ) : (
          <p className="small muted">Perubahan alamat memerlukan layanan email server tim.</p>
        )}
        {changing && info.mailEnabled && <ChangeEmail close={() => change(false)} />}
      </>
    )
  if (!info?.mailEnabled)
    return (
      <p className="small muted">
        Email belum diverifikasi. Administrator perlu menghubungkan layanan email untuk mengaktifkan
        verifikasi, perubahan alamat, dan pemulihan akun.
      </p>
    )
  async function verify() {
    setBusy(true)
    fail('')
    try {
      await api('verify-email', {})
      notify('Periksa kotak masuk Anda. Tautan berlaku selama 15 menit.')
    } catch (err) {
      fail(describe(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="stack">
      <button className="btn" disabled={busy} onClick={verify}>
        {busy ? 'Mengirim...' : 'Verifikasi email'}
      </button>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : (
        message && <p role="status">{message}</p>
      )}
    </div>
  )
}

function PasswordField({
  label,
  help,
  confirm = false,
  current = false,
  mismatch = false,
  onEdit,
}: {
  label: string
  help?: ReactNode
  confirm?: boolean
  current?: boolean
  mismatch?: boolean
  onEdit?: () => void
}) {
  const [visible, show] = useState(false)
  const name = confirm ? 'confirm' : 'password'
  const id = 'team-' + name
  return (
    <div className="field">
      {help ? (
        <div className="password-label">
          <label htmlFor={id}>{label}</label>
          {help}
        </div>
      ) : (
        <label htmlFor={id}>{label}</label>
      )}
      <div className="auth-control">
        <input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={current ? 'current-password' : 'new-password'}
          placeholder={
            confirm
              ? 'Ketik ulang kata sandi'
              : current && cloud
                ? 'Kata sandi Anda'
                : 'Minimal 12 karakter'
          }
          minLength={12}
          maxLength={256}
          required
          aria-invalid={mismatch}
          aria-describedby={mismatch ? 'confirmation-error' : undefined}
          onChange={onEdit}
        />
        <button
          type="button"
          className="icon-btn"
          aria-controls={id}
          aria-label={
            (visible ? 'Sembunyikan ' : 'Tampilkan ') +
            (confirm ? 'konfirmasi kata sandi' : 'kata sandi')
          }
          onClick={() => show(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
      {mismatch && (
        <p className="error" role="alert" id="confirmation-error">
          Kedua kata sandi belum sama.
        </p>
      )}
    </div>
  )
}

function usePasswordCheck() {
  const [mismatch, setMismatch] = useState(false)
  function check(form: HTMLFormElement) {
    const confirm = form.elements.namedItem('confirm') as HTMLInputElement | null
    const password = form.elements.namedItem('password') as HTMLInputElement | null
    if (!confirm || confirm.value === password?.value) return true
    setMismatch(true)
    confirm.focus()
    return false
  }
  return { check, mismatch, clear: () => setMismatch(false) }
}

function AccountHelp({
  mode,
  token,
  close,
}: {
  mode: 'request' | 'recover' | 'verify' | 'change'
  token?: string
  close: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [message, notify] = useState('')
  const request = mode === 'request'
  const verify = mode === 'verify'
  const change = mode === 'change'
  const passwords = usePasswordCheck()
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    fail('')
    if (!passwords.check(e.currentTarget)) return
    const fields = new FormData(e.currentTarget)
    setBusy(true)
    try {
      if (request) {
        await api('request-reset', { email: fields.get('email') })
        notify(
          'Jika alamat ini sudah terverifikasi, periksa email untuk tautan pemulihan yang berlaku 15 menit. Jika tidak masuk, periksa spam atau hubungi administrator.',
        )
      } else {
        if (change) await api('confirm-change', { token, email: fields.get('email') })
        else if (verify) await api('confirm-email', { token })
        else await api('reset-password', { token, password: fields.get('password') })
        history.replaceState(null, '', '#/login')
        notify(
          change
            ? 'Alamat email sudah diubah. Masuk kembali dengan email baru Anda.'
            : verify
              ? 'Alamat email terverifikasi.'
              : 'Kata sandi sudah diperbarui. Semua sesi akun ini telah diakhiri.',
        )
      }
    } catch (err) {
      fail(describe(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="atmosphere private-entry">
      <form className="glass stack" onSubmit={submit}>
        <header>
          <Brand />
          <AccessTheme />
        </header>
        <h1>
          {request
            ? 'Lupa kata sandi?'
            : change
              ? 'Konfirmasi email baru'
              : verify
                ? 'Konfirmasi email'
                : 'Atur ulang kata sandi'}
        </h1>
        {message ? (
          <p role="status">{message}</p>
        ) : (
          <>
            {request ? (
              <>
                <p className="muted">
                  Masukkan alamat email yang sudah diverifikasi. Jika akun belum aktif, minta tautan
                  undangan kepada pemilik ruang kerja.
                </p>
                <label className="field">
                  Email akun
                  <input type="email" autoComplete="username" name="email" required maxLength={254} />
                </label>
              </>
            ) : change ? (
              <>
                <p className="muted">
                  Lanjutkan hanya jika Anda meminta perubahan alamat masuk. Semua sesi akun ini akan
                  diakhiri.
                </p>
                <label className="field">
                  Email baru
                  <input type="email" name="email" required autoComplete="email" maxLength={254} />
                </label>
              </>
            ) : verify ? (
              <p className="muted">
                Konfirmasi hanya jika Anda meminta verifikasi email di pengaturan akun.
              </p>
            ) : (
              <>
                <p className="muted">
                  Pakai 12 sampai 256 karakter. Setelah disimpan, Anda perlu masuk lagi di setiap
                  perangkat.
                </p>
                <PasswordField label="Kata sandi baru" onEdit={passwords.clear} />
                <PasswordField
                  label="Ulangi kata sandi baru"
                  confirm
                  mismatch={passwords.mismatch}
                  onEdit={passwords.clear}
                />
              </>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button disabled={busy} className="btn primary" type="submit">
              {busy
                ? 'Memproses...'
                : request
                  ? 'Kirim tautan pemulihan'
                  : change
                    ? 'Gunakan email baru'
                    : verify
                      ? 'Konfirmasi email'
                      : 'Simpan kata sandi baru'}
            </button>
          </>
        )}
        <button
          className={message ? 'btn primary' : 'btn ghost'}
          type="button"
          disabled={busy}
          onClick={close}
        >
          {request ? 'Kembali ke halaman masuk' : 'Lanjut ke TeamOur'}
        </button>
      </form>
    </main>
  )
}

function EntryLayout({ register, children }: { register: boolean; children: ReactNode }) {
  if (!cloud) return <main className="atmosphere private-entry">{children}</main>
  return (
    <AccessTheme>
      <main className="welcome access-screen" data-register={register}>
        <AccessPreview register={register} />
        <section className="local-entry cloud-entry">
          <header>
            <Brand />
            <ThemeButton />
          </header>
          {children}
        </section>
      </main>
    </AccessTheme>
  )
}

type AccessProps = { config?: CloudConfig; onLogin: (data: Snapshot) => void }

export function invitationToken(raw: string) {
  const value = raw.trim()
  if (/^[\w-]{43}$/.test(value)) return value
  if (!value.startsWith('#invite=') && !/^https?:\/\//i.test(value)) return ''
  try {
    const url = new URL(value, location.origin)
    if (url.origin === location.origin && !url.username && !url.password)
      return url.hash.match(/^#invite=([\w-]{43})$/)?.[1] ?? ''
  } catch {
    return ''
  }
  return ''
}

function RegistrationChoice({ join, disabled }: { join: boolean; disabled: boolean }) {
  return (
    <div className="join-choice" role="group" aria-label="Pilihan ruang kerja">
      <button
        type="button"
        aria-pressed={!join}
        disabled={disabled}
        onClick={() => {
          if (join) location.hash = '/daftar'
        }}
      >
        <Building2 /> Ruang baru
      </button>
      <button
        type="button"
        aria-pressed={join}
        disabled={disabled}
        onClick={() => {
          if (!join) location.hash = '/gabung'
        }}
      >
        <UsersRound /> Gabung tim
      </button>
    </div>
  )
}

function JoinInvitation({
  hash,
  canRegister,
  account,
}: {
  hash: string
  canRegister?: boolean
  account?: {
    email: string
    join: (token: string) => Promise<void>
    leave: (token: string) => Promise<void>
    cancel: () => void
  }
}) {
  const direct = hash.startsWith('#invite=')
  const code = direct ? invitationToken(hash) : ''
  const [error, fail] = useState(
    direct && !code ? 'Tautan tidak lengkap. Tempel ulang undangan dari pemilik.' : '',
  )
  const [busy, lock] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    document.title = 'Gabung tim | TeamOur'
    heading.current?.focus({ preventScroll: true })
  }, [])

  async function continueWith(leave = false) {
    if (busy) return
    const token = code || invitationToken(input.current?.value ?? '')
    if (!leave && !token) {
      fail('Gunakan tautan undangan dari situs ini atau kode lengkap 43 karakter.')
      input.current?.focus()
      return
    }
    if (!account) {
      location.replace('#invite=' + token)
      return
    }
    lock(true)
    fail('')
    try {
      if (leave) await account.leave(token)
      else await account.join(token)
    } catch (err) {
      fail(describe(err))
    } finally {
      lock(false)
    }
  }

  return (
    <EntryLayout register>
      <form
        className="access-form"
        aria-busy={busy}
        onSubmit={(event) => {
          event.preventDefault()
          void continueWith()
        }}
      >
        <div className="access-heading">
          <h1 ref={heading} tabIndex={-1}>
            Gabung tim
          </h1>
          <p className="muted small">
            {account
              ? 'Terima undangan hanya jika Anda mengenal pengirimnya.'
              : 'Minta undangan dari pemilik ruang kerja. Anda bisa bergabung dengan akun baru atau akun yang sudah ada.'}
          </p>
        </div>
        {canRegister && <RegistrationChoice join disabled={busy} />}
        {account && (
          <div className="join-identity">
            <UserRound />
            <div>
              <span className="muted">Akun aktif</span>
              <strong>{account.email}</strong>
            </div>
          </div>
        )}
        {!code && (
          <label className="field">
            Tautan atau kode undangan
            <input
              ref={input}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={1024}
              placeholder="Tempel undangan di sini"
              required
              aria-invalid={!!error}
              aria-describedby={error ? 'join-error' : undefined}
              onChange={() => fail('')}
              disabled={busy}
            />
          </label>
        )}
        {error && (
          <p className="error" role="alert" id="join-error">
            {error}
          </p>
        )}
        <button type="submit" className="btn primary" disabled={busy}>
          {busy ? 'Memproses...' : account ? 'Terima undangan' : 'Lanjutkan'}
        </button>
        <div className="access-actions">
          {account ? (
            <>
              <button type="button" disabled={busy} onClick={account.cancel}>
                Kembali ke ruang kerja
              </button>
              <button type="button" disabled={busy} onClick={() => void continueWith(true)}>
                <LogOut size={16} /> Ganti akun
              </button>
            </>
          ) : (
            <p>
              <button type="button" onClick={() => location.replace('#/login')}>
                Kembali ke halaman masuk
              </button>
            </p>
          )}
        </div>
      </form>
    </EntryLayout>
  )
}

function AccessForm(props: AccessProps) {
  const [hash, change] = useState(location.hash)
  useEffect(() => {
    function sync() {
      const invalid =
        !location.hash ||
        location.hash.startsWith('#setup=') ||
        (location.hash === '#/daftar' && props.config?.registration === 'closed')
      if (cloud && invalid)
        history.replaceState(
          null,
          '',
          location.hash === '#/daftar' && props.config?.multiWorkspace ? '#/gabung' : '#/login',
        )
      change(location.hash)
    }
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [props.config])
  if (
    props.config?.multiWorkspace &&
    (hash === '#/gabung' || (hash.startsWith('#invite=') && !invitationToken(hash)))
  )
    return <JoinInvitation key={hash} hash={hash} canRegister={props.config.registration !== 'closed'} />
  return <EntryForm key={hash} hash={hash} {...props} />
}

function EntryForm({ config, onLogin, hash }: AccessProps & { hash: string }) {
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const passwords = usePasswordCheck()
  const [help, setHelp] = useState(false)
  const [flow, token] = /^(setup|invite)=/.test(hash.slice(1)) ? hash.slice(1).split('=') : []
  const canRegister = config && config.registration !== 'closed'
  const owner = config ? canRegister && hash === '#/daftar' : flow === 'setup' && !!token
  const register = !!owner || (flow === 'invite' && !!token)
  const joining = config?.multiWorkspace && flow === 'invite' && !!token
  const [existing, setExisting] = useState(false)
  const newPassword = register && !existing
  const [kind, setKind] = useState('Usaha')
  const [capacity, setCapacity] = useState<string>()
  const emailHint = config && register && !joining && (!config.multiWorkspace || config.mail)
  const heading = useRef<HTMLHeadingElement>(null)
  const title = owner
    ? 'Daftar akun'
    : joining
      ? 'Gabung tim'
      : register
        ? 'Aktifkan akun'
        : 'Masuk ke TeamOur'
  const action = joining
    ? existing
      ? 'Masuk dan bergabung'
      : 'Daftar dan bergabung'
    : owner
      ? 'Buat ruang kerja'
      : register
        ? 'Aktifkan akun'
        : 'Masuk'
  function guidance(config: CloudConfig) {
    if (joining)
      return existing
        ? 'Gunakan email undangan dan kata sandi akun Anda. Pastikan email sudah terverifikasi di Profil saya.'
        : 'Gunakan email yang diundang dan buat kata sandi untuk bergabung dengan tim.'
    if (owner && config.registration === 'private')
      return 'Gunakan kode penyiapan dari pengelola untuk membuat akun pemilik.'
    if (owner)
      return config.multiWorkspace
        ? 'Mulai ruang kerja sendiri atau bergabung lewat undangan.'
        : 'Buat ruang privat sendiri. Untuk bergabung dengan tim, buka tautan undangan dari pemilik.'
    if (register) return 'Gunakan alamat email yang diundang pemilik ruang kerja.'
    return config.multiWorkspace
      ? 'Gunakan email dan kata sandi akun Anda.'
      : 'Baru diundang? Aktifkan akun lewat tautan undangan.'
  }
  useEffect(() => {
    if (!config || help) return
    document.title = title + ' | TeamOur'
    heading.current?.focus({ preventScroll: true })
  }, [config, help, title])
  if (help) return <AccountHelp mode="request" close={() => setHelp(false)} />
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    fail('')
    const form = e.currentTarget
    if (!passwords.check(form)) return
    const fields = Object.fromEntries(new FormData(form))
    delete fields.confirm
    if (register && token) fields.token = token
    setBusy(true)
    try {
      const snapshot = await api<Snapshot>(
        register ? 'register' : 'login',
        existing ? { ...fields, existing: true } : fields,
      )
      if (!form.isConnected) return
      if (!location.hash.startsWith('#/app/')) history.replaceState(null, '', '#/app/dashboard')
      onLogin(snapshot)
    } catch (err) {
      fail(describe(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <EntryLayout register={register}>
      <form className={config ? 'access-form' : 'glass stack'} onSubmit={submit} aria-busy={busy}>
        {config ? (
          <div className="access-heading">
            <h1 ref={heading} tabIndex={-1}>
              {title}
            </h1>
            <p className="muted small">{guidance(config)}</p>
          </div>
        ) : (
          <>
            <header>
              <Brand />
              <AccessTheme />
            </header>
            <h1>
              {owner ? 'Siapkan ruang kerja' : register ? 'Aktifkan akun' : 'Masuk ke ruang kerja'}
            </h1>
            <p className="muted">
              {owner
                ? 'Buat akun pemilik untuk server ini.'
                : register
                  ? 'Gunakan email yang didaftarkan pemilik ruang kerja.'
                  : 'Masuk dengan akun server tim. Akun lokal di peramban terpisah.'}
            </p>
          </>
        )}
        {owner && config?.multiWorkspace && <RegistrationChoice join={false} disabled={busy} />}
        {joining && (
          <div className="join-choice" role="group" aria-label="Pilihan akun">
            {[false, true].map((registered) => (
              <button
                type="button"
                key={String(registered)}
                aria-pressed={existing === registered}
                disabled={busy}
                onClick={() => {
                  setExisting(registered)
                  passwords.clear()
                  fail('')
                }}
              >
                {registered ? <UserRound /> : <UserPlus />}
                {registered ? 'Sudah terdaftar' : 'Akun baru'}
              </button>
            ))}
          </div>
        )}
        {owner && config?.registration === 'private' && (
          <label className="field">
            Kode penyiapan
            <input
              name="setupCode"
              type="password"
              autoComplete="off"
              minLength={16}
              maxLength={128}
              required
            />
          </label>
        )}
        {owner && (
          <>
            <label className="field">
              Nama Anda
              <input
                autoComplete="name"
                name="name"
                maxLength={spaceNameLimit}
                required
                pattern=".*\S.*"
                title="Tulis nama Anda"
              />
            </label>
            <label className="field">
              Nama ruang kerja
              <input
                name="workspace"
                maxLength={spaceNameLimit}
                required
                pattern=".*\S.*"
                title="Tulis nama ruang kerja"
              />
            </label>
            <label className="field">
              Jenis ruang kerja
              <select name="type" value={kind} onChange={(e) => setKind(e.target.value)}>
                <option>Usaha</option>
                <option>Organisasi</option>
                <option>Pendidikan</option>
                <option>Umum</option>
              </select>
            </label>
            <label className="field">
              {config ? 'Jam kerja per minggu' : 'Jam kerja Anda per minggu'}
              <input
                name="capacity"
                type="number"
                {...capacityLimits}
                required
                value={capacity ?? suggestedHours(kind)}
                onChange={(e) => setCapacity(e.target.value)}
              />
            </label>
            {capacity !== undefined && Number(capacity) !== suggestedHours(kind) && (
              <button type="button" className="btn" onClick={() => setCapacity(undefined)}>
                Gunakan saran {suggestedHours(kind)} jam
              </button>
            )}
          </>
        )}
        <label className="field">
          Email
          <input
            type="email"
            name="email"
            autoComplete="username"
            autoCapitalize="none"
            placeholder={config ? 'nama@contoh.id' : undefined}
            maxLength={254}
            aria-describedby={emailHint ? 'cloud-email-note' : undefined}
            required
          />
        </label>
        {emailHint && (
          <p id="cloud-email-note" className="muted small">
            {!config.multiWorkspace && 'Satu email hanya untuk satu ruang kerja.'}
            {config.mail && ' Setelah masuk, verifikasi email di Profil saya.'}
          </p>
        )}
        <PasswordField
          key={newPassword ? 'new' : 'current'}
          label="Kata sandi"
          current={!newPassword}
          help={
            !newPassword &&
            config?.mail && (
              <button type="button" className="text-link" disabled={busy} onClick={() => setHelp(true)}>
                Lupa kata sandi?
              </button>
            )
          }
          onEdit={passwords.clear}
        />
        {newPassword && (
          <PasswordField
            label="Ulangi kata sandi"
            confirm
            mismatch={passwords.mismatch}
            onEdit={passwords.clear}
          />
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button disabled={busy} className="btn primary" type="submit">
          {busy ? 'Memeriksa akun' : action}
        </button>
        {!register && !config && (
          <button className="btn ghost" type="button" disabled={busy} onClick={() => setHelp(true)}>
            Lupa kata sandi?
          </button>
        )}
        {config && (canRegister || register || config.multiWorkspace) && (
          <div className="access-actions">
            {joining ? (
              <p>
                <button type="button" disabled={busy} onClick={() => location.replace('#/gabung')}>
                  Ubah undangan
                </button>
                <button type="button" disabled={busy} onClick={() => location.replace('#/login')}>
                  Masuk tanpa bergabung
                </button>
              </p>
            ) : (
              (canRegister || register) && (
                <p className="muted">
                  {register ? 'Sudah punya akun?' : 'Belum punya akun?'}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (token) location.replace('#/login')
                      else location.hash = register ? '/login' : '/daftar'
                    }}
                  >
                    {register ? 'Masuk' : 'Daftar'}
                  </button>
                </p>
              )
            )}
            {config.multiWorkspace && !register && (
              <button type="button" disabled={busy} onClick={() => (location.hash = '/gabung')}>
                <Link2 size={17} /> Gabung tim
              </button>
            )}
          </div>
        )}
        {!config && register && (
          <button
            className="btn ghost"
            type="button"
            disabled={busy}
            onClick={() => location.replace('#/login')}
          >
            Sudah punya akun? Masuk
          </button>
        )}
      </form>
    </EntryLayout>
  )
}

export function SharedInvites({
  recipient,
  manage,
  showSummary,
}: {
  recipient?: { id: string; existing?: boolean }
  manage: (choice?: { id: string; existing?: boolean }) => void
  showSummary: boolean
}) {
  const { db, me } = useApp()
  const account = useServiceAccount()
  const pending = usePending()
  const users = db.users.filter((u) => pending.includes(u.id))
  const [draft, setDraft] = useState<{ id: string; previous: string; email: string }>()
  const [updated, reportUpdate] = useState('')
  const changeButton = useRef<HTMLButtonElement>(null)
  const emailField = useRef<HTMLInputElement>(null)
  const [issued, setIssued] = useState<{
    id: string
    url: string
    name: string
    email: string
    issuedAt: number
  }>()
  const invites = useContext(Invites)
  const [error, fail] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  if (me.role !== 'Owner') return null
  const activated = db.users.filter((u) => !pending.includes(u.id) && invites.log[u.id]?.activatedAt)
  const history = Object.keys(invites.log).length ? (
    <details className="cm-rights">
      <summary>Riwayat undangan · Akun diaktifkan ({activated.length})</summary>
      {[...db.users, ...(db.formerUsers ?? [])]
        .filter((u) => invites.log[u.id])
        .map((u) => (
          <div className="cm-inset small" key={u.id}>
            <strong>
              {u.name} · {u.email}
            </strong>
            {invites.log[u.id].history?.map((h, i) => (
              <p key={i}>
                {h.action} · {timestamp(h.at)}
                {h.until && ' · Batas ' + timestamp(h.until)}
              </p>
            ))}
            {!pending.includes(u.id) && invites.log[u.id].activatedAt && (
              <p>Aktif sejak {timestamp(invites.log[u.id].activatedAt!)}</p>
            )}
            {!invites.log[u.id].revokedAt &&
              !invites.log[u.id].activatedAt &&
              (invites.log[u.id].until ?? 0) <= Date.now() && <p>Kedaluwarsa</p>}
          </div>
        ))}
    </details>
  ) : null
  if (!users.length) return history && <section className="card stack">{history}</section>
  const summary =
    showSummary || history ? (
      <section className="card stack" id="cm-invites">
        {showSummary && (
          <div className="cm-invite-summary">
            <div>
              <h2>Undangan akun ({users.length})</h2>
              <p className="muted small">Menunggu anggota bergabung dengan {db.name}.</p>
            </div>
            <button className="btn" onClick={() => manage({ id: users[0].id })}>
              <Link2 /> Kelola undangan
            </button>
          </div>
        )}
        {history}
      </section>
    ) : null
  if (!recipient) return summary
  const selected = users.find((u) => u.id === recipient.id)
  if (!selected) return summary
  const target = selected
  const editing = !db.archived && draft?.id === target.id
  const emailChanged = editing && draft.previous !== target.email
  const record = invites.log[target.id]
  const existing = account?.multiWorkspace ? (recipient.existing ?? record?.existing) : false
  const canMail = account?.mailEnabled && (!cloud || account.verifiedAt)
  const until = invites.active[target.id] ?? 0
  const valid = !record?.revokedAt && until > Date.now()
  const link =
    issued?.id === target.id && issued.issuedAt === record?.issuedAt && valid ? issued.url : ''
  function close() {
    setDraft(undefined)
    setIssued(undefined)
    setCopied(false)
    reportUpdate('')
    fail('')
    manage()
  }
  function closeEditor() {
    setDraft(undefined)
    fail('')
    requestAnimationFrame(() => changeButton.current?.focus())
  }
  async function changeEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing || busy || emailChanged) return
    const email = draft.email.trim().toLowerCase()
    if (email === draft.previous.trim().toLowerCase()) {
      fail('Email masih sama. Masukkan alamat baru atau batalkan perubahan.')
      emailField.current?.focus()
      return
    }
    setBusy(true)
    setIssued(undefined)
    setCopied(false)
    fail('')
    try {
      await api('invite-email', { id: target.id, previous: draft.previous, email })
      await invites.refresh()
      reportUpdate('Email diperbarui. Buat tautan baru untuk ' + email + '.')
      closeEditor()
    } catch (err) {
      fail(describe(err))
    } finally {
      setBusy(false)
    }
  }
  async function issue(action: 'link' | 'mail' | 'revoke') {
    const cancel = action === 'revoke'
    if (busy || (!cancel && existing === undefined)) return
    reportUpdate('')
    setBusy(true)
    fail('')
    try {
      const response = await api<{ url: string; status: { issuedAt: number } } | null>('invite', {
        id: target.id,
        email: target.email,
        deliver: action === 'mail',
        ...(account?.multiWorkspace && !cancel && { existing }),
        cancel,
      })
      await invites.refresh()
      setIssued(
        response ? { ...target, url: response.url, issuedAt: response.status.issuedAt } : undefined,
      )
      setCopied(false)
      if (cancel) reportUpdate('Tautan telah dicabut. Penerima tidak bisa lagi menggunakan tautan itu.')
    } catch (err) {
      fail(describe(err))
    } finally {
      setBusy(false)
    }
  }
  async function copy() {
    try {
      fail('')
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      fail('Pilih dan salin tautan secara manual.')
    }
  }
  return (
    <>
      {summary}
      <Sheet title={link ? 'Undangan pribadi' : 'Undangan akun'} onClose={close}>
        <div className="cm-delivery">
          <div className="cm-inset">
            <strong>{target.name}</strong>
            <p className="muted small">{target.email}</p>
            <p className="small">Ruang kerja · {db.name}</p>
          </div>
          {link ? (
            <>
              {record?.delivery && (
                <p role="status" className="small">
                  {record.delivery === 'accepted'
                    ? 'Layanan email menerima undangan. Minta penerima memeriksa kotak masuk.'
                    : 'Pengiriman belum terkonfirmasi. Salin dan bagikan tautan secara pribadi.'}
                </p>
              )}
              <p>
                {existing
                  ? 'Minta penerima masuk dengan email ini dan kata sandi TeamOur mereka.'
                  : 'Minta penerima membuka tautan dan membuat kata sandi sendiri.'}
              </p>
              <label className="field">
                Tautan undangan
                <input readOnly value={link} onFocus={(e) => e.target.select()} />
              </label>
              <button className="btn primary" disabled={busy} onClick={copy}>
                {copied ? (
                  <>
                    <Check />
                    Tautan tersalin
                  </>
                ) : (
                  <>
                    <Copy />
                    Salin tautan
                  </>
                )}
              </button>
              <p className="muted small">
                Tautan pribadi ini berlaku satu kali hingga {timestamp(until)}. Setelah anggota
                bergabung, tambahkan ke proyek yang sesuai.
              </p>
              <button type="button" className="btn" disabled={busy} onClick={close}>
                Selesai
              </button>
            </>
          ) : (
            <>
              {users.length > 1 && (
                <label className="field">
                  Penerima undangan
                  <select
                    disabled={busy || editing}
                    value={target.id}
                    onChange={(e) => {
                      setIssued(undefined)
                      setDraft(undefined)
                      setCopied(false)
                      reportUpdate('')
                      manage({ id: e.target.value })
                      fail('')
                    }}
                  >
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} · {u.email} ·{' '}
                        {(invites.active[u.id] ?? 0) > Date.now() ? 'Tautan aktif' : 'Belum aktif'}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!db.archived &&
                (editing ? (
                  <form className="stack cm-inset" onSubmit={changeEmail}>
                    <label className="field">
                      Email baru untuk {target.name}
                      <input
                        type="email"
                        ref={emailField}
                        value={draft.email}
                        required
                        maxLength={254}
                        name="invite-email"
                        autoComplete="off"
                        disabled={busy || emailChanged}
                        aria-describedby="invite-email-note"
                        onChange={(e) => {
                          setDraft({ ...draft, email: e.target.value })
                          fail('')
                        }}
                      />
                    </label>
                    <p className="small muted" id="invite-email-note">
                      Menyimpan email akan mencabut semua tautan undangan sebelumnya untuk anggota ini.
                    </p>
                    {emailChanged && (
                      <p role="alert" className="error">
                        Alamat penerima berubah sejak formulir dibuka. Batalkan lalu periksa kembali
                        email terbaru.
                      </p>
                    )}
                    <div className="row" style={{ flexWrap: 'wrap' }}>
                      <button type="button" className="btn" disabled={busy} onClick={closeEditor}>
                        Batal
                      </button>
                      <button className="btn primary" disabled={busy || emailChanged}>
                        {busy
                          ? 'Menyimpan...'
                          : valid
                            ? 'Simpan email dan cabut tautan'
                            : 'Simpan email'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="text-link"
                    ref={changeButton}
                    disabled={busy}
                    onClick={() => {
                      setDraft({ id: target.id, previous: target.email, email: target.email })
                      reportUpdate('')
                      fail('')
                      requestAnimationFrame(() => emailField.current?.select())
                    }}
                  >
                    Ubah email penerima
                  </button>
                ))}

              {db.archived ? (
                <p className="muted">Ruang diarsipkan. Anda tetap dapat mencabut tautan aktif.</p>
              ) : (
                !editing && (
                  <>
                    {account?.multiWorkspace && (
                      <label className="field">
                        Jenis undangan
                        <select
                          value={existing === undefined ? '' : existing ? 'existing' : 'new'}
                          disabled={busy}
                          onChange={(e) => {
                            manage({ id: target.id, existing: e.target.value === 'existing' })
                            fail('')
                          }}
                        >
                          {existing === undefined && (
                            <option value="" disabled>
                              Pilih jenis undangan
                            </option>
                          )}
                          <option value="existing">Pengguna TeamOur</option>
                          <option value="new">Anggota baru</option>
                        </select>
                      </label>
                    )}
                    <p className="small muted">
                      {existing === undefined
                        ? 'Tentukan apakah penerima sudah memiliki akun TeamOur.'
                        : existing
                          ? 'Penerima masuk dengan akun TeamOur yang sesuai.'
                          : 'Penerima membuat kata sandi sendiri.'}{' '}
                      Undangan berlaku satu kali selama 24 jam.
                    </p>
                    {valid && (
                      <p className="cm-inset small">
                        Tautan masih aktif hingga {timestamp(until)}. Membuat undangan pengganti akan
                        membatalkan tautan sebelumnya.
                      </p>
                    )}
                    {!valid && (record?.revokedAt || record?.until) && (
                      <p className="small muted">
                        {record.revokedAt
                          ? 'Dicabut ' + timestamp(record.revokedAt)
                          : 'Kedaluwarsa ' + timestamp(record.until!)}
                      </p>
                    )}
                    {canMail ? (
                      <button
                        className="btn primary"
                        disabled={busy || existing === undefined}
                        onClick={() => issue('mail')}
                      >
                        {valid ? 'Ganti dan kirim lewat email' : 'Kirim undangan lewat email'}
                      </button>
                    ) : (
                      <p className="small muted">
                        {account?.mailEnabled
                          ? 'Verifikasi email Anda di Profil saya agar bisa mengirim lewat email.'
                          : 'Email server belum aktif.'}{' '}
                        Anda bisa membagikan tautan secara pribadi.
                      </p>
                    )}
                    <button
                      className={canMail ? 'btn' : 'btn primary'}
                      disabled={busy || existing === undefined}
                      onClick={() => issue('link')}
                    >
                      <Link2 /> {valid ? 'Buat tautan pengganti' : 'Buat tautan'}
                    </button>
                  </>
                )
              )}
            </>
          )}
          {valid && !editing && (
            <button className="text-link" disabled={busy} onClick={() => issue('revoke')}>
              Cabut tautan
            </button>
          )}
          {busy && (
            <p className="small" role="status">
              Memproses undangan...
            </p>
          )}
          {updated && (
            <p className="small" role="status">
              {updated}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      </Sheet>
    </>
  )
}

export function SharedAccess({ children }: { children: (session: SharedSession) => ReactNode }) {
  const [config, setConfig] = useState<CloudConfig>()
  const [session, set] = useState<Snapshot | null>()
  const [error, fail] = useState('')
  const [saving, pending] = useState(false)
  const [rejected, retain] = useState<Unsent[]>([])
  const [center, showCenter] = useState(false)
  const [checking, setChecking] = useState(false)
  const [status, report] = useState('')
  const [leaving, setLeaving] = useState(false)
  const [discard, setDiscard] = useState('')
  const polling = useRef<ReturnType<typeof watchSession> | undefined>(undefined)
  const [syncIssue, setSyncIssue] = useState('')
  const lastSync = useRef(0)
  const personalQueue = useRef(Promise.resolve())
  const waiting = useRef(0)
  const version = useRef(0)
  const live = useRef<Snapshot | null>(null)
  const busy = useRef(false)
  const items = rejected.filter((entry) => sameSession(session, entry))
  const inProgress = saving || checking
  function closeCenter() {
    showCenter(false)
    setLeaving(false)
    setDiscard('')
    report('')
    fail('')
  }
  function apply(next: Snapshot | null, fromPoll = false) {
    if (!next || (live.current && !sameSession(next, live.current))) {
      closeCenter()
    }
    if (next && config?.registration === 'private')
      setConfig((value) =>
        value?.registration === 'private' ? { ...value, registration: 'closed' } : value,
      )
    version.current++
    live.current = next
    setSyncIssue('')
    lastSync.current = Date.now()
    if (!fromPoll) polling.current?.restart()
    set(next)
  }
  async function pull(signal: AbortSignal) {
    if (busy.current || waiting.current || document.hidden) return
    const stamp = version.current
    const current = live.current
    const query = current
      ? '?' +
        new URLSearchParams({
          revision: current.data.revision,
          user: current.userId,
          personal: current.personalRevision ?? '',
        })
      : ''
    try {
      const next = await api<Snapshot | { unchanged: true } | null>('session' + query, undefined, signal)
      if (signal.aborted || version.current !== stamp || busy.current) return
      setSyncIssue('')
      lastSync.current = Date.now()
      if (next && 'unchanged' in next) return
      apply(next, true)
    } catch (err) {
      if (version.current === stamp) throw err
    }
  }
  useEffect(() => {
    if (!rejected.length && !saving) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [rejected.length, saving])
  useEffect(() => {
    if (cloud && !config?.ready) return
    const watcher = watchSession({
      cloud,
      signedIn: () => !!live.current,
      read: pull,
      onFailure: (err) => setSyncIssue(describe(err)),
    })
    polling.current = watcher
    return () => {
      version.current++
      watcher.stop()
      polling.current = undefined
    }
  }, [config?.ready])
  function commit(next: SharedSession['data']) {
    const current = live.current
    if (
      !current ||
      !session ||
      !sameSession(current, session) ||
      next.spaces.length !== 1 ||
      next.spaces[0].id !== current.data.spaces[0].id
    ) {
      fail('Sesi berubah. Periksa akun dan ruang kerja yang aktif.')
      return false
    }
    const update = personalUpdate(session.data.spaces[0], next.spaces[0], session.userId)
    if (update) {
      const finish = beginSave()
      waiting.current++
      version.current++
      pending(true)
      personalQueue.current = personalQueue.current.then(async () => {
        try {
          if (!sameSession(live.current, current)) throw Error('Sesi berubah.')
          const confirmed = await api<Snapshot>('notices', {
            userId: current.userId,
            spaceId: current.data.spaces[0].id,
            update,
          })
          if (!sameSession(live.current, current)) throw Error('Sesi berubah.')
          apply(confirmed)
          finish(true)
        } catch (err) {
          finish(false)
          const reason = describe(err)
          retain((list) => enqueue(list, rememberChange(current, next, reason, false, update)))
          fail(reason)
        } finally {
          waiting.current--
          if (!waiting.current && !busy.current) pending(false)
        }
      })
      return true
    }
    if (busy.current || session.data.revision !== current.data.revision) {
      const message = busy.current
        ? 'Sinkronisasi sebelumnya masih berjalan.'
        : 'Versi server berubah sebelum isian dikirim.'
      retain((list) => enqueue(list, rememberChange(session, next, message)))
      fail(message)
      return false
    }
    return submit(current, next)
  }
  function submit(current: Snapshot, next: SharedSession['data'], retry: boolean | 'merge' = false) {
    const { hiddenLoad: _, ...space } = next.spaces[0]
    const payload = { space, userId: current.userId, revision: current.data.revision }
    if (workspaceSize(space) > spaceLimit || new Blob([JSON.stringify(payload)]).size > requestLimit) {
      const message = `Perubahan melebihi batas ${requestLimitMB} MB per ruang. Gunakan tautan untuk berkas besar.`
      if (retry !== 'merge')
        retain((list) => enqueue(list, rememberChange(current, next, message, true)))
      fail(message)
      return false
    }
    const finish = retry ? undefined : beginSave()
    version.current++
    busy.current = true
    pending(true)
    report('')
    fail('')
    personalQueue.current = personalQueue.current
      .then(() => api<Snapshot>('workspace', payload))
      .then((confirmed) => {
        apply(confirmed)
        if (retry !== 'merge')
          retain((list) => list.filter((entry) => entry.data.revision !== next.revision))
        pending(!!waiting.current)
        busy.current = false
        if (retry === 'merge')
          report('Bidang pilihan tersimpan. Periksa sisa perubahan sebelum menghapus salinan asli.')
        else if (retry)
          report(
            'Server telah menyimpan perubahan ini. Periksa draf yang masih terbuka sebelum mengirimnya lagi.',
          )
        finish?.(true)
      })
      .catch((err) => {
        finish?.(false)
        const reason = describe(err)
        if (retry !== 'merge') retain((list) => enqueue(list, rememberChange(current, next, reason)))
        pending(!!waiting.current)
        busy.current = false
        fail('Perubahan belum dikonfirmasi. ' + reason)
        void polling.current?.refresh()
      })
    return true
  }
  async function inspect(item?: Unsent, selection?: TaskSelection) {
    if (busy.current || waiting.current) return
    busy.current = true
    let posted = false
    version.current++
    setChecking(true)
    setDiscard('')
    report('')
    fail('')
    showCenter(true)
    const prior = live.current
    try {
      if (!polling.current) throw Error('Tunggu hingga koneksi tersedia.')
      const current = await polling.current.inspect(() => api<Snapshot | null>('session'))
      apply(current)
      if (!current || (prior && !sameSession(current, prior))) return
      if (!item) {
        report('Server diperiksa pada ' + timestamp(Date.now()) + '.')
      } else if (selection) {
        const merged = prepareTaskMerge(item, current, selection)
        posted = submit(current, merged.data, 'merge')
      } else if (item.update && sameSession(current, item)) {
        apply(
          await api<Snapshot>('notices', {
            userId: current.userId,
            spaceId: current.data.spaces[0].id,
            update: item.update,
          }),
        )
        retain((list) => list.filter((e) => e !== item))
        report('Pengaturan atau status baca tersimpan.')
      } else if (mayRetry(item, current)) {
        posted = submit(current, item.data, true)
      } else {
        report('Versi server berubah. Pengiriman dibatalkan agar data terbaru tetap aman.')
      }
    } catch (err) {
      fail(describe(err))
    } finally {
      setChecking(false)
      if (!posted) busy.current = false
    }
  }
  async function logout(confirmed = false) {
    if (busy.current || waiting.current)
      return fail('Penyimpanan masih berjalan. Tunggu hingga selesai lalu pilih Keluar lagi.')
    if (items.length && !confirmed) {
      setLeaving(true)
      showCenter(true)
      return
    }
    busy.current = true
    version.current++
    try {
      await api('logout', {})
      if (confirmed && session) retain((list) => list.filter((item) => !sameSession(session, item)))
      apply(null)
      fail('')
      history.replaceState(null, '', '#/login')
    } catch (err) {
      fail(describe(err))
    } finally {
      busy.current = false
    }
  }
  function download(item: Unsent) {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([saveUnsent(item)], { type: 'application/json' }))
    link.download = 'perubahan-belum-tersimpan-' + item.at + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 2000)
  }
  async function restorePending(file: File) {
    const origin = live.current
    if (!origin) return
    fail('')
    report('')
    try {
      if (file.size > 12 * 1024 * 1024) throw Error('Pilih salinan perubahan hingga 12 MB.')
      const item = openUnsent(await file.text(), origin)
      if (!sameSession(live.current, origin)) return
      if (items.some((x) => x.data.revision === item.data.revision))
        return report('Salinan ini sudah ada di daftar.')
      retain((list) => [...list, item])
      report('Salinan ditambahkan ke daftar. Belum ada data yang dikirim ke server.')
    } catch (err) {
      if (sameSession(live.current, origin))
        fail(err instanceof SyntaxError ? 'Berkas JSON tidak terbaca.' : describe(err))
    }
  }
  const [inviteHash, setInviteHash] = useState(location.hash)
  useEffect(() => {
    const sync = () => setInviteHash(location.hash)
    window.addEventListener('popstate', sync, true)
    window.addEventListener('hashchange', sync)
    return () => {
      window.removeEventListener('popstate', sync, true)
      window.removeEventListener('hashchange', sync)
    }
  }, [])
  const invite = inviteHash.startsWith('#invite=')
  function dismissInvitation() {
    history.replaceState(null, '', '#/app/dashboard')
    setInviteHash('')
  }
  const join = (token: string) => move('join', { token })
  const move: WorkspaceMove = async (route, payload) => {
    if (!session || !sameSession(live.current, session))
      throw Error('Akun aktif berubah. Periksa email Anda dan buka undangan lagi.')
    if (busy.current || waiting.current || items.length) {
      showCenter(true)
      throw Error('Selesaikan sinkronisasi ruang kerja saat ini sebelum bergabung.')
    }
    busy.current = true
    version.current++
    try {
      const next = await api<Snapshot>(route, { ...payload, userId: session.userId })
      history.replaceState({ workspace: true }, '', '#/app/dashboard')
      setInviteHash('')
      apply(next)
    } finally {
      busy.current = false
    }
  }
  async function leaveForInvitation(token: string) {
    await logout()
    if (!live.current) location.replace(token ? '#invite=' + token : '#/gabung')
  }
  const [challenge] = useState(() => location.hash.match(/^#(verify|recover|change)=([\w-]+)$/))
  if (cloud && !config) return <CloudStart onReady={setConfig} />
  if (challenge)
    return (
      <AccountHelp
        mode={challenge[1] === 'verify' ? 'verify' : challenge[1] === 'change' ? 'change' : 'recover'}
        token={challenge[2]}
        close={() => {
          history.replaceState(null, '', '#/login')
          location.reload()
        }}
      />
    )
  return (
    <>
      {session === undefined ? (
        <main className="splash">
          {syncIssue ? (
            <div className="card stack">
              <p role="status">{syncIssue}</p>
              <p className="small muted">Kami akan memeriksa sambungan lagi secara otomatis.</p>
              <button className="btn primary" onClick={() => inspect()} disabled={checking}>
                Periksa server
              </button>
            </div>
          ) : (
            <p role="status">Menghubungkan ke ruang kerja...</p>
          )}
        </main>
      ) : session === null ? (
        <AccessForm
          config={config}
          onLogin={(snapshot) => {
            setInviteHash('')
            apply(snapshot)
          }}
        />
      ) : config?.multiWorkspace && (invite || inviteHash === '#/gabung') ? (
        <JoinInvitation
          key={JSON.stringify([inviteHash, session.userId, session.data.spaces[0].id])}
          hash={inviteHash}
          account={{
            email: session.data.spaces[0].users.find((u) => u.id === session.userId)?.email ?? '',
            join,
            leave: leaveForInvitation,
            cancel: dismissInvitation,
          }}
        />
      ) : invite ? (
        <main className="splash">
          <div className="card stack">
            <p>Keluar dari akun aktif sebelum membuka undangan.</p>
            <button
              className="btn"
              onClick={async () => {
                const hash = location.hash
                await logout()
                if (!live.current) location.replace(hash)
              }}
            >
              <LogOut />
              Keluar dan lanjutkan
            </button>
          </div>
        </main>
      ) : (
        <Account.Provider value={session.accountInfo ? { ...session.accountInfo, move } : undefined}>
          <Invites.Provider
            value={{
              active: session.invites ?? {},
              log: session.invitationLog ?? {},
              refresh: async () => polling.current?.refresh(),
            }}
          >
            <Pending.Provider value={session.pending}>
              <SyncCenter.Provider
                value={{ count: items.length, issue: syncIssue, open: () => showCenter(true) }}
              >
                <Saving.Provider value={saving}>
                  {children({
                    userId: session.userId,
                    data: session.data,
                    appearance: session.appearance,
                    commit,
                    logout: () => logout(),
                  })}
                </Saving.Provider>
              </SyncCenter.Provider>
            </Pending.Provider>
          </Invites.Provider>
        </Account.Provider>
      )}
      {session && (
        <span className="sr-only" role="status">
          {syncIssue ? 'Sinkronisasi tertunda. ' + syncIssue : 'Terhubung ke server.'}
        </span>
      )}
      {saving && (
        <div role="status" className="saving-status">
          Menyimpan ke server...
        </div>
      )}
      {(center || error) && (
        <Sheet title="Periksa sinkronisasi" onClose={closeCenter}>
          {error && <p role="alert">{error}</p>}
          {syncIssue && session && (
            <div className="cm-inset stack" role="status">
              <p>{syncIssue}</p>
              <p className="small muted">
                Terakhir tersambung {timestamp(lastSync.current)}. Kami akan memeriksa lagi secara
                otomatis. Biarkan tab ini terbuka agar isian Anda tidak hilang.
              </p>
            </div>
          )}
          {status && (
            <p className="cm-inset" role="status">
              {status}
            </p>
          )}
          {session && items.length === 0 && !syncIssue && !error && !status && (
            <p>Tidak ada perubahan yang menunggu konfirmasi server.</p>
          )}
          {items.length > 0 && (
            <p className="muted">
              {items.length} perubahan belum dikonfirmasi. Daftar tersimpan sementara di memori tab ini.
              Unduh salinan sebelum keluar, memuat ulang, atau menutup tab. Setiap salinan mencakup data
              ruang yang dapat Anda lihat. Simpan secara pribadi.
            </p>
          )}
          <button className="btn" disabled={inProgress} onClick={() => inspect()}>
            {checking ? 'Memeriksa server...' : 'Periksa data terbaru'}
          </button>
          {session && !leaving && (
            <details className="cm-inset">
              <summary>Buka salinan perubahan</summary>
              <label className="field">
                Pilih file JSON yang Anda unduh dari akun ini.
                <input
                  type="file"
                  accept=".json,application/json"
                  disabled={inProgress}
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0]
                    e.currentTarget.value = ''
                    if (file) void restorePending(file)
                  }}
                />
              </label>
              <p className="small muted">
                Gunakan hanya berkas Anda sendiri. Versi server akan diperiksa lagi saat pengiriman.
              </p>
            </details>
          )}
          {session &&
            items.map((item) => {
              const id = item.data.revision
              const retry = mayRetry(item, session)
              return (
                <section key={id} className="cm-inset stack">
                  <div>
                    <h3>{item.label}</h3>
                    <p className="muted small">
                      {timestamp(item.at)} · {item.data.spaces[0].name}
                    </p>
                  </div>
                  <p>{item.reason}</p>
                  {!retry && !item.update && (
                    <CompareCopies
                      key={session.data.revision}
                      session={session}
                      item={item}
                      disabled={inProgress || !!discard || leaving}
                      send={(selection) => inspect(item, selection)}
                    />
                  )}
                  <p className="small muted">
                    {retry
                      ? 'Versi sesuai. Kami akan memeriksa server lagi sebelum mengirim.'
                      : item.tooLarge
                        ? 'Kurangi ukuran berkas di formulir lalu simpan kembali.'
                        : 'Versi server sudah berubah. Bandingkan tugas atau lanjutkan dari formulir terbaru.'}
                  </p>
                  <div className="cm-dates">
                    {retry && (
                      <button
                        className="btn primary"
                        disabled={inProgress || !!discard}
                        onClick={() => inspect(item)}
                      >
                        Coba lagi
                      </button>
                    )}
                    <button className="btn" onClick={() => download(item)}>
                      Unduh perubahan
                    </button>
                    {!discard && (
                      <button className="btn ghost" disabled={inProgress} onClick={() => setDiscard(id)}>
                        Hapus dari daftar
                      </button>
                    )}
                  </div>
                  {discard === id && (
                    <>
                      <p>Hapus salinan dari tab ini? Data di server dan draf formulir tetap ada.</p>
                      <div className="cm-dates">
                        <button className="btn" onClick={() => setDiscard('')}>
                          Simpan salinan
                        </button>
                        <button
                          className="btn danger"
                          disabled={inProgress}
                          onClick={() => {
                            retain((list) => list.filter((entry) => entry.data.revision !== id))
                            setDiscard('')
                            fail('')
                            report('Salinan dihapus dari daftar.')
                            showCenter(true)
                          }}
                        >
                          Hapus salinan
                        </button>
                      </div>
                    </>
                  )}
                </section>
              )
            })}
          {leaving && (
            <>
              <p>Keluar akan menghapus semua salinan sementara di daftar ini.</p>
              <div className="cm-dates">
                <button className="btn" onClick={closeCenter}>
                  Tetap masuk
                </button>
                <button className="btn danger" disabled={inProgress} onClick={() => logout(true)}>
                  Keluar dan hapus salinan
                </button>
              </div>
            </>
          )}
        </Sheet>
      )}
    </>
  )
}

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { Copy, ShieldCheck } from 'lucide-react'
import { AccessError, securityProfile, updateCredentials } from './localAccounts'
import { Sheet } from '../ui'

export function RecoverAccount() {
  const [login, setLogin] = useState<HTMLFormElement | null>(null)
  return (
    <>
      <button
        type="button"
        className="text-link"
        aria-haspopup="dialog"
        onClick={(e) => setLogin(e.currentTarget.form)}
      >
        Lupa kata sandi?
      </button>
      {login &&
        createPortal(
          <Sheet title="Pulihkan akun" onClose={() => setLogin(null)}>
            <SecurityForm action="recover" login={login} close={() => setLogin(null)} />
          </Sheet>,
          document.body,
        )}
    </>
  )
}

export function RecoveryReminder({ actor }: { actor: string }) {
  const [open, show] = useState(false)
  const profile = securityProfile(actor)
  if (!profile || (!open && profile.canRecover)) return null
  return (
    <section className="card stack" aria-label="Pemulihan akun lokal">
      <h2>Siapkan kode pemulihan</h2>
      <p className="small muted">
        Jika lupa kata sandi, Anda memerlukan kode ini di peramban yang sama. Simpan terpisah dari
        perangkat Anda.
      </p>
      <div>
        <button type="button" className="btn" aria-haspopup="dialog" onClick={() => show(true)}>
          <ShieldCheck size={17} /> Siapkan kode
        </button>
      </div>
      {open && (
        <Sheet title="Kode pemulihan" onClose={() => show(false)}>
          <SecurityForm
            action="code"
            actor={actor}
            canRecover={profile.canRecover}
            close={() => show(false)}
          />
        </Sheet>
      )}
    </section>
  )
}

export function AccountSecurity({ actor }: { actor: string }) {
  const [panel, setPanel] = useState<'change' | 'code'>()
  const account = securityProfile(actor)
  if (!account) return null
  const close = () => setPanel(undefined)
  return (
    <>
      <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setPanel('change')}>
        <ShieldCheck size={18} aria-hidden />
        Keamanan akun
      </button>
      {panel && (
        <Sheet title="Keamanan akun" onClose={close}>
          <div className="stack">
            <p className="small muted" style={{ overflowWrap: 'anywhere' }}>
              {account.email}
            </p>
            <div className="tabs" role="group" aria-label="Pengaturan keamanan">
              {(['change', 'code'] as const).map((action) => (
                <button
                  key={action}
                  type="button"
                  className={panel === action ? 'active' : ''}
                  aria-pressed={panel === action}
                  onClick={() => setPanel(action)}
                >
                  {action === 'change' ? 'Kata sandi' : 'Kode pemulihan'}
                </button>
              ))}
            </div>
            <SecurityForm
              key={panel}
              action={panel}
              actor={actor}
              canRecover={account.canRecover}
              close={close}
            />
          </div>
        </Sheet>
      )}
    </>
  )
}

type SecurityProps = { close: () => void } & (
  | { action: 'recover'; login: HTMLFormElement }
  | { action: 'change' | 'code'; actor: string; canRecover: boolean }
)

function SecurityForm(props: SecurityProps) {
  const { action, close } = props
  const [error, fail] = useState<{ field: string; message: string }>()
  const [busy, wait] = useState(false)
  const [result, finish] = useState<string>()
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const inputProps = (name: string) => ({
    name,
    required: true,
    readOnly: busy,
    'aria-invalid': error?.field === name || undefined,
    'aria-describedby': error?.field === name ? 'security-error' : undefined,
  })
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    event.stopPropagation()
    if (pending.current) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const read = (name: string) => String(fields.get(name) ?? '')
    const reject = (field: string, message: string) => {
      fail({ field, message })
      form.querySelector<HTMLInputElement>('[name=' + field + ']')?.focus()
    }
    const email = read('email').trim()
    const code = read('code').trim()
    const current = read('current')
    const password = read('newPassword')
    if (action === 'recover') {
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !form.querySelector<HTMLInputElement>('[name=email]')?.validity.valid
      )
        return reject('email', 'Tulis alamat email lengkap.')
      if (!code) return reject('code', 'Masukkan kode pemulihan yang Anda simpan.')
    } else if (!current) return reject('current', 'Masukkan kata sandi saat ini.')
    if (action !== 'code') {
      if (!password.trim() || password.length < 12)
        return reject('newPassword', 'Gunakan minimal 12 karakter.')
      if (current === password)
        return reject('newPassword', 'Gunakan kata sandi baru yang berbeda dari sebelumnya.')
      if (read('confirm') !== password) return reject('confirm', 'Kedua kata sandi baru belum sama.')
    }
    const task = new AbortController()
    pending.current = task
    wait(true)
    fail(undefined)
    try {
      const issued = await updateCredentials(
        props.action === 'recover'
          ? { action: 'recover', email, code, password }
          : props.action === 'code'
            ? { action: 'code', actor: props.actor, current }
            : { action: 'change', actor: props.actor, current, password },
        task.signal,
      )
      if (task.signal.aborted) return
      if (props.action === 'recover') {
        const loginEmail = props.login.querySelector<HTMLInputElement>('[name=email]')
        const loginPassword = props.login.querySelector<HTMLInputElement>('[name=password]')
        if (loginEmail) loginEmail.value = email
        if (loginPassword) {
          loginPassword.value = ''
          loginPassword.dispatchEvent(new Event('input', { bubbles: true }))
        }
      }
      finish(issued ?? '')
    } catch (error) {
      if (!task.signal.aborted)
        reject(
          action === 'recover' ? 'code' : 'current',
          error instanceof AccessError
            ? error.message
            : 'Perubahan belum tersimpan. Periksa izin dan kapasitas penyimpanan peramban.',
        )
    } finally {
      pending.current = null
      if (!task.signal.aborted) wait(false)
    }
  }
  if (result !== undefined)
    return (
      <div className="stack">
        {result ? (
          <RecoveryCode code={result} />
        ) : (
          <p role="status">
            Kata sandi berhasil diubah.{' '}
            {action === 'recover'
              ? 'Masuk dengan kata sandi baru, lalu buat kode baru di Profil saya.'
              : 'Sesi di tab lain telah berakhir. Buat kode pemulihan baru jika diperlukan.'}
          </p>
        )}
        <button type="button" autoFocus className="btn primary" onClick={close}>
          {action === 'recover' ? 'Kembali ke masuk' : 'Selesai'}
        </button>
      </div>
    )
  return (
    <form
      className="stack"
      aria-busy={busy}
      noValidate
      onSubmit={submit}
      onInput={(e) => {
        e.stopPropagation()
        fail(undefined)
      }}
    >
      {props.action === 'recover' ? (
        <>
          <p className="small muted">
            Gunakan kode dari Profil saya di peramban tempat Anda mendaftar. Akun lokal tanpa kode tidak
            bisa dipulihkan lewat email.
          </p>
          <label className="field">
            Email akun
            <input
              {...inputProps('email')}
              type="email"
              autoComplete="username"
              maxLength={254}
              autoCapitalize="none"
              defaultValue={props.login.querySelector<HTMLInputElement>('[name=email]')?.value}
            />
          </label>
          <label className="field">
            Kode pemulihan
            <input
              {...inputProps('code')}
              type="text"
              autoComplete="off"
              maxLength={64}
              spellCheck={false}
              placeholder="Tempel kode sekali pakai"
            />
          </label>
        </>
      ) : (
        <>
          {action === 'code' ? (
            <p className="small muted">
              Kode sekali pakai ini hanya berlaku di peramban ini.{' '}
              {props.canRecover
                ? 'Kode baru akan membatalkan kode sebelumnya.'
                : 'Simpan di luar peramban untuk berjaga-jaga jika lupa kata sandi.'}
            </p>
          ) : (
            <p className="small muted">
              Mengganti kata sandi akan mengakhiri sesi di tab lain dan membatalkan kode pemulihan lama.
            </p>
          )}
          <label className="field">
            Kata sandi saat ini
            <input
              {...inputProps('current')}
              type="password"
              autoComplete="current-password"
              maxLength={256}
            />
          </label>
        </>
      )}
      {action !== 'code' && (
        <>
          <label className="field">
            Kata sandi baru
            <input
              {...inputProps('newPassword')}
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={256}
              placeholder="Minimal 12 karakter"
            />
          </label>
          <label className="field">
            Ulangi kata sandi baru
            <input
              {...inputProps('confirm')}
              type="password"
              autoComplete="new-password"
              maxLength={256}
            />
          </label>
        </>
      )}
      {error && (
        <p className="error" id="security-error" role="alert">
          {error.message}
        </p>
      )}
      <button type="submit" className="btn primary" disabled={busy}>
        {busy
          ? 'Memeriksa akun...'
          : props.action === 'code'
            ? props.canRecover
              ? 'Ganti kode pemulihan'
              : 'Buat kode pemulihan'
            : action === 'recover'
              ? 'Atur ulang kata sandi'
              : 'Ganti kata sandi'}
      </button>
    </form>
  )
}

function RecoveryCode({ code }: { code: string }) {
  const [notice, setNotice] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setNotice('Kode disalin. Simpan di tempat pribadi.')
    } catch {
      setNotice('Pilih kode di atas dan salin secara manual.')
    }
  }
  return (
    <>
      <p role="status">Simpan kode ini sekarang. Kode hanya ditampilkan sekali.</p>
      <code dir="ltr" style={{ overflowWrap: 'anywhere', userSelect: 'all' }}>
        {code}
      </code>
      <button type="button" className="btn" onClick={copy}>
        <Copy size={17} aria-hidden /> Salin kode
      </button>
      {notice && (
        <p className="small muted" role="status">
          {notice}
        </p>
      )}
    </>
  )
}

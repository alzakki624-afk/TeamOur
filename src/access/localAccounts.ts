import { uid, type Space, type WorkspaceType } from '../model'
import { suggestedHours } from '../community/requests'
import { validateSpace } from '../validation'

const sessionKey = 'teamour.localAccount'
const sessionVersion = 'teamour.localLogin'
const identityKey = (id: string) => 'teamour.identity.' + id
const spaceKey = (id: string) => 'teamour.lastSpace.' + id
const encoder = new TextEncoder()

export type Registration = { name: string; workspace: string; type: WorkspaceType }
type Identity = Registration & {
  email: string
  owner: string
  salt: string
  verifier: string
  space: string
  version?: string
  recovery?: { salt: string; verifier: string }
}

function currentAccount() {
  try {
    const id = sessionStorage.getItem(sessionKey) ?? ''
    if (!/^[0-9a-f]{64}$/.test(id) || !sessionStorage.getItem('teamour.user')) return ''
    const identity: Identity | null = JSON.parse(localStorage.getItem(identityKey(id)) ?? 'null')
    return identity?.owner &&
      identity.space &&
      (identity.version ?? '') === sessionStorage.getItem(sessionVersion)
      ? id
      : ''
  } catch {
    return ''
  }
}

// A tab has a single storage scope. Sign-in and logout reload before opening the next scope.
export const localAccount = currentAccount()
export const localMemberLabel = 'Tambah anggota lokal'
export const lastSpaceKey = spaceKey(localAccount)
export const workspaceKey = (id: string) => 'teamour.personal.' + id

function initialSpace({ workspace, type, owner, space, name, email }: Identity): Space {
  const db: Space = {
    id: space,
    name: workspace,
    description: '',
    type,
    users: [{ id: owner, name, email, role: 'Owner', capacity: suggestedHours(type) }],
    tasks: [],
    projects: [],
    events: [],
    risks: {},
    evidence: [],
  }
  validateSpace(db)
  return db
}

export function emptyAccountSpace(): Space | undefined {
  if (!localAccount) return
  try {
    return initialSpace(JSON.parse(localStorage.getItem(identityKey(localAccount)) ?? ''))
  } catch {
    return
  }
}

async function verifier(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: encoder.encode(salt) },
    key,
    256,
  )
  return btoa(String.fromCharCode(...new Uint8Array(bits)))
}

export class AccessError extends Error {}

async function accountId(email: string) {
  if (!crypto.subtle) throw new AccessError('Buka TeamOur melalui HTTPS atau localhost untuk masuk.')
  const address = await crypto.subtle.digest('SHA-256', encoder.encode(email.trim().toLowerCase()))
  return hex(new Uint8Array(address))
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const randomBytes = () => crypto.getRandomValues(new Uint8Array(16))
const freshSalt = () => btoa(String.fromCharCode(...randomBytes()))

export async function authenticate(
  email: string,
  password: string,
  registration: Registration | undefined,
  signal: AbortSignal,
) {
  const id = await accountId(email)
  signal.throwIfAborted()
  const key = identityKey(id)
  const salt = freshSalt()
  const raw = localStorage.getItem(key)
  const stored: Identity | null = JSON.parse(raw ?? 'null')
  const proof = await verifier(password, stored?.salt ?? salt)
  signal.throwIfAborted()
  const enter = (account: Identity) => ({
    id,
    isNew: !!registration,
    version: account.version ?? '',
    user: account.owner,
    space: localStorage.getItem(spaceKey(id)) || account.space,
  })
  if (!registration) {
    if (!stored || stored.verifier !== proof || localStorage.getItem(key) !== raw)
      throw new AccessError(
        'Email atau kata sandi tidak cocok. Gunakan akun yang terdaftar di peramban ini.',
      )
    return enter(stored)
  }
  const create = () => {
    signal.throwIfAborted()
    if (localStorage.getItem(key))
      throw new AccessError('Email ini sudah terdaftar di peramban ini. Silakan masuk.')
    if (localStorage.getItem(workspaceKey(id)) !== null)
      throw new AccessError(
        'Data lama masih ada, tetapi identitas akun tidak ditemukan. Daftar dengan email lain dan pulihkan salinan dari Pengaturan.',
      )
    const account = {
      ...registration,
      email,
      owner: uid(),
      space: uid(),
      version: uid(),
      salt,
      verifier: proof,
    }
    const data = { revision: uid(), spaces: [initialSpace(account)] }
    localStorage.setItem(workspaceKey(id), JSON.stringify(data))
    try {
      localStorage.setItem(key, JSON.stringify(account))
    } catch (error) {
      localStorage.removeItem(workspaceKey(id))
      throw error
    }
    return enter(account)
  }
  return navigator.locks ? navigator.locks.request(key, { signal }, create) : create()
}

export function enterAccount(
  account: { id: string; user: string; space: string; version: string; isNew: boolean },
  start: string,
) {
  const destination = account.isNew ? null : sessionStorage.getItem('teamour.destination')
  sessionStorage.setItem('teamour.user', account.user)
  sessionStorage.setItem('teamour.space', account.space)
  sessionStorage.setItem(sessionVersion, account.version)
  sessionStorage.setItem(sessionKey, account.id)
  sessionStorage.removeItem('teamour.destination')
  const route = destination?.startsWith('app/') ? destination : 'app/' + start
  history.replaceState(null, '', '#/' + route)
  location.reload()
}

export function leaveAccount() {
  sessionStorage.removeItem(sessionKey)
  sessionStorage.removeItem(sessionVersion)
  for (const key of ['user', 'space', 'destination', 'searchOwner'])
    sessionStorage.removeItem('teamour.' + key)
  history.replaceState(null, '', '#/login')
  location.reload()
}

export function watchAccountSession() {
  if (!localAccount) return
  function verify() {
    if (currentAccount() !== localAccount) leaveAccount()
  }
  function changed(event: StorageEvent) {
    if (!event.key || event.key === identityKey(localAccount)) verify()
  }
  addEventListener('storage', changed)
  addEventListener('pageshow', verify)
  verify()
  return () => {
    removeEventListener('storage', changed)
    removeEventListener('pageshow', verify)
  }
}

export function securityProfile(userId: string) {
  if (!localAccount || currentAccount() !== localAccount) return
  try {
    const account: Identity | null = JSON.parse(
      localStorage.getItem(identityKey(localAccount)) ?? 'null',
    )
    if (account?.owner === userId) return { email: account.email, canRecover: !!account.recovery }
  } catch {
    return
  }
}

type CredentialUpdate =
  | { action: 'code'; actor: string; current: string }
  | { action: 'change'; actor: string; current: string; password: string }
  | { action: 'recover'; email: string; code: string; password: string }

export async function updateCredentials(update: CredentialUpdate, signal: AbortSignal) {
  const id = update.action === 'recover' ? await accountId(update.email) : localAccount
  const key = identityKey(id)
  const raw = localStorage.getItem(key)
  const account: Identity | null = JSON.parse(raw ?? 'null')
  const authorized = () => {
    if (update.action === 'recover') return !localAccount
    return (
      !!id &&
      id === currentAccount() &&
      update.actor === account?.owner &&
      sessionStorage.getItem('teamour.user') === update.actor
    )
  }
  if (!authorized()) throw new AccessError('Masuk kembali sebagai pemilik akun.')
  if (update.action === 'recover') {
    const code = update.code.replace(/[\s-]/g, '').toLowerCase()
    const proof = await verifier(code, account?.recovery?.salt ?? freshSalt())
    if (!account?.recovery || account.recovery.verifier !== proof)
      throw new AccessError(
        'Email atau kode tidak cocok. Gunakan kode terbaru di peramban tempat Anda mendaftar.',
      )
  } else {
    if (!account || (await verifier(update.current, account.salt)) !== account.verifier)
      throw new AccessError('Kata sandi saat ini tidak cocok.')
  }
  signal.throwIfAborted()
  const salt = freshSalt()
  let issued: string | undefined
  if (update.action === 'code') {
    const code = hex(randomBytes())
    account.recovery = { salt, verifier: await verifier(code, salt) }
    issued = code.toUpperCase().match(/.{4}/g)!.join('-')
  } else {
    if (!update.password.trim() || update.password.length < 12 || update.password.length > 256)
      throw new AccessError('Gunakan kata sandi baru sepanjang 12 sampai 256 karakter.')
    const unchanged =
      update.action === 'change'
        ? update.current === update.password
        : (await verifier(update.password, account.salt)) === account.verifier
    if (unchanged) throw new AccessError('Gunakan kata sandi baru yang berbeda dari sebelumnya.')
    account.verifier = await verifier(update.password, salt)
    account.salt = salt
    account.version = uid()
    delete account.recovery
  }
  // A second tab may already have replaced the password or redeemed this code.
  function commit() {
    signal.throwIfAborted()
    if (!authorized() || localStorage.getItem(key) !== raw)
      throw new AccessError('Akun berubah di tab lain. Tutup panel dan coba lagi.')
    localStorage.setItem(key, JSON.stringify(account))
    if (update.action === 'change') {
      try {
        sessionStorage.setItem(sessionVersion, account!.version!)
      } catch {
        leaveAccount()
      }
    }
    return issued
  }
  return navigator.locks ? navigator.locks.request(key, commit) : commit()
}

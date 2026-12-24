import type { Data } from './store'
import type { Appearance } from './appearance'
declare global {
  interface Window {
    __TEAMOUR_CLOUD__?: boolean
    __TEAMOUR_SHARED__?: boolean
    __TEAMOUR_ADVICE__?: boolean
  }
}
// The static marker remains available if the cloud startup script fails to load.
export const cloud =
  typeof window !== 'undefined' &&
  (window.__TEAMOUR_CLOUD__ === true ||
    !!window.document?.querySelector?.('meta[name="teamour-cloud"][content="true"]'))
export const shared = cloud || (typeof window !== 'undefined' && window.__TEAMOUR_SHARED__ === true)
export const requestLimitMB = cloud ? 4 : 6
export const requestLimit = requestLimitMB * 1024 * 1024
let pendingEffects: (() => void)[] | undefined

export function afterSave(effect: () => void) {
  if (pendingEffects) pendingEffects.push(effect)
  else effect()
}

export function beginSave() {
  const effects: (() => void)[] = []
  pendingEffects = effects
  queueMicrotask(() => {
    if (pendingEffects === effects) pendingEffects = undefined
  })
  return (confirmed: boolean) => {
    if (pendingEffects === effects) pendingEffects = undefined
    if (confirmed) for (const effect of effects) effect()
  }
}

export type SharedSession = {
  data: Data
  userId: string
  appearance?: Appearance
  commit: (next: Data) => boolean
  logout: () => void
}
export type Snapshot = Pick<SharedSession, 'data' | 'userId' | 'appearance'> & {
  pending: string[]
  invites?: Record<string, number>
}

export class ApiError extends Error {
  readonly retryAt: number

  constructor(
    message: string,
    readonly status: number,
    retryAfter: string | null,
  ) {
    super(message)
    const value = retryAfter?.trim() || ''
    const retryAt = /^\d+$/.test(value) ? Date.now() + Number(value) * 1000 : Date.parse(value)
    this.retryAt = Number.isFinite(retryAt) && retryAt > Date.now() ? retryAt : 0
  }
}

export async function api<T>(path: string, payload?: object, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(path === 'project-advice' || path === 'chat' ? 43000 : 15000)
  const body = payload ? JSON.stringify(payload) : undefined
  if (cloud && body && new Blob([body]).size > requestLimit)
    throw Error(`Data melebihi batas kirim ${requestLimitMB} MB. Kurangi lampiran atau gunakan tautan.`)
  const response = await fetch('/api/' + path, {
    method: payload ? (path === 'workspace' ? 'PUT' : 'POST') : 'GET',
    headers: { 'X-TeamOur': 'app', 'Content-Type': 'application/json' },
    body,
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (!response.ok) {
    // A proxy may return plain text or HTML during maintenance or rate limiting.
    const failure = await response.json().catch(() => null)
    const reason =
      response.status === 429
        ? 'Terlalu banyak permintaan. Tunggu sebentar sebelum mencoba lagi.'
        : response.status === 413
          ? 'Kiriman terlalu besar. Kurangi lampiran atau gunakan tautan.'
          : 'Server belum tersedia. Coba lagi nanti.'
    throw new ApiError(
      typeof failure?.error === 'string' ? failure.error : reason,
      response.status,
      response.headers.get('Retry-After'),
    )
  }
  return response.json()
}

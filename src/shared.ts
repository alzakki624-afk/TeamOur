import type { Data } from './store'
declare global {
  interface Window {
    __TEAMOUR_SHARED__?: boolean
  }
}
export const shared = typeof window !== 'undefined' && window.__TEAMOUR_SHARED__ === true
export type SharedSession = {
  data: Data
  userId: string
  commit: (next: Data) => boolean
  logout: () => void
}
export type Snapshot = Pick<SharedSession, 'data' | 'userId'> & { pending: string[] }
export async function api<T>(path: string, payload?: object): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: payload ? (path === 'workspace' ? 'PUT' : 'POST') : 'GET',
    headers: { 'X-TeamOur': 'app', 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(15000),
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error ?? 'Server belum tersedia.')
  return result
}

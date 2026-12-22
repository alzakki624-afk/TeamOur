import { createContext, useContext } from 'react'
import type { Session } from './model'
export const AppContext = createContext<Session | null>(null)
export function useApp() {
  const context = useContext(AppContext)
  if (!context) throw new Error('Sesi tidak tersedia')
  return context
}

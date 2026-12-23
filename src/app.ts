import { createContext, useContext } from 'react'
import type { Session } from './model'
type Display = Pick<Session, 'theme' | 'mode' | 'setMode' | 'open'>
export const DisplayContext = createContext<Display | null>(null)
export const AppContext = createContext<Session | null>(null)
export function useDisplay(): Display {
  const guest = useContext(DisplayContext)
  const app = useContext(AppContext)
  const context = app ?? guest
  if (!context) throw new Error('Tampilan tidak tersedia')
  return context
}
export function useApp() {
  const context = useContext(AppContext)
  if (!context) throw new Error('Sesi tidak tersedia')
  return context
}

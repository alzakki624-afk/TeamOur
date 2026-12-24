import { House, UsersRound, Headphones, Star, Server } from 'lucide-react'
export const sections = {
  overview: ['Ringkasan', House],
  accounts: ['Pengguna', UsersRound],
  help: ['Bantuan', Headphones],
  ratings: ['Kepuasan', Star],
  services: ['Layanan', Server],
} as const
export type Section = keyof typeof sections
export type Support = {
  pending: number
  blocked: number
  closed: number
  rated: number
  average: number | null
  distribution: number[]
  oldestAt: number | null
  newestAt: number | null
  medianMinutes: number | null
  byCategory: { category: string; total: number; blocked: number }[]
}
export type Daily = {
  day: string
  opened: number
  answered: number
  rated: number
  backups: number | null
}
export type Report = {
  trend?: Daily[]
  stats: {
    workspaces: number
    accounts: number
    verified: number
    suspended: number
    sessions: number
    openTickets: number
    siteTickets: number
    aiUsed: number
    backedUpToday: number
  }
  support: Support
  registration: { paused: boolean; canChange: boolean; revision: string; changedAt: number | null }
  services: {
    mail: boolean
    ai: boolean
    pooled: boolean
    scheduledBackup: boolean
    accountLimit: number
    serverLimit: number
    signupLimit: number
  }
  checkedAt: number
}

export type Jump = (key: Section, filter?: string) => void
export function duration(minutes: number | null) {
  if (minutes === null) return 'Belum ada jawaban'
  if (minutes < 1) return 'Di bawah 1 menit'
  const count = Math.round(minutes)
  if (count < 60) return count + ' menit'
  if (count >= 1440)
    return Math.floor(count / 1440) + ' hari ' + Math.floor((count % 1440) / 60) + ' jam'
  return Math.floor(count / 60) + ' jam ' + (count % 60) + ' menit'
}

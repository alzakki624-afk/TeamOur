import type { Task, Project, Evidence } from '../model'

export type BoardView = {
  ready: boolean
  query: string
  person: string
  priority: string
  list: boolean
}

export function sameBoardView(view: BoardView, saved: BoardView) {
  return (Object.keys(view) as (keyof BoardView)[]).every((key) => saved[key] === view[key])
}

function excerpt(term: string, value?: string) {
  if (!value) return
  const i = value.toLocaleLowerCase('id').indexOf(term)
  if (i < 0) return
  const start = Math.max(0, i - 24)
  const end = Math.min(value.length, i + term.length + 38)
  return (start ? '…' : '') + value.slice(start, end) + (end < value.length ? '…' : '')
}

export function taskMatch(t: Task, query: string, assignee?: string) {
  const term = query.trim().toLocaleLowerCase('id')
  if (!term || t.title.toLocaleLowerCase('id').includes(term)) return ''
  const values: [string, string | undefined][] = [
    ['Deskripsi', t.description],
    ['Tahap', t.milestone],
    ['Pelaksana', assignee],
    ['Kendala', t.blocker],
  ]
  for (const [label, value] of values) {
    const part = excerpt(term, value)
    if (part) return label + ' · ' + part
  }
  for (const rule of t.criteria ?? []) {
    const part = excerpt(term, rule)
    if (part) return 'Syarat · ' + part
  }
  for (const entry of t.comments) {
    const part = excerpt(term, entry.text)
    if (part) return 'Komentar · ' + part
  }
}

export function projectMatch(p: Project, query: string) {
  const term = query.trim().toLocaleLowerCase('id')
  if (!term || p.name.toLocaleLowerCase('id').includes(term)) return ''
  return excerpt(term, p.description)
}

export function decisionDay(e: Evidence) {
  const at = e.correctedAt ?? e.reviewedAt
  if (!at) return
  const date = new Date(at)
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

export function matchesReviewDate(e: Evidence, task: Task, filter: string, day: string) {
  if (!filter) return true
  if (e.status === 'Menunggu') {
    const due = task.reviewDue ?? task.due
    return filter === 'late' ? due < day : filter === 'today' && due === day
  }
  return decisionDay(e) === filter
}

import { dateLabel, today, type EventLog, type Project, type Space } from '../model'
import { verificationDate } from './engine'

export function timestamp(at: number) {
  return new Date(at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
}

export function periodSummary(db: Space, project: Project, events: EventLog[], days: number) {
  const start = days ? Date.parse(today(1 - days) + 'T00:00:00') : 0
  const previous = days ? Date.parse(today(1 - days * 2) + 'T00:00:00') : 0
  const end = Date.parse(today(1) + 'T00:00:00')
  const projectEvents = events.filter((e) => e.projectId === project.id)
  for (const [id, risk] of Object.entries(db.risks)) {
    if (risk.projectId !== project.id) continue
    for (const [i, item] of (risk.history ?? []).entries()) {
      if (item.userId && !item.text.startsWith('Tindak lanjut dibatalkan.')) continue
      projectEvents.push({
        id: 'episode-' + id + '-' + i,
        kind: 'Risiko',
        projectId: project.id,
        taskId: item.taskId,
        at: item.at,
        text: risk.title + '. ' + item.text,
        target: 'risks/' + id,
        userId: item.userId,
        readBy: db.users.map((u) => u.id),
      })
    }
  }
  projectEvents.sort((a, b) => b.at - a.at)
  const tasks = db.tasks.filter((task) => task.projectId === project.id)
  const range = (from: number, to: number) => {
    const within = (at: number) => at >= from && at < to
    const history = projectEvents.filter((e) => within(e.at))
    const plans = history.filter((e) => e.kind === 'Keputusan' || e.kind === 'Risiko')
    const done = tasks.filter((t) => within(verificationDate(db, t) ?? -1))
    return { history, plans, done }
  }
  return {
    ...range(start, end),
    prior: range(previous, start),
    label: days ? dateLabel(today(1 - days)) + ' - ' + dateLabel(today()) : 'Seluruh riwayat',
    comparison: days ? dateLabel(today(1 - days * 2)) + ' - ' + dateLabel(today(-days)) : '',
  }
}

function quote(value: string) {
  const safe = /^[\s]*[=+@-]/u.test(value) ? "'" + value : value
  return '"' + safe.replaceAll('"', '""') + '"'
}

export function followUpStatus(db: Space, event: EventLog) {
  if (!event.target?.startsWith('risks/')) return ''
  const risk = db.risks[event.target.slice(6)]
  if (!risk || event.projectId !== risk.projectId) return ''
  const task = db.tasks.find((t) => t.id === risk.taskId)
  const assignee = db.users.find((u) => u.id === task?.assignee)
  const state = risk.status === 'Diabaikan' ? 'Tinjau ulang' : risk.status
  return task ? [state, task.title, assignee?.name, task.status].filter(Boolean).join(' · ') : state
}

export function activityCSV(db: Space, project: Project, events: EventLog[]) {
  const rows = [
    [
      'Proyek',
      'Waktu lokal',
      'Pelaku',
      'Jenis',
      'Aktivitas',
      'ID tugas',
      'ID catatan',
      'Kondisi risiko terkini',
    ],
  ]
  const names = new Map([...db.users, ...(db.formerUsers ?? [])].map((u) => [u.id, u.name]))
  for (const e of events) {
    if (e.projectId !== project.id) continue
    rows.push([
      project.name,
      timestamp(e.at),
      e.userId ? (names.get(e.userId) ?? 'Anggota sebelumnya') : 'Sistem',
      e.kind,
      e.text,
      e.taskId ?? '',
      e.id,
      followUpStatus(db, e),
    ])
  }
  return '\uFEFF' + rows.map((row) => row.map(quote).join(',')).join('\r\n')
}

export function downloadActivity(db: Space, project: Project, events: EventLog[], days: number) {
  const url = URL.createObjectURL(
    new Blob([activityCSV(db, project, events)], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download =
    [
      'TeamOur',
      project.name.replace(/[^\p{L}\p{N}]+/gu, '-'),
      today(),
      days ? days + '-hari' : 'semua',
    ].join('-') + '.csv'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

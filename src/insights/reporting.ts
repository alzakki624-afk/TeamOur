import {
  effectiveReviewer,
  dateLabel,
  today,
  type EventLog,
  type Project,
  type Space,
  type Task,
} from '../model'
import { actionDue, latestEvidence, risksFor, verificationDate, type Risk } from './engine'

export function timestamp(at: number) {
  return new Date(at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
}

export function reportedBlocks(events: EventLog[], projectId: string, start: number) {
  return events.filter(
    (e) =>
      e.projectId === projectId &&
      e.kind === 'Tugas' &&
      e.at >= start &&
      !!e.taskId &&
      (e.taskStatus ? e.taskStatus === 'Terhambat' : /^menandai .+ terhambat(?::|$)/i.test(e.text)),
  )
}

export function periodSummary(db: Space, project: Project, events: EventLog[], days: number) {
  const start = days ? Date.parse(today(1 - days) + 'T00:00:00') : 0
  const previous = days ? Date.parse(today(1 - days * 2) + 'T00:00:00') : 0
  const end = Date.parse(today(1) + 'T00:00:00')
  const projectEvents = events.filter((e) => e.projectId === project.id)
  const decisionIds = new Set(projectEvents.map((e) => e.commentId).filter(Boolean))
  const tasks = db.tasks.filter((task) => task.projectId === project.id)
  for (const task of tasks) {
    for (const [index, comment] of task.comments.entries()) {
      if (comment.kind !== 'Keputusan' || (comment.id && decisionIds.has(comment.id))) continue
      const old = projectEvents.find(
        (e) =>
          e.taskId === task.id &&
          e.userId === comment.userId &&
          !e.commentId &&
          !e.decisionText &&
          e.text.startsWith('mencatat keputusan') &&
          Math.abs(e.at - comment.at) < 1000,
      )
      const commentId = comment.id ?? 'legacy-' + comment.at + '-' + index
      if (old)
        projectEvents[projectEvents.indexOf(old)] = { ...old, commentId, decisionText: comment.text }
      else
        projectEvents.push({
          id: 'decision-' + commentId,
          projectId: project.id,
          taskId: task.id,
          userId: comment.userId,
          kind: 'Tugas',
          at: comment.at,
          readBy: [],
          text: 'mencatat keputusan pada ' + task.title,
          commentId,
          decisionText: comment.text,
        })
    }
  }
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
  // Corrections revoke a decision without erasing the earlier acceptance.
  const acceptances = tasks.flatMap((task) => {
    const at = verificationDate(db, task)
    const records: { taskId: string; at: number; correctedAt?: number }[] = at
      ? [{ taskId: task.id, at }]
      : []
    for (const proof of db.evidence) {
      if (proof.taskId !== task.id || !proof.reviewedAt || proof.status !== 'Perlu revisi') continue
      const correction =
        proof.correctedAt ??
        projectEvents.find(
          (e) => e.evidenceId === proof.id && e.text.startsWith('mengoreksi persetujuan'),
        )?.at
      if (correction) records.push({ taskId: task.id, at: proof.reviewedAt, correctedAt: correction })
    }
    return records
  })
  const range = (from: number, to: number) => {
    const within = (at: number) => at >= from && at < to
    const history = projectEvents.filter((e) => within(e.at))
    const plans = history.filter(
      (e) =>
        e.userId &&
        (e.decisionText ||
          e.kind === 'Keputusan' ||
          (e.kind === 'Risiko' && !e.id.startsWith('episode-'))),
    )
    const approvals = acceptances.filter((item) => within(item.at))
    const verified = tasks.filter((t) => approvals.some((item) => item.taskId === t.id))
    const done = verified.filter((t) => !t.parentId)
    const subtasksDone = verified.filter((t) => t.parentId)
    return { history, plans, done, subtasksDone, approvals }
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

export function eventActors(db: Space) {
  const names = new Map([...(db.formerUsers ?? []), ...db.users].map((u) => [u.id, u.name]))
  return (id: string) => (id ? (names.get(id) ?? 'Anggota sebelumnya') : 'Sistem')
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
      'ID risiko',
      'ID catatan',
      'Kondisi risiko terkini',
      'ID komentar',
      'Keputusan diskusi',
      'Waktu UTC (ISO 8601)',
      'Zona waktu lokal',
    ],
  ]
  const actor = eventActors(db)
  const local = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'medium' })
  const zone = local.resolvedOptions().timeZone
  for (const e of events) {
    if (e.projectId !== project.id) continue
    rows.push([
      project.name,
      local.format(e.at),
      actor(e.userId),
      e.kind,
      e.text,
      e.taskId ?? '',
      e.target?.startsWith('risks/') ? e.target.slice(6) : '',
      e.id,
      followUpStatus(db, e),
      e.commentId ?? '',
      e.decisionText ?? '',
      new Date(e.at).toISOString(),
      zone,
    ])
  }
  return csvRows(rows)
}

export function csvRows(rows: string[][]) {
  return '\uFEFF' + rows.map((row) => row.map(quote).join(',')).join('\r\n')
}

export function downloadActivity(db: Space, project: Project, events: EventLog[], days: number) {
  downloadCSV(activityCSV(db, project, events), project.name, days)
}

export function downloadCSV(data: string, title: string, days: number) {
  const url = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download =
    ['TeamOur', title.replace(/[^\p{L}\p{N}]+/gu, '-'), today(), days ? days + '-hari' : 'semua'].join(
      '-',
    ) + '.csv'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export function waitingEvidence(db: Space, project: Project, start: number) {
  const pending = db.tasks
    .filter((t) => t.projectId === project.id && t.status === 'Ditinjau')
    .map((task) => ({ task, at: latestEvidence(db, task.id)?.at }))
    .sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity))
  const backlog = pending.filter((r) => r.at === undefined || r.at < start)
  return {
    backlog: backlog.map((r) => r.task),
    recent: pending.filter((r) => r.at !== undefined && r.at >= start).map((r) => r.task),
    oldest: backlog[0]?.at,
  }
}
export function agenda(db: Space, project: Project) {
  const tasks = db.tasks.filter((t) => t.projectId === project.id)
  const byId = new Map(tasks.map((task) => [task.id, task]))
  const names = new Map(db.users.map((u) => [u.id, u.name]))
  const owner = (task: Task) =>
    task.status === 'Ditinjau' ? effectiveReviewer(task, latestEvidence(db, task.id)?.id) : task.assignee
  const rows: { key: string; task: Task; issue?: Risk; due: string; owner: string; label: string }[] = []
  for (const task of tasks) {
    if (task.status !== 'Ditinjau') continue
    rows.push({
      key: 'proof:' + task.id,
      task,
      due: actionDue(task),
      owner: names.get(owner(task)) ?? 'Belum ditugaskan',
      label: 'Periksa kiriman',
    })
  }
  for (const issue of risksFor(db, project)) {
    const task = byId.get(issue.source)
    if (!issue.active || !task) continue
    const next = issue.taskId ? byId.get(issue.taskId) : undefined
    const person = issue.scheduledFor ? issue.reviewOwnerId : owner(next ?? task)
    rows.push({
      key: 'risk:' + issue.id,
      task,
      issue,
      owner: (person && names.get(person)) || 'Belum ditugaskan',
      due: issue.scheduledFor ?? actionDue(next ?? task),
      label: issue.scheduledFor ? 'Tinjau jadwal' : next ? 'Cek tindak lanjut' : 'Pilih tindakan',
    })
  }
  return rows.sort((a, b) => a.due.localeCompare(b.due) || a.key.localeCompare(b.key))
}

export function shiftNote(
  project: Project,
  items: ReturnType<typeof agenda>,
  events: EventLog[],
  day = today(),
) {
  const clean = (text: string) => text.replace(/\s+/g, ' ').trim()
  const decision = events
    .filter((e) => e.projectId === project.id && (e.decisionText || e.kind === 'Keputusan'))
    .sort((a, b) => b.at - a.at)[0]
  const rows = items.filter((r) => r.task.projectId === project.id)
  const overdue = rows.filter((row) => row.due < day).length
  const lines = [
    clean(project.name) + ' · ' + dateLabel(day),
    rows.length
      ? rows.length + ' agenda, ' + overdue + ' lewat tenggat'
      : 'Tidak ada risiko atau tinjauan yang menunggu keputusan.',
  ]
  for (const row of rows.slice(0, 5)) {
    const topic = row.issue ? ' (' + clean(row.issue.title) + ')' : ''
    lines.push(
      '- ' +
        row.label +
        ' · ' +
        clean(row.task.title) +
        topic +
        ' · ' +
        clean(row.owner) +
        ' · ' +
        dateLabel(row.due),
    )
  }
  if (rows.length > 5) lines.push('Lihat ' + (rows.length - 5) + ' agenda lain di Rapat tim.')
  if (decision)
    lines.push(
      'Keputusan terakhir (' + timestamp(decision.at) + ')',
      clean(decision.decisionText || decision.text),
    )
  return lines.join('\n')
}

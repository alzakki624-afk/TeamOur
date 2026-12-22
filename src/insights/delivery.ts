import {
  canManageProject,
  effectiveReviewer,
  uid,
  today,
  type Project,
  type Space,
  type User,
} from '../model'
import { daysBetween, latestEvidence, load, risksFor, verificationDate, workloadWeeks } from './engine'
import { visibleProjects } from '../store'
import { timestamp } from './reporting'

export function deliveryTiming(db: Space, project: Project, baseline: boolean) {
  const initial = new Map(project.plans?.[0]?.tasks.map((t) => [t.id, t]))
  const tasks = db.tasks.filter((t) => t.projectId === project.id && !t.parentId)
  return tasks.map((task) => {
    const plan = baseline ? initial.get(task.id) : task
    const due = plan?.due
    const reviewDue = plan?.reviewDue || due
    const proof = latestEvidence(db, task.id)
    const submitted = proof?.status === 'Diterima' ? proof.at : undefined
    const accepted = verificationDate(db, task)
    const late = (at?: number, deadline?: string) => {
      if (!deadline || at === undefined) return 0
      const d = new Date(at)
      return Math.max(
        0,
        daysBetween(
          deadline,
          new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10),
        ),
      )
    }
    const classify = (at?: number, deadline?: string) =>
      !deadline
        ? 'Tanpa acuan'
        : at === undefined
          ? 'Belum tercatat'
          : late(at, deadline)
            ? 'Terlambat'
            : 'Tepat waktu'
    return {
      task,
      due,
      submitted,
      accepted,
      reviewDue,
      deliveryLate: late(submitted, due),
      approvalLate: late(accepted, reviewDue),
      delivery: classify(submitted, due),
      approval: classify(accepted, reviewDue),
    }
  })
}

export function portfolioGroups(
  db: Space,
  me: User,
  by: 'division' | 'function',
  view: 'responsible' | 'affected' = 'responsible',
) {
  const projects = visibleProjects(db, me).filter((p) => ['Perencanaan', 'Aktif'].includes(p.status))
  const groups = new Map<
    string,
    {
      people: Set<string>
      projects: Set<string>
      capacity: number
      hours: number
      blocked: number
      risks: Set<string>
      major: Map<string, { id: string; title: string }>
    }
  >()
  const users = db.users.filter((u) => !u.pending)
  const totals = new Map(users.map((u) => [u.id, load(db, u)]))
  for (const project of projects) {
    const risks = risksFor(db, project).filter((r) => r.active)
    const tasks = db.tasks.filter((t) => t.projectId === project.id)
    for (const user of users.filter((u) => project.members.includes(u.id))) {
      const label =
        (by === 'division' ? user.division : project.memberRoles?.[user.id])?.trim() ||
        'Belum ditentukan'
      const group = groups.get(label) ?? {
        people: new Set<string>(),
        projects: new Set<string>(),
        capacity: 0,
        hours: 0,
        blocked: 0,
        risks: new Set<string>(),
        major: new Map<string, { id: string; title: string }>(),
      }
      if (!group.people.has(user.id)) {
        group.people.add(user.id)
        group.capacity += totals.get(user.id)!.rawCapacity
      }
      group.projects.add(project.id)
      group.hours += load(db, user, project).rawProjectHours
      const own = tasks.filter((t) => t.assignee === user.id)
      group.blocked += own.filter((t) => t.status === 'Terhambat').length
      for (const risk of risks) {
        const source = tasks.find((t) => risk.source === t.id)
        if (!source) continue
        const person =
          view === 'affected'
            ? source.assignee
            : (risk.reviewOwnerId ??
              (risk.category === 'Tenggat' && source.status === 'Ditinjau'
                ? effectiveReviewer(source, latestEvidence(db, source.id)?.id)
                : source.assignee))
        if (person !== user.id) continue
        group.risks.add(risk.id)
        if (['Kritis', 'Tinggi'].includes(risk.severity))
          group.major.set(risk.id, {
            id: risk.id,
            title: project.name + ' · ' + risk.title + ' · ' + user.name,
          })
      }
      groups.set(label, group)
    }
  }
  return [...groups]
    .map(([label, g]) => {
      const members = [...g.people].map((id) => {
        const hours = totals.get(id)!
        const shared =
          by === 'function' && [...groups.values()].filter((other) => other.people.has(id)).length > 1
        return {
          id,
          name: users.find((u) => u.id === id)!.name,
          shared,
          free: hours.rawCapacity - hours.rawHours,
          capacity: hours.rawCapacity,
          hours: hours.rawHours,
        }
      })
      return {
        members,
        shared: members.filter((u) => u.shared).length,
        free: members.reduce((sum, u) => sum + Math.max(0, u.free), 0),
        short: members.reduce((sum, u) => sum + Math.max(0, -u.free), 0),
        label,
        people: g.people.size,
        projects: g.projects.size,
        capacity: g.capacity,
        hours: g.hours,
        blocked: g.blocked,
        risks: g.risks.size,
        major: [...g.major.values()],
      }
    })
    .sort((a, b) => b.major.length - a.major.length || a.label.localeCompare(b.label, 'id'))
}

export function planConflicts(db: Space, project: Project, changed: Set<string>) {
  const tasks = db.tasks.filter((t) => t.projectId === project.id)
  const result: string[] = []
  const errors: string[] = []
  for (const task of tasks) {
    if (task.status === 'Terverifikasi') continue
    if (
      [task.assignee, task.reviewer].some(
        (id) => !project.members.includes(id) || !db.users.some((u) => u.id === id && !u.pending),
      )
    ) {
      errors.push(task.title + ' · Pelaksana atau peninjau belum aktif.')
      continue
    }
    if (!changed.has(task.id) && !changed.has('') && !task.deps.some((id) => changed.has(id))) continue
    const person = db.users.find((u) => u.id === task.assignee)!
    const late = tasks.find(
      (t) => task.deps.includes(t.id) && t.status !== 'Terverifikasi' && t.due >= task.start,
    )
    if (late) result.push(task.title + ' · Awal tugas mendahului penyelesaian ' + late.title + '.')
    const weeks = workloadWeeks(db, db, person, project, task)
    if (weeks.some((w) => w.shortfall > 0 || (w.share > 0 && w.after.overload)))
      result.push(task.title + ' · Jam ' + person.name + ' tidak mencukupi dalam jadwal ini.')
  }
  return { result, errors }
}

function safeLink(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
  } catch {
    return ''
  }
}

// Build a strict allowlist. Never spread a project/task/evidence object into a client file.
export function approvedDeliverables(db: Space, project: Project) {
  return db.tasks
    .filter((t) => t.projectId === project.id && t.status === 'Terverifikasi')
    .flatMap((task) => {
      const item = latestEvidence(db, task.id)
      const at = verificationDate(db, task)
      if (!item || item.status !== 'Diterima' || !at) return []
      const version = db.evidence.filter((e) => e.taskId === task.id).length
      const files = [...(item.attachment ? [item.attachment] : []), ...(item.attachments ?? [])].flatMap(
        (file) => {
          const type = /^data:(image\/(png|jpeg|webp)|application\/(pdf));base64,[A-Za-z0-9+/]+=*$/.exec(
            file.data,
          )
          return type ? [{ data: file.data, ext: type[2] || type[3] }] : []
        },
      )
      return [{ id: item.id, title: task.title, version, at, href: safeLink(item.url), files }]
    })
}

export type Submission = ReturnType<typeof approvedDeliverables>[number]

export function reconcileSelection(items: Submission[], selected: Submission[]) {
  const current = new Map(items.map((item) => [item.id, item]))
  const valid = selected.filter((old) => {
    const next = current.get(old.id)
    return (
      next &&
      next.title === old.title &&
      next.version === old.version &&
      next.at === old.at &&
      next.href === old.href &&
      next.files.length === old.files.length &&
      next.files.every((file, i) => file.data === old.files[i].data && file.ext === old.files[i].ext)
    )
  })
  return { valid, removed: selected.filter((s) => !valid.includes(s)) }
}

export function recordHandover(
  db: Space,
  projectId: string,
  actor: string,
  record: { sent: Submission[] } | { received: string; note: string },
) {
  const project = db.projects.find((p) => p.id === projectId)
  const member = db.users.find((u) => u.id === actor && !u.pending)
  if (
    !project ||
    !member ||
    !canManageProject(member, project) ||
    db.archived ||
    ['Diarsipkan', 'Ditunda'].includes(project.status)
  )
    throw Error('Periksa kembali izin dan status proyek.')
  if ('sent' in record) {
    const { valid, removed } = reconcileSelection(approvedDeliverables(db, project), record.sent)
    if (!valid.length || removed.length || new Set(valid.map((r) => r.id)).size !== valid.length)
      throw Error('Hasil berubah. Periksa kembali pilihan.')
    const items = valid.map(({ id, title, version }) => ({ id, title, version }))
    project.handovers = [
      { id: uid(), sentAt: Date.now(), sentBy: actor, items },
      ...(project.handovers ?? []),
    ]
  } else {
    const entry = project.handovers?.find((h) => h.id === record.received)
    if (!entry || entry.receivedAt) throw Error('Periksa kembali status penerimaan.')
    entry.receivedAt = Date.now()
    entry.receivedBy = actor
    entry.note = record.note.trim().slice(0, 300)
  }
}

function html(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function handoverHTML(db: Space, project: Project, selected: string[], contact: string) {
  const rows = approvedDeliverables(db, project).filter((item) => selected.includes(item.id))
  if (!rows.length || rows.length !== selected.length)
    throw Error('Periksa kembali hasil yang sudah diterima.')
  const content = rows
    .map((item, i) => {
      const link = item.href ? '<a href="' + html(item.href) + '" rel="noreferrer">Buka hasil</a>' : ''
      const files = item.files
        .map(
          (file, n) =>
            '<a download="Hasil-' +
            (i + 1) +
            '-' +
            (n + 1) +
            '.' +
            file.ext +
            '" href="' +
            file.data +
            '">Unduh berkas ' +
            (n + 1) +
            ' (' +
            file.ext.toUpperCase() +
            ')</a>',
        )
        .join(' ')
      return (
        '<section><h2>' +
        html(item.title) +
        '</h2><p>Versi ' +
        item.version +
        ' · Disetujui ' +
        html(timestamp(item.at)) +
        '</p>' +
        link +
        ' ' +
        files +
        '</section>'
      )
    })
    .join('')
  return (
    '<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Serah terima</title><style>body{font:1rem/1.6 system-ui;color:#192b4c;max-width:700px;margin:5vw auto;padding:1rem;overflow-wrap:anywhere}h1,h2{line-height:1.25}section{border-top:1px solid #bbc7d9;padding:1rem 0;break-inside:avoid}a{color:#104bab;margin-right:1rem}</style><body><p>Serah terima · ' +
    today() +
    '</p><h1>' +
    html(project.name) +
    '</h1>' +
    (contact.trim() ? '<p>Kontak · ' + html(contact.trim()) + '</p>' : '') +
    content +
    '</body></html>'
  )
}

import { effectiveReviewer, today, type Session, type Evidence } from '../model'
import { isWritable } from '../work/workflow'

export function reviewQueueCheck(s: Session, date = today()) {
  const projects = new Set(s.projects.filter((p) => !s.db.archived && isWritable(p)).map((p) => p.id))
  const latest = new Map<string, Evidence>()
  for (const item of s.db.evidence) {
    const prior = latest.get(item.taskId)
    if (!prior || prior.at < item.at) latest.set(item.taskId, item)
  }
  const queue = new Map<string, number>()
  let total = 0,
    overdue = 0,
    issues = 0
  const members = new Map(s.db.users.filter((m) => !m.pending).map((m) => [m.id, m.name]))
  for (const task of s.db.tasks) {
    if (!projects.has(task.projectId) || task.status !== 'Ditinjau') continue
    const proof = latest.get(task.id)
    if (proof?.status !== 'Menunggu') {
      issues++
      continue
    }
    const reviewer = effectiveReviewer(task, proof.id, date)
    if (!members.has(reviewer) || reviewer === proof.userId) {
      issues++
      continue
    }
    queue.set(reviewer, (queue.get(reviewer) ?? 0) + 1)
    total++
    if ((task.reviewDue || task.due) < date) overdue++
  }
  const [id, count] = [...queue].sort((a, b) => b[1] - a[1])[0] ?? ['', 0]
  const concentrated = count >= 2 && count * 2 > total
  const detail = [
    total
      ? total +
        ' bukti menunggu keputusan dari ' +
        queue.size +
        ' peninjau. ' +
        overdue +
        ' melewati tenggat.'
      : issues
        ? 'Tidak ada bukti dengan peninjau yang dapat dipastikan.'
        : 'Tidak ada bukti menunggu di proyek terbuka yang Anda akses.',
    concentrated
      ? members.get(id) +
        ' menangani ' +
        count +
        ' dari ' +
        total +
        '. Periksa kapasitasnya sebelum melimpahkan tinjauan.'
      : '',
    issues ? 'Periksa ' + issues + ' tugas dengan bukti atau peninjau yang tidak sesuai.' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return {
    title: 'Antrean peninjau',
    detail,
    attention: !!(overdue || issues || concentrated),
    action: 'evidence',
    next: 'Periksa bukti',
  }
}

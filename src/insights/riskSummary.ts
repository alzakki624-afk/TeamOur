import { effectiveReviewer, type Space, type Task } from '../model'
import { daysBetween, latestEvidence, type Risk } from './engine'

export function projectMargin(due: string, forecast: { end: string | null }[]) {
  if (!forecast.length || forecast.some((row) => !row.end)) return 'Selisih belum pasti'
  const finish = forecast.reduce((last, row) => (row.end! > last ? row.end! : last), '')
  const days = daysBetween(due, finish)
  return days === 0
    ? 'Tepat di tenggat proyek'
    : Math.abs(days) + ' hari ' + (days > 0 ? 'melewati' : 'sebelum') + ' tenggat proyek'
}

export function riskMatches(db: Space, tasks: Task[], risks: Risk[], query: string) {
  const matches = new Map<string, string>()
  const normalize = (value: string) => value.trim().toLocaleLowerCase('id-ID')
  const term = normalize(query)
  if (!term) return matches
  const names = new Map(
    [...(db.formerUsers ?? []), ...db.users].map((person) => [person.id, person.name]),
  )
  const lookup = new Map(tasks.map((task) => [task.id, task]))
  for (const risk of risks) {
    const source = lookup.get(risk.source)
    const next = risk.taskId ? lookup.get(risk.taskId) : undefined
    const fields: [string, string | undefined][] = [
      ['Kategori', risk.category],
      ['Pelaksana', source && names.get(source.assignee)],
      ['Peninjau', risk.reviewOwnerId && names.get(risk.reviewOwnerId)],
      ['Tindak lanjut', next && names.get(next.assignee)],
      ['Tugas tindak lanjut', next?.title],
      ['Tugas sumber', source?.title],
      ['Risiko', risk.title],
    ]
    if (source?.status === 'Ditinjau')
      fields.push([
        'Peninjau bukti',
        names.get(effectiveReviewer(source, latestEvidence(db, source.id)?.id)),
      ])
    for (const id of risk.related) {
      const task = lookup.get(id)
      if (task && task.id !== source?.id && task.projectId === risk.projectId)
        fields.push(['Tugas terkait', task.title], ['Pelaksana terkait', names.get(task.assignee)])
    }
    fields.push(['Penyebab', risk.cause])
    const found = fields.find(([, value]) => value && normalize(value).includes(term))
    if (found)
      matches.set(
        risk.id,
        found[0] === 'Penyebab' ? 'Penyebab memuat “' + query.trim() + '”' : found[0] + ' · ' + found[1],
      )
  }
  return matches
}

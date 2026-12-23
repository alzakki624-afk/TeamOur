import { today, type Session } from '../model'
import { knowledgeAnswer, type LocalReply } from './answer'

export type Entry = {
  kind: 'sop' | 'alias'
  title: string
  body: string
  audience: 'all' | 'managers' | 'owner'
  version: number
  expires: string
  owner: string
}
export type LibraryRecord = { id: string; value: Entry; updatedAt: number; by: string }
export const fold = (s: string) =>
  s
    .normalize('NFKC')
    .toLocaleLowerCase('id')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const mentions = (line: string, name: string) =>
  !!fold(name) && (' ' + fold(line) + ' ').includes(' ' + fold(name) + ' ')
export function activeEntries(records: LibraryRecord[], s: Session) {
  return records.filter(
    ({ value: v }) =>
      v &&
      typeof v.title === 'string' &&
      typeof v.body === 'string' &&
      ['alias', 'sop'].includes(v.kind) &&
      (!v.expires || v.expires >= today()) &&
      (v.audience === 'all' ||
        (v.audience === 'managers' && s.me.role !== 'Member') ||
        (v.audience === 'owner' && s.me.role === 'Owner')) &&
      (v.kind === 'sop' || s.projects.some((p) => p.id === v.body)),
  )
}
export function cite(r: LibraryRecord) {
  const v = r.value
  return (
    v.title +
    ' · v' +
    v.version +
    ' · ' +
    new Date(r.updatedAt).toLocaleDateString('id-ID') +
    ' · ' +
    v.owner +
    (v.expires ? ' · hingga ' + v.expires : '')
  )
}
export function matchSop(message: string, library: LibraryRecord[]) {
  const question = fold(message)
  const entries = library.filter((r) => r.value.kind === 'sop')
  const explicit = /\bsop\b/.test(question)
  const terms = question
    .split(' ')
    .filter(
      (w) =>
        w.length > 2 &&
        !['apa', 'buka', 'sop', 'cara', 'bagaimana', 'prosedur', 'lihat', 'tentang'].includes(w),
    )
  const found = entries.filter(
    (r) =>
      mentions(question, r.value.title) || (explicit && terms.every((w) => mentions(r.value.title, w))),
  )
  if (!explicit && !found.length) return
  if (!found.length)
    return 'Tidak ada SOP aktif yang cocok untuk akses Anda. Buka Panduan untuk memeriksa daftar.'
  return found.length > 1
    ? 'Pilih judul SOP di Panduan.\n' + found.map(cite).join('\n')
    : cite(found[0]) + '\n\n' + found[0].value.body
}
export function matchProjects(message: string, s: Session, library: LibraryRecord[]) {
  const q = fold(message)
  if (
    /\b(bandingkan|semua|portofolio|antarproyek)\b/.test(q) ||
    !/\b(cek|ringkas|analisis|status|prioritas|proyek|project|periksa|buka|tugas|risiko|beban|evaluasi|tenggat)\b/.test(
      q,
    )
  )
    return []
  const aliases = library.filter((r) => r.value.kind === 'alias' && mentions(q, r.value.title))
  const named = s.projects.filter(
    (p) => mentions(q, p.name) || aliases.some((a) => a.value.body === p.id),
  )
  if (named.length) return named
  const suffix = q.match(/(?:proyek|project) (.+)$/)?.[1]
  const possible =
    suffix && suffix.length >= 3 && !/^(ini|saya|saat|kita|aktif|terpilih|yang)\b/.test(suffix)
      ? s.projects.filter((p) => fold(p.name).includes(suffix))
      : []
  if (possible.length) return possible
  const ids = new Set(s.db.tasks.filter((t) => mentions(q, t.title)).map((t) => t.projectId))
  const matches = s.projects.filter((p) => ids.has(p.id))
  return matches.length > 1 ? matches : []
}
export function scopedAnswer(message: string, s: Session, id: string): LocalReply {
  const project = s.projects.find((p) => p.id === id)
  if (!project) return { text: 'Proyek tidak dapat dibuka. Periksa kembali akses Anda.' }
  const scoped = { ...s, projects: [project], project }
  return (
    knowledgeAnswer(message + ' ' + project.name, scoped) ??
    knowledgeAnswer('Cek proyek ini', scoped) ?? {
      text: 'Silakan pilih proyek di Smart Knowledge.',
      action: { type: 'learn', tab: 'analysis', scope: id },
    }
  )
}

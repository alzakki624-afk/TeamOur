import type { Evidence } from '../model'

type FileEntry = NonNullable<Evidence['attachment']>

function files(item: Evidence) {
  return [...(item.attachment ? [item.attachment] : []), ...(item.attachments ?? [])]
}

// Match the actual stored file first. A rename is not proof that the work changed.
function compareFiles(before: FileEntry[], after: FileEntry[]) {
  const originals = [...before]
  const updates: string[] = []
  const changed = after.filter((file) => {
    const i = originals.findIndex((x) => x.data === file.data && x.name === file.name)
    if (i < 0) return true
    originals.splice(i, 1)
    return false
  })
  const unmatched = changed.filter((file) => {
    const i = originals.findIndex((x) => x.data === file.data)
    if (i < 0) return true
    const [old] = originals.splice(i, 1)
    updates.push('Nama baru, isi sama · ' + old.name + ' → ' + file.name)
    return false
  })
  for (const file of unmatched) {
    const i = originals.findIndex((x) => x.name === file.name)
    if (i < 0) updates.push('Lampiran baru · ' + file.name)
    else {
      originals.splice(i, 1)
      updates.push('Isi berkas berubah · ' + file.name)
    }
  }
  originals.forEach((file) => updates.push('Tidak dilampirkan lagi · ' + file.name))
  return { changes: updates, sameFiles: after.length > 0 && !unmatched.length }
}

export function submissionChanges(previous: Evidence, current: Evidence) {
  const before = files(previous)
  const after = files(current)
  const { changes, sameFiles } = compareFiles(before, after)
  const sameLink = !!current.url && current.url.trim() === previous.url.trim()
  if (!sameLink && (current.url || previous.url))
    changes.push(
      !current.url ? 'Tautan dihapus' : previous.url ? 'Tautan berubah' : 'Tautan ditambahkan',
    )
  if (current.description.trim() !== previous.description.trim()) changes.push('Deskripsi diperbarui')
  const previousCriteria = previous.criteria ?? []
  const currentCriteria = current.criteria ?? []
  const repeat =
    previous.acceptedCriteria && previous.status === 'Perlu revisi'
      ? previousCriteria.filter(
          (c) => !previous.acceptedCriteria?.includes(c) && currentCriteria.includes(c),
        )
      : []
  for (const c of currentCriteria) if (!previousCriteria.includes(c)) changes.push('Syarat baru · ' + c)
  for (const c of previousCriteria)
    if (!currentCriteria.includes(c)) changes.push('Syarat dilepas · ' + c)
  return { changes, sameLink, sameFiles, repeat }
}

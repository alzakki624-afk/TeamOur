import { expect, it } from 'vitest'
import { seed } from '../testSupport/fixture'
import { agenda, shiftNote } from './reporting'

it('ringkasan giliran membatasi agenda, mengisolasi proyek dan menjaga nama pemilik keputusan', () => {
  const db = seed()
  const project = db.projects.find((p) => p.id === 'aurora')!
  const [row] = agenda(db, project)
  const events = db.events
    .slice(0, 3)
    .map((e, i) => ({
      ...e,
      at: i + 1,
      projectId: i < 2 ? project.id : 'luar',
      decisionText: ['Lama', 'Lanjutkan acara', 'Rahasia'][i],
    }))
  const note = shiftNote(project, Array(6).fill(row), events, '2099-01-01')
  expect(note).toContain('6 agenda, 6 lewat tenggat')
  expect(note).toContain(row.owner)
  expect(note).toContain('1 agenda lain')
  expect(note).toContain('Lanjutkan acara')
  expect(note).not.toMatch(/Lama|Rahasia/)
  expect(note.split('\n').filter((s) => s.startsWith('- '))).toHaveLength(5)
  expect(shiftNote(project, [], [])).toContain('Tidak ada risiko')
})

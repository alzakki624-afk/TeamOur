import { useEffect, useState } from 'react'
import { useApp } from '../app'
import { afterSave } from '../shared'
import { useWorkspaceRecords } from '../useWorkspaceRecords'
import { activeEntries, fold, matchProjects, matchSop, type Entry } from '../knowledge/library'
import {
  accessKey,
  parsePriority,
  priorityPreview,
  commitPriority,
  type PriorityDraft,
} from './priorities'
import { today } from '../model'
type Prompt = {
  key: string
  line: string
  ids?: string[]
  taskIds?: string[]
  draft?: PriorityDraft
  undo?: boolean
  error?: string
  sop?: boolean
  stamp?: string
}
export function useLocalQuestions() {
  const session = useApp()
  const { records } = useWorkspaceRecords<Entry>('knowledge')
  const [prompt, show] = useState<Prompt>()
  const [day, setDay] = useState(today())
  const [saving, wait] = useState(false)
  const key = accessKey(session)
  useEffect(() => {
    const id = setInterval(() => setDay(today()), 30000)
    return () => clearInterval(id)
  }, [])
  const library = activeEntries(records, session)
  const stamp = JSON.stringify([day, library.map((r) => [r.id, r.updatedAt])])
  const clear = () => show(undefined)
  const ask = (line: string) => {
    const base = { line, key }
    const request = parsePriority(line)
    if (request) {
      const tasks = session.db.tasks.filter(
        (t) => session.projects.some((p) => p.id === t.projectId) && fold(t.title) === request.name,
      )
      const draft =
        tasks.length === 1 ? priorityPreview(session, tasks[0].id, request.priority) : undefined
      show(
        tasks.length > 1
          ? { ...base, taskIds: tasks.map((t) => t.id) }
          : draft
            ? { ...base, draft }
            : {
                ...base,
                error:
                  'Periksa judul, izin, prioritas saat ini dan status tugas. Hanya tugas yang masih dapat disunting bisa diubah.',
              },
      )
      return true
    }
    if (matchSop(line, library)) {
      show({ ...base, sop: true, stamp })
      return true
    }
    const choices = matchProjects(line, session, library)
    if (choices.length > 1) {
      show({ ...base, ids: choices.map((p) => p.id), stamp })
      return true
    }
    if (choices.length === 1) return choices[0].id
    return false
  }
  const render = (choose: (line: string, id: string) => void) => {
    if (!prompt) return
    const { draft, line, ids, taskIds, sop, error, undo } = prompt
    const expired = prompt.key !== key || (prompt.stamp !== undefined && prompt.stamp !== stamp)
    function commit() {
      if (!draft || saving || expired) return
      wait(true)
      const reverse = commitPriority(session, draft)
      if (!reverse) {
        wait(false)
        show({ key, line, error: 'Tugas atau izin sudah berubah. Periksa kembali sebelum melanjutkan.' })
        return
      }
      afterSave(() => {
        wait(false)
        show(
          undo
            ? { key, line, error: 'Prioritas dikembalikan.' }
            : { key, line, draft: reverse, undo: true },
        )
      })
    }
    return (
      <section className="assistant-permission" aria-label="Hasil lokal">
        {expired ? (
          <p role="status">Data atau izin telah berubah. Tanyakan kembali.</p>
        ) : error ? (
          <p role="status">{error}</p>
        ) : sop ? (
          <p className="sk-preserve" role="status">
            {matchSop(line, library)}
          </p>
        ) : draft ? (
          <>
            <p role="status">
              {undo ? 'Prioritas sudah diperbarui. ' : ''}
              {draft.project} · {draft.title}
            </p>
            <p>
              Prioritas {draft.before} → {draft.after}
            </p>
            <button type="button" disabled={saving} className="btn primary" onClick={commit}>
              {saving ? 'Menyimpan...' : undo ? 'Urungkan perubahan' : 'Setujui perubahan'}
            </button>
          </>
        ) : (
          <>
            <p>Pilih proyek untuk {taskIds ? 'meninjau perubahan' : 'memperjelas pertanyaan'}.</p>
            {session.projects
              .filter((p) => ids?.includes(p.id))
              .map((p) => (
                <button type="button" className="btn" key={p.id} onClick={() => choose(line, p.id)}>
                  {p.name} · {p.due}
                </button>
              ))}
            {session.db.tasks
              .filter(
                (t) => taskIds?.includes(t.id) && session.projects.some((p) => p.id === t.projectId),
              )
              .map((t) => (
                <button
                  type="button"
                  className="btn"
                  key={t.id}
                  onClick={() => {
                    const plan = priorityPreview(session, t.id, parsePriority(line)!.priority)
                    show({
                      line,
                      key,
                      draft: plan,
                      error: plan ? undefined : 'Tugas ini tidak dapat diubah.',
                    })
                  }}
                >
                  {session.projects.find((p) => p.id === t.projectId)?.name} · {t.title} · {t.due}
                </button>
              ))}
          </>
        )}
        <button type="button" className="btn" onClick={clear}>
          {!undo && draft ? 'Batalkan' : 'Tutup'}
        </button>
      </section>
    )
  }
  return { ask, clear, render, active: !!prompt, key }
}

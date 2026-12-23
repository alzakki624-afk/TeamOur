import { useRef, useState } from 'react'
import { ChevronRight, Copy } from 'lucide-react'
import { useApp } from '../app'
import { dateLabel, today, type Project } from '../model'

import { agenda, eventActors, periodSummary, timestamp, shiftNote } from './reporting'

export function Meeting({ project, close }: { project: Project; close: () => void }) {
  const { db, me, events, go, toast } = useApp()
  const key = ['teamour.history', db.id, me.id, 'meeting', project.id].join('.')
  const [since, setSince] = useState(() => {
    try {
      return Number(localStorage.getItem(key)) || 0
    } catch {
      return 0
    }
  })
  const [previous, setPrevious] = useState<number>()
  const rows = agenda(db, project)
  const actor = eventActors(db)
  const start = since || Date.parse(today(-6) + 'T00:00:00')
  const changes = periodSummary(db, project, events, 0).history.filter(
    (e) =>
      e.at > start &&
      (['Bukti', 'Proyek', 'Risiko', 'Keputusan'].includes(e.kind) || e.taskStatus || e.decisionText),
  )
  const preview = useRef<HTMLTextAreaElement>(null)
  const [copyState, setCopyState] = useState('')
  const note = shiftNote(project, rows, changes)
  async function copyNote() {
    try {
      await navigator.clipboard.writeText(note)
      setCopyState('Ringkasan disalin. Penanda rapat tetap sama.')
    } catch {
      preview.current?.focus()
      preview.current?.select()
      setCopyState('Pilih Salin pada perangkat Anda. Teks sudah dipilih.')
    }
  }
  function mark() {
    const at = Date.now()
    try {
      localStorage.setItem(key, String(at))
      setPrevious(since)
      setSince(at)
      toast('Waktu rapat disimpan untuk akun ini di perangkat ini.')
    } catch {
      toast('Perangkat ini tidak dapat menyimpan waktu rapat.', true)
    }
  }
  function undo() {
    if (previous === undefined) return
    try {
      const saved = Number(localStorage.getItem(key)) || 0
      if (saved !== since) {
        setSince(saved)
        setPrevious(undefined)
        toast('Waktu rapat sudah diperbarui di tab lain.', true)
        return
      }
      if (previous) localStorage.setItem(key, String(previous))
      else localStorage.removeItem(key)
      setSince(previous)
      setPrevious(undefined)
      toast('Penanda rapat dibatalkan.')
    } catch {
      toast('Penanda rapat belum bisa dipulihkan.', true)
    }
  }
  return (
    <section className="stack">
      <h3>
        {project.name} · {rows.length} agenda
      </h3>
      <p className="small muted">
        {since ? 'Sejak rapat ' + timestamp(since) : 'Perubahan tujuh hari terakhir'} · {changes.length}{' '}
        perubahan
      </p>
      <details className="ins-history-list" onToggle={() => setCopyState('')}>
        <summary>Ringkasan pergantian giliran</summary>
        <div className="stack">
          <label className="field">
            Catatan untuk tim
            <textarea ref={preview} rows={7} readOnly value={note} />
          </label>
          <p className="small muted">
            Periksa nama dan isi keputusan sebelum membagikan ke rekan kerja.
          </p>
          <button type="button" className="btn" onClick={copyNote}>
            <Copy size={17} />
            Salin ringkasan
          </button>
          {copyState && <p role="status">{copyState}</p>}
        </div>
      </details>
      {!!changes.length && (
        <details className="ins-history-list">
          <summary>Perubahan keputusan, tugas, bukti dan proyek</summary>
          {changes.map((e) => (
            <p key={e.id}>
              {timestamp(e.at)} · {actor(e.userId)} {e.text}
              {e.decisionText && ' · ' + e.decisionText}
            </p>
          ))}
        </details>
      )}
      {rows.map(({ key, task, owner, due, issue, label }) => (
        <button
          key={key}
          className="ins-plan"
          onClick={() => {
            close()
            if (issue) go('risks', issue.id)
            else go('evidence', task.id)
          }}
        >
          <span>
            <strong>{task.title}</strong>
            <small>{issue ? issue.category + ' · ' + issue.title : 'Bukti menunggu keputusan'}</small>
            <span>
              {owner} · {dateLabel(due)}
              {due < today() && ' · Terlambat'}
            </span>
            <strong>{label}</strong>
          </span>
          <ChevronRight />
        </button>
      ))}
      {!rows.length && <p>Tidak ada risiko atau tinjauan yang menunggu keputusan.</p>}
      <p className="small muted">
        Penanda rapat tersimpan untuk akun ini di perangkat ini. Riwayat proyek tetap tersedia.
      </p>
      <button className="btn" onClick={mark}>
        Tandai rapat selesai
      </button>
      {previous !== undefined && (
        <button className="text-link" onClick={undo}>
          Urungkan penanda rapat
        </button>
      )}
    </section>
  )
}

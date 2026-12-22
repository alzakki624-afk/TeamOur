import { useState } from 'react'
import { useApp } from '../app'
import { read, remember } from '../store'
import type { EventLog } from '../model'

export function VisitSummary({
  events,
  projectId,
  period,
}: {
  events: EventLog[]
  projectId: string
  period: number
}) {
  const { me, db, showEvent } = useApp()
  const key = 'teamour.history.' + db.id + '.' + me.id + '.marker.' + projectId + '~' + period
  const scope =
    (projectId
      ? (db.projects.find((p) => p.id === projectId)?.name ?? 'Proyek terpilih')
      : 'Semua proyek') +
    ' · ' +
    (period ? period + ' hari' : 'Sepanjang riwayat')
  const [limit, more] = useState(5)
  const [at, mark] = useState(() => Number(read(key)) || 0)
  const [start, choose] = useState('')
  const [failed, setFailed] = useState(false)
  const since = start ? new Date(start).getTime() : at
  const updates = events
    .filter(
      (e) =>
        e.at > since &&
        (e.changes?.length ||
          e.kind === 'Keputusan' ||
          e.decisionText ||
          e.taskStatus === 'Terhambat' ||
          /hambatan|tenggat|mengalihkan|menyetujui|revisi|menugaskan/i.test(e.text)),
    )
    .sort((a, b) => b.at - a.at)
  const date = (n: number) =>
    new Date(n).toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  return (
    <details className="card cm-requests">
      <summary>
        Ringkasan perubahan ({updates.length}) · {scope} {since ? ' · sejak ' + date(since) : ''}
      </summary>
      <div className="stack">
        <p className="small muted">
          Titik baca berlaku untuk proyek dan periode di atas pada perangkat ini. Pencarian dan jenis
          aktivitas hanya menyaring daftar di bawah.
        </p>
        <div className="cm-availability">
          <label className="field">
            Lihat sejak
            <input type="datetime-local" value={start} onChange={(e) => choose(e.target.value)} />
          </label>
          <button
            className="btn"
            onClick={() => {
              const now = Date.now()
              if (!remember(key, String(now))) return setFailed(true)
              setFailed(false)
              choose('')
              mark(now)
            }}
          >
            Tandai hingga sekarang
          </button>
          {start && (
            <button className="btn" onClick={() => choose('')}>
              Kembali ke titik baca
            </button>
          )}
        </div>
        {failed && (
          <p role="alert" className="error">
            Titik baca belum tersimpan.
          </p>
        )}
        {!updates.length && <p>Belum ada perubahan sejak titik ini.</p>}
        <div className="cm-summary-list">
          {updates.slice(0, limit).map((e) => (
            <button className="cm-inset" key={e.id} onClick={() => showEvent(e)}>
              <span className="small muted">
                {date(e.at)} · {db.projects.find((p) => p.id === e.projectId)?.name ?? db.name}
              </span>
              <strong>{e.changes?.join(' · ') || e.decisionText || e.text}</strong>
            </button>
          ))}
          {updates.length > limit && (
            <button className="btn" onClick={() => more(limit + 5)}>
              Lihat {Math.min(5, updates.length - limit)} perubahan lagi
            </button>
          )}
        </div>
      </div>
    </details>
  )
}

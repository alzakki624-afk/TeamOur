import { useApp } from '../app'
import { useWorkspaceRecords } from '../useWorkspaceRecords'
import { type Task, type Evidence, effectiveReviewer, formatHours } from '../model'
import { afterSave } from '../shared'
import { type Measurement, round } from './outcomeMetrics'

const options = ['Tepat', 'Diabaikan', 'Keliru'] as const
interface Evaluation {
  signature: string
  assessment: (typeof options)[number]
  count: number
  total: number
}
function median(list: number[]) {
  const sorted = [...list].sort((a, b) => a - b)
  return round((sorted[Math.floor(sorted.length / 2)] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2)
}

export function ReviewQuality({ tasks, measures }: { tasks: Task[]; measures: Measurement[] }) {
  const { db, project, toast } = useApp()
  const feedback = useWorkspaceRecords<Evaluation>('alerts', project?.id)
  const ids = new Set(tasks.map((t) => t.id))
  const latest = new Map<string, Evidence>()
  const groups = new Map<string, number[]>()
  for (const e of db.evidence) {
    if (!ids.has(e.taskId)) continue
    if (!latest.has(e.taskId) || latest.get(e.taskId)!.at < e.at) latest.set(e.taskId, e)
    if (e.reviewedAt && e.reviewedAt >= e.at) {
      const values = groups.get(e.type) ?? []
      values.push((e.reviewedAt - e.at) / 60000)
      groups.set(e.type, values)
    }
  }
  const members = new Map(db.users.filter((m) => !m.pending).map((m) => [m.id, m.name]))
  const queue = new Map<string, number>()
  const keys: string[] = []
  for (const t of tasks) {
    const e = latest.get(t.id)
    if (t.status !== 'Ditinjau' || e?.status !== 'Menunggu') continue
    const who = effectiveReviewer(t, e.id)
    if (!members.has(who) || e.userId === who) continue
    queue.set(who, (queue.get(who) ?? 0) + 1)
    keys.push(e.id + ':' + who)
  }
  const [reviewer, count] = [...queue].sort((a, b) => b[1] - a[1])[0] ?? ['', 0]
  const total = keys.length
  const signal = count >= 2 && count * 2 > total
  const signature = keys.sort().join('|')
  const saved = feedback.records.find((r) => r.value.signature === signature)
  const measured = new Map(measures.map((m) => [m.task, m]))
  const deviations = new Map<string, number[]>()
  for (const t of tasks) {
    const item = measured.get(t.id)
    if (t.parentId || t.status !== 'Terverifikasi' || item?.hours == null) continue
    const key = item.kind || t.milestone || 'Tanpa jenis'
    const values = deviations.get(key) ?? []
    values.push(item.hours - t.hours)
    deviations.set(key, values)
  }
  return (
    <>
      {deviations.size > 0 && (
        <details className="ev-block">
          <summary>Selisih jam aktual per jenis</summary>
          <p className="small muted">
            Nilai positif berarti melebihi perkiraan. Rentang muncul mulai tiga pengukuran.
          </p>
          <div className="ev-list">
            {[...deviations].map(([key, list]) => (
              <div key={key}>
                <span>
                  {key} ({list.length})
                </span>
                <b>
                  Median {formatHours(median(list))} jam
                  <br />
                  {list.length > 2
                    ? formatHours(Math.min(...list)) + ' hingga ' + formatHours(Math.max(...list))
                    : 'Sampel terbatas'}
                </b>
              </div>
            ))}
          </div>
        </details>
      )}
      <details className="ev-block" open={signal}>
        <summary>Waktu dan antrean tinjauan</summary>
        {groups.size ? (
          <div className="ev-list">
            {[...groups].map(([key, list]) => (
              <div key={key}>
                <span>
                  {key} ({list.length})
                </span>
                <b>Median {formatHours(median(list))} menit</b>
              </div>
            ))}
          </div>
        ) : (
          <p>Belum ada keputusan dengan waktu tinjauan yang dapat dihitung.</p>
        )}
        <p>
          {signal
            ? members.get(reviewer) +
              ' menangani ' +
              count +
              ' dari ' +
              total +
              ' tinjauan proyek. Periksa waktu yang tersedia.'
            : 'Belum ada penumpukan pada satu peninjau proyek.'}
        </p>
        {signal && feedback.canEdit && (
          <div className="ev-feedback" role="group" aria-label="Nilai peringatan antrean">
            {options.map((option) => (
              <button
                key={option}
                className="btn"
                aria-pressed={saved?.value.assessment === option}
                onClick={() => {
                  if (feedback.put({ signature, assessment: option, count, total }, saved?.id))
                    afterSave(() => toast('Penilaian antrean tersimpan.'))
                }}
              >
                {option}
              </button>
            ))}
          </div>
        )}
        <p className="small muted">
          {feedback.records.length
            ? 'Riwayat penilaian. ' +
              options
                .map((o) => o + ' ' + feedback.records.filter((r) => r.value.assessment === o).length)
                .join(' · ')
            : 'Peringatan muncul jika satu orang memegang sedikitnya dua bukti dan lebih dari separuh antrean.'}
        </p>
      </details>
    </>
  )
}

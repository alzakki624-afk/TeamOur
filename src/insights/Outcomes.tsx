import { useMemo, useState, type FormEvent } from 'react'
import { ChartColumn, CalendarClock, History, Scale, Check } from 'lucide-react'
import { useApp } from '../app'
import { dateLabel, today, formatHours } from '../model'
import { useWorkspaceRecords } from '../useWorkspaceRecords'
import { afterSave } from '../shared'
import {
  beforeDeadline,
  indicators,
  calendarPath,
  type Measurement,
  type Snapshot,
} from './outcomeMetrics'
import { daysBetween } from './engine'
import { ReviewQuality } from './ReviewQuality'
import './outcomes.css'

const tabs = [
  ['Hasil', ChartColumn],
  ['Bobot dan jam', Scale],
  ['Jadwal', CalendarClock],
  ['Perbandingan', History],
] as const
interface Baseline {
  metrics: Snapshot
  scope: string
  note: string
}
const label = (n: number | null, suffix = '') =>
  n === null ? 'Belum cukup data' : formatHours(n) + suffix
const scopeId = (values: string[]) => {
  let h = 0
  for (const ch of values.sort().join('|')) h = (Math.imul(31, h) + ch.charCodeAt(0)) >>> 0
  return values.length + '-' + h
}

export function Outcomes() {
  const { project, db, toast } = useApp()
  const [tab, choose] = useState(0)
  const [taskId, pick] = useState('')
  const [delayed, selectDelay] = useState('')
  const [extra, change] = useState(2)
  const [deadline, due] = useState(project?.due ?? today())
  const [hour, at] = useState(17)
  const [shift, start] = useState(8)
  const [base, compare] = useState('')
  const [note, annotate] = useState('')
  const [needed, setNeeded] = useState('2')
  const [member, selectMember] = useState('')
  const measures = useWorkspaceRecords<Measurement>('analysis', project?.id)
  const snapshots = useWorkspaceRecords<Baseline>('baseline', project?.id)
  const tasks = useMemo(
    () => (project ? db.tasks.filter((t) => t.projectId === project.id) : []),
    [db, project],
  )
  const main = tasks.filter((t) => !t.parentId)
  const active = tasks.filter((t) => t.status !== 'Terverifikasi')
  const task = main.find((t) => t.id === taskId) ?? main[0]
  const values = measures.records.filter((r) => typeof r.value.task === 'string')
  const entry = values.find((r) => r.value.task === task?.id)
  const m = indicators(
    tasks,
    values.map((r) => r.value),
    db,
  )
  const baseline = snapshots.records.filter((r) => r.value.metrics && typeof r.value.note === 'string')
  const scope = scopeId(tasks.map((t) => t.id))
  const prior = baseline.find((s) => s.id === base) ?? baseline[0]
  const people = db.users.filter((u) => project?.members.includes(u.id) && !u.pending)
  const person = people.find((u) => u.id === member) ?? people[0]
  const budget = useMemo(
    () => (person && tab === 2 ? beforeDeadline(db, person, deadline, hour, shift) : null),
    [db, person, deadline, hour, shift, tab],
  )
  const delay = delayed || active[0]?.id
  const plan = useMemo(() => (tab === 2 ? calendarPath(db, tasks) : null), [db, tasks, tab])
  const simulated = useMemo(
    () => (tab === 2 ? calendarPath(db, tasks, today(), delay, extra) : null),
    [db, tasks, delay, extra, tab],
  )
  if (!project) return <p>Pilih proyek di Laporan.</p>
  if (!tasks.length) return <p>Tambahkan tugas di Papan sebelum mengevaluasi proyek.</p>
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const weight = Number(f.get('weight')),
      hours = f.get('hours')
    if (!Number.isFinite(weight) || weight <= 0 || weight > 10000)
      return toast('Isi bobot antara 0,01 dan 10.000.', true)
    const value = {
      task: task.id,
      kind: String(f.get('kind') ?? '').trim(),
      weight,
      hours: hours !== null && hours !== '' ? Number(hours) : undefined,
    }
    if (measures.put(value, entry?.id)) afterSave(() => toast('Pengukuran tugas tersimpan.'))
  }
  const rows = [
    ['Tugas terverifikasi', m.done, prior?.value.metrics.done],
    ['Lewat tenggat', m.overdue, prior?.value.metrics.overdue],
    ['Bukti menunggu', m.waiting, prior?.value.metrics.waiting],
    ['Putaran revisi', m.changes, prior?.value.metrics.changes],
    ['Median tinjauan (menit)', m.reviewMinutes, prior?.value.metrics.reviewMinutes],
  ] as const
  return (
    <section className="evaluation">
      <div>
        <span className="small muted">Evaluasi untuk</span>
        <h3>{project.name}</h3>
      </div>
      <div className="ev-tabs" role="group" aria-label="Jenis evaluasi">
        {tabs.map(([name, Icon], i) => (
          <button className="btn" key={name} aria-pressed={tab === i} onClick={() => choose(i)}>
            <Icon size={16} />
            {name}
          </button>
        ))}
      </div>
      {tab === 0 && (
        <>
          <div className="ev-pair">
            <section>
              <span>Tugas utama selesai</span>
              <strong>
                {m.done} dari {m.tasks}
              </strong>
              <progress value={m.done} max={m.tasks || 1} />
            </section>
            <section>
              <span>Hasil berbobot</span>
              <strong>{m.percent === null ? 'Belum lengkap' : label(m.percent, '%')}</strong>
              <small>
                {m.weighted} dari {m.tasks} tugas memiliki bobot.{' '}
                {m.weight > 0 && 'Tercapai ' + m.earned + ' dari ' + m.weight + ' poin.'}
              </small>
            </section>
          </div>
          {m.percent === null && (
            <button className="btn" onClick={() => choose(1)}>
              Periksa bobot tugas
            </button>
          )}
          <div className="ev-list">
            {rows.slice(1).map(([title, value]) => (
              <div key={title}>
                <span>{title}</span>
                <b>{label(value)}</b>
              </div>
            ))}
          </div>
          <p className="small muted">
            {m.reviewed} keputusan memiliki waktu tinjauan. Revisi dihitung dari kiriman yang
            dikembalikan.
          </p>
          <section className="ev-block">
            <h3>Ketepatan estimasi</h3>
            {m.recorded ? (
              <p>
                {label(m.estimate, ' jam')} direncanakan, {label(m.actual, ' jam')} tercatat pada{' '}
                {m.recorded} tugas selesai. Selisih {label(m.actual - m.estimate, ' jam')}.
              </p>
            ) : (
              <p>Belum ada jam aktual pada tugas yang selesai.</p>
            )}
            <p className="small muted">
              Hanya tugas utama yang dihitung agar subtugas tidak masuk dua kali.
            </p>
          </section>
          <ReviewQuality tasks={tasks} measures={values.map((v) => v.value)} />
        </>
      )}
      {tab === 1 && task && (
        <>
          <label className="field">
            Tugas utama
            <select value={task.id} onChange={(e) => pick(e.target.value)}>
              {main.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </label>
          <form className="ev-block" key={task.id + (entry?.updatedAt ?? '')} onSubmit={submit}>
            <p>
              {task.status} · Estimasi {label(task.hours, ' jam')}
            </p>
            <label className="field">
              Jenis tugas (opsional)
              <input
                name="kind"
                defaultValue={entry?.value.kind ?? task.milestone}
                maxLength={48}
                disabled={!measures.canEdit}
              />
            </label>
            <label className="field">
              {' '}
              Bobot hasil
              <input
                type="number"
                min=".01"
                max="10000"
                step=".01"
                name="weight"
                required
                placeholder="Misalnya 3"
                defaultValue={entry?.value.weight}
                disabled={!measures.canEdit}
              />
            </label>
            <p className="small muted">
              Bobot 3 memberi nilai tiga kali lipat dibanding bobot 1. Persentase baru muncul setelah
              semua tugas dibobot.
            </p>
            {task.status === 'Terverifikasi' && (
              <label className="field">
                Jam aktual (opsional)
                <input
                  type="number"
                  min="0"
                  max="99999"
                  step=".01"
                  name="hours"
                  defaultValue={entry?.value.hours}
                  disabled={!measures.canEdit}
                />
              </label>
            )}
            {measures.canEdit ? (
              <button className="btn primary">
                <Check size={16} />
                Simpan pengukuran
              </button>
            ) : (
              <p>Hanya pengelola proyek aktif yang dapat mengubah bobot.</p>
            )}
          </form>
          <div className="ev-list">
            {main.map((t) => (
              <button key={t.id} onClick={() => pick(t.id)}>
                <span>{t.title}</span>
                <b>{values.find((v) => v.value.task === t.id)?.value.weight ?? 'Belum diisi'}</b>
              </button>
            ))}
          </div>
        </>
      )}
      {tab === 2 && (
        <>
          <div className="ev-block">
            <h3>Jalur penentu tanggal selesai</h3>
            {plan?.blocked ? (
              <p>Jadwal belum dapat dihitung dalam 730 hari. Periksa {plan.blocked}.</p>
            ) : plan?.end ? (
              <>
                <p>{plan.path.join(' → ')}</p>
                <strong>
                  {dateLabel(plan.end)} ·{' '}
                  {daysBetween(plan.end, project.due) < 0
                    ? Math.abs(daysBetween(plan.end, project.due)) + ' hari terlambat'
                    : daysBetween(plan.end, project.due) + ' hari cadangan'}
                </strong>
                <label className="field">
                  Jika tugas ini tertunda
                  <select value={delay} onChange={(e) => selectDelay(e.target.value)}>
                    {active.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Tambahan {extra} hari
                  <input
                    type="range"
                    min="0"
                    max="30"
                    value={extra}
                    onChange={(e) => change(+e.target.value)}
                  />
                </label>
                <output>
                  {simulated?.end
                    ? dateLabel(simulated.end) +
                      ' · Perubahan ' +
                      daysBetween(plan.end, simulated.end) +
                      ' hari'
                    : 'Melewati batas simulasi.'}
                </output>
              </>
            ) : (
              <p>Tidak ada sisa jam terjadwal.</p>
            )}
            <p className="small muted">
              Simulasi berdasarkan jam tersisa, kalender anggota dan urutan prasyarat. Penerus dimulai
              paling cepat esok hari. Belum memasukkan waktu tunggu tinjauan atau proyek lain.
            </p>
          </div>
          {person && (
            <div className="ev-block">
              <h3>Waktu sebelum tenggat</h3>
              <label className="field">
                Anggota
                <select value={person.id} onChange={(e) => selectMember(e.target.value)}>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Tanggal akhir
                <input
                  type="date"
                  min={today()}
                  max={today(730)}
                  value={deadline}
                  onChange={(e) => due(e.target.value)}
                />
              </label>
              <div className="ev-pair">
                {(
                  [
                    ['Mulai kerja', shift, start],
                    ['Batas jam', hour, at],
                  ] as const
                ).map(([title, value, update]) => (
                  <label key={title} className="field">
                    {title}
                    <select value={value} onChange={(e) => update(+e.target.value)}>
                      {Array.from({ length: 24 }, (_, i) => (
                        <option key={i} value={i}>
                          {String(i).padStart(2, '0')}.00
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <label className="field">
                Tambahan jam kerja
                <input
                  type="number"
                  min=".01"
                  step=".01"
                  value={needed}
                  onChange={(e) => setNeeded(e.target.value)}
                />
              </label>
              <output>
                {!budget
                  ? 'Pilih tanggal hari ini hingga 730 hari mendatang.'
                  : !Number.isFinite(+needed) || +needed <= 0
                    ? 'Isi kebutuhan jam lebih dari nol.'
                    : label(budget.spare, ' jam tersedia') +
                      ' · ' +
                      (budget.spare >= +needed
                        ? 'Cukup'
                        : 'Kurang ' + label(+needed - budget.spare, ' jam'))}
              </output>
              <p className="small muted">
                Jam lokal perangkat, satu giliran per hari. Cuti serta pekerjaan terjadwal mengurangi jam
                tersedia. Konfirmasi jam aktual dengan anggota.
              </p>
            </div>
          )}
        </>
      )}
      {tab === 3 && (
        <>
          {snapshots.canEdit && (
            <form
              className="ev-block"
              onSubmit={(e) => {
                e.preventDefault()
                if (!note.trim()) return toast('Beri nama titik pembanding.', true)
                if (snapshots.put({ metrics: m, note: note.trim(), scope }))
                  afterSave(() => {
                    annotate('')
                    compare('')
                    toast('Kondisi proyek tersimpan.')
                  })
              }}
            >
              <label className="field">
                Nama titik pembanding
                <input
                  maxLength={75}
                  value={note}
                  required
                  onChange={(e) => annotate(e.target.value)}
                  placeholder="Sebelum pembagian ulang"
                />
              </label>
              <button className="btn primary">Simpan kondisi saat ini</button>
            </form>
          )}
          {prior ? (
            <>
              <label className="field">
                Bandingkan dengan
                <select value={prior.id} onChange={(e) => compare(e.target.value)}>
                  {baseline.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.value.note} · {new Date(b.updatedAt).toLocaleString('id-ID')}
                    </option>
                  ))}
                </select>
              </label>
              {scope !== prior.value.scope && (
                <p role="status">
                  Daftar tugas berubah. Selisih angka juga dipengaruhi perubahan cakupan proyek.
                </p>
              )}
              <div className="ev-list">
                <div>
                  <b>Ukuran</b>
                  <b>Dulu / kini</b>
                </div>
                {rows.map(([title, current, prev]) => (
                  <div key={title}>
                    <span>{title}</span>
                    <b>
                      {prev === null ? 'N/A' : label(prev)} / {current === null ? 'N/A' : label(current)}
                    </b>
                  </div>
                ))}
              </div>
              <p className="muted small">
                N/A berarti belum ada data. Angka perbandingan tidak membuktikan penyebab perubahan.
              </p>
            </>
          ) : (
            <p>
              Belum ada kondisi tersimpan. Pengelola dapat menyimpan kondisi awal untuk mengevaluasi
              pekerjaan setelah perubahan.
            </p>
          )}
        </>
      )}
    </section>
  )
}

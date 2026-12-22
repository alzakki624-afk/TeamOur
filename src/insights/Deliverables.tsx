import { useEffect, useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { useApp } from '../app'
import { dateLabel, formatHours, today, type Project } from '../model'
import {
  approvedDeliverables,
  reconcileSelection,
  recordHandover,
  type Submission,
  deliveryTiming,
  handoverHTML,
  portfolioGroups,
} from './delivery'
import { timestamp } from './reporting'

export function Handover({ project }: { project: Project }) {
  const { db, toast, me, save } = useApp()
  const [choices, select] = useState<Submission[]>([])
  const [warning, warn] = useState('')
  const [contact, setContact] = useState('')
  const [accepted, confirm] = useState('')
  const [notes, update] = useState<Record<string, string>>({})
  const items = useMemo(() => approvedDeliverables(db, project), [db, project])
  const { valid, removed } = useMemo(() => reconcileSelection(items, choices), [items, choices])
  const selected = valid.map((x) => x.id)
  const preview = selected.length ? handoverHTML(db, project, selected, contact) : ''
  const confirmed = !!selected.length && !removed.length && accepted === project.name
  const editable = !db.archived && !['Ditunda', 'Diarsipkan'].includes(project.status)
  const author = (id?: string) => db.users.find((u) => u.id === id)?.name ?? 'Anggota sebelumnya'
  useEffect(() => {
    if (!removed.length) return
    warn(
      'Hasil berubah dan dikeluarkan dari pilihan. ' +
        removed.map((x) => x.title).join(', ') +
        '. Periksa kembali pratinjau.',
    )
    confirm('')
    select(valid)
  }, [valid, removed])
  function download() {
    try {
      if (!confirmed || !preview) return
      const url = URL.createObjectURL(new Blob([preview], { type: 'text/html;charset=utf-8' }))
      const a = document.createElement('a')
      a.href = url
      a.download =
        'Serah-terima-' + project.name.replace(/[^\p{L}\p{N}]+/gu, '-') + '-' + today() + '.html'
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 2000)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Pilih hasil yang tersedia.', true)
    }
  }
  return (
    <section className="stack">
      <h3>{project.name}</h3>
      <p>
        Unduh satu dokumen HTML berisi hasil yang Anda pilih. Berkas ini tidak memuat diskusi, penilaian,
        beban atau daftar anggota.
      </p>
      {warning && (
        <p role="alert" className="error">
          {warning}
        </p>
      )}
      {items.length === 0 ? (
        <p>Belum ada bukti akhir yang disetujui.</p>
      ) : (
        <>
          <p className="small muted">
            Periksa isi berkas, nama tugas dan akses tautan sebelum membagikannya. Tautan lokal hanya
            ditampilkan sebagai catatan persetujuan.
          </p>
          {items.map((item) => (
            <label key={item.id} className="row ins-pick">
              <input
                type="checkbox"
                checked={selected.includes(item.id)}
                onChange={(e) => {
                  confirm('')
                  select(e.target.checked ? [...valid, item] : valid.filter((x) => x.id !== item.id))
                }}
              />
              <span>
                <strong>{item.title}</strong> · Versi {item.version}
                <br />
                <small>
                  Disetujui {timestamp(item.at)} · {item.files.length} berkas{' '}
                  {item.href ? ' · ' + item.href : ''}
                  {!item.href && !item.files.length && ' · Catatan persetujuan saja'}
                </small>
              </span>
            </label>
          ))}
          <label className="field">
            Kontak yang boleh dibagikan (opsional)
            <input
              value={contact}
              maxLength={160}
              onChange={(e) => {
                confirm('')
                setContact(e.target.value)
              }}
            />
          </label>
          {!!selected.length && (
            <details className="ins-history-list" open>
              <summary>Pratinjau berkas HTML</summary>
              <iframe
                sandbox=""
                title="Pratinjau serah terima"
                className="ins-preview"
                srcDoc={preview}
              />
            </details>
          )}
          <label className="row ins-pick">
            <input
              type="checkbox"
              disabled={!selected.length}
              checked={confirmed}
              onChange={(e) => {
                warn('')
                confirm(e.target.checked ? project.name : '')
              }}
            />
            Saya sudah memeriksa hasil yang dipilih dan izin membagikannya.
          </label>
          <button className="btn primary" disabled={!confirmed || !selected.length} onClick={download}>
            <Download /> Unduh serah terima ({selected.length})
          </button>
          {editable && (
            <>
              <p className="small muted">
                Setelah Anda menyerahkan berkas sendiri, catat pengiriman di sini. TeamOur tidak mengirim
                berkas.
              </p>
              <button
                className="btn"
                disabled={!confirmed}
                onClick={() => {
                  if (
                    save(
                      (d) => recordHandover(d, project.id, me.id, { sent: valid }),
                      {
                        kind: 'Proyek',
                        projectId: project.id,
                        text: 'mencatat pengiriman ' + valid.length + ' hasil kepada klien.',
                      },
                      'Pengiriman dicatat.',
                    )
                  )
                    confirm('')
                }}
              >
                Catat sudah dikirim
              </button>
            </>
          )}
        </>
      )}
      {!!project.handovers?.length && <h3>Riwayat serah terima</h3>}
      {project.handovers?.map((h) => (
        <article key={h.id} className="stack ins-group-row">
          <strong>
            Dikirim · {timestamp(h.sentAt)} · {author(h.sentBy)}
          </strong>
          {h.items.map((i) => (
            <span key={i.id}>
              {i.title} · Versi {i.version}
            </span>
          ))}
          {h.receivedAt ? (
            <p>
              Diterima · {timestamp(h.receivedAt)} · Dicatat oleh {author(h.receivedBy)}
              {h.note && ' · ' + h.note}
            </p>
          ) : (
            editable && (
              <details className="ins-history-list">
                <summary>Catat penerimaan</summary>
                <label className="field">
                  Catatan penerimaan (opsional)
                  <input
                    maxLength={300}
                    value={notes[h.id] ?? ''}
                    onChange={(e) => update({ ...notes, [h.id]: e.target.value })}
                  />
                </label>
                <button
                  className="btn"
                  onClick={() =>
                    save(
                      (d) =>
                        recordHandover(d, project.id, me.id, {
                          received: h.id,
                          note: notes[h.id] ?? '',
                        }),
                      {
                        kind: 'Proyek',
                        projectId: project.id,
                        text: 'mencatat penerimaan hasil oleh klien.',
                      },
                      'Penerimaan dicatat.',
                    )
                  }
                >
                  Tandai sudah diterima klien
                </button>
              </details>
            )
          )}
        </article>
      ))}
    </section>
  )
}

export function GroupSummary() {
  const { db, me, go } = useApp()
  const [by, group] = useState<'division' | 'function'>('division')
  const [view, setView] = useState<'responsible' | 'affected'>('responsible')
  const rows = portfolioGroups(db, me, by, view)
  return (
    <section className="stack ins-group-summary">
      <h3>Beban dan risiko lintas proyek</h3>
      <label className="field">
        Kelompokkan menurut
        <select
          value={by}
          onChange={(e) => group(e.target.value === 'division' ? 'division' : 'function')}
        >
          <option value="division">Divisi</option>
          <option value="function">Fungsi proyek</option>
        </select>
      </label>
      <div className="tabs" role="group" aria-label="Risiko menurut">
        <button
          aria-pressed={view === 'responsible'}
          className={view === 'responsible' ? 'active' : ''}
          onClick={() => setView('responsible')}
        >
          Penanggung jawab
        </button>
        <button
          aria-pressed={view === 'affected'}
          className={view === 'affected' ? 'active' : ''}
          onClick={() => setView('affected')}
        >
          Terdampak
        </button>
      </div>
      <p className="small muted">
        {dateLabel(today())} sampai {dateLabel(today(6))} · Jam pada proyek berjalan yang dapat Anda
        lihat. Kapasitas dihitung sekali per orang di setiap kelompok.
        {by === 'function' &&
          ' Orang yang sama dapat mengisi beberapa fungsi. Jangan jumlahkan kapasitas antarfungsi.'}
      </p>
      {rows.map((row) => (
        <article key={row.label} className="ins-group-row">
          <strong>{row.label}</strong> · {row.people} orang · {row.projects} proyek
          <p>
            {formatHours(row.hours)} jam ditugaskan · {row.blocked} terhambat · {row.risks} risiko
          </p>
          <details className="ins-history-list">
            <summary>
              Sisa lintas proyek {formatHours(row.free)} jam
              {row.short > 1e-6 && ' · Kekurangan ' + formatHours(row.short) + ' jam'}
              {row.shared > 0 && ' · ' + row.shared + ' lintas fungsi'}
            </summary>
            {row.members.map((u) => (
              <p key={u.id}>
                {u.name}
                {u.shared ? ' · Lintas fungsi' : ''} · {formatHours(u.hours)} dari{' '}
                {formatHours(u.capacity)} jam · {u.free < -1e-6 ? 'Kurang ' : 'Sisa '}
                {formatHours(Math.abs(u.free))} jam
              </p>
            ))}
          </details>
          {!!row.major.length && (
            <details className="ins-history-list">
              <summary>{row.major.length} risiko tinggi dan kritis</summary>
              {row.major.map((r, i) => (
                <button className="ins-plan" key={r.id} onClick={() => go('risks', r.id)}>
                  {i + 1}. {r.title}
                </button>
              ))}
            </details>
          )}
        </article>
      ))}
      {!rows.length && <p>Belum ada tim proyek aktif.</p>}
    </section>
  )
}

export function Timing({ project, onPlan }: { project: Project; onPlan?: () => void }) {
  const { db, open } = useApp()
  const [base, setBase] = useState(Boolean(project.plans?.length))
  const planned = !!project.plans?.length
  const rows = deliveryTiming(db, project, base && planned)
  const count = (key: 'delivery' | 'approval', status: string) =>
    rows.filter((row) => row[key] === status).length
  return (
    <section className="stack">
      <h3>
        {project.name} · {rows.length} tugas utama
      </h3>
      <label className="field">
        Bandingkan dengan
        <select
          value={base && planned ? 'initial' : 'current'}
          onChange={(e) => setBase(e.target.value === 'initial')}
        >
          <option disabled={!planned} value="initial">
            Tenggat rencana awal
          </option>
          <option value="current">Tenggat sekarang</option>
        </select>
      </label>
      {!planned && (
        <div>
          Belum ada rencana awal.{' '}
          {onPlan && (
            <button className="btn" onClick={onPlan}>
              Catat rencana awal
            </button>
          )}
        </div>
      )}
      <p className="small muted">
        Tanggal serah mengikuti kiriman akhir yang disetujui. Tanggal verifikasi mengikuti penyelesaian
        yang masih berlaku.
      </p>
      {(['delivery', 'approval'] as const).map((key) => (
        <p key={key}>
          <strong>{key === 'delivery' ? 'Penyerahan' : 'Verifikasi'}</strong>
          <br />
          {count(key, 'Tepat waktu')} tepat waktu · {count(key, 'Terlambat')} terlambat ·{' '}
          {count(key, 'Belum tercatat')} belum tercatat · {count(key, 'Tanpa acuan')} tanpa acuan
        </p>
      ))}
      {rows.map((row) => (
        <button key={row.task.id} className="ins-plan" onClick={() => open('task', row.task.id)}>
          <span>
            <strong>{row.task.title}</strong>
            {row.due ? 'Tenggat serah ' + dateLabel(row.due) : 'Belum tercatat dalam rencana awal'}
            <small>
              Serah · {row.submitted ? timestamp(row.submitted) + ' · ' : ''}
              {row.delivery}
              {row.deliveryLate > 0 && ' ' + row.deliveryLate + ' hari'}
            </small>
            <small>
              {row.reviewDue && 'Tenggat tinjauan ' + dateLabel(row.reviewDue) + ' · '}Verifikasi ·{' '}
              {row.accepted ? timestamp(row.accepted) + ' · ' : ''}
              {row.approval}
              {row.approvalLate > 0 && ' ' + row.approvalLate + ' hari'}
            </small>
          </span>
        </button>
      ))}
    </section>
  )
}

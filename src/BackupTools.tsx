import { useEffect, useState } from 'react'
import { Download, FileUp, History } from 'lucide-react'
import { useApp } from './app'
import { versions, saveVersion, type Version } from './history'
import { copyWorkspace, readArchive } from './validation'
import { Sheet } from './ui'
import { today, type Space } from './model'
import { read, remember, dataKey } from './store'
import { recoveryFile } from './segments'

function download(raw: string, name: string) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 3000)
}

const day = 86400000
const cadence = (key: string) => {
  const days = Number(read(key + '.days'))
  return [1, 7, 30].includes(days) ? days : 7
}

export function BackupReminder() {
  const { db, go } = useApp()
  const key = 'teamour.restoreCheck.' + db.id
  const [now, update] = useState(Date.now)
  const [snooze, postpone] = useState(() => Number(read(key + '.snooze')))
  useEffect(() => {
    const refresh = () => update(Date.now())
    const timer = window.setInterval(refresh, 60000)
    window.addEventListener('storage', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('storage', refresh)
    }
  }, [])
  const lastExport = Number(read(key + '.export'))
  if (
    !db.projects.length ||
    Math.max(snooze, Number(read(key + '.snooze'))) > now ||
    now - lastExport < cadence(key) * day
  )
    return null
  return (
    <section className="card stack" aria-label="Pengingat cadangan">
      <h2>Simpan salinan ruang kerja</h2>
      <p className="small muted">
        {lastExport
          ? 'Unduhan terakhir dimulai ' + new Date(lastExport).toLocaleDateString('id-ID') + '. '
          : 'Belum ada riwayat unduhan. '}
        Simpan salinan di perangkat lain.
      </p>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => go('settings', 'data')}>
          Buka cadangan
        </button>
        <button
          className="btn ghost"
          onClick={() => {
            const until = Date.now() + day
            remember(key + '.snooze', String(until))
            postpone(until)
          }}
        >
          Ingatkan besok
        </button>
      </div>
    </section>
  )
}
export function BackupTools() {
  const { db, restore, toast, spaces } = useApp()
  const [file, setFile] = useState<Space>()
  const [name, rename] = useState('')
  const [project, pick] = useState('')
  const [enter, setEnter] = useState(false)
  const [error, fail] = useState('')
  const checkKey = 'teamour.restoreCheck.' + db.id
  const [interval, chooseInterval] = useState(() => cadence(checkKey))
  const checked = Number(read(checkKey))
  const [lastExport, markExport] = useState(() => Number(read(checkKey + '.export')))
  const [history, setHistory] = useState<Version[]>([])
  const [bundle, setBundle] = useState<Space[]>([])
  const [warning, warn] = useState('')
  useEffect(() => {
    versions(db.id)
      .then(setHistory)
      .catch(() => warn('Riwayat lokal tidak tersedia. Anda tetap bisa mengunduh cadangan.'))
  }, [db.id])
  const exportFile = () => {
    const label = db.name
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .slice(0, 60)
    const time = new Date().toTimeString().slice(0, 8).replaceAll(':', '')
    download(
      JSON.stringify({ format: 'TeamOur/1', space: db }),
      ['TeamOur', label, today(), time].join('-') + '.json',
    )
    const at = Date.now()
    remember(checkKey + '.export', String(at))
    remember(checkKey + '.snooze', '0')
    markExport(at)
    saveVersion(db)
      .then(setHistory)
      .catch(() => warn('Unduhan dimulai. Riwayat lokal gagal diperbarui.'))
  }
  function select(space: Space) {
    setEnter(
      space.id === db.id &&
        space.users.some(
          (u) => u.id === db.users.find((a) => a.role === 'Owner')?.id && u.role === 'Owner',
        ),
    )
    setFile(space)
    pick('')
    rename((space.name + ' (salinan)').slice(0, 90))
    fail('')
  }
  function inspect(raw: string) {
    const report = readArchive(raw)
    setBundle(report.spaces)
    warn(report.errors.join(' '))
    select(report.spaces[0])
  }
  async function choose(input: HTMLInputElement) {
    const item = input.files?.[0]
    input.value = ''
    if (!item) return
    try {
      if (item.size > 24 * 1024 * 1024) throw Error('Ukuran cadangan melebihi 24 MB.')
      inspect(await item.text())
    } catch (e) {
      toast(
        e instanceof SyntaxError
          ? 'File JSON tidak terbaca.'
          : e instanceof Error
            ? e.message
            : 'Cadangan tidak dapat dibuka.',
        true,
      )
    }
  }
  function submit() {
    if (!file || !name.trim()) return fail('Beri nama untuk ruang kerja hasil pemulihan.')
    if (spaces.some((s) => s.name.toLowerCase() === name.trim().toLowerCase()))
      return fail('Pilih nama ruang kerja yang belum digunakan.')
    try {
      if (restore?.(copyWorkspace(file, name, project), enter)) {
        if (file.id === db.id)
          remember(project ? checkKey + '.project.' + project : checkKey, String(Date.now()))
        setFile(undefined)
      }
    } catch {
      fail('Data ini belum dapat dipulihkan. Periksa kembali file Anda.')
    }
  }
  return (
    <section className="card stack backup-tools">
      <h2>Cadangan ruang kerja</h2>
      <p className="small muted">
        {lastExport
          ? 'Unduhan terakhir dimulai pada ' + new Date(lastExport).toLocaleString('id-ID') + '. '
          : ''}
        {!lastExport || Date.now() - lastExport >= interval * day
          ? 'Simpan salinan baru di perangkat lain. '
          : ''}
        Uji pemulihan salinan sebelum membersihkan data situs.
      </p>
      <label className="field">
        Pengingat di Ruang kerja
        <select
          value={interval}
          onChange={(e) => {
            const value = e.target.value
            if (remember(checkKey + '.days', value)) {
              chooseInterval(Number(value))
              remember(checkKey + '.snooze', '0')
            } else toast('Pilihan pengingat belum tersimpan.', true)
          }}
        >
          <option value="1">Setiap hari</option>
          <option value="7">Setiap 7 hari</option>
          <option value="30">Setiap 30 hari</option>
        </select>
      </label>
      <p className="muted">
        Unduh data {db.name}, termasuk anggota dan bukti. Simpan berkas ini di tempat pribadi. Pemulihan
        membuat salinan terpisah.
      </p>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn" onClick={exportFile}>
          <Download />
          Unduh cadangan
        </button>
        <label className="btn upload-backup">
          <FileUp />
          Pulihkan salinan
          <input
            className="sr-only"
            type="file"
            accept=".json,application/json"
            onChange={(e) => choose(e.currentTarget)}
          />
        </label>
      </div>
      <p className="small muted">
        Lima versi unduhan terakhir disimpan di perangkat ini setelah lolos pemeriksaan format. Simpan
        juga salinan di luar perangkat.
      </p>
      {checked > 0 && (
        <p className="small">
          Terakhir dipulihkan secara lengkap pada {new Date(checked).toLocaleString('id-ID')}.
        </p>
      )}
      {warning && <p role="status">{warning}</p>}
      {history.length > 0 && (
        <details>
          <summary>Riwayat cadangan ({history.length})</summary>
          {history.map((v) => (
            <div key={v.id} className="row">
              <button
                className="btn"
                onClick={() => {
                  try {
                    inspect(v.raw)
                  } catch {
                    toast('Versi gagal diperiksa.', true)
                  }
                }}
              >
                Periksa versi {new Date(v.at).toLocaleString('id-ID')}
              </button>
            </div>
          ))}
        </details>
      )}
      {file && (
        <Sheet
          title="Pulihkan salinan"
          onClose={() => setFile(undefined)}
          footer={
            <>
              <button className="btn" onClick={() => setFile(undefined)}>
                Batal
              </button>
              <button className="btn primary" onClick={submit}>
                Pulihkan
              </button>
            </>
          }
        >
          {bundle.length > 1 && (
            <label className="field">
              Ruang dalam cadangan
              <select
                value={file.id}
                onChange={(e) => select(bundle.find((s) => s.id === e.target.value)!)}
              >
                {bundle.map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {warning && <p role="status">{warning}</p>}
          <p aria-live="polite">
            {file.name} · {project ? 1 : file.projects.length} proyek,{' '}
            {file.tasks.filter((t) => !project || t.projectId === project).length} tugas dan{' '}
            {
              file.evidence.filter(
                (e) => !project || file.tasks.some((t) => t.id === e.taskId && t.projectId === project),
              ).length
            }{' '}
            bukti. Data saat ini tetap tersimpan.
          </p>
          <div>
            <button type="button" className="btn ghost" onClick={exportFile}>
              <Download size={16} aria-hidden />
              Unduh ruang saat ini
            </button>
            <p className="small muted">Opsional, untuk menyimpan kondisi sebelum pemulihan.</p>
          </div>
          <label className="field">
            Proyek
            <select value={project} onChange={(e) => pick(e.target.value)}>
              <option value="">Semua proyek</option>
              {file.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Nama ruang kerja baru
            <input value={name} maxLength={90} onChange={(e) => rename(e.target.value)} />
          </label>
          <label className="row">
            <input type="checkbox" checked={enter} onChange={(e) => setEnter(e.target.checked)} /> Buka
            salinan sebagai {file.users.find((u) => u.role === 'Owner')?.name} setelah dipulihkan
          </label>
          <p className="muted small">
            {enter
              ? 'Anda akan berpindah ke ruang baru dengan akun pemilik salinan.'
              : 'Akun aktif tetap sama. Buka salinan dari menu akun Anda.'}{' '}
            {project && 'Hanya proyek terpilih yang disalin.'}
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </Sheet>
      )}
    </section>
  )
}
export function Recovery({
  retry,
  clean,
  healthy = [],
  errors = [],
  resume,
}: {
  retry: () => void
  clean: () => void
  healthy?: Space[]
  errors?: string[]
  resume?: () => void
}) {
  const [exported, mark] = useState(false)
  const [detected] = useState(() => new Date().toLocaleString('id-ID'))
  const [confirm, ask] = useState(false)
  return (
    <main className="splash">
      <section className="card stack" style={{ maxWidth: 520, margin: 16, textAlign: 'left' }}>
        <History />
        <h1 style={{ fontSize: 28 }}>Data lokal belum bisa dibuka</h1>
        <p className="muted small">Diperiksa pada {detected}</p>
        <p>
          {errors.length
            ? errors.join(' ')
            : 'Format data belum dapat dibaca. Kesalahan dapat berasal dari berkas yang tidak lengkap atau versi lama.'}{' '}
          Data asli tetap tersedia. Unduh data lama terlebih dahulu. Anda bisa memilih berkas JSON itu
          melalui Pengaturan dan Pulihkan salinan untuk memeriksa bagian yang terbaca.
        </p>
        <button className="btn" onClick={retry}>
          Coba lagi
        </button>
        <button
          className="btn primary"
          onClick={() => {
            download(recoveryFile(read(dataKey), localStorage), 'TeamOur-pemulihan.json')
            mark(true)
          }}
        >
          Unduh data lama
        </button>
        {healthy.length > 0 ? (
          <>
            <h2>Ruang yang dapat dibuka</h2>
            {healthy.map((s) => (
              <button
                key={s.id}
                className="btn"
                onClick={() =>
                  download(
                    JSON.stringify({ format: 'TeamOur/1', space: s }),
                    'TeamOur-' + today() + '.json',
                  )
                }
              >
                Unduh {s.name}
              </button>
            ))}
            <p>
              Pastikan berkas pemulihan selesai diunduh. Melanjutkan akan mengganti data di browser
              dengan ruang sehat saja.
            </p>
            <button className="btn primary" disabled={!exported} onClick={resume}>
              Lanjutkan dengan {healthy.length} ruang sehat
            </button>
          </>
        ) : confirm ? (
          <>
            <p role="alert">
              Data akun ini akan diganti dengan ruang kerja kosong. Pastikan salinan sudah tersimpan.
            </p>
            <button className="btn danger" onClick={clean}>
              Kosongkan ruang kerja akun ini
            </button>
            <button className="btn" onClick={() => ask(false)}>
              Batal
            </button>
          </>
        ) : (
          <button className="btn ghost" disabled={!exported} onClick={() => ask(true)}>
            Mulai ulang
          </button>
        )}
      </section>
    </main>
  )
}

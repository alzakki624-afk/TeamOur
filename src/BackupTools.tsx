import { useState } from 'react'
import { Download, FileUp, History } from 'lucide-react'
import { useApp } from './app'
import { copyWorkspace, parseBackup } from './validation'
import { Sheet } from './ui'
import { today, type Space } from './model'
import { read, dataKey } from './store'
import { recoveryFile } from './segments'

function download(raw: string, name: string) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 3000)
}
export function BackupTools() {
  const { db, restore, toast, spaces } = useApp()
  const [file, setFile] = useState<Space>()
  const [name, rename] = useState('')
  const [project, pick] = useState('')
  const [error, fail] = useState('')
  const exportFile = () =>
    download(JSON.stringify({ format: 'TeamOur/1', space: db }), 'TeamOur-' + today() + '.json')
  async function choose(input: HTMLInputElement) {
    const item = input.files?.[0]
    input.value = ''
    if (!item) return
    try {
      if (item.size > 5 * 1024 * 1024) throw Error('Ukuran cadangan melebihi 5 MB.')
      const data = parseBackup(await item.text())
      setFile(data)
      pick('')
      rename((data.name + ' (salinan)').slice(0, 90))
      fail('')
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
      if (restore?.(copyWorkspace(file, name, project))) setFile(undefined)
    } catch {
      fail('Data ini belum dapat dipulihkan. Periksa kembali file Anda.')
    }
  }
  return (
    <section className="card stack backup-tools">
      <h2>Cadangan ruang kerja</h2>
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
          <p>
            {file.name} memiliki {file.projects.length} proyek dan {file.tasks.length} tugas. Data Anda
            saat ini tetap tersimpan.
          </p>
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
export function Recovery({ retry, clean }: { retry: () => void; clean: () => void }) {
  const [confirm, ask] = useState(false)
  return (
    <main className="splash">
      <section className="card stack" style={{ maxWidth: 520, margin: 16, textAlign: 'left' }}>
        <History />
        <h1 style={{ fontSize: 28 }}>Data lokal belum bisa dibuka</h1>
        <p>
          Isi penyimpanan lama tetap dipertahankan. Unduh salinan sebelum memulai ulang atau coba baca
          kembali.
        </p>
        <button className="btn primary" onClick={retry}>
          Coba lagi
        </button>
        <button
          className="btn"
          onClick={() => download(recoveryFile(read(dataKey), localStorage), 'TeamOur-pemulihan.json')}
        >
          Unduh data lama
        </button>
        {confirm ? (
          <>
            <p role="alert">
              Seluruh data lokal akan diganti dengan demo awal. Pastikan salinan sudah tersimpan.
            </p>
            <button className="btn danger" onClick={clean}>
              Ganti dengan data demo
            </button>
            <button className="btn" onClick={() => ask(false)}>
              Batal
            </button>
          </>
        ) : (
          <button className="btn ghost" onClick={() => ask(true)}>
            Mulai ulang
          </button>
        )}
      </section>
    </main>
  )
}

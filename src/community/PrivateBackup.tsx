import { useState } from 'react'
import { useApp } from '../app'
import { today } from '../model'
import { read, remember } from '../store'
import { copyWorkspace, parseBackup } from '../validation'

export function PrivateBackup() {
  const { db } = useApp()
  const key = 'teamour.privateBackups.' + db.id
  const [last, stamp] = useState(() => read(key))
  const [checked, setChecked] = useState(() => read(key + '.test'))
  const [error, setError] = useState('')
  const [failure, report] = useState(() => read(key + '.failure'))
  const [busy, checking] = useState(false)
  const time = () => new Date().toLocaleString('id-ID')
  function download() {
    try {
      setError('')
      // Only the workspace projection is serialized, never the server account bundle.
      const data = JSON.stringify({ format: 'TeamOur/1', space: db })
      parseBackup(data)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
      a.download =
        'TeamOur-' + db.name.replace(/[^\p{L}\d_-]+/gu, '-') + '-' + today() + '-' + Date.now() + '.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 3000)
      const at = time()
      stamp(at)
      remember(key, at)
    } catch {
      setError('Data ruang belum dapat diekspor. Hubungi operator server.')
    }
  }
  async function check(file: File) {
    if (busy) return
    checking(true)
    try {
      setError('')
      if (file.size > 24 * 1024 * 1024) throw Error('Ukuran cadangan melebihi 24 MB.')
      const source = parseBackup(await file.text())
      if (source.id !== db.id) throw Error('Pilih cadangan ruang ini.')
      const test = copyWorkspace(source, 'Uji pemulihan', '')
      const message =
        file.name +
        ' · ' +
        time() +
        ' · ' +
        test.projects.length +
        ' proyek, ' +
        test.tasks.length +
        ' tugas dan ' +
        test.evidence.length +
        ' bukti.'
      report('')
      remember(key + '.failure', '')
      setChecked(message)
      remember(key + '.test', message)
    } catch (e) {
      const failure =
        file.name +
        ' · ' +
        time() +
        ' · ' +
        (e instanceof Error ? e.message : 'Cadangan tidak dapat dibaca.')
      report(failure)
      remember(key + '.failure', failure)
    } finally {
      checking(false)
    }
  }
  return (
    <section className="card stack">
      <h2>Cadangan ruang privat</h2>
      <p className="muted small">
        Ekspor berisi data kerja, anggota dan bukti tanpa kata sandi, sesi atau tautan aktivasi. Simpan
        berkas secara pribadi. Cadangan server lengkap dikelola operator.
      </p>
      <p>Unduhan terakhir di perangkat ini · {last || 'Belum ada'}</p>
      <button className="btn" onClick={download}>
        Unduh data kerja
      </button>
      <label className="btn upload-backup">
        Uji salinan data kerja
        <input
          type="file"
          disabled={busy}
          className="sr-only"
          accept="application/json,.json"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void check(file)
          }}
        />
      </label>
      <p className="small muted">
        Uji ini memeriksa data proyek di memori. Pemulihan akun dan konfigurasi memerlukan cadangan
        server oleh operator.
      </p>
      <p role="status" className={!busy && failure ? 'error' : ''}>
        {busy
          ? 'Memeriksa cadangan...'
          : failure
            ? 'Uji terakhir gagal · ' + failure
            : checked
              ? 'Uji terakhir berhasil · ' + checked
              : 'Belum diuji'}
      </p>
      {!busy && failure && checked && (
        <p className="small muted">Berkas terakhir yang dapat dipulihkan · {checked}</p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}

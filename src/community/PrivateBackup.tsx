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
      setError('Cadangan belum bisa diunduh. Coba lagi atau hubungi pengelola layanan.')
    }
  }
  async function check(file: File) {
    if (busy) return
    checking(true)
    try {
      setError('')
      if (file.size > 24 * 1024 * 1024) throw Error('Ukuran cadangan melebihi 24 MB.')
      const source = parseBackup(await file.text())
      if (source.id !== db.id) throw Error('Pilih cadangan dari ruang kerja ini.')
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
      <h2>Cadangan ruang kerja</h2>
      <p className="muted small">
        Unduh salinan proyek, tugas, bukti dan daftar anggota dari <strong>{db.name}</strong>. Simpan
        berkas di tempat aman karena memuat data anggota. Kata sandi dan tautan aktivasi tidak
        disertakan.
      </p>
      <p>Unduhan terakhir di peramban ini · {last || 'Belum ada'}</p>
      <button className="btn" onClick={download}>
        Unduh data kerja
      </button>
      <p className="small muted">
        Pilih berkas cadangan untuk memeriksa apakah isinya bisa dibaca. Pemeriksaan berlangsung di
        perangkat ini tanpa mengunggah berkas atau mengubah data tim.
      </p>
      <label className="btn upload-backup">
        Periksa cadangan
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
      <p role="status" className={!busy && failure ? 'error' : ''}>
        {busy
          ? 'Memeriksa cadangan...'
          : failure
            ? 'Pemeriksaan gagal · ' + failure
            : checked
              ? 'Cadangan bisa dibaca · ' + checked
              : 'Belum ada cadangan yang diperiksa.'}
      </p>
      {!busy && failure && checked && (
        <p className="small muted">Cadangan terakhir yang bisa dibaca · {checked}</p>
      )}
      <p className="small muted">
        Untuk memulihkan akun atau seluruh ruang kerja, hubungi pengelola layanan. Pemulihan lengkap
        memerlukan cadangan yang disimpan di server.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}

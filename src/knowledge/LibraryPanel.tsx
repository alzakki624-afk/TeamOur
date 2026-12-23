import { useState } from 'react'
import { useApp } from '../app'
import { today } from '../model'
import { useWorkspaceRecords } from '../useWorkspaceRecords'
import { activeEntries, cite, fold, type Entry, type LibraryRecord } from './library'

export function LibraryPanel({ query }: { query: string }) {
  const session = useApp()
  const { me, projects } = session
  const { records, canEdit, put, remove } = useWorkspaceRecords<Entry>('knowledge')
  const [edit, setEdit] = useState<LibraryRecord>()
  const [kind, choose] = useState<Entry['kind']>('sop')
  const [notice, tell] = useState('')
  const [deleting, confirm] = useState('')
  const active = activeEntries(records, session)
  const rows = active.filter((r) => fold(r.value.title).includes(fold(query)))
  const [fresh, increment] = useState(0)
  function reset() {
    setEdit(undefined)
    choose('sop')
    increment((x) => x + 1)
  }
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget),
      read = (key: string) => String(data.get(key) ?? '').trim()
    const title = read('title'),
      body = read('body'),
      expires = read('expires')
    const audience = read('audience') as Entry['audience']
    if (fold(title).length < 2 || !body || !expires || expires < today())
      return tell('Isi judul, isi dan tanggal berlaku mulai hari ini.')
    if (/sk-[a-z0-9_-]{18,}/i.test(title + body)) return tell('Jangan simpan kunci akses.')
    if (edit && !active.some((r) => r.id === edit.id && r.updatedAt === edit.updatedAt))
      return tell('Isi atau akses berubah. Buka kembali catatan terbaru.')
    if (active.some((r) => r.id !== edit?.id && fold(r.value.title) === fold(title)))
      return tell('Judul ini sudah digunakan. Pilih judul lain.')
    if (
      kind === 'alias' &&
      (!projects.some((p) => p.id === body) ||
        projects.some((p) => p.id !== body && fold(p.name) === fold(title)))
    )
      return tell('Pilih proyek yang tersedia dan singkatan yang berbeda dari proyek lain.')
    const ok = put(
      { kind, title, body, audience, expires, version: (edit?.value.version ?? 0) + 1, owner: me.name },
      edit?.id,
    )
    if (ok) {
      reset()
      tell('Perubahan disimpan.')
    } else tell('Belum tersimpan. Periksa akses dan koneksi.')
  }
  return (
    <details className="sk-library">
      <summary>SOP dan alias ruang ({rows.length})</summary>
      <div className="stack">
        <p className="small muted">
          Ketik judul SOP atau "Cek" diikuti singkatan proyek dalam percakapan. Jawaban ini tetap di
          perangkat dan tidak masuk riwayat.
        </p>
        {rows.map((r) => (
          <details key={r.id}>
            <summary>{cite(r)}</summary>
            <p className="sk-preserve">
              {r.value.kind === 'alias'
                ? projects.find((p) => p.id === r.value.body)?.name
                : r.value.body}
            </p>
            {canEdit && (
              <div className="row">
                {deleting === r.id ? (
                  <>
                    <button onClick={() => confirm('')} className="btn">
                      Batal
                    </button>
                    <button
                      className="btn primary"
                      onClick={() => {
                        if (remove(r.id)) {
                          if (r.id === edit?.id) reset()
                          confirm('')
                          tell('Catatan dicabut.')
                        } else tell('Pencabutan gagal.')
                      }}
                    >
                      Konfirmasi cabut
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="btn"
                      onClick={() => {
                        choose(r.value.kind)
                        setEdit(r)
                        tell('Periksa formulir di bawah daftar.')
                      }}
                    >
                      Revisi
                    </button>
                    <button className="btn" onClick={() => confirm(r.id)}>
                      Cabut
                    </button>
                  </>
                )}
              </div>
            )}
          </details>
        ))}
        {canEdit && (
          <details open={!!edit || undefined}>
            <summary>{edit ? 'Revisi ' + edit.value.title : 'Tambah SOP atau alias'}</summary>
            <form key={edit?.id ?? fresh} className="stack" onSubmit={submit}>
              <label className="field">
                Jenis
                <select
                  value={kind}
                  disabled={!!edit}
                  onChange={(e) => choose(e.target.value as Entry['kind'])}
                >
                  <option value="sop">SOP</option>
                  <option value="alias">Alias proyek</option>
                </select>
              </label>
              <label className="field">
                {kind === 'alias' ? 'Singkatan' : 'Judul SOP'}
                <input required maxLength={72} name="title" defaultValue={edit?.value.title} />
              </label>
              <label className="field">
                {kind === 'alias' ? 'Proyek' : 'Langkah kerja'}
                {kind === 'alias' ? (
                  <select required name="body" defaultValue={edit?.value.body ?? ''}>
                    <option value="">Pilih proyek</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <textarea
                    name="body"
                    rows={4}
                    required
                    maxLength={4000}
                    defaultValue={edit?.value.body}
                  />
                )}
              </label>
              <label className="field">
                Dapat dibaca oleh
                <select name="audience" defaultValue={edit?.value.audience ?? 'all'}>
                  <option value="all">Semua anggota</option>
                  <option value="managers">Pemilik dan pengelola</option>
                  {me.role === 'Owner' && <option value="owner">Pemilik saja</option>}
                </select>
              </label>
              <label className="field">
                Berlaku sampai
                <input
                  name="expires"
                  required
                  type="date"
                  min={today()}
                  defaultValue={edit?.value.expires ?? today(90)}
                />
              </label>
              <p className="small muted">
                Penanggung jawab versi {(edit?.value.version ?? 0) + 1} · {me.name}. Simpan hanya
                petunjuk kerja yang boleh dibaca kelompok ini.
              </p>
              <div className="row">
                <button type="submit" className="btn primary">
                  Simpan versi
                </button>
                {edit && (
                  <button type="button" className="btn" onClick={reset}>
                    Batal
                  </button>
                )}
              </div>
            </form>
          </details>
        )}
        {notice && <p role="status">{notice}</p>}
      </div>
    </details>
  )
}

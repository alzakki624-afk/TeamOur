import { useState } from 'react'
import { useApp } from '../app'
import { read, remember } from '../store'
const pages = [
  ['dashboard', 'Beranda'],
  ['my-tasks', 'Tugas saya'],
  ['projects', 'Proyek'],
  ['evidence', 'Bukti'],
  ['team', 'Beban tim'],
] as const
const key = (space: string, user: string, role: string) =>
  ['teamour.startPage', space, user, role].join('.')
export function startPage(space: string, user: string, role: string) {
  const saved = read(key(space, user, role))
  return pages.find(([value]) => value === saved)?.[0] ?? 'dashboard'
}
export function StartPreference() {
  const { db, me, toast } = useApp()
  const [, refresh] = useState(0)
  return (
    <label className="field start-pref">
      Halaman setelah masuk
      <select
        value={startPage(db.id, me.id, me.role)}
        onChange={(e) => {
          if (remember(key(db.id, me.id, me.role), e.target.value)) refresh((v) => v + 1)
          else toast('Pilihan belum tersimpan. Periksa penyimpanan peramban.', true)
        }}
      >
        {pages.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      <span className="muted small">Khusus peran dan ruang ini. Tautan langsung tetap diutamakan.</span>
    </label>
  )
}

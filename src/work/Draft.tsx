import { useRef, useState } from 'react'
import { CloudCheck, RotateCcw } from 'lucide-react'
import { useApp } from '../app'

type Draft<T> = { base: T; value: T; savedAt: number }
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function reconcile<T extends object>(original: T, mine: T, latest: T) {
  const combined = { ...latest }
  const conflicts: (keyof T)[] = []
  // A missing key from the original object means an explicit deletion after JSON persistence.
  for (const key of new Set([...Object.keys(original), ...Object.keys(mine)] as (keyof T)[])) {
    if (equal(original[key], mine[key])) continue
    if (!equal(original[key], latest[key]) && !equal(mine[key], latest[key])) conflicts.push(key)
    combined[key] = mine[key]
  }
  return { combined, conflicts }
}

const pending = new Map<string, Draft<unknown>>()
const warn = (e: BeforeUnloadEvent) => {
  e.preventDefault()
  e.returnValue = true
}
function retain(key: string, draft?: Draft<unknown>) {
  if (draft) pending.set(key, draft)
  else pending.delete(key)
  if (pending.size) window.addEventListener('beforeunload', warn)
  else window.removeEventListener('beforeunload', warn)
}
const labels: Record<string, string> = {
  until: 'Batas pengulangan',
  except: 'Tanggal yang dilewati',
  repeat: 'Pengulangan',
  name: 'Nama',
  title: 'Judul',
  description: 'Deskripsi',
  start: 'Tanggal mulai',
  due: 'Tenggat',
  reviewDue: 'Tenggat tinjauan',
  hours: 'Estimasi',
  members: 'Anggota',
  milestones: 'Tahapan',
  milestone: 'Tahap',
  assignee: 'Pelaksana',
  reviewer: 'Peninjau',
  manager: 'Pengelola',
  required: 'Wajib bukti',
  priority: 'Prioritas',
  status: 'Status',
  reason: 'Alasan',
  deps: 'Pendahulu',
  criteria: 'Syarat',
  parentId: 'Induk',
  category: 'Kategori',
}
function restore<T>(key: string): Draft<T> | null {
  if (pending.has(key)) return pending.get(key) as Draft<T>
  try {
    const data = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (data?.value && data.base && data.savedAt && typeof data.value === 'object') {
      // Older task drafts stored text outside the array used by cross-tab reconciliation.
      if (typeof data.value.criteriaText === 'string') {
        data.value.criteria = data.value.criteriaText.split('\n')
        delete data.value.criteriaText
      }
      return data
    }
  } catch {
    /* Keep the form usable when storage is disabled. */
  }
  return null
}

export function useDraft<T extends object>(purpose: string, initial: () => T, latest?: T) {
  const { db, me, toast } = useApp()
  const prefix = ['teamour', 'draft', db.id, me.id, ''].join('.')
  const [key, setKey] = useState(prefix + purpose)
  const [empty, setEmpty] = useState(initial)
  const [saved, setSaved] = useState(() => restore<T>(key))
  const [failed, setFailed] = useState(pending.has(key))
  const recent = useRef(saved)
  const describe = (k: keyof T, v: unknown): string => {
    if (Array.isArray(v)) return v.map((x) => describe(k, x)).join(', ') || 'Kosong'
    if (typeof v === 'boolean') return v ? 'Ya' : 'Tidak'
    if (typeof v === 'string' && ['assignee', 'members', 'manager', 'reviewer'].includes(String(k)))
      return db.users.find((u) => u.id === v)?.name ?? 'Anggota tidak tersedia'
    if (typeof v === 'string' && ['parentId', 'deps'].includes(String(k)))
      return db.tasks.find((t) => t.id === v)?.title ?? 'Tugas tidak tersedia'
    return String(v ?? 'Kosong')
  }
  const current = latest ?? saved?.base ?? empty
  const base = saved?.base ?? current
  const { combined, conflicts } = reconcile(base, saved?.value ?? current, current)
  const clear = () => {
    try {
      sessionStorage.removeItem(key)
    } catch {}
    recent.current = null
    retain(key)
    setSaved(null)
    setFailed(false)
  }
  const write = (value: T, baseline = base) => {
    if (equal(value, current)) return clear()
    const item = { value, base: baseline, savedAt: Date.now() }
    recent.current = item
    setSaved(item)
    try {
      sessionStorage.setItem(key, JSON.stringify(item))
      retain(key)
      setFailed(false)
    } catch {
      retain(key, item)
      setFailed(true)
    }
  }
  const patch = (fields: Partial<T>) => write({ ...(recent.current?.value ?? current), ...fields })
  const relocate = (purpose: string, next: T, baseline: T) => {
    const to = prefix + purpose
    if (to === key) return false
    if (restore(to)) return false
    const item = { value: next, base: baseline, savedAt: Date.now() }
    try {
      sessionStorage.setItem(to, JSON.stringify(item))
    } catch {
      return false
    }
    clear()
    recent.current = item
    setSaved(item)
    setKey(to)
    setEmpty(baseline)
    return true
  }
  const resolve = (k: keyof T, keep: boolean) => {
    const next = { ...(saved?.value ?? combined) }
    if (!keep) next[k] = current[k]
    write(next, { ...base, [k]: current[k] })
  }
  const banner = saved && (
    <div className="wk-draft">
      {conflicts.length ? (
        <div role="alert">
          <strong>Isian yang sama diubah di tab lain</strong>
          <p>Periksa isian yang berbeda sebelum menyimpan.</p>
          {conflicts.map((k) => (
            <div className="wk-group" key={String(k)}>
              <strong>{labels[String(k)] ?? String(k)}</strong>
              <div className="wk-wrap">
                <button type="button" className="btn" onClick={() => resolve(k, true)}>
                  Isian saya · {describe(k, combined[k])}
                </button>
                <button type="button" className="btn" onClick={() => resolve(k, false)}>
                  Tersimpan · {describe(k, current[k])}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="wk-between">
          <span className="row small">
            {!failed && <CloudCheck size={18} />}
            {failed
              ? 'Draf hanya di memori tab ini. Jangan muat ulang atau tutup tab.'
              : 'Draf di tab ini · ' +
                new Date(saved.savedAt).toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
          </span>
          {failed && (
            <a
              className="btn"
              href={
                'data:application/json;charset=utf-8,' +
                encodeURIComponent(JSON.stringify(saved.value, null, 2))
              }
              download="draf-teamour.json"
            >
              Unduh isian
            </a>
          )}
          {failed && (
            <button className="btn" type="button" onClick={() => write(saved.value)}>
              Coba simpan lagi
            </button>
          )}
          <button className="btn ghost" type="button" onClick={clear}>
            <RotateCcw size={16} />
            Buang draf
          </button>
        </div>
      )}
    </div>
  )
  const guard = (close: () => void) => () => {
    if (!pending.has(key)) close()
    else toast('Coba simpan kembali atau buang draf sebelum keluar.', true)
  }
  return {
    draft: combined,
    patch,
    clear,
    failed,
    guard,
    relocate,
    banner,
    dirty: !!saved,
    conflicted: conflicts.length > 0,
  }
}

import { ArrowDown, ArrowUp, Check } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useApp } from '../app'
import { formatHours, today, type Task } from '../model'
import { api, shared } from '../shared'
import { remainingHours } from './schedule'

type AccountPlan = { revision: string; enabled: boolean; ids: string[] }

function tabPlan(key: string): string[] {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) ?? '[]')
    return Array.isArray(data) ? [...new Set(data.filter((id) => typeof id === 'string'))] : []
  } catch {
    return []
  }
}

function describe(error: unknown) {
  return error instanceof Error && error.name === 'Error'
    ? error.message
    : 'Tidak dapat menghubungi server. Periksa koneksi dan coba lagi.'
}

export function DailyPlan({
  tasks,
  estimates,
  budget,
}: {
  tasks: Task[]
  estimates: Record<string, number | undefined>
  budget: number
}) {
  const { db, me, open, toast } = useApp()
  const userId = me.id
  const spaceId = db.id
  const day = today()
  const key = ['teamour', 'day', spaceId, userId, day].join('.')
  const [saved, save] = useState(() => tabPlan(key))
  const [draft, select] = useState(saved)
  const [account, setAccount] = useState<AccountPlan>()
  const [sync, setSync] = useState(false)
  const [busy, setBusy] = useState(shared)
  const [issue, setIssue] = useState('')
  const [reload, refresh] = useState(0)
  const byId = new Map(tasks.map((task) => [task.id, task]))
  const ordered = (ids: string[]) => ids.flatMap<Task>((id) => byId.get(id) ?? [])
  const picked = ordered(draft)
  const done = ordered(saved)
  const ids = picked.map((t) => t.id)
  const hours = (t: Task) => estimates[t.id] ?? remainingHours(t)
  const diff = budget - picked.reduce((total, t) => total + hours(t), 0)
  const reordered = done.map((t) => t.id).join() !== ids.join()
  const changed = reordered || sync !== (account?.enabled ?? false)

  useEffect(() => {
    if (!shared) return
    let stopped = false
    api<AccountPlan>('personal-plan', { userId, spaceId, day })
      .then((plan) => {
        if (stopped) return
        setAccount(plan)
        setSync(plan.enabled)
        const next = plan.enabled ? plan.ids : tabPlan(key)
        save(next)
        select(next)
        setIssue('')
      })
      .catch((error) => {
        if (!stopped) setIssue(describe(error))
      })
      .finally(() => {
        if (!stopped) setBusy(false)
      })
    return () => {
      stopped = true
    }
  }, [userId, spaceId, day, key, reload])

  const readAccount = useCallback(() => {
    setBusy(true)
    refresh((n) => n + 1)
  }, [])
  useEffect(() => {
    if (!shared || changed || busy || issue) return
    window.addEventListener('focus', readAccount)
    return () => window.removeEventListener('focus', readAccount)
  }, [changed, busy, issue, readAccount])

  const shift = (index: number, offset: number) => {
    const next = [...ids]
    const [id] = next.splice(index, 1)
    next.splice(index + offset, 0, id)
    select(next)
  }
  const apply = async () => {
    if (account && (sync || account.enabled)) {
      setBusy(true)
      try {
        const plan = await api<AccountPlan>('personal-plan', {
          userId,
          spaceId,
          day,
          update: { revision: account.revision, enabled: sync, ids: sync ? ids : [] },
        })
        setAccount(plan)
        setIssue('')
      } catch (error) {
        setIssue(describe(error))
        return
      } finally {
        setBusy(false)
      }
    }
    save(ids)
    select(ids)
    try {
      if (sync) sessionStorage.removeItem(key)
      else sessionStorage.setItem(key, JSON.stringify(ids))
    } catch {
      if (!sync) toast('Rencana hanya disimpan selama halaman ini terbuka.', true)
    }
  }
  return (
    <details className="wk-extra">
      <summary>Susun rencana pribadi{done.length ? ' · ' + done.length + ' tugas' : ''}</summary>
      <div className="wk-group" aria-busy={busy}>
        {shared && (
          <label className="wk-switch">
            <span>
              Sinkronkan rencana pribadi
              <small className="muted">
                Jika aktif, server tim menyimpan urutan hari ini. Hanya akun Anda yang dapat melihatnya
                di TeamOur. Waktu dan perkiraan tetap di tab ini.
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={sync}
              disabled={busy || !account}
              onChange={(e) => setSync(e.target.checked)}
            />
            <span aria-hidden="true">
              <Check size={12} />
            </span>
          </label>
        )}
        {issue && (
          <div className="wk-wrap" role="alert">
            {issue}
            <button className="btn" disabled={busy} onClick={readAccount}>
              {changed ? 'Buang perubahan dan muat rencana akun' : 'Muat rencana akun'}
            </button>
          </div>
        )}
        <small className="muted">
          {busy
            ? 'Menghubungi server…'
            : sync
              ? changed
                ? 'Simpan untuk memperbarui urutan di semua perangkat Anda.'
                : 'Urutan tersimpan di akun Anda.'
              : account?.enabled
                ? 'Simpan untuk menghapus urutan dari server dan menyimpannya hanya di tab ini.'
                : 'Pilih tugas yang siap dikerjakan. Urutan hari ini disimpan di tab ini.'}
        </small>
        <div className="wk-checklist">
          {tasks.map((t) => (
            <label key={t.id}>
              <input
                type="checkbox"
                checked={draft.includes(t.id)}
                disabled={busy}
                onChange={(e) =>
                  select(e.target.checked ? [...draft, t.id] : draft.filter((id) => id !== t.id))
                }
              />
              <span>
                {t.title}
                <small className="wk-meta">{db.projects.find((p) => p.id === t.projectId)?.name}</small>
              </span>
              <strong>{formatHours(hours(t))} jam</strong>
            </label>
          ))}
        </div>
        {picked.length > 0 && (
          <div className="wk-group">
            <strong>Urutan prioritas</strong>
            {picked.map((task, index) => (
              <div className="wk-between" key={task.id}>
                <button className="text-link" onClick={() => open('task', task.id)}>
                  {index + 1}. {task.title}
                </button>
                {picked.length > 1 && (
                  <div className="row">
                    <button
                      className="btn"
                      aria-label={'Naikkan prioritas ' + task.title}
                      disabled={busy || index === 0}
                      onClick={() => shift(index, -1)}
                    >
                      <ArrowUp size={17} />
                    </button>
                    <button
                      className="btn"
                      aria-label={'Turunkan prioritas ' + task.title}
                      disabled={busy || index === picked.length - 1}
                      onClick={() => shift(index, 1)}
                    >
                      <ArrowDown size={17} />
                    </button>
                  </div>
                )}
              </div>
            ))}
            <button className="text-link wk-start" disabled={busy} onClick={() => select([])}>
              Kosongkan pilihan
            </button>
          </div>
        )}
        <p role="status" className={diff < -1e-6 ? 'wk-overdue' : ''}>
          {picked.length} tugas · {diff < -1e-6 ? 'Kelebihan ' : 'Sisa '}
          {Math.abs(diff) > 0 && Math.abs(diff) < 1 && Math.abs(diff) * 60 >= 1
            ? formatHours(Math.abs(diff) * 60) + ' menit'
            : formatHours(Math.abs(diff)) + ' jam'}
        </p>
        {changed && (
          <div className="wk-wrap">
            <button
              className="btn"
              disabled={busy}
              onClick={() => {
                select(saved)
                setSync(account?.enabled ?? false)
              }}
            >
              Batalkan perubahan
            </button>
            <button
              className="btn primary"
              onClick={apply}
              disabled={busy || (reordered && diff < -1e-6)}
            >
              Simpan rencana
            </button>
          </div>
        )}
      </div>
    </details>
  )
}

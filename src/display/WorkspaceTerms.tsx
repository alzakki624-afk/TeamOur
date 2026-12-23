import { useState } from 'react'
import {
  Activity,
  ChartNoAxesCombined,
  ClipboardCheck,
  FileChartColumn,
  Files,
  FolderKanban,
  House,
  PencilLine,
  ShieldAlert,
  Users,
} from 'lucide-react'
import { useApp } from '../app'
import type { Page } from '../model'
import { menuLabels as names, normalizedLabels, type MenuTerms as Terms } from '../appearance'
import { updateLabels, useMenuLabels } from './adaptive'

export const menuIcons = {
  dashboard: House,
  projects: FolderKanban,
  'my-tasks': ClipboardCheck,
  team: Users,
  intelligence: ChartNoAxesCombined,
  risks: ShieldAlert,
  evidence: Files,
  activity: Activity,
  reports: FileChartColumn,
}

export function useTerms() {
  return { values: useMenuLabels() }
}

export function WorkspaceTerms({ group }: { group: string }) {
  const { toast } = useApp()
  const { values } = useTerms()
  const [changes, setChanges] = useState<Terms>({})
  const draft = { ...values, ...changes }
  const [error, setError] = useState('')
  function save(next: Terms) {
    if (!normalizedLabels(next))
      return setError('Gunakan nama menu yang berbeda tanpa karakter tersembunyi.')
    if (!updateLabels(next)) return setError('Preferensi belum tersimpan. Periksa ruang penyimpanan.')
    setError('')
    setChanges({})
    toast('Nama menu diperbarui.')
  }
  return (
    <details className="reading-prefs" name={group}>
      <summary>
        <span>
          <PencilLine size={19} aria-hidden />
          Nama menu ruang kerja
        </span>
      </summary>
      <div className="stack">
        <p className="small muted">Nama hanya berubah untuk Anda. Kosongkan untuk memakai nama awal.</p>
        <div className="adaptive-fields">
          {Object.entries(names).map(([field, label]) => {
            const Icon = menuIcons[field as keyof typeof names]
            return (
              <label className="field" key={field}>
                <span>
                  <Icon size={16} aria-hidden />
                  {label}
                </span>
                <input
                  maxLength={22}
                  value={draft[field as Page] ?? ''}
                  placeholder={label}
                  onChange={(e) => setChanges({ ...changes, [field]: e.target.value })}
                />
              </label>
            )
          })}
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="btn" type="button" onClick={() => save(draft)}>
            Simpan nama menu
          </button>
          <button className="btn ghost" type="button" onClick={() => save({})}>
            Gunakan nama awal
          </button>
        </div>
      </div>
    </details>
  )
}

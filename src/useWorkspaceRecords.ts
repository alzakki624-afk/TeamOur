import { useMemo } from 'react'
import { useApp } from './app'
import { uid } from './model'
import { recordAccess, type WorkspaceRecord } from './records'

export function useWorkspaceRecords<T>(namespace: WorkspaceRecord['namespace'], projectId?: string) {
  const { db, me, save, toast } = useApp()
  const key = { namespace, projectId, by: me.id }
  const records = useMemo(
    () =>
      (db.records ?? []).filter(
        (r) => r.namespace === namespace && r.projectId === projectId && recordAccess(db, me, r),
      ) as WorkspaceRecord<T>[],
    [db, me, namespace, projectId],
  )
  const canEdit = recordAccess(db, me, { ...key, id: 'new', updatedAt: Date.now(), value: {} }, true)
  const edit = (id: string, value?: T) => {
    const old = records.find((r) => r.id === id)
    const next = { ...key, id, updatedAt: Date.now(), value }
    if (
      !canEdit ||
      (old && !recordAccess(db, me, old, true)) ||
      !recordAccess(db, me, next, true) ||
      (!old && db.records?.some((r) => r.id === id)) ||
      (!old && value === undefined)
    ) {
      toast('Tidak dapat mengubah catatan ini. Periksa akses Anda.', true)
      return false
    }
    return save((draft) => {
      const remaining = (draft.records ?? []).filter((r) => r.id !== id)
      draft.records = value === undefined ? remaining : [JSON.parse(JSON.stringify(next)), ...remaining]
    })
  }
  return {
    records,
    canEdit,
    put: (value: T, id?: string) => edit(id ?? uid(), value),
    remove: (id: string) => edit(id),
  }
}

import { useState } from 'react'
import { useApp } from '../app'
import { read, remember } from '../store'

export function useView<T extends object>(section: string, defaults: T) {
  const { db, me } = useApp()
  const key = ['teamour.view', db.id, me.id, section].join('.')
  const [state, set] = useState<T>(() => {
    try {
      const previous = JSON.parse(read(key, true))
      const result = { ...defaults }
      for (const field of Object.keys(defaults) as (keyof T)[]) {
        if (typeof previous[field] === typeof defaults[field]) result[field] = previous[field]
      }
      return result
    } catch {
      return defaults
    }
  })
  function update(patch: Partial<T>) {
    const next = { ...state, ...patch }
    remember(key, JSON.stringify(next), true)
    set(next)
  }
  return [state, update] as const
}

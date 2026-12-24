import { useEffect, useRef, useState } from 'react'
import type { EventLog, Space, User } from '../model'
import { read } from '../store'
import { noticeTracker, parseSound, playSound, soundKey, stopSound } from './sound'

export function useNoticeSound(db: Space, me: User, inbox: EventLog[]) {
  const [track] = useState(noticeTracker)
  const activated = useRef(false)
  const key = soundKey(db.id, me.id)
  useEffect(() => {
    const enable = (event: Event) => {
      if (event.isTrusted) activated.current = true
    }
    const reset = () => {
      activated.current = false
      stopSound()
    }
    window.addEventListener('pointerdown', enable, true)
    window.addEventListener('keydown', enable, true)
    window.addEventListener('blur', reset)
    document.addEventListener('visibilitychange', reset)
    return () => {
      reset()
      window.removeEventListener('pointerdown', enable, true)
      window.removeEventListener('keydown', enable, true)
      window.removeEventListener('blur', reset)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [key])

  useEffect(() => {
    const active = activated.current && document.visibilityState === 'visible' && document.hasFocus()
    if (track(db, me, inbox, active)) void playSound(parseSound(read(key)))
  }, [db, me, inbox, key, track])
}

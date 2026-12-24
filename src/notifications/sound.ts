import type { EventLog, Space, User } from '../model'
import { isQuiet } from '../community/inbox'

export const tones = { off: 'Tanpa suara', tetes: 'Tetes', ketuk: 'Ketuk' }
const files = {
  tetes: import.meta.env.BASE_URL + 'sounds/tetes.wav',
  ketuk: import.meta.env.BASE_URL + 'sounds/ketuk.wav',
}
export type Sound = { tone: keyof typeof tones; volume: number }
export const soundKey = (space: string, user: string) =>
  'teamour.noticeSound.' + JSON.stringify([space, user])

export function parseSound(raw: string): Sound {
  try {
    const { tone, volume } = JSON.parse(raw)
    if (
      typeof tone === 'string' &&
      Object.hasOwn(tones, tone) &&
      Number.isInteger(volume) &&
      volume >= 0 &&
      volume <= 100
    )
      return { tone: tone as Sound['tone'], volume }
  } catch {
    // Never enable audio from an absent or damaged setting.
  }
  return { tone: 'off', volume: 40 }
}

// Track the underlying events, not the badge count. Unmuting a category,
// re-opening a snoozed item or marking it unread must not replay old sounds.
export function noticeTracker() {
  let scope = ''
  const seen = new Set<string>()
  return (
    db: Pick<Space, 'id' | 'events' | 'archived'>,
    me: User,
    inbox: EventLog[],
    active: boolean,
    now = Date.now(),
  ) => {
    const key = soundKey(db.id, me.id)
    const initial = scope !== key
    if (initial) {
      scope = key
      seen.clear()
    }
    const fresh = new Set<string>()
    for (const event of db.events) {
      if (!seen.has(event.id)) {
        seen.add(event.id)
        if (!initial) fresh.add(event.id)
      }
    }
    if (!fresh.size || !active || db.archived || isQuiet(me, now)) return false
    return inbox.some(
      (e) =>
        fresh.has(e.id) &&
        !e.simulated &&
        e.userId !== me.id &&
        !e.readBy.includes(me.id) &&
        !me.notifications?.muted?.includes(e.kind) &&
        !(e.snoozed?.[me.id] && e.snoozed[me.id] > now),
    )
  }
}

let playing: HTMLAudioElement | undefined

export function stopSound() {
  playing?.pause()
  playing = undefined
}

export async function playSound({ tone, volume }: Sound) {
  stopSound()
  if (tone === 'off' || !volume) return false
  try {
    const audio = new Audio(files[tone])
    playing = audio
    audio.volume = volume / 100
    await audio.play()
    return true
  } catch {
    // A browser can deny playback even after the user has interacted.
    return false
  }
}

import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EventLog, User } from '../model'
import { noticeTracker, parseSound, playSound, soundKey, stopSound } from './sound'

const me: User = { id: 'me', name: 'Ari', email: 'ari@example.org', role: 'Member', capacity: 30 }
const now = new Date(2026, 11, 25, 12).getTime()
function event(id: string, changes: Partial<EventLog> = {}): EventLog {
  return { id, kind: 'Tugas', userId: 'other', text: 'Pembaruan', at: now, readBy: [], ...changes }
}

describe('Suara notifikasi pribadi', () => {
  it('senyap secara bawaan, terpisah per ruang dan akun, serta menolak pilihan rusak', () => {
    expect(soundKey('a', 'b')).not.toBe(soundKey('a', 'c'))
    expect(soundKey('a', 'b')).not.toBe(soundKey('c', 'b'))
    for (const raw of ['', '{', '{"tone":"lain","volume":25}', '{"tone":"ketuk","volume":120}'])
      expect(parseSound(raw).tone).toBe('off')
    expect(parseSound('{"tone":"ketuk","volume":50}')).toEqual({ tone: 'ketuk', volume: 50 })
  })

  it('satu suara per kelompok kabar baru tanpa mengulang riwayat atau perpindahan akun', () => {
    const track = noticeTracker()
    const old = [event('old')]
    const fresh = [event('a'), event('b'), ...old]
    const db = { id: 'team', events: fresh }
    expect(track({ ...db, events: old }, me, old, true, now)).toBe(false)
    expect(track(db, me, fresh, true, now)).toBe(true)
    expect(track(db, me, [...fresh], true, now)).toBe(false)
    expect(track({ ...db, events: old }, me, old, true, now)).toBe(false)
    expect(track(db, me, fresh, true, now)).toBe(false)
    expect(track(db, { ...me, id: 'next' }, fresh, true, now)).toBe(false)
    expect(track({ ...db, id: 'next' }, me, fresh, true, now)).toBe(false)
  })

  it('tidak mengejar kabar saat tab pasif, jam tenang, di luar kotak masuk atau dibisukan', () => {
    const track = noticeTracker()
    const db = { id: 'team', events: [] as EventLog[] }
    track(db, me, [], true, now)
    db.events = [event('background')]
    expect(track(db, me, db.events, false, now)).toBe(false)
    db.events.unshift(event('quiet'))
    expect(
      track(db, { ...me, notifications: { quietStart: 11, quietEnd: 13 } }, db.events, true, now),
    ).toBe(false)
    db.events.unshift(event('muted'))
    expect(track(db, { ...me, notifications: { muted: ['Tugas'] } }, db.events, true, now)).toBe(false)
    db.events.unshift(event('invisible'))
    expect(track(db, me, [], true, now)).toBe(false)
    db.events.unshift(
      event('own', { userId: me.id }),
      event('simulated', { simulated: true }),
      event('read', { readBy: [me.id] }),
      event('later', { snoozed: { me: now + 60000 } }),
    )
    expect(track(db, me, db.events, true, now)).toBe(false)
    expect(track(db, me, db.events, true, now + 120000)).toBe(false)
  })

  afterEach(() => {
    stopSound()
    vi.unstubAllGlobals()
  })

  it('memakai aset lokal dan volume pilihan serta menangani penolakan peramban', async () => {
    const play = vi.fn().mockResolvedValue(undefined)
    const pause = vi.fn()
    const files: { src: string; volume: number }[] = []
    vi.stubGlobal(
      'Audio',
      class {
        volume = 1
        play = play
        pause = pause
        src: string
        constructor(src: string) {
          this.src = src
          files.push(this)
        }
      },
    )
    await playSound({ tone: 'off', volume: 40 })
    await playSound({ tone: 'tetes', volume: 0 })
    expect(files).toHaveLength(0)
    expect(await playSound({ tone: 'tetes', volume: 35 })).toBe(true)
    expect(files[0]).toMatchObject({ src: import.meta.env.BASE_URL + 'sounds/tetes.wav', volume: 0.35 })
    play.mockRejectedValueOnce(new Error('Diblokir'))
    expect(await playSound({ tone: 'ketuk', volume: 100 })).toBe(false)
    expect(files[1]).toMatchObject({ src: import.meta.env.BASE_URL + 'sounds/ketuk.wav', volume: 1 })
    expect(pause).toHaveBeenCalledOnce()
  })
})

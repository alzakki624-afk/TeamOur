import { describe, expect, it, vi } from 'vitest'
import {
  activateAppearance,
  appearanceScope,
  encodeAdaptive,
  getMode,
  isTemporary,
  parseAdaptive,
  resolvedOptions,
  updateAdaptive,
  updateMode,
  updateLabels,
  setAppearanceSync,
  receiveAppearance,
} from './adaptive'
import {
  fontNames,
  glassControls,
  menuLabels,
  normalizedLabels,
  parseAppearance,
  savedLabels,
} from '../appearance'

describe('Preferensi tampilan adaptif', () => {
  it('mempertahankan pilihan sebelumnya dan mengisi nilai awal untuk bidang baru', () => {
    expect(parseAdaptive('large:solid:compact')).toEqual({
      size: 'large',
      solid: true,
      compact: true,
      face: 'jakarta',
      sidebar: 'auto',
      rail: 'auto',
      mobileMenu: 'bottom',
      glassTone: 'auto',
      blur: 22,
      light: 100,
      contrast: 100,
      opacity: 30,
      reduced: false,
      disableHelp: false,
      favorite: 'my-tasks',
    })
  })
  it('mengabaikan nilai tidak dikenal tanpa mengubah pilihan lain yang benar', () => {
    expect(parseAdaptive('small:solid:invalid:unknown:::reduced')).toEqual({
      ...parseAdaptive(''),
      size: 'small',
      solid: true,
      reduced: true,
    })
    expect(getMode('invalid')).toBe('system')
    expect(getMode('tinted')).toBe('tinted')
  })
  it('membaca kembali pilihan tulisan, panel, jarak dan aksesibilitas', () => {
    for (const size of ['small', 'regular', 'medium', 'large']) {
      const raw = size + ':solid:compact:system:right:icons:reduced'
      const pref = parseAdaptive(raw)
      expect(encodeAdaptive(pref)).toBe(raw)
      expect(resolvedOptions(pref, false)).toEqual({
        text: size,
        glass: 'solid',
        spacing: 'compact',
        face: 'system',
        sidebar: 'right',
        rail: 'icons',
        glassTone: 'auto',
        mobileMenu: 'bottom',
        motion: 'reduced',
      })
    }
  })
  it('menyimpan pilihan kaca dan navigasi ponsel tanpa menggeser pengaturan lama', () => {
    for (const face of Object.keys(fontNames) as (keyof typeof fontNames)[]) {
      for (const mobileMenu of ['bottom', 'left', 'right'] as const) {
        const pref = {
          ...parseAdaptive('regular:solid:compact:serif:right:expanded:reduced:hidden:off:intelligence'),
          face,
          mobileMenu,
          glassTone: 'light' as const,
          blur: 40,
          light: 115,
          contrast: 120,
          opacity: 75,
        }
        const reading = encodeAdaptive(pref)
        expect(reading.length).toBeLessThanOrEqual(120)
        expect(parseAdaptive(reading)).toEqual(pref)
        const appearance = { revision: 3, mode: 'tinted', reading, labels: {} }
        expect(parseAppearance(appearance)).toEqual(appearance)
      }
    }
    const pref = parseAdaptive('')
    expect(encodeAdaptive(pref)).toBe('regular:clear:normal:jakarta:auto:auto:normal')
    for (const [field, control] of Object.entries(glassControls)) {
      for (const value of [control.min - 1, control.max + 1, control.initial + 0.3, NaN]) {
        const reading = encodeAdaptive({ ...pref, [field]: value })
        expect(parseAdaptive(reading)).toEqual(pref)
        expect(parseAppearance({ reading, revision: 0, mode: 'clear', labels: {} })).toBeUndefined()
      }
    }
    expect(parseAdaptive(':::constructor:::::::diagonal:pink')).toEqual(pref)
  })
  it('mengabaikan opsi bilah lama tanpa menggeser preferensi sesudahnya', () => {
    const next = parseAdaptive('large:clear:compact:system:left:icons:normal:visible:off:risks')
    expect(next).toMatchObject({ size: 'large', disableHelp: true, favorite: 'risks' })
    expect(encodeAdaptive(next)).not.toContain('visible')
    expect(parseAdaptive(encodeAdaptive(next))).toEqual(next)
  })
  it('menyimpan pilihan pintasan', () => {
    const pref = { ...parseAdaptive(''), disableHelp: true, favorite: 'risks' as const }
    expect(parseAdaptive(encodeAdaptive(pref))).toEqual(pref)
  })
  it('menerima sembilan nama menu unik dan pintasan tambahan', () => {
    expect(Object.keys(menuLabels)).toHaveLength(9)
    expect(normalizedLabels({ dashboard: ' Ruang  kerja ', team: 'Beban tim' })).toEqual({
      dashboard: 'Ruang kerja',
    })
    for (const fields of [
      { reports: 'PROYEK' },
      { team: 'Profil saya' },
      { dashboard: 'Tidak\u0000sah' },
      { settings: 'lain' },
      { reports: '1'.repeat(23) },
      { projects: 'A', team: 'a' },
    ])
      expect(normalizedLabels(fields)).toBeUndefined()
    for (const favorite of ['reports', 'intelligence'] as const) {
      const reading = encodeAdaptive({ ...parseAdaptive(''), favorite })
      const saved = { revision: 1, reading, mode: 'clear', labels: { activity: 'Catatan' } }
      expect(parseAppearance(saved)).toEqual(saved)
      expect(parseAdaptive(reading).favorite).toBe(favorite)
    }
  })
  it('memulihkan label lama yang bertabrakan dengan Beranda hanya saat dibaca', () => {
    expect(menuLabels.dashboard).toBe('Beranda')
    const labels = Object.freeze({ projects: '  BERANDA ', team: 'Divisi' })
    expect(savedLabels(labels)).toEqual({ team: 'Divisi' })
    expect(savedLabels({ ...labels, dashboard: 'Dasbor' })).toEqual({ team: 'Divisi' })
    expect(savedLabels({ ...labels, dashboard: 'Utama' })).toEqual({
      dashboard: 'Utama',
      projects: 'BERANDA',
      team: 'Divisi',
    })
    expect(savedLabels({ ...labels, reports: 'Beranda' })).toBeUndefined()
    expect(savedLabels({ ...labels, team: 'Catatan', reports: 'catatan' })).toBeUndefined()
    expect(normalizedLabels(labels)).toBeUndefined()
    expect(
      parseAppearance({
        revision: 2,
        mode: 'clear',
        reading: encodeAdaptive(parseAdaptive('')),
        labels,
      }),
    ).toBeUndefined()
  })
  it('mempertahankan nama lain jika nama bawaan yang dipulihkan sudah terpakai', () => {
    const labels = { projects: 'Ｂｅｒａｎｄａ', team: 'Proyek', reports: 'Proyek 2' }
    const restored = savedLabels(labels)
    expect(restored).toEqual({ projects: 'Proyek 3', team: 'Proyek', reports: 'Proyek 2' })
    expect(savedLabels(restored)).toEqual(restored)
    expect(normalizedLabels(restored)).toEqual(restored)
  })
  it('menerima nama lama dari server tanpa menulis ulang atau melonggarkan validasi', () => {
    const data = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key),
      setItem: (key: string, value: string) => data.set(key, value),
    })
    const request = vi.fn()
    vi.stubGlobal('fetch', request)
    const scope = appearanceScope('tim', 'maya', true)
    const labels = { projects: 'Beranda', reports: 'Rekap' }
    try {
      activateAppearance(scope)
      receiveAppearance({
        revision: 1,
        mode: 'tinted',
        reading: encodeAdaptive(parseAdaptive('')),
        labels,
      })
      expect(data.get('teamour.terms.' + scope)).toBe('{"reports":"Rekap"}')
      expect(data.get('teamour.mode.' + scope)).toBe('tinted')
      expect(updateLabels(labels)).toBe(false)
      expect(request).not.toHaveBeenCalled()
    } finally {
      activateAppearance('')
      vi.unstubAllGlobals()
    }
  })
  it('menahan pilihan perangkat dan mengabaikan jawaban akun lama setelah berpindah', async () => {
    const data = new Map<string, string>()
    const dataset: Record<string, string> = {}
    vi.stubGlobal('document', { documentElement: { dataset } })
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key),
      setItem: (key: string, value: string) => data.set(key, value),
    })
    let resolve!: (response: Response) => void
    const pending = new Promise<Response>((res) => {
      resolve = res
    })
    const request = vi.fn().mockReturnValue(pending)
    vi.stubGlobal('fetch', request)
    const scope = appearanceScope('tim', 'sari', true)
    const remote = {
      revision: 1,
      mode: 'tinted' as const,
      reading: encodeAdaptive({ ...parseAdaptive(''), face: 'serif' }),
      labels: { reports: 'Hasil' },
    }
    try {
      activateAppearance(scope)
      receiveAppearance(remote)
      expect(dataset.face).toBe('serif')
      setAppearanceSync('device')
      updateAdaptive({ face: 'system' })
      receiveAppearance({ ...remote, revision: 2 })
      expect(dataset.face).toBe('system')
      expect(request).not.toHaveBeenCalled()
      activateAppearance('')
      activateAppearance(scope)
      receiveAppearance({ ...remote, revision: 2 })
      expect(dataset.face).toBe('system')
      setAppearanceSync('account')
      expect(dataset.face).toBe('serif')
      updateLabels({ team: 'Orang' })
      expect(request).toHaveBeenCalledTimes(1)
      expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
        userId: 'sari',
        spaceId: 'tim',
        update: { ...remote, revision: 2, labels: { team: 'Orang' } },
      })
      activateAppearance(appearanceScope('tim', 'ayu', true))
      resolve(Response.json({ ...remote, revision: 3, labels: { team: 'Orang' } }))
      await new Promise((done) => setTimeout(done, 0))
      expect(dataset.face).toBe('jakarta')
      expect(data.get('teamour.mode.shared/tim/ayu')).toBe('system')
      expect(data.get('teamour.terms.shared/tim/ayu')).toBeUndefined()
    } finally {
      activateAppearance('')
      vi.unstubAllGlobals()
    }
  })
  it('sisi otomatis mengikuti arah teks, sisi manual tetap', () => {
    expect(resolvedOptions(parseAdaptive(''), false).sidebar).toBe('left')
    expect(resolvedOptions(parseAdaptive(''), true).sidebar).toBe('right')
    expect(resolvedOptions({ ...parseAdaptive(''), sidebar: 'left' }, true).sidebar).toBe('left')
  })
  it('memisahkan tampilan akun, ruang dan layanan, lalu memulihkan pilihan layar masuk', () => {
    const values = new Map([
      ['teamour.reading', 'small:solid:normal:system:left:auto:reduced:visible:off:team'],
      ['teamour.mode', 'tinted'],
    ])
    const dataset: Record<string, string> = {}
    vi.stubGlobal('document', { documentElement: { dataset } })
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key),
      setItem: (key: string, value: string) => values.set(key, value),
    })
    const owner = appearanceScope('lab', 'eka')
    try {
      expect(activateAppearance(owner)).toBe('tinted')
      expect(dataset).toMatchObject({ text: 'small', glass: 'solid', motion: 'reduced' })
      updateMode('clear')
      updateAdaptive({
        face: 'serif',
        rail: 'icons',
        sidebar: 'right',
        compact: true,
        favorite: 'risks',
      })
      for (const other of [
        appearanceScope('lab', 'andi'),
        appearanceScope('studio', 'eka'),
        appearanceScope('lab', 'eka', true),
        '',
      ]) {
        expect(activateAppearance(other)).toBe('tinted')
        expect(dataset).toMatchObject({
          face: 'system',
          sidebar: 'left',
          spacing: 'normal',
          rail: 'auto',
        })
        const key = other ? 'teamour.reading.' + other : 'teamour.reading'
        expect(parseAdaptive(values.get(key)!)).toMatchObject({ favorite: 'team', disableHelp: true })
      }
      updateMode('system')
      updateAdaptive(parseAdaptive(''))
      expect(activateAppearance(owner)).toBe('clear')
      expect(dataset).toMatchObject({
        face: 'serif',
        sidebar: 'right',
        spacing: 'compact',
        rail: 'icons',
      })
      expect(parseAdaptive(values.get('teamour.reading.' + owner)!)).toMatchObject({ favorite: 'risks' })
      expect(activateAppearance('')).toBe('system')
      expect(dataset.text).toBe('regular')
      expect(appearanceScope('a/b', 'c')).not.toBe(appearanceScope('a', 'b/c'))
    } finally {
      activateAppearance('')
      vi.unstubAllGlobals()
    }
  })
  it('menahan pilihan sementara hanya untuk pemiliknya saat penyimpanan penuh', () => {
    const dataset: Record<string, string> = {}
    const values = new Map<string, string>()
    let full = true
    vi.stubGlobal('document', { documentElement: { dataset } })
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key),
      setItem: (key: string, value: string) => {
        if (full) throw new Error('Penuh')
        values.set(key, value)
      },
    })
    const personal = appearanceScope('kerja', 'ayu')
    try {
      activateAppearance(personal)
      expect(updateMode('tinted')).toBe(false)
      expect(updateAdaptive({ size: 'large', face: 'serif' })).toBe(false)
      expect(isTemporary()).toBe(true)
      expect(activateAppearance('')).toBe('system')
      expect(isTemporary()).toBe(false)
      expect(dataset).toMatchObject({ text: 'regular', face: 'jakarta' })
      full = false
      expect(activateAppearance(personal)).toBe('tinted')
      expect(dataset).toMatchObject({ text: 'large', face: 'serif' })
      updateMode('system')
      updateAdaptive({ size: 'medium' })
      expect(isTemporary()).toBe(false)
      expect(dataset).toMatchObject({ text: 'medium', face: 'serif' })
    } finally {
      activateAppearance('')
      vi.unstubAllGlobals()
    }
  })
  it('tetap menerapkan tampilan ketika penyimpanan penuh dan mencoba lagi saat ada perubahan', () => {
    const dataset: Record<string, string> = {}
    const setItem = vi.fn().mockImplementationOnce(() => {
      throw new Error('Penuh')
    })
    vi.stubGlobal('document', { documentElement: { dataset } })
    vi.stubGlobal('localStorage', { setItem })
    try {
      expect(updateAdaptive({ rail: 'icons' })).toBe(false)
      expect(isTemporary()).toBe(true)
      expect(dataset.rail).toBe('icons')
      expect(updateAdaptive({ sidebar: 'right' })).toBe(true)
      expect(isTemporary()).toBe(false)
      expect(setItem).toHaveBeenLastCalledWith(
        'teamour.reading',
        'regular:clear:normal:jakarta:right:icons:normal',
      )
    } finally {
      updateAdaptive(parseAdaptive(''))
      vi.unstubAllGlobals()
    }
  })
})

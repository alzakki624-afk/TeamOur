import type { Mode, Page } from './model.ts'

export const getMode = (value: string | null): Mode =>
  value === 'clear' || value === 'tinted' ? value : 'system'

export const fontNames = {
  jakarta: 'Plus Jakarta Sans',
  inter: 'Inter',
  system: 'Font perangkat',
  helvetica: 'Helvetica',
  aptos: 'Aptos',
  'aptos-display': 'Aptos Display',
  arial: 'Arial',
  calibri: 'Calibri',
  'segoe-ui': 'Segoe UI',
  tahoma: 'Tahoma',
  trebuchet: 'Trebuchet MS',
  verdana: 'Verdana',
  roboto: 'Roboto',
  'noto-sans': 'Noto Sans',
  'open-sans': 'Open Sans',
  serif: 'Serif',
} as const

export const glassControls = {
  blur: { min: 4, max: 40, initial: 22, unit: 'px' },
  light: { min: 85, max: 115, initial: 100, unit: '%' },
  contrast: { min: 90, max: 120, initial: 100, unit: '%' },
  opacity: { min: 15, max: 75, initial: 30, unit: '%' },
} as const

export type GlassControl = keyof typeof glassControls
function glassValue(field: GlassControl, input?: string) {
  const { min, max, initial } = glassControls[field]
  const value = Number(input)
  return Number.isInteger(value) && value >= min && value <= max ? value : initial
}

export type Adaptive = {
  size: 'small' | 'regular' | 'medium' | 'large'
  face: keyof typeof fontNames
  solid: boolean
  compact: boolean
  reduced: boolean
  disableHelp?: boolean
  favorite?: 'my-tasks' | 'team' | 'risks' | 'evidence' | 'activity' | 'intelligence' | 'reports'
  sidebar: 'auto' | 'left' | 'right'
  rail: 'auto' | 'expanded' | 'icons'
  mobileMenu: 'bottom' | 'left' | 'right'
  glassTone: 'auto' | 'light' | 'dark'
} & Record<GlassControl, number>

// The first three fields preserve saved reading preferences from earlier releases.
export function parseAdaptive(raw: string): Adaptive {
  const [
    size,
    glass,
    spacing,
    face,
    sidebar,
    rail,
    motion,
    ,
    help,
    favorite,
    mobile,
    tone,
    blur,
    light,
    contrast,
    opacity,
  ] = raw.split(':')
  return {
    size: size === 'large' || size === 'small' || size === 'medium' ? size : 'regular',
    solid: glass === 'solid',
    compact: spacing === 'compact',
    face: Object.hasOwn(fontNames, face) ? (face as Adaptive['face']) : 'jakarta',
    sidebar: sidebar === 'right' || sidebar === 'left' ? sidebar : 'auto',
    rail: rail === 'expanded' || rail === 'icons' ? rail : 'auto',
    mobileMenu: mobile === 'left' || mobile === 'right' ? mobile : 'bottom',
    glassTone: tone === 'light' || tone === 'dark' ? tone : 'auto',
    blur: glassValue('blur', blur),
    light: glassValue('light', light),
    contrast: glassValue('contrast', contrast),
    opacity: glassValue('opacity', opacity),
    reduced: motion === 'reduced',
    disableHelp: help === 'off',
    favorite:
      favorite === 'team' ||
      favorite === 'risks' ||
      favorite === 'evidence' ||
      favorite === 'activity' ||
      favorite === 'intelligence' ||
      favorite === 'reports'
        ? favorite
        : 'my-tasks',
  }
}

export function encodeAdaptive(value: Adaptive) {
  const extra =
    value.mobileMenu !== 'bottom' ||
    value.glassTone !== 'auto' ||
    (Object.keys(glassControls) as GlassControl[]).some(
      (field) => value[field] !== glassControls[field].initial,
    )
  const hasFavorite = extra || (value.favorite && value.favorite !== 'my-tasks')
  return [
    value.size,
    value.solid ? 'solid' : 'clear',
    value.compact ? 'compact' : 'normal',
    value.face,
    value.sidebar,
    value.rail,
    value.reduced ? 'reduced' : 'normal',
    // Field 8 is reserved for older saved preferences.
    ...(value.disableHelp || hasFavorite ? ['hidden'] : []),
    ...(value.disableHelp || hasFavorite ? [value.disableHelp ? 'off' : 'on'] : []),
    ...(hasFavorite ? [value.favorite ?? 'my-tasks'] : []),
    ...(extra
      ? [value.mobileMenu, value.glassTone, value.blur, value.light, value.contrast, value.opacity]
      : []),
  ].join(':')
}

export const menuLabels = {
  dashboard: 'Beranda',
  projects: 'Proyek',
  'my-tasks': 'Tugas saya',
  team: 'Beban tim',
  intelligence: 'Pusat analisis',
  risks: 'Risiko',
  evidence: 'Bukti',
  activity: 'Aktivitas',
  reports: 'Laporan',
}
export type MenuTerms = Partial<Record<Page, string>>
export type Appearance = { revision: number; mode: Mode; reading: string; labels: MenuTerms }

const labelKey = (name: string) => name.normalize('NFKC').toLocaleLowerCase('id')

function validateLabels(input: unknown, defaults: typeof menuLabels): MenuTerms | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return
  const result: MenuTerms = {}
  const used = new Set(['analisis', 'notifikasi', 'pengaturan', 'profil saya', 'lainnya', 'cari'])
  for (const key of Object.keys(input)) if (!Object.hasOwn(menuLabels, key)) return
  for (const key of Object.keys(menuLabels) as (keyof typeof menuLabels)[]) {
    const raw = (input as MenuTerms)[key] ?? ''
    if (typeof raw !== 'string' || raw.length > 22 || /[\p{Cc}\p{Cf}]/u.test(raw)) return
    const label = raw.trim().replace(/\s+/gu, ' ')
    const name = labelKey(label || defaults[key])
    if (used.has(name)) return
    used.add(name)
    if (label && label !== defaults[key]) result[key] = label
  }
  return result
}

export function normalizedLabels(input: unknown) {
  return validateLabels(input, menuLabels)
}

// Only previously saved menus may reclaim the new home label from another item.
export function savedLabels(input: unknown): MenuTerms | undefined {
  const previous = validateLabels(input, { ...menuLabels, dashboard: 'Dasbor' })
  if (!previous || previous.dashboard) return normalizedLabels(input)
  const conflict = (Object.keys(menuLabels) as (keyof typeof menuLabels)[]).find(
    (key) => labelKey(previous[key] ?? '') === labelKey(menuLabels.dashboard),
  )
  if (!conflict) return previous
  delete previous[conflict]
  const reset = normalizedLabels(previous)
  if (reset) return reset
  // Another custom label can already occupy the restored default.
  for (let n = 2; n <= Object.keys(menuLabels).length + 1; n++) {
    const next = normalizedLabels({ ...previous, [conflict]: menuLabels[conflict] + ' ' + n })
    if (next) return next
  }
}

export function parseAppearance(value: unknown): Appearance | undefined {
  if (!value || typeof value !== 'object') return
  const { revision, reading, mode, labels } = value as Appearance
  if (!Number.isSafeInteger(revision) || revision < 0 || getMode(mode) !== mode) return
  if (
    typeof reading !== 'string' ||
    reading.length > 120 ||
    encodeAdaptive(parseAdaptive(reading)) !== reading
  )
    return
  const clean = normalizedLabels(labels)
  if (clean) return { revision, reading, mode, labels: clean }
}

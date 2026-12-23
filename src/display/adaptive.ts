import { useLayoutEffect, useSyncExternalStore } from 'react'
import { read, remember } from '../store'
import type { Mode } from '../model'
import { api } from '../shared'
import {
  encodeAdaptive,
  getMode,
  glassControls,
  normalizedLabels,
  parseAdaptive,
  parseAppearance,
  savedLabels,
  type Adaptive,
  type Appearance,
  type GlassControl,
  type MenuTerms,
} from '../appearance'
export { encodeAdaptive, getMode, parseAdaptive, type Adaptive } from '../appearance'

const readingKey = 'teamour.reading'
const modeKey = 'teamour.mode'
const labelsKey = 'teamour.terms'
const syncKey = 'teamour.appearanceSync'
const listeners = new Set<() => void>()
const unsaved = new Map<string, string>()
let active = ''
let current = parseAdaptive(read(readingKey))
let mode = getMode(read(modeKey))
let labels: MenuTerms = {}
type Sync = 'local' | 'linked' | 'saving' | 'failed'
let status: Sync = 'local'
let account: Appearance | undefined
let request: object | undefined
const notify = () => listeners.forEach((listener) => listener())

export function appearanceScope(space: string, account: string, remote = false) {
  return [remote ? 'shared' : 'local', space, account].map(encodeURIComponent).join('/')
}

function keyFor(key: string, scope = active) {
  return scope ? key + '.' + scope : key
}

const valueFor = (key: string) => unsaved.get(key) ?? read(key)

function save(key: string, value: string) {
  const stored = remember(key, value)
  if (stored) unsaved.delete(key)
  else unsaved.set(key, value)
  return stored
}

export function resolvedOptions(value: Adaptive, rtl: boolean) {
  return {
    text: value.size,
    glass: value.solid ? 'solid' : 'clear',
    spacing: value.compact ? 'compact' : 'normal',
    face: value.face,
    sidebar: value.sidebar === 'auto' ? (rtl ? 'right' : 'left') : value.sidebar,
    rail: value.rail,
    mobileMenu: value.mobileMenu,
    glassTone: value.glassTone,
    motion: value.reduced ? 'reduced' : 'normal',
  }
}

export function previewGlass(field: GlassControl, value: number) {
  document.documentElement.style?.setProperty('--glass-' + field, value + glassControls[field].unit)
}

function apply(next: Adaptive) {
  current = next
  if (typeof document !== 'undefined') {
    const root = document.documentElement
    Object.assign(root.dataset, resolvedOptions(next, root.dir === 'rtl'))
    for (const field of Object.keys(glassControls) as GlassControl[]) previewGlass(field, next[field])
  }
  notify()
}

function localLabels() {
  if (!active) return {}
  const [, space, user] = active.split('/').map(decodeURIComponent)
  const raw = valueFor(keyFor(labelsKey)) || read([labelsKey, space, user].join('.'))
  try {
    return savedLabels(JSON.parse(raw || '{}')) ?? {}
  } catch {
    return {}
  }
}

function applyAccount(value: Appearance) {
  save(keyFor(modeKey), value.mode)
  save(keyFor(readingKey), value.reading)
  save(keyFor(labelsKey), JSON.stringify(value.labels))
  mode = value.mode
  labels = value.labels
  apply(parseAdaptive(value.reading))
}

function syncState(): Sync {
  if (!active.startsWith('shared/')) return 'local'
  const saved = valueFor(keyFor(syncKey))
  if (saved === 'pending') return 'failed'
  return saved !== 'local' && account ? 'linked' : 'local'
}

function matches(value: Appearance) {
  return (
    value.mode === mode &&
    value.reading === encodeAdaptive(current) &&
    JSON.stringify(value.labels) === JSON.stringify(labels)
  )
}

export function receiveAppearance(value?: Appearance) {
  if (!active.startsWith('shared/')) return
  const next = value && parseAppearance({ ...value, labels: savedLabels(value.labels) })
  if (!next || (account && next.revision <= account.revision)) return
  account = next
  if (request) return
  if (syncState() === 'failed' && matches(next)) save(keyFor(syncKey), 'account')
  status = syncState()
  if (status === 'linked') applyAccount(next)
  else notify()
}

// Only user edits enqueue writes. Updates from the server or another tab never echo back.
async function syncChanges() {
  if (status !== 'linked' || request) return
  const identity = {}
  request = identity
  const [, spaceId, userId] = active.split('/').map(decodeURIComponent)
  save(keyFor(syncKey), 'pending')
  status = 'saving'
  notify()
  try {
    do {
      const update = { revision: account?.revision ?? 0, mode, reading: encodeAdaptive(current), labels }
      const saved = parseAppearance(await api<Appearance>('appearance', { userId, spaceId, update }))
      if (request !== identity) return
      if (!saved || (account && saved.revision < account.revision)) throw Error()
      account = saved
    } while (!matches(account))
    save(keyFor(syncKey), 'account')
    status = 'linked'
  } catch {
    if (request !== identity) return
    status = 'failed'
  }
  request = undefined
  notify()
}

export function setAppearanceSync(choice: 'device' | 'account' | 'upload') {
  if (!active.startsWith('shared/') || request) return
  if (choice === 'device') {
    save(keyFor(syncKey), 'local')
    status = 'local'
    notify()
    return
  }
  status = 'linked'
  if (choice === 'account' && account) {
    save(keyFor(syncKey), 'account')
    applyAccount(account)
  } else void syncChanges()
}

export function activateAppearance(scope: string) {
  if (scope !== active) {
    request = undefined
    account = undefined
  }
  active = scope
  // Guest settings seed a new profile once. Later edits only apply to its own account.
  for (const key of [readingKey, modeKey]) {
    if (scope && !valueFor(keyFor(key))) {
      const guest = valueFor(key)
      save(keyFor(key), key === modeKey ? getMode(guest) : encodeAdaptive(parseAdaptive(guest)))
    }
  }
  labels = localLabels()
  status = syncState()
  mode = getMode(valueFor(keyFor(modeKey)))
  apply(parseAdaptive(valueFor(keyFor(readingKey))))
  return mode
}

if (typeof window !== 'undefined') {
  apply(current)
  window.addEventListener('storage', ({ key }) => {
    if (key === null) unsaved.clear()
    else unsaved.delete(key)
    if (key !== null && ![readingKey, modeKey, labelsKey, syncKey].some((base) => keyFor(base) === key))
      return
    if (!request) status = syncState()
    labels = localLabels()
    mode = getMode(valueFor(keyFor(modeKey)))
    apply(parseAdaptive(valueFor(keyFor(readingKey))))
  })
}

export function updateAdaptive(patch: Partial<Adaptive>) {
  const key = keyFor(readingKey)
  const latest = valueFor(key)
  const next = { ...(latest ? parseAdaptive(latest) : current), ...patch }
  const saved = save(key, encodeAdaptive(next))
  apply(next)
  void syncChanges()
  return saved
}

export function updateMode(next: Mode) {
  const saved = save(keyFor(modeKey), next)
  mode = next
  notify()
  void syncChanges()
  return saved
}

export function updateLabels(next: MenuTerms) {
  const clean = normalizedLabels(next)
  if (!clean || !active || !remember(keyFor(labelsKey), JSON.stringify(clean))) return false
  unsaved.delete(keyFor(labelsKey))
  labels = clean
  notify()
  void syncChanges()
  return true
}

function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => listeners.delete(notify)
}

export function useAdaptive() {
  return useSyncExternalStore(subscribe, () => current)
}

export function useMenuLabels() {
  return useSyncExternalStore(subscribe, () => labels)
}

export function useAppearanceSync() {
  const phase = useSyncExternalStore(subscribe, () => status)
  const available = useSyncExternalStore(subscribe, () => !!account)
  return { phase, available }
}

export function useAppearanceMode(scope: string, appearance?: Appearance) {
  useLayoutEffect(() => {
    activateAppearance(scope)
  }, [scope])
  useLayoutEffect(() => {
    receiveAppearance(appearance)
  }, [scope, appearance])
  useLayoutEffect(
    () => () => {
      if (active) activateAppearance('')
    },
    [],
  )
  return useSyncExternalStore(subscribe, () =>
    active === scope ? mode : getMode(valueFor(keyFor(modeKey, scope)) || valueFor(modeKey)),
  )
}

export function isTemporary() {
  return [readingKey, modeKey, labelsKey, syncKey].some((key) => unsaved.has(keyFor(key)))
}

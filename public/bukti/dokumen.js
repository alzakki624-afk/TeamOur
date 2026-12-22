const options = new URLSearchParams(location.hash.slice(1))
const preference = document.documentElement.dataset
const system = matchMedia('(prefers-color-scheme: dark)')
let mode = history.state?.mode || options.get('mode') || 'system'
for (const field of ['face', 'size', 'glass', 'spacing', 'motion', 'glassTone']) {
  if (options.has(field)) preference[field] = options.get(field)
}
for (const [field, min, max, unit] of [
  ['blur', 4, 40, 'px'],
  ['light', 85, 115, '%'],
  ['contrast', 90, 120, '%'],
  ['opacity', 15, 75, '%'],
]) {
  const value = Number(options.get(field))
  if (Number.isInteger(value) && value >= min && value <= max)
    document.documentElement.style.setProperty('--glass-' + field, value + unit)
}

function usePreference() {
  preference.theme = mode === 'tinted' || (mode !== 'clear' && system.matches) ? 'tinted' : 'clear'
  document.querySelector('#automatic')?.setAttribute('aria-pressed', String(mode === 'system'))
}

function choose(next) {
  mode = next
  usePreference()
  history.replaceState({ mode }, '')
}
usePreference()
system.addEventListener('change', usePreference)

document.addEventListener('DOMContentLoaded', () => {
  document.querySelector('#mode').addEventListener('click', () => {
    choose(preference.theme === 'tinted' ? 'clear' : 'tinted')
  })
  const automatic = document.createElement('button')
  automatic.type = 'button'
  automatic.id = 'automatic'
  automatic.textContent = 'Otomatis'
  automatic.addEventListener('click', () => choose('system'))
  document.querySelector('#mode').after(automatic)
  usePreference()
  document.querySelector('#print').addEventListener('click', () => window.print())
})

const preference = document.documentElement
const system = matchMedia('(prefers-color-scheme: dark)')

function usePreference() {
  try {
    const mode = localStorage.getItem('teamour.mode')
    preference.dataset.theme =
      mode === 'tinted' || (mode !== 'clear' && system.matches) ? 'tinted' : 'clear'
  } catch {
    preference.dataset.theme = system.matches ? 'tinted' : 'clear'
  }
}
usePreference()
system.addEventListener('change', usePreference)
window.addEventListener('storage', (event) => {
  if (event.key === 'teamour.mode') usePreference()
})

document.addEventListener('DOMContentLoaded', () => {
  document.querySelector('#mode').addEventListener('click', () => {
    const mode=preference.dataset.theme === 'tinted' ? 'clear' : 'tinted'
    try{localStorage.setItem('teamour.mode',mode)}catch{}
    preference.dataset.theme=mode
  })
  const automatic=document.createElement('button')
  automatic.type='button'
  automatic.textContent='Otomatis'
  automatic.addEventListener('click',()=>{
    try{localStorage.setItem('teamour.mode','system')}catch{}
    usePreference()
  })
  document.querySelector('#mode').after(automatic)
  document.querySelector('#print').addEventListener('click', () => window.print())
})

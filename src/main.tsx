import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/inter'
import './styles/base.css'
import { Application } from './Application'
import { shared } from './shared'
import { SharedAccess } from './SharedAccess'
import { GlassLens } from './GlassLens'
import './styles/lens.css'
import { trackGlass } from './reflection'
import { installDropdowns } from './dropdowns'
import './styles/dropdowns.css'
const releaseReflection = trackGlass()
const releaseDropdowns = installDropdowns()
if (import.meta.hot) import.meta.hot.dispose(releaseReflection)
if (import.meta.hot) import.meta.hot.dispose(releaseDropdowns)
createRoot(document.getElementById('root')!).render(
  <>
    <GlassLens />
    {shared ? (
      <SharedAccess>{(s) => <Application key={s.userId} remote={s} />}</SharedAccess>
    ) : (
      <Application />
    )}
  </>,
)

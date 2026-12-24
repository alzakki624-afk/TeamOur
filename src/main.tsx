import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/inter'
import './styles/base.css'
import { Application } from './Application'
import { shared } from './shared'
import { RegistrationCue } from './access/RegistrationCue'
import { SharedAccess } from './access/SharedAccess'
import { GlassLens } from './display/GlassLens'
import './styles/lens.css'
import { trackGlass } from './display/reflection'
import { installDropdowns } from './dropdowns'
import './styles/dropdowns.css'
import './styles/perceptual.css'

const releaseReflection = trackGlass()
const releaseDropdowns = installDropdowns()
if (import.meta.hot) import.meta.hot.dispose(releaseReflection)
if (import.meta.hot) import.meta.hot.dispose(releaseDropdowns)
createRoot(document.getElementById('root')!).render(
  <>
    <GlassLens />
    <RegistrationCue />
    {shared ? (
      <SharedAccess>
        {(s) => <Application key={JSON.stringify([s.userId, s.data.spaces[0]?.id])} remote={s} />}
      </SharedAccess>
    ) : (
      <Application />
    )}
  </>,
)

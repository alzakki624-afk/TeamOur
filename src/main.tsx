import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans'
import './styles/base.css'
import { Application } from './Application'
import { shared } from './shared'
import { SharedAccess } from './SharedAccess'
createRoot(document.getElementById('root')!).render(
  shared ? (
    <SharedAccess>{(s) => <Application key={s.userId} remote={s} />}</SharedAccess>
  ) : (
    <Application />
  ),
)

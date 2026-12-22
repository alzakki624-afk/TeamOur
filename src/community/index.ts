import { lazy } from 'react'
import './community.css'

export const Team = lazy(() => import('./Team').then(({ Team }) => ({ default: Team })))
export const Workspace = lazy(() =>
  import('./Workspace').then(({ Workspace }) => ({ default: Workspace })),
)
export { Activity, Notifications } from './Events'
export { Settings, ModePicker, ProfilePage } from './Settings'

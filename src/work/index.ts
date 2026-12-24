import { lazy } from 'react'
import './work.css'
export { Projects, ProjectDetail } from './Projects'
export { MyTasks } from './Board'
export const EvidenceCenter = lazy(() =>
  import('./Evidence').then(({ EvidenceCenter }) => ({ default: EvidenceCenter })),
)
export { WorkSheet } from './WorkSheet'

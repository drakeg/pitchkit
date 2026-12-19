import { lazy } from 'react'
import App from './App.jsx'

const Generator = lazy(() => import('./pitch/Generator.jsx'))
const PitchView = lazy(() => import('./pitch/PitchView.jsx'))

export default function Routes({ path }) {
  const slug = path.match(/^\/p\/([a-f0-9]{32})\/?$/)?.[1]
  if (slug) return <PitchView slug={slug} />
  if (path.replace(/\/$/, '') === '/app') return <Generator />
  return <App />
}

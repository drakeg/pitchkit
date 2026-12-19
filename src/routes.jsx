import { lazy } from 'react'
import App from './App.jsx'

const Generator = lazy(() => import('./pitch/Generator.jsx'))
const PitchView = lazy(() => import('./pitch/PitchView.jsx'))
const Login = lazy(() => import('./auth/Login.jsx'))
const Setup = lazy(() => import('./auth/Setup.jsx'))
const Tracker = lazy(() => import('./tracker/Tracker.jsx'))

export default function Routes({ path }) {
  const slug = path.match(/^\/p\/([a-f0-9]{32})\/?$/)?.[1]
  if (slug) return <PitchView slug={slug} />
  const page = { '/app': Generator, '/login': Login, '/setup': Setup, '/tracker': Tracker }[path.replace(/\/$/, '')]
  if (page) { const Page = page; return <Page /> }
  return <App />
}

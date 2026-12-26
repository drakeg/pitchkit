import { lazy } from 'react'
import App from './App.jsx'
import { selfHosted } from './lib/config'

const Generator = lazy(() => import('./pitch/Generator.jsx'))
const PitchView = lazy(() => import('./pitch/PitchView.jsx'))
const Login = lazy(() => import('./auth/Login.jsx'))
const Forgot = lazy(() => import('./auth/Forgot.jsx'))
const Reset = lazy(() => import('./auth/Reset.jsx'))
const Setup = lazy(() => import('./auth/Setup.jsx'))
const Tracker = lazy(() => import('./tracker/Tracker.jsx'))
const Discover = lazy(() => import('./discover/Discover.jsx'))
const Site = lazy(() => import('./admin/Site.jsx'))
const Billing = lazy(() => import('./billing/Billing.jsx'))
const Team = lazy(() => import('./team/Team.jsx'))
const Join = lazy(() => import('./team/Join.jsx'))

export default function Routes({ path }) {
  const slug = path.match(/^\/p\/([a-f0-9]{32})\/?$/)?.[1]
  if (slug) return <PitchView slug={slug} />
  const invite = path.match(/^\/join\/([a-f0-9]{32})\/?$/)?.[1]
  if (invite) return <Join token={invite} />
  const page = { '/app': Generator, '/login': Login, '/forgot': Forgot, '/reset': Reset, '/setup': Setup, '/admin': Site, '/tracker': Tracker, '/discover': Discover, '/billing': Billing, '/team': Team }[path.replace(/\/$/, '')]
  if (page) { const Page = page; return <Page /> }
  // The landing page sells the hosted plans; a self-hosted copy opens on the builder.
  return selfHosted ? <Generator /> : <App />
}

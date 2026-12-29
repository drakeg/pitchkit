import { lazy, useEffect, useRef } from 'react'
import App from './App.jsx'
import { EmailLink, LoginPage, NoResetEmail } from './auth/EmailLink'
import { rememberNext, takeNext } from './auth/next'
import { useSiteLook } from './brand/look'
import { emailLinks, selfHosted } from './lib/config'
import { supabase } from './lib/supabase'
import { RequireAuth, navigate, starterRoute, useAuth, usePath } from './starter'
import { config } from './starter.config'

const Generator = lazy(() => import('./pitch/Generator.jsx'))
const PitchView = lazy(() => import('./pitch/PitchView.jsx'))
const Tracker = lazy(() => import('./tracker/Tracker.jsx'))
const Discover = lazy(() => import('./discover/Discover.jsx'))
const Site = lazy(() => import('./admin/Site.jsx'))
const Billing = lazy(() => import('./billing/Billing.jsx'))
const Team = lazy(() => import('./team/Team.jsx'))
const Join = lazy(() => import('./team/Join.jsx'))
const Privacy = lazy(() => import('./Privacy.jsx'))

const OPEN = { '/app': Generator, '/discover': Discover, '/privacy': Privacy, '/login/link': EmailLink }
const SIGNED_IN = { '/tracker': Tracker, '/billing': Billing, '/team': Team }
const adminPages = [{ to: '/admin/site', label: 'Branding and billing', Page: Site }]

function pageFor(path) {
  const slug = path.match(/^\/p\/([a-f0-9]{32})$/)?.[1]
  if (slug) return <PitchView slug={slug} />
  const invite = path.match(/^\/join\/([a-f0-9]{32})$/)?.[1]
  if (invite) return <Join token={invite} />
  if (OPEN[path]) { const Page = OPEN[path]; return <Page /> }
  if (SIGNED_IN[path]) { const Page = SIGNED_IN[path]; return <RequireAuth><Page /></RequireAuth> }
  // The landing page sells the hosted plans; a self-hosted copy opens on the builder.
  return selfHosted ? <Generator /> : <App />
}

export default function Routes() {
  const path = usePath()
  const { session } = useAuth()
  const title = useRef(document.title)
  useSiteLook()

  const auth = path === '/login' ? <LoginPage />
    : path === '/reset' && !emailLinks ? <NoResetEmail />
    : starterRoute(path, { adminPages })
  const isAuth = auth !== null
  // Starter pages set their own title; put the site's back on the others.
  useEffect(() => { if (!isAuth) document.title = title.current }, [isAuth])

  useEffect(() => {
    rememberNext(path, window.location.search)
    if (path === '/forgot') navigate('/reset', { replace: true }) // the address before the starter
  }, [path])
  useEffect(() => {
    if (!session || path !== config.appPath) return
    const next = takeNext()
    if (next) navigate(next, { replace: true })
  }, [session, path])

  // A new password signs out whoever else was using the old one.
  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'USER_UPDATED') setTimeout(() => supabase.auth.signOut({ scope: 'others' }), 0)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  return auth ?? pageFor(path)
}

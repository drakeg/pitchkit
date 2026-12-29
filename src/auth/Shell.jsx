import { signOut, useSession } from './session'
import { usePlan } from '../billing/store'
import { BrandMark, Footer } from '../brand/Brand'
import { brandVars } from '../brand/model'
import { useEffect } from 'react'
import { discovery, selfHosted } from '../lib/config'
import { clearDraft } from '../pitch/draft'
import { useMyBrand, useSite } from '../brand/store'

// `brand` overrides the signed-in user's own department (an invite shows the inviting team).
export default function Shell({ children, brand: override }) {
  const session = useSession()
  const [plan] = usePlan(session)
  const mine = useMyBrand(session)
  const site = useSite()
  const brand = override ?? mine.brand ?? site?.brand
  // A fresh self-hosted install starts with its administrator, whichever page is opened first.
  const toSetup = selfHosted && site?.needs_setup && window.location.pathname.replace(/\/$/, '') !== '/setup'
  useEffect(() => { if (toSetup) window.location.replace('/setup') }, [toSetup])
  return (
    <main className="wrap app-page" style={brandVars(brand)}>
      <nav className={`app-nav no-print${brand ? ' branded' : ''}`}>
        <a href="/" className="brand" style={!brand && !site ? { visibility: 'hidden' } : undefined}><BrandMark brand={brand} /></a>
        <span className="app-nav-links">
          <a href="/app">New pitch</a>
          {discovery && <a href="/discover">Find businesses</a>}
          {session && <a href="/tracker">Tracker</a>}
          {session && (plan?.team?.role === 'owner' || mine.can_create_team) && <a href="/team">Team</a>}
          {session && mine.is_admin && <a href="/admin">Admin</a>}
          {session && plan?.billing_enabled && <a href="/billing">Plan</a>}
          {session === null && <a href={`/login?next=${encodeURIComponent(window.location.pathname)}`}>Sign in</a>}
          {session && <button className="linkish" onClick={() => signOut().then(() => { clearDraft(); window.location.href = '/' })}>Sign out</button>}
        </span>
      </nav>
      {children}
      <Footer />
    </main>
  )
}

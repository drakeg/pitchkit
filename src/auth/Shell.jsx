import { signOut, useSession } from './session'
import { usePlan } from '../billing/store'
import { BrandMark, Footer } from '../brand/Brand'
import { brandVars } from '../brand/model'
import { useMyBrand } from '../brand/store'

// `brand` overrides the signed-in user's own department (an invite shows the inviting team).
export default function Shell({ children, brand: override }) {
  const session = useSession()
  const [plan] = usePlan(session)
  const mine = useMyBrand(session)
  const brand = override ?? mine.brand
  return (
    <main className="wrap app-page" style={brandVars(brand)}>
      <nav className={`app-nav no-print${brand ? ' branded' : ''}`}>
        <a href="/" className="brand"><BrandMark brand={brand} /></a>
        <span className="app-nav-links">
          <a href="/app">New pitch</a>
          {session && <a href="/tracker">Tracker</a>}
          {session && (plan?.team?.role === 'owner' || mine.can_create_team) && <a href="/team">Team</a>}
          {session && plan?.billing_enabled && <a href="/billing">Plan</a>}
          {session === null && <a href={`/login?next=${encodeURIComponent(window.location.pathname)}`}>Sign in</a>}
          {session && <button className="linkish" onClick={() => signOut().then(() => { window.location.href = '/' })}>Sign out</button>}
        </span>
      </nav>
      {children}
      <Footer />
    </main>
  )
}

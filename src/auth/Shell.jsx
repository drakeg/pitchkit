import { signOut, useSession } from './session'
import { usePlan } from '../billing/store'

export default function Shell({ children }) {
  const session = useSession()
  const [plan] = usePlan(session)
  return (
    <main className="wrap app-page">
      <nav className="app-nav no-print">
        <a href="/" className="brand"><img src="/logo.svg" alt="" width="28" height="28" />PitchKit</a>
        <span className="app-nav-links">
          <a href="/app">New pitch</a>
          {session && <a href="/tracker">Tracker</a>}
          {session && plan?.team?.role === 'owner' && <a href="/team">Team</a>}
          {session && plan?.billing_enabled && <a href="/billing">Plan</a>}
          {session === null && <a href={`/login?next=${encodeURIComponent(window.location.pathname)}`}>Sign in</a>}
          {session && <button className="linkish" onClick={() => signOut().then(() => { window.location.href = '/' })}>Sign out</button>}
        </span>
      </nav>
      {children}
    </main>
  )
}

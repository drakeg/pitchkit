import Admin from './Admin'
import { Login, OpenLink, RequireAuth, Reset, Setup, Signup } from './AuthPages'

// Returns the starter's page for a path, or null so the app can handle it.
export function starterRoute(path, { adminPages } = {}) {
  if (path === '/signup') return <Signup />
  if (path === '/login') return <Login />
  if (path === '/reset') return <Reset />
  if (path === '/link') return <OpenLink />
  if (path === '/setup') return <Setup />
  if (path === '/admin' || path.startsWith('/admin/')) return <RequireAuth><Admin path={path} extraPages={adminPages} /></RequireAuth>
  return null
}

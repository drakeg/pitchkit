// The browser's only way to the server: our own API on this site's address (server/app.js).
// The session is an HttpOnly cookie, so there is no token here to steal or store.
export async function call(method, path, body) {
  let res
  try {
    res = await fetch(`/api/${path}`, {
      method, credentials: 'same-origin', keepalive: method === 'POST' && path.startsWith('add/'),
      ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    })
  } catch { return { data: null, error: { code: 'network', message: 'No connection. Please try again.' } } }
  const data = await res.json().catch(() => null)
  if (res.ok && res.headers.get('content-type')?.includes('json')) return { data, error: null }
  return { data: null, error: { status: res.status, code: data?.code, message: data?.message ?? data?.error ?? 'Something went wrong. Please try again.' } }
}

export const rpc = (name, args = {}) => call('POST', `rpc/${name}`, args)
export const add = (table, row) => call('POST', `add/${table}`, row)

// ---------- who is signed in ----------
// { user: { id, email }, recovery } or null. Asked once per page, and again when another tab changes it.
let current
const listeners = new Set()
const tabs = 'BroadcastChannel' in globalThis ? new BroadcastChannel('pk-session') : null
const load = () => (current = call('GET', 'auth/session').then((r) => r.data))
const tell = async () => { const s = await current; listeners.forEach((fn) => fn(s)) }
if (tabs) tabs.onmessage = () => { load(); tell() }

export const getSession = () => current ?? load()
export function onSession(fn) { listeners.add(fn); return () => listeners.delete(fn) }

async function act(action, body = {}) {
  const r = await call('POST', `auth/${action}`, body)
  if (!r.error && (r.data.user || action === 'signout')) {
    current = Promise.resolve(r.data.user ? { user: r.data.user, recovery: r.data.recovery } : null)
    await tell()
    tabs?.postMessage(action)
  }
  return r
}
export const auth = {
  signUp: (body) => act('signup', body),
  signIn: (email, password) => act('signin', { email, password }),
  signOut: () => act('signout'),
  sendLink: (email, next) => act('link', { email, next }),
  recover: (email) => act('recover', { email }),
  resend: (email, next) => act('resend', { email, next }),
  verify: (token) => act('verify', { token }),
  setPassword: (password) => act('password', { password }),
}

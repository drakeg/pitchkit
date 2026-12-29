// The starter sends new accounts to the app's front page, and a confirmation link can open
// in another tab. Remember where someone was headed (an invite, a half-written pitch) from
// /login?next=... through sign-up, then hand it back once.
import { safeNext } from '../starter/util.js'

const KEY = 'pk_next'
const DAY = 86_400_000
let pending = null

export function rememberNext(path, search, now = Date.now()) {
  const next = safeNext(new URLSearchParams(search).get('next'), null)
  if (path === '/login') pending = next
  if (path !== '/signup' || !(next ?? pending)) return
  try { localStorage.setItem(KEY, JSON.stringify({ next: next ?? pending, at: now })) } catch { /* storage blocked */ }
}

export function takeNext(now = Date.now()) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY))
    localStorage.removeItem(KEY)
    return saved && now - saved.at < DAY ? safeNext(saved.next, null) : null
  } catch { return null }
}

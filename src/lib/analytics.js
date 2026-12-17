import { supabase } from './supabase'

// Privacy-respecting funnel: one anonymous row per tab session with a coarse traffic source.
// No cookies, IPs, user agents or identifiers. Skipped when Do Not Track / GPC is on.
const clean = (s) => (s || '').toLowerCase().replace(/^www\./, '').replace(/[^a-z0-9._-]/g, '').slice(0, 64) || null

export function getRef() {
  try {
    const utm = new URLSearchParams(window.location.search).get('utm_source')
    if (utm) return clean(utm)
    if (!document.referrer) return null
    const host = new URL(document.referrer).hostname
    return host === window.location.hostname ? null : clean(host)
  } catch {
    return null
  }
}

const optedOut = () => navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true

export async function recordVisit() {
  if (!supabase || optedOut()) return
  try {
    if (sessionStorage.getItem('pk_visit')) return
    sessionStorage.setItem('pk_visit', '1')
  } catch { /* storage blocked: still count once per load */ }
  await supabase.from('page_visits').insert({ ref: getRef() })
}

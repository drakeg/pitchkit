// Attribution and an optional A/B variant. No cookies, no IP, no fingerprinting.
// The only thing kept on the device is the variant (localStorage), so a visitor
// sees the same version on every visit.
import { config } from '../starter.config'
import { anonInsert, configured } from './client'
import { cleanTag } from './util'

function readUtm() {
  const p = new URLSearchParams(window.location.search)
  return { source: cleanTag(p.get('utm_source')), medium: cleanTag(p.get('utm_medium')), campaign: cleanTag(p.get('utm_campaign'), 80) }
}

// Read once on load so in-page navigation can't drop it.
export const UTM = readUtm()

const VARIANTS = ['a', 'b']
function pickVariant() {
  const key = `${config.storagePrefix}_variant`
  try {
    const forced = new URLSearchParams(window.location.search).get('variant')
    if (VARIANTS.includes(forced)) return forced
    const saved = localStorage.getItem(key)
    if (VARIANTS.includes(saved)) return saved
    const v = VARIANTS[Math.random() < 0.5 ? 0 : 1]
    localStorage.setItem(key, v)
    return v
  } catch {
    return 'a'
  }
}
export const VARIANT = pickVariant()

const optedOut = () => navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true

// Sent with sign-up. The database trigger copies it into `registrations`.
export function signupMeta(extra = {}) {
  if (optedOut()) return extra
  return { utm_source: UTM.source, utm_medium: UTM.medium, utm_campaign: UTM.campaign, variant: VARIANT, ...extra }
}

// One row per browser session per page. admin_stats() counts views of "/".
export function recordView(path = window.location.pathname) {
  if (!configured || optedOut()) return
  try {
    const key = `${config.storagePrefix}_viewed:${path}`
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
  } catch { /* storage blocked: still count */ }
  anonInsert('page_views', { path: path.slice(0, 40), source: UTM.source, medium: UTM.medium, campaign: UTM.campaign, variant: VARIANT }, { keepalive: true })
    .catch(() => {})
}

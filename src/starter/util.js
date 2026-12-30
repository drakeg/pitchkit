// Pure helpers, kept free of React and browser globals so node --test can run them.

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
export const MIN_PW = 8

// Only allow in-site redirects after sign-in. Browsers read "/\" as "//".
export function safeNext(next, fallback) {
  return next && /^\/(?![/\\])/.test(next) ? next : fallback
}

export const cleanTag = (v, max = 40) =>
  (v || '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max) || null

// WCAG contrast of a #rrggbb color against white. Links and buttons need 4.5 or more.
export function contrastOnWhite(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)
}

// Plain words for sign-in errors.
export function friendly(err) {
  if (['rate_limit', 'link_expired', 'signup_disabled', 'no_email'].includes(err?.code)) return err.message
  const m = (err?.message || '').toLowerCase()
  if (m.includes('invalid login')) return 'That email and password don\'t match an account.'
  if (m.includes('email not confirmed')) return 'Confirm your email first. Check your inbox for the link we sent.'
  if (m.includes('already registered')) return 'An account already uses that email. Sign in or reset your password.'
  if (m.includes('banned')) return 'This account is disabled. Email support if you think that\'s a mistake.'
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many tries. Wait a minute and try again.'
  if (m.includes('password')) return err.message
  return 'Something went wrong. Check your connection and try again.'
}

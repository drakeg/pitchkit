// Runtime settings from /config.js. Self-hosted installs serve their own copy, so one
// built image works at any address without rebuilding.
const runtime = globalThis.__PITCHKIT__ ?? {}

export const selfHosted = runtime.selfHosted === true
export const emailLinks = !selfHosted || runtime.email === true
// Self-hosted installs send reminders and invites themselves once SMTP is set up.
// Until then the UI must not promise any email.
export const emailReminders = emailLinks
// Self-hosted operators can turn off the search near campus, which asks OpenStreetMap's servers.
export const discovery = !selfHosted || runtime.discovery !== false
export const emailInvites = selfHosted && emailLinks

// Self-hosted: the API is on the same address as the page, and the key is only a label.
export const apiUrl = selfHosted ? window.location.origin : import.meta.env.VITE_SUPABASE_URL
export const apiKey = selfHosted ? 'self-hosted' : import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

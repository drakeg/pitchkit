// Runtime settings from /config.js. Self-hosted installs serve their own copy, so one
// built image works at any address without rebuilding.
const runtime = globalThis.__PITCHKIT__ ?? {}

export const selfHosted = runtime.selfHosted === true
export const emailLinks = !selfHosted || runtime.email === true
// Self-hosted installs have no reminder mailer yet, so the UI must not promise one.
export const emailReminders = !selfHosted

// Self-hosted: the API is on the same address as the page, and the key is only a label.
export const apiUrl = selfHosted ? window.location.origin : import.meta.env.VITE_SUPABASE_URL
export const apiKey = selfHosted ? 'self-hosted' : import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

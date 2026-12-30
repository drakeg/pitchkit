// Settings the page needs before it asks the server. Self-hosted installs serve them in
// /config.js, so one image works anywhere; other builds get them from vite.config.js.
/* global __PITCHKIT_BUILD__ */
const runtime = globalThis.__PITCHKIT__ ?? {}
const built = typeof __PITCHKIT_BUILD__ === 'undefined' ? {} : __PITCHKIT_BUILD__

export const selfHosted = runtime.selfHosted === true
const settings = selfHosted ? runtime : built
// The site can send email (SMTP is set up). Until then the UI must not promise any.
export const emailLinks = settings.email === true
export const emailReminders = emailLinks
export const emailInvites = emailLinks
// Operators can turn off the search near campus, which asks OpenStreetMap's servers.
export const discovery = settings.discovery !== false

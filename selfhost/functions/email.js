// Sign-in and password emails in the site's own branding. The auth service fetches these as
// Go templates: {{ .ConfirmationURL }} and friends are filled in there, not here.
import { brandVars, safeLogo } from '../../src/brand/model.js'

const URL_ = '{{ .ConfirmationURL }}'
const KINDS = {
  confirmation: { title: 'Confirm your email address', body: 'Use the button to finish creating your account.', button: 'Confirm email' },
  recovery: { title: 'Set a new password', body: 'Someone asked to reset the password for this account. Use the button to choose a new one.', button: 'Set a new password' },
  magic_link: { title: 'Your sign-in link', body: 'Use the button to sign in. The link works once.', button: 'Sign in' },
  invite: { title: 'You have been invited', body: 'Use the button to accept the invite and create your account.', button: 'Accept invite' },
  email_change: { title: 'Confirm your new email address', body: 'Use the button to change your email address from {{ .Email }} to {{ .NewEmail }}.', button: 'Confirm change' },
  reauthentication: { title: 'Your verification code', body: 'Enter this code to continue:', code: true },
}

// Braces too, or a site name could be read as a template instruction.
const esc = (s) => String(s).replace(/[&<>"'{}]/g, (c) => `&#${c.charCodeAt(0)};`)

export function emailTemplate(kind, brand, site) {
  if (!Object.hasOwn(KINDS, kind)) return null
  const k = KINDS[kind]
  const name = esc(brand?.name || 'PitchKit')
  const vars = { '--accent': '#1e7a3c', '--on-accent': '#ffffff', ...brandVars(brand) }
  const stripe = vars['--brand-stripe'] ?? vars['--accent']
  // Mail apps drop data: images, so the logo is a link to this site.
  const logo = safeLogo(brand?.logo) ? `<img src="${esc(site)}/brand/logo" alt="" height="40" style="height:40px;max-width:160px;vertical-align:middle;margin-right:12px">` : ''
  const action = k.code
    ? '<p style="font-size:28px;font-weight:700;letter-spacing:4px;margin:24px 0">{{ .Token }}</p>'
    : `<p style="margin:24px 0"><a href="${URL_}" style="display:inline-block;padding:12px 22px;border-radius:8px;background:${vars['--accent']};color:${vars['--on-accent']};font-weight:700;text-decoration:none">${k.button}</a></p>
<p style="font-size:13px;color:#55625a">Or open this address:<br><a href="${URL_}" style="color:#55625a;word-break:break-all">${URL_}</a></p>`
  return `<!doctype html>
<html lang="en"><body style="margin:0;padding:24px 12px;background:#fbf9f4;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#17241c">
<div style="max-width:520px;margin:0 auto;padding:28px;background:#ffffff;border-top:6px solid ${stripe};border-radius:8px">
<p style="margin:0 0 20px;font-size:20px;font-weight:700">${logo}${name}</p>
<h1 style="margin:0 0 12px;font-size:22px">${k.title}</h1>
<p style="margin:0">${k.body}</p>
${action}
<p style="margin:24px 0 0;font-size:13px;color:#55625a">If you didn't ask for this, you can ignore this email.<br>${name} · ${esc(site)}</p>
</div></body></html>
`
}

// The stored logo as bytes, or null.
export function logoFile(brand) {
  const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(safeLogo(brand?.logo) ?? '')
  return m && { type: m[1], bytes: Buffer.from(m[2], 'base64') }
}

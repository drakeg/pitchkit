// Sign-in and password emails in the site's own branding.
import { brandVars, safeLogo } from '../src/brand/model.js'

const KINDS = {
  confirm: { title: 'Confirm your email address', body: 'Use the button to finish creating your account.', button: 'Confirm email', life: 'a day' },
  recover: { title: 'Set a new password', body: 'Someone asked to reset the password for this account. Use the button to choose a new one.', button: 'Set a new password', life: 'an hour' },
  link: { title: 'Your sign-in link', body: 'Use the button to sign in.', button: 'Sign in', life: 'an hour' },
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

// { subject, html, text, sender } for one emailed link.
export function linkEmail(kind, url, brand, site) {
  const k = KINDS[kind]
  const sender = brand?.name || 'PitchKit'
  const name = esc(sender)
  const life = `The link works once, within ${k.life}.`
  const vars = { '--accent': '#1e7a3c', '--on-accent': '#ffffff', ...brandVars(brand) }
  const stripe = vars['--brand-stripe'] ?? vars['--accent']
  // Mail apps drop data: images, so the logo is a link to this site.
  const logo = safeLogo(brand?.logo) ? `<img src="${esc(site)}/brand/logo" alt="" height="40" style="height:40px;max-width:160px;vertical-align:middle;margin-right:12px">` : ''
  const href = esc(url)
  const action = `<p style="margin:24px 0"><a href="${href}" style="display:inline-block;padding:12px 22px;border-radius:8px;background:${vars['--accent']};color:${vars['--on-accent']};font-weight:700;text-decoration:none">${k.button}</a></p>
<p style="font-size:13px;color:#55625a">Or open this address:<br><a href="${href}" style="color:#55625a;word-break:break-all">${href}</a></p>`
  const html = `<!doctype html>
<html lang="en"><body style="margin:0;padding:24px 12px;background:#fbf9f4;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#17241c">
<div style="max-width:520px;margin:0 auto;padding:28px;background:#ffffff;border-top:6px solid ${stripe};border-radius:8px">
<p style="margin:0 0 20px;font-size:20px;font-weight:700">${logo}${name}</p>
<h1 style="margin:0 0 12px;font-size:22px">${k.title}</h1>
<p style="margin:0">${k.body} ${life}</p>
${action}
<p style="margin:24px 0 0;font-size:13px;color:#55625a">If you didn't ask for this, you can ignore this email.<br>${name} · ${esc(site)}</p>
</div></body></html>
`
  const text = `${k.title}\n\n${k.body} ${life}\n\n${url}\n\nIf you didn't ask for this, you can ignore this email.\n${sender} · ${site}\n`
  return { subject: `${k.title} · ${sender}`.replace(/[\r\n]+/g, ' '), html, text, sender }
}

// The stored logo as bytes, or null.
export function logoFile(brand) {
  const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(safeLogo(brand?.logo) ?? '')
  return m && { type: m[1], bytes: Buffer.from(m[2], 'base64') }
}

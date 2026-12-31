// Outgoing mail over SMTP. Any mail server works; without one the app runs and sends nothing.
import nodemailer from 'nodemailer'

export const mailReady = (env) => Boolean(env.SMTP_HOST && env.SMTP_FROM)

export function createMailer(env) {
  const port = Number(env.SMTP_PORT || 587)
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST, port, secure: port === 465,
    requireTLS: Boolean(env.SMTP_USER) && port !== 465, // never send a password in the clear
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 60_000,
  })
  return async ({ to, subject, text, html, sender }) => {
    // An object, so an odd address can't be read as a list of recipients.
    await transport.sendMail({ from: { name: sender || env.SMTP_SENDER_NAME || 'PitchKit', address: env.SMTP_FROM }, to: { name: '', address: to }, subject, text, html, headers: { 'Auto-Submitted': 'auto-generated' } })
  }
}

// Mail server replies can quote addresses, so log only codes for those.
export const reason = (e) => e.responseCode || e.command ? `mail server error ${e.code ?? ''} ${e.responseCode ?? ''}`.trim() : `${e.code ?? ''} ${e.code ? '' : e.message}`.trim()

// Self-hosted mailer: roster invites every minute, follow-up reminders once a day.
//   node index.js                 run forever (the compose service)
//   node index.js --now           send everything due now, then exit
//   node index.js --test <email>  send one test message, then exit
import { createHmac } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import nodemailer from 'nodemailer'
import { sendInvites, sendReminders } from './run.js'
import { createSchedule, parseTime } from './schedule.js'

const env = process.env
const log = (...a) => console.log(new Date().toISOString(), ...a)
// Mail server replies can quote addresses, so log only codes for those.
const reason = (e) => e.responseCode || e.command ? `mail server error ${e.code ?? ''} ${e.responseCode ?? ''}`.trim() : `${e.cause?.code ?? e.code ?? ''} ${e.message}`.trim()
const alive = () => writeFileSync('/tmp/mailer-alive', '')

for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0))

const [flag, address] = process.argv.slice(2)
if (!env.SMTP_HOST || !env.SMTP_FROM) {
  if (flag) { console.error('Set SMTP_HOST and SMTP_FROM in .env first.'); process.exit(1) }
  log(env.SMTP_HOST ? 'SMTP_FROM is empty: no email will be sent' : 'SMTP is not set up: no email will be sent')
  for (;;) { alive(); await sleep(60_000) }
}

const port = Number(env.SMTP_PORT || 587)
const transport = nodemailer.createTransport({
  host: env.SMTP_HOST, port, secure: port === 465,
  requireTLS: Boolean(env.SMTP_USER) && port !== 465, // never send a password in the clear
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 60_000,
})
const from = { name: env.SMTP_SENDER_NAME || 'PitchKit', address: env.SMTP_FROM }
async function send({ to, subject, text }) {
  alive()
  // An object, so an odd address can't be read as a list of recipients.
  await transport.sendMail({ from, to: { name: '', address: to }, subject, text, headers: { 'Auto-Submitted': 'auto-generated' } })
}

if (flag === '--test') {
  if (!address) { console.error('usage: node index.js --test <email>'); process.exit(2) }
  try {
    await send({ to: address, subject: 'PitchKit test email', text: `Email from ${env.SITE_URL} is working.` })
    console.log('Sent.'); process.exit(0)
  } catch (e) { console.error(`Not sent: ${e.message}`); process.exit(1) }
}

const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url')
function serviceToken() {
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role: 'service_role', exp: Math.floor(Date.now() / 1000) + 60 })}`
  return `${body}.${createHmac('sha256', env.JWT_SECRET).update(body).digest('base64url')}`
}
async function rpc(name, args) {
  const res = await fetch(`${env.REST_URL}/rpc/${name}`, {
    method: 'POST', signal: AbortSignal.timeout(30_000), body: JSON.stringify(args),
    headers: { Authorization: `Bearer ${serviceToken()}`, 'Content-Type': 'application/json' },
  })
  if (!res.ok) throw new Error(`${name} answered ${res.status}`)
  const text = await res.text()
  return text ? JSON.parse(text) : null
}
const deps = { rpc, send, site: env.SITE_URL }

if (flag === '--now') {
  try {
    const result = { invites: await sendInvites(deps), reminders: await sendReminders(deps) }
    console.log(JSON.stringify(result)); process.exit(0)
  } catch (e) { console.error(reason(e)); process.exit(1) }
}

const time = parseTime(env.REMINDER_TIME || '09:00'); const tz = env.REMINDER_TZ || 'UTC'
const schedule = createSchedule({ time, tz })
log(`mailer ready: reminders daily at ${time} ${tz}`)
for (;;) {
  alive()
  try {
    const n = await sendInvites(deps)
    if (n.sent || n.failed) log('invites', JSON.stringify(n))
  } catch (e) { log('invites stopped:', reason(e)) }
  const now = new Date()
  if (schedule.due(now)) {
    try { log('reminders', JSON.stringify(await sendReminders(deps))); schedule.finished(now, true) }
    catch (e) { log('reminders stopped, retrying in an hour:', reason(e)); schedule.finished(now, false) }
  }
  await sleep(60_000)
}

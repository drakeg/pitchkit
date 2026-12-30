// Runs the API on any machine with Node 22+, with the timed jobs: roster invites every
// minute, reminders and the Stripe check once a day.
//   node server/index.js                 the service
//   node server/index.js --now           send all mail due now, then exit
//   node server/index.js --test <email>  send one test message, then exit
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { reason } from './mail.js'
import { createDaily, createSchedule, parseTime } from './schedule.js'
import { setup } from './setup.js'

const env = process.env
const log = (...a) => console.log(new Date().toISOString(), ...a)
const app = setup(env)

const [flag, address] = process.argv.slice(2)
if (flag) {
  if (!app.send) { console.error('Set SMTP_HOST and SMTP_FROM first.'); process.exit(1) }
  if (flag === '--test' && !address) { console.error('usage: node server/index.js --test <email>'); process.exit(2) }
  try {
    if (flag === '--test') { await app.send({ to: address, subject: 'PitchKit test email', text: `Email from ${app.site} is working.` }); console.log('Sent.') }
    else console.log(JSON.stringify({ invites: await app.jobs.invites(), reminders: await app.jobs.reminders() }))
    process.exit(0)
  } catch (e) { console.error(flag === '--test' ? `Not sent: ${e.message}` : reason(e)); process.exit(1) }
}

const server = createServer(async (req, res) => {
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Readable.toWeb(req)
  const out = await app.handle(new Request(`http://localhost${req.url}`, { method: req.method, headers: Object.entries(req.headers).flatMap(([k, v]) => [v].flat().map((x) => [k, x])), body, duplex: 'half' }))
  res.writeHead(out.status, [...out.headers].flat())
  res.end(Buffer.from(await out.arrayBuffer()))
})
server.on('error', (e) => { console.error(e.message); process.exit(1) })
server.listen(Number(env.PORT || 8000), env.HOST || undefined, () => log(`api ready; email: ${app.send ? 'on' : 'off'}; billing: ${app.cfg.error ?? 'configured'}`))

const daily = []
if (app.resync) daily.push(createDaily({ name: 'stripe check', schedule: createSchedule({ time: '00:00', tz: 'UTC' }), job: app.resync, ok: (n) => n.failed === 0, log, reason: (e) => `${e.type ?? ''} ${e.code ?? ''}` }))
if (app.jobs) {
  const time = parseTime(env.REMINDER_TIME || '09:00'); const tz = env.REMINDER_TZ || 'UTC'
  daily.push(createDaily({ name: 'reminders', schedule: createSchedule({ time, tz }), job: app.jobs.reminders, log, reason }))
  log(`mailer ready: reminders daily at ${time} ${tz}`)
}
let sending = false
async function tick() {
  daily.forEach((run) => run())
  if (!app.jobs || sending) return
  sending = true
  try { const n = await app.jobs.invites(); if (n.sent || n.failed) log('invites', JSON.stringify(n)) } catch (e) { log('invites stopped:', reason(e)) } finally { sending = false }
}
tick(); setInterval(tick, 60_000).unref()
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5_000).unref() })

// When to run a daily job (reminders, the Stripe re-sync), in a given time zone.
const parts = (now, tz) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
}).formatToParts(now).map((p) => [p.type, p.value]))

export const RETRY_MS = 60 * 60 * 1000

export function parseTime(text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text)
  if (!m || +m[1] > 23 || +m[2] > 59) throw new Error(`REMINDER_TIME must look like 09:00, not "${text}"`)
  return `${m[1].padStart(2, '0')}:${m[2]}`
}

// Call often. True once a day from `time` on (so a machine that was off catches up),
// and hourly after a run the mail server cut short.
export function createSchedule({ time, tz }) {
  parts(new Date(), tz) // throws on an unknown time zone
  let doneOn = null, retryAt = 0
  const today = (now) => { const p = parts(now, tz); return { date: `${p.year}-${p.month}-${p.day}`, clock: `${p.hour}:${p.minute}` } }
  return {
    due(now) { const t = today(now); return t.clock >= time && t.date !== doneOn && now.getTime() >= retryAt },
    finished(now, ok) { if (ok) doneOn = today(now).date; else retryAt = now.getTime() + RETRY_MS },
  }
}

// Runs a job when its schedule says so, one at a time. Call the result often.
export function createDaily({ name, schedule, job, ok = () => true, log = console.log, reason = (e) => e.code ?? e.message }) {
  let running = false
  return async function run(now = new Date()) {
    if (running || !schedule.due(now)) return
    running = true
    try {
      const n = await job()
      log(name, JSON.stringify(n))
      schedule.finished(now, ok(n))
    } catch (e) {
      log(`${name} stopped, retrying in an hour:`, reason(e))
      schedule.finished(now, false)
    } finally { running = false }
  }
}

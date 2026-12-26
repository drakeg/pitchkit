import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sendInvites, sendReminders } from './run.js'
import { createSchedule, parseTime, RETRY_MS } from '../lib/schedule.js'

const site = 'https://x.test'
const refusal = (command, responseCode, response) => Object.assign(new Error('no'), { command, responseCode, response })
const bad = () => refusal('RCPT TO', 550, '550 5.1.1 no such user')
const row = (id, day = 4) => ({ prospect_id: id, day, email: `u${id}@x.test`, business_name: `Biz ${id}`, pitch_slug: null })

function reminderDb(rows) {
  const marked = []
  return { marked, rpc: async (name, a) => {
    if (name === 'due_reminders') return rows.filter((r) => !marked.includes(r.prospect_id)).slice(0, 500)
    if (name === 'reminder_brands') return a.p_ids.map((id) => ({ prospect_id: id, brand: id === 1 ? 'State' : null }))
    if (name === 'mark_reminder_sent') { marked.push(a.p_prospect_id); return null }
    throw new Error(name)
  } }
}
const failing = (errors) => { const out = []; return { out, send: async (m) => { const e = errors[m.to]; if (e) throw e; out.push(m) } } }

test('reminders: each is sent once and marked, with the brand in the footer', async () => {
  const db = reminderDb([row(1), row(2, 10)]); const mail = failing({})
  assert.deepEqual(await sendReminders({ ...db, ...mail, site }), { due: 2, sent: 2, failed: 0 })
  assert.deepEqual(db.marked, [1, 2])
  assert.match(mail.out[0].text, /State · PitchKit$/)
  assert.deepEqual(await sendReminders({ ...db, ...mail, site }), { due: 0, sent: 0, failed: 0 })
})

test('reminders: more than one batch of 500 goes out in one run', async () => {
  const db = reminderDb(Array.from({ length: 501 }, (_, i) => row(i + 1)))
  assert.equal((await sendReminders({ ...db, ...failing({}), site })).sent, 501)
})

test('reminders: a bad address is dropped, a refused message waits, others still go out', async () => {
  const db = reminderDb([row(1), row(2), row(3)])
  const mail = failing({ 'u1@x.test': bad(), 'u2@x.test': refusal('RCPT TO', 554, '554 5.7.1 relay access denied') })
  assert.deepEqual(await sendReminders({ ...db, ...mail, site }), { due: 3, sent: 1, failed: 2 })
  assert.deepEqual(db.marked, [1, 3])
})

test('reminders: an unreachable mail server stops the run and marks nothing', async () => {
  const db = reminderDb([row(1)])
  const mail = failing({ 'u1@x.test': Object.assign(new Error('down'), { code: 'ECONNECTION', command: 'CONN' }) })
  await assert.rejects(sendReminders({ ...db, ...mail, site }))
  assert.deepEqual(db.marked, [])
})

test('invites: sent and refused ones are finished, a temporary failure is left to retry', async () => {
  const queue = [1, 2, 3].map((id) => ({ member_id: id, email: `m${id}@x.test`, token: 'a'.repeat(32), team: 'State' }))
  const finished = []
  const rpc = async (name, a) => name === 'claim_invite_emails' ? queue.splice(0, a.p_limit) : void finished.push([a.p_member_id, a.p_sent])
  const mail = failing({ 'm2@x.test': bad(), 'm3@x.test': refusal('RCPT TO', 451, '451 4.7.1 greylisted') })
  assert.deepEqual(await sendInvites({ rpc, ...mail, site }), { sent: 1, failed: 2 })
  assert.deepEqual(finished, [[1, true], [2, false]])
  assert.ok(mail.out[0].text.includes(`https://x.test/join/${'a'.repeat(32)}`))
})

test('schedule: once a day in the operator time zone, catching up after downtime', () => {
  const s = createSchedule({ time: '09:00', tz: 'America/New_York' })
  assert.equal(s.due(new Date('2026-12-25T13:59:00Z')), false) // 08:59
  const nine = new Date('2026-12-25T14:00:00Z')
  assert.equal(s.due(nine), true)
  s.finished(nine, true)
  assert.equal(s.due(new Date('2026-12-26T04:59:00Z')), false) // still the 25th there
  assert.equal(s.due(new Date('2026-12-26T20:00:00Z')), true)
})

test('schedule: a failed run is retried after an hour', () => {
  const s = createSchedule({ time: '00:00', tz: 'UTC' }); const now = new Date('2026-12-25T10:00:00Z')
  s.finished(now, false)
  assert.equal(s.due(new Date(now.getTime() + RETRY_MS - 1)), false)
  assert.equal(s.due(new Date(now.getTime() + RETRY_MS)), true)
})

test('settings: bad times and zones are rejected at start', () => {
  assert.equal(parseTime('7:30'), '07:30')
  for (const t of ['24:00', '9', '09:60', '']) assert.throws(() => parseTime(t))
  assert.throws(() => createSchedule({ time: '09:00', tz: 'Mars/Base' }))
})

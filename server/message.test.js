import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reminderEmail } from './message.js'

test('day 4 email names the business and links pitch + tracker', () => {
  const m = reminderEmail({ day: 4, business_name: "Tony's Pizza", pitch_slug: 'a'.repeat(32) }, 'https://x.test')
  assert.match(m.subject, /^Day 4: .*Tony's Pizza/)
  assert.ok(m.text.includes(`https://x.test/p/${'a'.repeat(32)}`))
  assert.ok(m.text.includes('https://x.test/tracker'))
})

test('day 10 email works without a saved pitch', () => {
  const m = reminderEmail({ day: 10, business_name: 'Gym', pitch_slug: null }, 'https://x.test')
  assert.match(m.subject, /^Day 10/)
  assert.ok(!m.text.includes('/p/'))
})

test('department name replaces the default footer', () => {
  const m = reminderEmail({ day: 4, business_name: 'Gym', pitch_slug: null, brand: 'State Athletics' }, 'https://x.test')
  assert.match(m.text, /State Athletics · PitchKit$/)
})

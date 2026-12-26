import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isPro, parseEmails, planSummary, priceText, saveGate } from './model.js'

const free = { billing_enabled: true, plan: 'free', has_pro: false, pitches_used: 0, pitch_limit: 1, subscription: null, team: null }
const sub = { plan: 'pro', status: 'active', live: true, current_period_end: '2027-01-15T12:00:00Z', cancel_at_period_end: false }

test('saveGate: sign in, then one free pitch, then upgrade', () => {
  assert.equal(saveGate(free, false), 'signin')
  assert.equal(saveGate(free, true), 'ok')
  assert.equal(saveGate({ ...free, pitches_used: 1 }, true), 'upgrade')
  assert.equal(saveGate({ ...free, has_pro: true, pitches_used: 40, pitch_limit: null }, true), 'ok')
})

test('billing off or plan not loaded leaves the UI open', () => {
  assert.equal(saveGate({ ...free, billing_enabled: false }, false), 'ok')
  assert.equal(saveGate(null, false), 'ok')
  assert.equal(isPro(null), true)
  assert.equal(isPro(free), false)
})

test('planSummary covers renewing, canceled, failed payment, team and free', () => {
  assert.match(planSummary({ ...free, subscription: sub }), /Renews January 15, 2027/)
  assert.match(planSummary({ ...free, subscription: { ...sub, cancel_at_period_end: true } }), /keep access until January 15/)
  assert.match(planSummary({ ...free, subscription: { ...sub, status: 'past_due' } }), /payment failed/)
  assert.match(planSummary({ ...free, plan: 'team', team: { name: 'Wartburg', role: 'athlete' } }), /Covered by Wartburg/)
  assert.equal(planSummary({ ...free, pitches_used: 1 }), '1 of 1 free pitch used.')
})

test('parseEmails accepts pasted rosters, dedupes and reports bad addresses', () => {
  const r = parseEmails('Jake Dolan <Jake@school.edu>, amy@school.edu; jake@school.edu\nbad@nodot')
  assert.deepEqual(r, { emails: ['jake@school.edu', 'amy@school.edu'], invalid: ['bad@nodot'] })
})

test('priceText shows what the site really charges, or nothing', () => {
  const p = { amount: 1500, currency: 'usd', interval: 'month', usable: true }
  assert.equal(priceText(p), '$15 a month')
  assert.equal(priceText({ ...p, amount: 250000, interval: 'year' }), '$2,500 a year')
  assert.equal(priceText({ ...p, amount: 1950 }), '$19.50 a month')
  assert.equal(priceText({ ...p, amount: 1500, currency: 'jpy' }), '¥1,500 a month')
  for (const bad of [null, undefined, { ...p, usable: false }, { ...p, amount: null }]) assert.equal(priceText(bad), null)
})

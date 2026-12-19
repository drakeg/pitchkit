import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generatePitch, priceFor, validate, pitchAsText } from './generate.js'

const profile = { name: 'Jordan Lee', school: 'Elmhurst University', division: 'NCAA D3', sport: 'Soccer', position: 'Midfielder', followers: '2400', highlights: '8 assists, all-conference' }
const business = { name: "Tony's Pizza", category: 'restaurant', location: 'Elmhurst, IL', contact: 'Tony' }

test('every pitch has a positive price, deliverables and a day 4 / day 10 follow-up', async () => {
  const p = await generatePitch(profile, business, 'template')
  assert.ok(p.ask.amount > 0 && p.ask.amount % 25 === 0)
  assert.ok(p.deliverables.length >= 4)
  assert.deepEqual(p.followUp.map((f) => f.day), [4, 10])
  assert.match(pitchAsText(p), /\$\d+/)
})

test('price scales with reach and division and is capped', () => {
  assert.ok(priceFor({ ...profile, followers: 10000 }) > priceFor(profile))
  assert.ok(priceFor({ ...profile, division: 'NCAA D2' }) > priceFor(profile))
  assert.equal(priceFor({ ...profile, followers: 1e9 }), priceFor({ ...profile, followers: 20000 }))
  assert.ok(priceFor({ ...profile, followers: 'abc' }) >= 100)
})

test('missing fields are reported and block generation', async () => {
  assert.ok(validate({}, {}).length >= 5)
  await assert.rejects(generatePitch({ ...profile, name: ' ' }, business, 'template'), /name/)
  await assert.rejects(generatePitch(profile, business, 'nope'), /not configured/)
})

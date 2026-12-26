import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generatePitch, priceFor, validate, pitchAsText } from './generate.js'
import { fill, TEMPLATES } from './templates.js'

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

test('every category has its own complete pitch', async () => {
  const seen = { subject: new Set(), why: new Set(), offer: new Set(), deliverable: new Set(), day4: new Set() }
  for (const [category, t] of Object.entries(TEMPLATES)) {
    assert.ok(t.label && t.angle && t.trade, category)
    const p = await generatePitch(profile, { ...business, category }, 'template')
    const text = `${pitchAsText(p)}\n${p.followUp.map((f) => f.message).join('\n')}`
    assert.doesNotMatch(text, /[{}]|undefined|null|\.\./, category)
    assert.ok(p.opener.includes("Tony's Pizza in Elmhurst, IL"), category)
    assert.doesNotMatch(t.subject + t.why, /\ban? \{/, `${category}: a/an before a placeholder reads wrong for some schools`)
    assert.equal(p.offer.length, 4, category); assert.equal(p.deliverables.length, 5, category)
    seen.subject.add(t.subject); seen.why.add(t.why); seen.day4.add(t.day4)
    t.offer.forEach((o) => seen.offer.add(o)); t.deliverables.forEach((d) => seen.deliverable.add(d))
  }
  const n = Object.keys(TEMPLATES).length
  assert.ok(n >= 12)
  assert.deepEqual([seen.subject.size, seen.why.size, seen.day4.size, seen.offer.size, seen.deliverable.size], [n, n, n, 2 * n, 3 * n])
})

test('categories saved in drafts before Sprint 7 still work', () => {
  for (const c of ['restaurant', 'coffee', 'gym', 'auto', 'salon', 'health', 'retail', 'other']) assert.ok(TEMPLATES[c], c)
  assert.deepEqual(validate(profile, { ...business, category: 'constructor' }), ['Pick a business category.'])
})

test('typed text is used as is: braces are not placeholders, articles fit the position', async () => {
  assert.equal(fill('{a} {b} {c}', { a: '{b}', b: '$&' }), '{b} $& {c}')
  const p = await generatePitch({ ...profile, position: 'Outfielder' }, { ...business, name: '{school}' }, 'template')
  assert.match(p.opener, /an Outfielder on the/)
  assert.ok(p.subject.includes('{school}'))
})

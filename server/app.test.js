import assert from 'node:assert/strict'
import { test } from 'node:test'
import Stripe from 'stripe'
import { createApp } from './app.js'
import { ApiError } from './db.js'
import { linkEmail, logoFile } from './email.js'
import { fakeStripe } from './fake-stripe.js'
import { hashPassword, verifyPassword } from './passwords.js'
import { createDaily, createSchedule } from './schedule.js'

const site = 'https://pk.test'
const PNG = 'data:image/png;base64,iVBORw0KGgo='
const user = { id: '00000000-0000-4000-8000-000000000001', email: 'a@x.test' }
const cfg = { secretKey: 'sk_test_x', webhookSecret: 'whsec_test', prices: { pro: 'price_pro', team: 'price_team' }, site, foundingCoupon: null }
const real = new Stripe('sk_test_x')
const state = { brand: null, calls: [], fail: false, logs: [] }
const stripe = Object.assign(fakeStripe(), { webhooks: real.webhooks })
const answers = (name, args) => ({ billing_context: { customer_id: null, founding: false, plans: [] }, link_billing_customer: args?.p_customer_id, sync_subscription: [], discovery_begin: { wait_ms: 0 } }[name] ?? null)
const db = {
  rpc: async (_, name) => { if (name === 'site_info') return { brand: state.brand }; throw new ApiError(404, 'not_found', 'No such function.') },
  forJobs: { rpc: async (name, args) => { if (state.fail) return { data: null, error: { code: '08006' } }; state.calls.push([name, args]); return { data: answers(name, args), error: null } } },
}
const deps = { site, cfg, stripe, db, log: (...a) => state.logs.push(a.join(' ')), auth: { actions: {}, session: async (c) => (c === 'pk_session=good' ? { user } : null) } }
const app = createApp(deps); const unset = createApp({ ...deps, stripe: null, cfg: { error: 'Billing is not configured yet.' } })
const post = (path, body, headers = {}, on = app) => on(new Request(`${site}/api/${path}`, { method: 'POST', body, headers }))
const get = (path, headers = {}, on = app) => on(new Request(`${site}/api/${path}`, { headers }))
const good = { cookie: 'pk_session=good' }
const hook = (event, secret = 'whsec_test') => { const payload = JSON.stringify(event); return post('stripe-webhook', payload, { 'stripe-signature': real.webhooks.generateTestHeaderString({ payload, secret }) }) }

test('billing needs a signed-in user, then opens checkout for them', async () => {
  const body = JSON.stringify({ action: 'checkout', plan: 'pro' })
  assert.equal((await post('billing', body)).status, 401)
  const r = await post('billing', body, good)
  assert.equal(r.status, 200); assert.match((await r.json()).url, /^https:\/\/checkout/)
  assert.equal(stripe.state.sessions.at(-1).success_url, `${site}/billing?checkout=success`)
  assert.equal((await post('billing', 'not json', good)).status, 400)
  assert.equal((await post('billing', body, { ...good, origin: 'https://evil.test' })).status, 403)
  assert.equal((await post('billing', body, good, unset)).status, 503)
})

test('webhook: signed events reach the database, forged ones do not, failures ask Stripe to retry', async () => {
  const event = stripe.pay(stripe.state.sessions.at(-1).id)
  state.calls = []
  assert.equal((await hook(event, 'whsec_forged')).status, 400)
  assert.equal((await post('stripe-webhook', JSON.stringify(event))).status, 400)
  assert.deepEqual(state.calls, [])
  assert.equal((await hook(event)).status, 200)
  assert.deepEqual([state.calls[0][0], state.calls[0][1].p_user_id, state.calls[0][1].p_plan], ['sync_subscription', user.id, 'pro'])
  state.fail = true
  assert.ok((await hook(event)).status >= 500)
  state.fail = false
  assert.ok(state.logs.length && !state.logs.join().includes(user.email))
  assert.equal((await post('stripe-webhook', '{}', {}, unset)).status, 503)
})

test('emails: each link shows the site branding, and names are only ever text', async () => {
  const url = `${site}/link#abc`
  state.brand = { name: 'City Sports', logo: PNG, primary: '#ffee00', secondary: '#0000aa' }
  for (const kind of ['confirm', 'recover', 'link']) {
    const m = linkEmail(kind, url, state.brand, site)
    assert.ok(m.html.includes(`href="${url}"`) && m.text.includes(url) && m.subject.endsWith('City Sports'), kind)
    assert.ok(m.html.includes(`${site}/brand/logo`) && !m.html.includes('data:') && m.html.includes('background:#ffee00;color:#000000'), kind)
  }
  const odd = linkEmail('link', url, { name: '<b>x</b>"\r\nBcc: a@b.c', primary: 'red;}' }, site)
  assert.ok(!odd.html.includes('<b>') && !odd.html.includes('red;') && !/[\r\n]/.test(odd.subject))
  assert.match(linkEmail('recover', url, null, site).html, />PitchKit</)
  const logo = await get('logo')
  assert.deepEqual([logo.status, logo.headers.get('content-type'), Buffer.from(await logo.arrayBuffer()).toString('base64')], [200, 'image/png', 'iVBORw0KGgo='])
  state.brand = null
  assert.equal((await get('logo')).status, 404); assert.equal(logoFile(null), null)
})

test('business search: signed-in only, and off unless configured', async () => {
  const body = JSON.stringify({ near: 'Adrian MI', miles: 3 })
  assert.equal((await post('discover', body, good)).status, 503)
  const fake = async (u) => Response.json(u.startsWith('https://geo.test') ? [{ lat: '1', lon: '1', display_name: 'Adrian' }] : { elements: [] })
  const on = createApp({ ...deps, fetch: fake, discovery: { nominatim: 'https://geo.test', overpass: 'https://op.test', userAgent: 'x' } })
  assert.equal((await post('discover', body, {}, on)).status, 401)
  const r = await post('discover', body, good, on)
  assert.deepEqual([r.status, (await r.json()).place], [200, 'Adrian'])
})

test('cron: only with the secret, and one failing job does not stop the others', async () => {
  const jobs = { sendInvites: async () => { throw Object.assign(new Error('to a@x.test'), { code: 'EAUTH' }) }, sendReminders: async () => ({ sent: 1 }), stripe: null }
  for (const cronSecret of [undefined, 's']) assert.equal((await get('cron', { authorization: 'Bearer undefined' }, createApp({ ...deps, ...jobs, cronSecret }))).status, 403)
  const r = await get('cron', { authorization: 'Bearer s' }, createApp({ ...deps, ...jobs, cronSecret: 's' }))
  assert.deepEqual([r.status, await r.json()], [502, { invites: 'failed', reminders: { sent: 1 } }])
})

test('daily jobs: at start, then once a day; a failure is retried after an hour', async () => {
  let runs = 0; let result = { failed: 0 }; const logs = []
  const run = createDaily({ name: 'x', schedule: createSchedule({ time: '00:00', tz: 'UTC' }), ok: (n) => n.failed === 0, log: (...a) => logs.push(a.join(' ')), reason: (e) => e.type, job: async () => { runs++; if (!result) throw Object.assign(new Error('a@x.test'), { type: 'Down' }); return result } })
  const at = (t) => run(new Date(t))
  await at('2026-12-26T15:00:00Z'); await at('2026-12-26T23:59:00Z'); assert.equal(runs, 1)
  result = null; await at('2026-12-27T00:00:00Z'); await at('2026-12-27T00:30:00Z'); assert.equal(runs, 2)
  result = { failed: 0 }; await at('2026-12-27T01:00:00Z'); await at('2026-12-27T02:00:00Z'); assert.equal(runs, 3)
  assert.ok(!logs.join().includes('a@x.test'))
})

test('passwords: salted, checked, and an empty or odd hash never matches', async () => {
  const [a, b] = await Promise.all([hashPassword('correct-horse'), hashPassword('correct-horse')])
  assert.notEqual(a, b); assert.ok(!a.includes('correct'))
  const no = async () => assert.fail('not bcrypt')
  assert.deepEqual(await verifyPassword('correct-horse', a, no), { ok: true, rehash: false })
  for (const [pw, h] of [['wrong', a], ['', null], ['x', undefined], ['x', 'plain'], ['', '']]) assert.equal((await verifyPassword(pw, h, no)).ok, false)
})

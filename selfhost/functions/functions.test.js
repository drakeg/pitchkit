import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import Stripe from 'stripe'
import { fakeStripe } from '../../supabase/functions/_shared/fake-stripe.js'
import { emailTemplate, logoFile } from './email.js'
import { createSchedule } from '../lib/schedule.js'
import { createHandler, createResync } from './server.js'

const site = 'https://pk.test'
const PNG = 'data:image/png;base64,iVBORw0KGgo='
const user = { id: '00000000-0000-4000-8000-000000000001', email: 'a@x.test' }
const cfg = { secretKey: 'sk_test_x', webhookSecret: 'whsec_test', prices: { pro: 'price_pro', team: 'price_team' }, site, foundingCoupon: null }
const real = new Stripe('sk_test_x')
const state = { brand: null, calls: [], fail: false, logs: [] }
const stripe = Object.assign(fakeStripe(), { webhooks: real.webhooks })
const deps = {
  site, cfg, stripe, log: (...a) => state.logs.push(a.join(' ')),
  getUser: async (token) => (token === 'good' ? user : null),
  rpc: async (name, args) => {
    if (state.fail) throw new Error(`${name} answered 500`)
    state.calls.push([name, args])
    return { site_info: { brand: state.brand }, billing_context: { customer_id: null, founding: false, plans: [] }, link_billing_customer: args?.p_customer_id, sync_subscription: [] }[name] ?? null
  },
}
const servers = []
const listen = async (d) => { const s = createServer(createHandler(d)); servers.push(s); await new Promise((r) => { s.listen(0, '127.0.0.1', r) }); return `http://127.0.0.1:${s.address().port}` }
let url, unset
before(async () => { url = await listen(deps); unset = await listen({ ...deps, stripe: null, cfg: { error: 'Billing is not configured yet.' } }) })
after(() => servers.forEach((s) => s.close()))
const post = (path, body, headers = {}, base = url) => fetch(base + path, { method: 'POST', body, headers })
const hook = (event, secret = 'whsec_test') => { const payload = JSON.stringify(event); return post('/stripe-webhook', payload, { 'stripe-signature': real.webhooks.generateTestHeaderString({ payload, secret }) }) }

test('billing needs a signed-in user, then opens checkout for them', async () => {
  const body = JSON.stringify({ action: 'checkout', plan: 'pro' })
  assert.equal((await post('/billing', body)).status, 401)
  assert.equal((await post('/billing', body, { authorization: 'Bearer bad' })).status, 401)
  const r = await post('/billing', body, { authorization: 'Bearer good' })
  assert.equal(r.status, 200); assert.match((await r.json()).url, /^https:\/\/checkout/)
  assert.equal(stripe.state.sessions.at(-1).success_url, `${site}/billing?checkout=success`)
  assert.equal((await post('/billing', 'not json', { authorization: 'Bearer good' })).status, 400)
  assert.equal((await post('/billing', body, { authorization: 'Bearer good' }, unset)).status, 503)
})

test('webhook: signed events reach the database, forged ones do not, failures ask Stripe to retry', async () => {
  const event = stripe.pay(stripe.state.sessions.at(-1).id)
  state.calls = []
  assert.equal((await hook(event, 'whsec_forged')).status, 400)
  assert.equal((await post('/stripe-webhook', JSON.stringify(event))).status, 400)
  assert.deepEqual(state.calls, [])
  assert.equal((await hook(event)).status, 200)
  assert.deepEqual([state.calls[0][0], state.calls[0][1].p_user_id, state.calls[0][1].p_plan], ['sync_subscription', user.id, 'pro'])
  state.fail = true
  assert.equal((await hook(event)).status, 502)
  state.fail = false
  assert.ok(state.logs.length && !state.logs.join().includes(user.email))
  assert.equal((await post('/stripe-webhook', '{}', {}, unset)).status, 503)
  assert.equal((await post('/stripe-webhook', 'x'.repeat(1024 * 1024 + 1))).status, 400)
})

test('auth emails: every kind keeps its link or code and shows the site branding', async () => {
  state.brand = { name: 'City Sports', logo: PNG, primary: '#ffee00', secondary: '#0000aa' }
  for (const kind of ['confirmation', 'recovery', 'magic_link', 'invite', 'email_change', 'reauthentication']) {
    const r = await fetch(`${url}/email/${kind}`); const html = await r.text()
    assert.equal(r.status, 200, kind)
    assert.ok(html.includes(kind === 'reauthentication' ? '{{ .Token }}' : 'href="{{ .ConfirmationURL }}"'), kind)
    assert.ok(html.includes('City Sports') && html.includes(`${site}/brand/logo`) && !html.includes('data:'), kind)
    assert.ok(kind === 'reauthentication' || html.includes('background:#ffee00;color:#000000'), `${kind}: readable button`)
  }
  assert.equal((await fetch(`${url}/email/constructor`)).status, 404)
  const logo = await fetch(`${url}/logo`)
  assert.deepEqual([logo.status, logo.headers.get('content-type'), Buffer.from(await logo.arrayBuffer()).toString('base64')], [200, 'image/png', 'iVBORw0KGgo='])
})

test('auth emails: no branding means PitchKit, and a site name is only ever text', async () => {
  assert.match(emailTemplate('recovery', null, site), />PitchKit</)
  assert.equal(logoFile(null), null)
  const html = emailTemplate('recovery', { name: '<b>{{ .Token }}</b>"', primary: 'red;}' }, site)
  assert.ok(!html.includes('<b>') && !html.includes('{{ .Token') && !html.includes('red;'))
  state.brand = null
  assert.equal((await fetch(`${url}/logo`)).status, 404)
})

test('business search: signed-in only, and off unless configured', async () => {
  const body = JSON.stringify({ near: 'Adrian MI', miles: 3 }); const good = { authorization: 'Bearer good' }
  assert.equal((await post('/discover', body, good)).status, 503)
  const rpc = async (name) => (name === 'discovery_begin' ? { wait_ms: 0 } : null)
  const fake = async (u) => Response.json(u.startsWith('https://geo.test') ? [{ lat: '1', lon: '1', display_name: 'Adrian' }] : { elements: [] })
  const on = await listen({ ...deps, rpc, fetch: fake, discovery: { nominatim: 'https://geo.test', overpass: 'https://op.test', userAgent: 'x' } })
  assert.equal((await post('/discover', body, {}, on)).status, 401)
  const r = await post('/discover', body, good, on)
  assert.deepEqual([r.status, (await r.json()).place], [200, 'Adrian'])
})

test('Stripe check: at start, then once a day; a failure is retried after an hour', async () => {
  let runs = 0; let result = { failed: 0 }; const logs = []
  const run = createResync({ schedule: createSchedule({ time: '00:00', tz: 'UTC' }), log: (...a) => logs.push(a.join(' ')), resync: async () => { runs++; if (!result) throw Object.assign(new Error('a@x.test'), { type: 'StripeConnectionError' }); return result } })
  const at = (t) => run(new Date(t))
  await at('2026-12-26T15:00:00Z'); await at('2026-12-26T23:59:00Z'); assert.equal(runs, 1)
  result = null; await at('2026-12-27T00:00:00Z'); await at('2026-12-27T00:30:00Z'); assert.equal(runs, 2)
  result = { failed: 0 }; await at('2026-12-27T01:00:00Z'); await at('2026-12-27T02:00:00Z'); assert.equal(runs, 3)
  assert.ok(!logs.join().includes('a@x.test'))
})

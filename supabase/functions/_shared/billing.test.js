import { test } from 'node:test'
import assert from 'node:assert/strict'
import Stripe from 'stripe'
import { handleBilling, handleStripeEvent, readConfig, subscriptionArgs } from './billing.js'
import { fakeStripe } from './fake-stripe.js'

const env = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_PRICE_PRO: 'price_pro', STRIPE_PRICE_TEAM: 'price_team', STRIPE_FOUNDING_COUPON: 'FOUNDING', SITE_URL: 'https://site.test/' }
const cfg = readConfig((k) => env[k])
const user = { id: '00000000-0000-4000-8000-000000000001', email: 'a@example.com' }
const fakeDb = (ctx = {}, sync = []) => {
  const calls = []
  return { calls, rpc: async (name, args) => {
    calls.push([name, args])
    return { data: { billing_context: { customer_id: null, founding: false, plans: [], ...ctx }, link_billing_customer: args.p_customer_id, sync_subscription: sync }[name], error: null }
  } }
}

test('config: missing keys and live keys are refused; live needs opt-in', () => {
  assert.match(readConfig(() => undefined).error, /not configured/)
  const live = { ...env, STRIPE_SECRET_KEY: 'sk_live_x' }
  assert.match(readConfig((k) => live[k]).error, /test mode/)
  assert.equal(readConfig((k) => ({ ...live, STRIPE_ALLOW_LIVE: 'true' })[k]).error, undefined)
  assert.equal(cfg.site, 'https://site.test')
})

test('Pro checkout uses the server-side price and tags the subscription with the user', async () => {
  const stripe = fakeStripe()
  const res = await handleBilling({ action: 'checkout', plan: 'pro', price: 'price_evil' }, user, { stripe, db: fakeDb(), cfg })
  assert.equal(res.status, 200)
  const [s] = stripe.state.sessions
  assert.deepEqual(s.line_items, [{ price: 'price_pro', quantity: 1 }])
  assert.equal(s.subscription_data.metadata.user_id, user.id)
  assert.equal(s.discounts, undefined)
  assert.equal(s.success_url, 'https://site.test/billing?checkout=success')
})

test('founding discount applies to Pro for leads only, never to Team', async () => {
  const stripe = fakeStripe(); const deps = { stripe, db: fakeDb({ founding: true }), cfg }
  await handleBilling({ action: 'checkout', plan: 'pro' }, user, deps)
  await handleBilling({ action: 'checkout', plan: 'team', team_name: 'Wartburg' }, user, deps)
  assert.deepEqual(stripe.state.sessions.map((s) => s.discounts), [[{ coupon: 'FOUNDING' }], undefined])
  assert.equal(stripe.state.sessions[0].status, 'expired', 'the first open checkout is closed')
})

test('no second purchase of a plan already held; Pro may move to Team', async () => {
  const go = (plans, plan) => handleBilling({ action: 'checkout', plan, team_name: 'T' }, user, { stripe: fakeStripe(), db: fakeDb({ plans }), cfg })
  assert.equal((await go(['pro'], 'pro')).status, 409)
  assert.equal((await go(['team'], 'pro')).status, 409)
  assert.equal((await go(['pro'], 'team')).status, 200)
})

test('bad requests', async () => {
  const deps = { stripe: fakeStripe(), db: fakeDb(), cfg }
  assert.equal((await handleBilling(null, user, deps)).status, 400)
  assert.equal((await handleBilling({ action: 'checkout', plan: 'gold' }, user, deps)).status, 400)
  assert.equal((await handleBilling({ action: 'checkout', plan: 'team', team_name: '  ' }, user, deps)).status, 400)
  assert.equal((await handleBilling({ action: 'portal' }, user, deps)).status, 404)
})

test('subscriptionArgs: item-level period, cancel_at, retired prices, unrelated products', () => {
  const sub = { id: 'sub_1', customer: { id: 'cus_1' }, status: 'active', metadata: { user_id: user.id }, items: { data: [{ price: { id: 'price_pro' }, current_period_end: 1800000000 }] } }
  const a = subscriptionArgs(sub, cfg.prices, 't')
  assert.deepEqual([a.p_plan, a.p_customer_id, a.p_period_end, a.p_cancel_at_period_end], ['pro', 'cus_1', '2027-01-15T08:00:00.000Z', false])
  assert.equal(subscriptionArgs({ ...sub, cancel_at: 1800000000 }, cfg.prices, 't').p_cancel_at_period_end, true)
  const old = { ...sub, items: { data: [{ price: { id: 'price_old' } }] } }
  assert.equal(subscriptionArgs(old, cfg.prices, 't'), null)
  assert.equal(subscriptionArgs({ ...old, metadata: { plan: 'team', user_id: 'not-a-uuid' } }, cfg.prices, 't').p_plan, 'team')
  assert.equal(subscriptionArgs({ ...old, metadata: { plan: 'team', user_id: 'not-a-uuid' } }, cfg.prices, 't').p_user_id, null)
})

test('events: unrelated types are ignored, database errors surface so Stripe retries', async () => {
  const stripe = fakeStripe()
  assert.deepEqual(await handleStripeEvent({ type: 'invoice.paid', data: { object: { id: 'in_1' } } }, { stripe, db: fakeDb(), cfg }), { handled: false })
  const s = await stripe.checkout.sessions.create({ customer: 'cus_1', line_items: [{ price: 'price_pro' }], subscription_data: { metadata: {} } })
  const event = stripe.pay(s.id)
  await assert.rejects(handleStripeEvent(event, { stripe, cfg, db: { rpc: async () => ({ error: { code: '500' } }) } }))
})

test('webhook signatures: a real one verifies; tampered or wrong-secret payloads fail', async () => {
  const stripe = new Stripe('sk_test_x'); const secret = 'whsec_test'; const provider = Stripe.createSubtleCryptoProvider()
  const payload = JSON.stringify({ id: 'evt_1', object: 'event', type: 'customer.subscription.updated', data: { object: { id: 'sub_1' } } })
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret })
  const verify = (body, sec) => stripe.webhooks.constructEventAsync(body, header, sec, undefined, provider)
  assert.equal((await verify(payload, secret)).id, 'evt_1')
  await assert.rejects(verify(payload.replace('sub_1', 'sub_2'), secret))
  await assert.rejects(verify(payload, 'whsec_other'))
})

test('settings: administrator only, and billing turns on only when Stripe is ready', async () => {
  const db = (is_admin) => { const calls = []; return { calls, rpc: async (name, args) => { calls.push([name, args]); return { data: name === 'billing_settings' ? { is_admin, enabled: false, unlicensed_teams: 1 } : null, error: null } } } }
  const go = async (action, over = {}, admin = true, stripe = fakeStripe()) => {
    const d = db(admin); const r = await handleBilling({ action }, user, { stripe, db: d, cfg: { ...cfg, webhookSecret: 'whsec_x', ...over } })
    return { ...r, set: d.calls.find(([n]) => n === 'set_billing_enabled')?.[1].p_enabled }
  }
  for (const a of ['settings', 'enable', 'disable']) { const r = await go(a, {}, false); assert.deepEqual([r.status, r.set], [403, undefined]) }
  assert.deepEqual((await go('settings')).body, { enabled: false, ready: true, problem: null, live: false, unlicensed_teams: 1 })
  assert.equal((await go('settings', { secretKey: 'sk_live_x' })).body.live, true)
  const unset = { error: 'Billing is not configured yet.' }
  assert.equal((await go('settings', unset, true, null)).body.problem, unset.error)
  for (const over of [unset, { webhookSecret: undefined }, { prices: { pro: 'price_pro', team: 'price_gone' } }]) {
    const r = await go('enable', over); assert.deepEqual([r.status, r.set], [409, undefined])
  }
  const archived = fakeStripe(); archived.prices.retrieve = async () => ({ active: false, recurring: { interval: 'month' } })
  assert.equal((await go('enable', {}, true, archived)).status, 409)
  assert.deepEqual([(await go('enable')).set, (await go('disable')).set], [true, false])
  assert.equal((await go('disable', unset, true, null)).set, false, 'can always be turned off')
})

test('prices shown come from Stripe; everything else needs billing to be set up', async () => {
  const r = await handleBilling({ action: 'prices' }, user, { stripe: fakeStripe(), db: fakeDb(), cfg })
  assert.deepEqual(r.body.team, { amount: 250000, currency: 'usd', interval: 'year', usable: true })
  assert.equal((await handleBilling({ action: 'checkout', plan: 'pro' }, user, { stripe: null, db: fakeDb(), cfg: { error: 'x' } })).status, 503)
})

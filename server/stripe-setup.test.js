import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cents, setupStripe } from './stripe-setup.js'

function account() {
  const s = { prices: [], hooks: [], portal: [] }; let n = 0
  return { s,
    prices: { list: async ({ lookup_keys: [k] }) => ({ data: s.prices.filter((p) => p.lookup_key === k) }),
      create: async (p) => { s.prices.forEach((o) => { if (o.lookup_key === p.lookup_key) o.lookup_key = null }); const x = { id: `price_${++n}`, product: `prod_${n}`, ...p }; s.prices.push(x); return x } },
    billingPortal: { configurations: { list: async () => ({ data: s.portal }), create: async (p) => s.portal.push({ id: 'bpc_1', ...p }), update: async (id, p) => Object.assign(s.portal[0], p) } },
    webhookEndpoints: { list: async () => ({ data: [...s.hooks] }), create: async (p) => { const h = { id: `we_${++n}`, secret: `whsec_${n}`, ...p }; s.hooks.push(h); return h },
      del: async (id) => { s.hooks = s.hooks.filter((h) => h.id !== id) } } }
}
const opts = { site: 'https://x.test', webhookUrl: 'https://x.test/functions/v1/stripe-webhook' }

test('first run creates everything; a second run reuses prices and replaces only its own webhook', async () => {
  const a = account(); a.s.hooks.push({ id: 'we_other', url: 'https://other.test/hook' })
  const first = await setupStripe(a, opts)
  assert.deepEqual(a.s.prices.map((p) => [p.unit_amount, p.recurring.interval]), [[1500, 'month'], [250000, 'year']])
  const second = await setupStripe(a, opts)
  assert.equal(second.STRIPE_PRICE_PRO, first.STRIPE_PRICE_PRO)
  assert.notEqual(second.STRIPE_WEBHOOK_SECRET, first.STRIPE_WEBHOOK_SECRET)
  assert.deepEqual(a.s.hooks.map((h) => h.url), ['https://other.test/hook', opts.webhookUrl])
  assert.equal(a.s.portal.length, 1)
})

test('a changed amount becomes a new price on the same product', async () => {
  const a = account(); await setupStripe(a, opts)
  const env = await setupStripe(a, { ...opts, pro: 900 })
  const p = a.s.prices.find((x) => x.id === env.STRIPE_PRICE_PRO)
  assert.deepEqual([p.unit_amount, p.product], [900, a.s.prices[0].product])
})

test('amounts', () => {
  assert.deepEqual([cents('15'), cents('19.99'), cents(2500)], [1500, 1999, 250000])
  for (const bad of ['', '0', '-5', '1.999', '$15', 'abc']) assert.throws(() => cents(bad))
})

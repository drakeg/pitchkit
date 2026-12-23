// One-time TEST-MODE setup: products, prices, customer portal and webhook endpoint.
//   STRIPE_SECRET_KEY=sk_test_... SUPABASE_URL=https://<ref>.supabase.co npm run stripe:setup
// Writes the function secrets to supabase/functions/.env.stripe (gitignored) and prints no secret.
import { existsSync, writeFileSync } from 'node:fs'
import Stripe from 'stripe'

const key = process.env.STRIPE_SECRET_KEY ?? ''
const url = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '')
const site = (process.env.SITE_URL ?? 'https://pitchkit-topaz.vercel.app').replace(/\/$/, '')
const out = new URL('../supabase/functions/.env.stripe', import.meta.url)
const stop = (m) => { console.error(m); process.exit(1) }
if (!/^(sk|rk)_test_/.test(key)) stop('Set STRIPE_SECRET_KEY to a test-mode key (sk_test_...). Live keys are refused.')
if (!/^https:\/\//.test(url)) stop('Set SUPABASE_URL to your project URL.')
if (existsSync(out)) stop('supabase/functions/.env.stripe already exists. Move it away to run setup again.')

const stripe = new Stripe(key)
const PLANS = [
  { env: 'STRIPE_PRICE_PRO', lookup: 'pitchkit_pro_monthly', name: 'PitchKit Athlete Pro', amount: 1500, interval: 'month' },
  { env: 'STRIPE_PRICE_TEAM', lookup: 'pitchkit_team_yearly', name: 'PitchKit Team License', amount: 250000, interval: 'year' },
]
const env = { STRIPE_SECRET_KEY: key, SITE_URL: site }
for (const p of PLANS) {
  const found = (await stripe.prices.list({ lookup_keys: [p.lookup], active: true })).data[0]
  const price = found ?? await stripe.prices.create({
    currency: 'usd', unit_amount: p.amount, recurring: { interval: p.interval }, lookup_key: p.lookup, product_data: { name: p.name },
  })
  env[p.env] = price.id
  console.log(`${p.name}: ${price.id}${found ? ' (existing)' : ''}`)
}

const features = {
  customer_update: { enabled: true, allowed_updates: ['email', 'address', 'tax_id'] },
  invoice_history: { enabled: true },
  payment_method_update: { enabled: true },
  subscription_cancel: { enabled: true, mode: 'at_period_end' },
}
const portal = (await stripe.billingPortal.configurations.list({ is_default: true, limit: 1 })).data[0]
if (portal) await stripe.billingPortal.configurations.update(portal.id, { features })
else await stripe.billingPortal.configurations.create({ features, default_return_url: `${site}/billing` })
console.log('Customer portal: cancel at period end, card update, invoice history')

const hook = await stripe.webhookEndpoints.create({
  url: `${url}/functions/v1/stripe-webhook`,
  enabled_events: ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'],
})
env.STRIPE_WEBHOOK_SECRET = hook.secret
console.log(`Webhook endpoint: ${hook.url}`)

writeFileSync(out, Object.entries(env).map(([k, v]) => `${k}=${v}\n`).join(''), { mode: 0o600 })
console.log('Wrote supabase/functions/.env.stripe. Next: supabase secrets set --env-file supabase/functions/.env.stripe')

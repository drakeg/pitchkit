// Creates what PitchKit needs in a Stripe account: two prices, customer portal settings and
// the webhook. Used by scripts/stripe-setup.mjs (Supabase) and selfhost/functions/stripe-setup.js.
export const WEBHOOK_EVENTS = ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted']

// Whole cents from "15" or "2500.50".
export function cents(text) {
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(String(text)) || Number(text) < 1) throw new Error(`"${text}" is not a price in dollars.`)
  return Math.round(Number(text) * 100)
}

// Returns the settings the billing functions read. Safe to run again.
export async function setupStripe(stripe, { site, webhookUrl, pro = 1500, team = 250000, log = () => {} }) {
  const plans = [
    { env: 'STRIPE_PRICE_PRO', lookup: 'pitchkit_pro_monthly', name: 'PitchKit Athlete Pro', amount: pro, interval: 'month' },
    { env: 'STRIPE_PRICE_TEAM', lookup: 'pitchkit_team_yearly', name: 'PitchKit Team License', amount: team, interval: 'year' },
  ]
  const env = {}
  for (const p of plans) {
    const found = (await stripe.prices.list({ lookup_keys: [p.lookup], active: true })).data[0]
    const same = found?.unit_amount === p.amount
    // Stripe prices can't be edited. A new amount is a new price; current subscribers keep the old one.
    const price = same ? found : await stripe.prices.create({
      currency: 'usd', unit_amount: p.amount, recurring: { interval: p.interval }, lookup_key: p.lookup, transfer_lookup_key: true,
      ...(found ? { product: typeof found.product === 'string' ? found.product : found.product.id } : { product_data: { name: p.name } }),
    })
    env[p.env] = price.id
    log(`${p.name}: $${p.amount / 100} a ${p.interval}, ${price.id}${same ? ' (existing)' : ''}`)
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
  log('Customer portal: cancel at period end, card update, invoice history')

  // A webhook's secret is shown only when it is created, so replace one left by an earlier run.
  const old = (await stripe.webhookEndpoints.list({ limit: 100 })).data.filter((h) => h.url === webhookUrl)
  const hook = await stripe.webhookEndpoints.create({ url: webhookUrl, enabled_events: WEBHOOK_EVENTS })
  for (const h of old) await stripe.webhookEndpoints.del(h.id)
  env.STRIPE_WEBHOOK_SECRET = hook.secret
  log(`Webhook endpoint: ${webhookUrl}`)
  return env
}

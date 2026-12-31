// Stripe billing logic, free of npm imports so the tests can run it with a stand-in for Stripe.
// `stripe` is a Stripe SDK client, `db` anything with an rpc() that answers { data, error }.

const PLANS = ['pro', 'team']
const TEST_KEY = /^(sk|rk)_test_/

export function readConfig(get) {
  const cfg = {
    secretKey: get('STRIPE_SECRET_KEY'),
    webhookSecret: get('STRIPE_WEBHOOK_SECRET'),
    prices: { pro: get('STRIPE_PRICE_PRO'), team: get('STRIPE_PRICE_TEAM') },
    foundingCoupon: get('STRIPE_FOUNDING_COUPON') || null,
    site: (get('SITE_URL') || 'https://pitchkit-topaz.vercel.app').replace(/\/$/, ''),
  }
  if (!cfg.secretKey || !cfg.prices.pro || !cfg.prices.team) return { error: 'Billing is not configured yet.' }
  // Real charges need an explicit opt-in on top of a live key.
  if (!TEST_KEY.test(cfg.secretKey) && get('STRIPE_ALLOW_LIVE') !== 'true') {
    return { error: 'Billing is in test mode only.' }
  }
  return cfg
}

async function rpc(db, name, args) {
  const { data, error } = await db.rpc(name, args)
  if (error) throw new Error(`${name} failed: ${error.code ?? ''}`)
  return data
}

const reply = (status, body) => ({ status, body })

async function customerFor(user, ctx, { stripe, db }) {
  if (ctx.customer_id) return ctx.customer_id
  // The idempotency key makes a double click reuse one Stripe customer.
  const customer = await stripe.customers.create(
    { email: user.email, metadata: { user_id: user.id } }, { idempotencyKey: `pitchkit-customer-${user.id}` })
  return rpc(db, 'link_billing_customer', { p_user_id: user.id, p_customer_id: customer.id })
}

// Administrator only: see whether Stripe is ready, and turn billing on or off.
async function handleSettings(action, user, { stripe, db, cfg }) {
  const now = await rpc(db, 'billing_settings', { p_user_id: user.id })
  if (!now.is_admin) return reply(403, { error: 'Only the administrator can change this.' })
  const problem = cfg.error ?? (cfg.webhookSecret ? null : 'STRIPE_WEBHOOK_SECRET is not set, so payments could not activate a plan.')
  if (action === 'enable') {
    if (problem) return reply(409, { error: problem })
    // Proves the key works and both prices exist in the same Stripe mode.
    let prices
    try { prices = await loadPrices(stripe, cfg) } catch { return reply(409, { error: 'Stripe did not accept the key or the price ids.' }) }
    if (PLANS.some((p) => !prices[p].usable)) return reply(409, { error: 'Both Stripe prices must be active and recurring.' })
  }
  if (action === 'resync') {
    if (cfg.error) return reply(409, { error: cfg.error })
    return reply(200, { last_resync: { ...await resyncSubscriptions({ stripe, db, cfg }), at: new Date().toISOString() } })
  }
  if (action !== 'settings') await rpc(db, 'set_billing_enabled', { p_user_id: user.id, p_enabled: action === 'enable' })
  return reply(200, {
    enabled: action === 'settings' ? now.enabled : action === 'enable', ready: !problem, problem,
    live: !cfg.error && !TEST_KEY.test(cfg.secretKey), unlicensed_teams: now.unlicensed_teams,
    last_resync: now.last_resync ?? null,
  })
}

async function loadPrices(stripe, cfg) {
  const [pro, team] = await Promise.all(PLANS.map((p) => stripe.prices.retrieve(cfg.prices[p])))
  const view = (p) => ({ amount: p.unit_amount, currency: p.currency, interval: p.recurring?.interval ?? null, usable: Boolean(p.active && p.recurring) })
  return { pro: view(pro), team: view(team) }
}

// body: { action: 'checkout', plan, team_name? } | { action: 'portal' | 'prices' | 'settings' | 'enable' | 'disable' | 'resync' }
// `cfg` may be { error }: then only the administrator's settings answer, and `stripe` is unused.
export async function handleBilling(body, user, { stripe, db, cfg }) {
  if (['settings', 'enable', 'disable', 'resync'].includes(body?.action)) return handleSettings(body.action, user, { stripe, db, cfg })
  if (cfg.error) return reply(503, { error: cfg.error })
  if (body?.action === 'prices') return reply(200, await loadPrices(stripe, cfg))
  const ctx = await rpc(db, 'billing_context', { p_user_id: user.id })

  if (body?.action === 'portal') {
    if (!ctx.customer_id) return reply(404, { error: 'You have no billing history yet.' })
    const s = await stripe.billingPortal.sessions.create({ customer: ctx.customer_id, return_url: `${cfg.site}/billing` })
    return reply(200, { url: s.url })
  }

  if (body?.action !== 'checkout' || !PLANS.includes(body.plan)) return reply(400, { error: 'Unknown request.' })
  const teamName = String(body.team_name ?? '').trim().slice(0, 120)
  if (body.plan === 'team' && !teamName) return reply(400, { error: 'Enter your school or team name.' })
  if (ctx.plans.includes(body.plan) || ctx.plans.includes('team')) {
    return reply(409, { error: 'You already have this plan. Use Manage billing to change it.' })
  }

  const customer = await customerFor(user, ctx, { stripe, db })
  // Close checkouts left open in other tabs so one athlete can't pay twice.
  const open = await stripe.checkout.sessions.list({ customer, status: 'open', limit: 20 })
  for (const s of open.data) {
    try { await stripe.checkout.sessions.expire(s.id) } catch { /* completed or expired meanwhile */ }
  }

  const metadata = { user_id: user.id, plan: body.plan, ...(body.plan === 'team' && { team_name: teamName }) }
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer,
    client_reference_id: user.id,
    line_items: [{ price: cfg.prices[body.plan], quantity: 1 }],
    metadata,
    subscription_data: { metadata },
    ...(body.plan === 'pro' && ctx.founding && cfg.foundingCoupon && { discounts: [{ coupon: cfg.foundingCoupon }] }),
    success_url: `${cfg.site}/billing?checkout=success`,
    cancel_url: `${cfg.site}/billing?checkout=canceled`,
  })
  return reply(200, { url: session.url })
}

const iso = (s) => (s ? new Date(s * 1000).toISOString() : null)
const idOf = (x) => (typeof x === 'string' ? x : x?.id ?? null)
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

// Maps a Stripe subscription to sync_subscription() args; null = not a PitchKit plan.
export function subscriptionArgs(sub, prices, syncedAt) {
  const item = sub.items?.data?.[0]
  const price = item?.price?.id ?? null
  // Price wins over metadata; metadata covers subscribers on a retired price.
  const plan = PLANS.find((p) => prices[p] === price) ?? PLANS.find((p) => p === sub.metadata?.plan)
  if (!plan) return null
  const uid = sub.metadata?.user_id
  return {
    p_subscription_id: sub.id,
    p_customer_id: idOf(sub.customer),
    p_user_id: UUID.test(uid ?? '') ? uid : null,
    p_plan: plan,
    p_status: sub.status,
    p_price_id: price,
    // Newer Stripe API versions keep the period on the item; the portal may set cancel_at instead of the flag.
    p_period_end: iso(sub.cancel_at ?? item?.current_period_end ?? sub.current_period_end),
    p_cancel_at_period_end: Boolean(sub.cancel_at_period_end || sub.cancel_at),
    p_synced_at: syncedAt,
    p_team_name: sub.metadata?.team_name ?? null,
  }
}

function subscriptionId(event) {
  const o = event.data.object
  if (event.type.startsWith('customer.subscription.')) return o.id
  if (event.type === 'checkout.session.completed') return idOf(o.subscription)
  return null
}

// Writes one Stripe subscription to the database. Returns how many Pro plans it replaced.
async function saveSubscription(args, { stripe, db }) {
  const replaced = await rpc(db, 'sync_subscription', args)
  // A new Team License covers its buyer, so their own Pro plan stops renewing.
  for (const pro of replaced ?? []) await stripe.subscriptions.update(pro, { cancel_at_period_end: true })
  return replaced?.length ?? 0
}

// Idempotent and order-independent: every event re-reads the subscription from Stripe.
export async function handleStripeEvent(event, { stripe, db, cfg, now = () => new Date() }) {
  const id = subscriptionId(event)
  if (!id) return { handled: false }
  const syncedAt = now().toISOString()
  const args = subscriptionArgs(await stripe.subscriptions.retrieve(id), cfg.prices, syncedAt)
  if (!args) return { handled: false }
  const replaced = await saveSubscription(args, { stripe, db })
  return { handled: true, status: args.p_status, replaced }
}

const LIVE = ['active', 'trialing', 'past_due']
const same = (a, k) => k.plan === a.p_plan && k.status === a.p_status && k.price_id === a.p_price_id
  && k.cancel_at_period_end === a.p_cancel_at_period_end
  && (Date.parse(k.period_end ?? '') || 0) === (Date.parse(a.p_period_end ?? '') || 0)

// Reads every subscription from Stripe and repairs whatever a missed webhook left behind.
// Never ends a plan because Stripe doesn't list it: a key for the wrong account would
// otherwise lock everyone out. Those are counted as `unknown` for the administrator.
export async function resyncSubscriptions({ stripe, db, cfg, now = () => new Date() }) {
  const known = new Map()
  for (let after = ''; ;) {
    const page = await rpc(db, 'subscription_states', { p_after: after, p_limit: 500 })
    for (const k of page) known.set(k.id, k)
    if (page.length < 500) break
    after = page.at(-1).id
  }
  const count = { checked: 0, fixed: 0, failed: 0, unknown: 0 }
  const seen = new Set()
  for (let after; ;) {
    // Taken before the read, so a webhook that lands meanwhile wins.
    const syncedAt = now().toISOString()
    const page = await stripe.subscriptions.list({ status: 'all', limit: 100, ...(after && { starting_after: after }) })
    for (const sub of page.data) {
      seen.add(sub.id)
      const args = subscriptionArgs(sub, cfg.prices, syncedAt)
      if (!args) continue
      count.checked++
      const k = known.get(sub.id)
      const changed = k ? !same(args, k) : LIVE.includes(args.p_status)
      // A live Team License is always written: that also finishes a Pro cancellation that failed halfway.
      if (!changed && !(args.p_plan === 'team' && LIVE.includes(args.p_status))) continue
      // One bad record must not hold up the rest.
      try { const replaced = await saveSubscription(args, { stripe, db }); if (changed || replaced) count.fixed++ } catch { count.failed++ }
    }
    if (!page.has_more || !page.data.length) break
    after = page.data.at(-1).id
  }
  for (const k of known.values()) if (k.live && !seen.has(k.id)) count.unknown++
  await rpc(db, 'record_resync', { p_result: count })
  return count
}

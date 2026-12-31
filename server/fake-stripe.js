// In-memory Stripe for tests: just the calls billing.js makes, plus pay()/cancel() to act as the customer.
export function fakeStripe() {
  const state = { customers: [], sessions: [], subs: {}, portal: [] }
  let n = 0
  const byKey = {}
  const event = (type, object) => ({ id: `evt_${++n}`, type, data: { object: structuredClone(object) } })
  return {
    state,
    prices: { retrieve: async (id) => {
      const p = { price_pro: [1500, 'month'], price_team: [250000, 'year'] }[id]
      if (!p) throw new Error('No such price')
      return { id, active: true, currency: 'usd', unit_amount: p[0], recurring: { interval: p[1] } }
    } },
    customers: { create: async (p, o) => (byKey[o?.idempotencyKey] ??= (state.customers.push({ id: `cus_${++n}`, ...p }), state.customers.at(-1))) },
    checkout: { sessions: {
      list: async ({ customer, status }) => ({ data: state.sessions.filter((s) => s.customer === customer && s.status === status) }),
      expire: async (id) => { state.sessions.find((s) => s.id === id).status = 'expired' },
      create: async (p) => { const s = { id: `cs_${++n}`, status: 'open', url: `https://checkout.stripe.test/${n}`, ...p }; state.sessions.push(s); return s },
    } },
    billingPortal: { sessions: { create: async (p) => { state.portal.push(p); return { url: 'https://billing.stripe.test/p' } } } },
    subscriptions: {
      retrieve: async (id) => structuredClone(state.subs[id]),
      list: async ({ limit = 10, starting_after: after }) => { // newest first, like Stripe
        const all = Object.values(state.subs).reverse(); const from = after ? all.findIndex((x) => x.id === after) + 1 : 0
        return { data: structuredClone(all.slice(from, from + limit)), has_more: from + limit < all.length }
      },
      update: async (id, p) => Object.assign(state.subs[id], p),
    },
    pay(sessionId) {
      const s = state.sessions.find((x) => x.id === sessionId)
      if (s.status !== 'open') throw new Error('session is not open')
      const id = `sub_${++n}`
      state.subs[id] = { id, customer: s.customer, status: 'active', cancel_at_period_end: false, metadata: s.subscription_data.metadata,
        items: { data: [{ price: { id: s.line_items[0].price }, current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400 }] } }
      Object.assign(s, { status: 'complete', subscription: id })
      return event('checkout.session.completed', s)
    },
    updated: (id, patch = {}) => event('customer.subscription.updated', Object.assign(state.subs[id], patch)),
  }
}

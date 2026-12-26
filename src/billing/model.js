export const PLAN_LABELS = { free: 'Free', pro: 'Athlete Pro', team: 'Team License' }

// `plan` is my_plan()'s result. null/undefined means it could not be loaded: the UI then
// stays open and the database, which enforces every limit, has the final say.
export const isPro = (plan) => plan?.has_pro ?? true

export function saveGate(plan, signedIn) {
  if (!plan?.billing_enabled) return 'ok'
  if (!signedIn) return 'signin'
  return plan.pitch_limit !== null && plan.pitches_used >= plan.pitch_limit ? 'upgrade' : 'ok'
}

// "$15 a month" from what Stripe returns, or null when it isn't known.
export function priceText(p) {
  if (!p?.usable || !Number.isInteger(p.amount)) return null
  const f = new Intl.NumberFormat('en-US', { style: 'currency', currency: p.currency, trailingZeroDisplay: 'stripIfInteger' })
  return `${f.format(p.amount / 10 ** f.resolvedOptions().maximumFractionDigits)} a ${p.interval}`
}

const day = (iso) => new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })

export function planSummary(plan) {
  const s = plan.subscription
  if (plan.team?.role === 'athlete' && plan.plan === 'team' && !(s?.live && s.plan === 'team')) return `Covered by ${plan.team.name}.`
  if (s?.live) {
    if (s.status === 'past_due') return 'Your last payment failed. Update your card in Manage billing to keep your plan.'
    if (!s.current_period_end) return 'Active.'
    return s.cancel_at_period_end ? `Canceled. You keep access until ${day(s.current_period_end)}.` : `Renews ${day(s.current_period_end)}.`
  }
  if (s?.status === 'unpaid') return 'Your plan is paused because a payment failed. Use Manage billing to fix it.'
  return `${plan.pitches_used} of ${plan.pitch_limit ?? 'unlimited'} free ${plan.pitch_limit === 1 ? 'pitch' : 'pitches'} used.`
}

export function parseEmails(text) {
  const all = [...new Set(String(text).split(/[\s,;<>"]+/).map((e) => e.trim().toLowerCase()).filter((e) => e.includes('@')))]
  const ok = (e) => e.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)
  return { emails: all.filter(ok), invalid: all.filter((e) => !ok(e)) }
}

// The last daily comparison with Stripe, in words, for the administrator.
export function resyncText(r) {
  if (!r?.at) return 'Subscriptions have not been checked against Stripe yet.'
  const when = `Last checked against Stripe ${new Date(r.at).toLocaleString()}: ${r.checked} ${r.checked === 1 ? 'subscription' : 'subscriptions'}`
  const parts = [r.fixed ? `${r.fixed} corrected` : 'nothing to correct', r.failed && `${r.failed} could not be saved`].filter(Boolean)
  return `${when}, ${parts.join(', ')}.`
}

import { useEffect, useState } from 'react'
import Shell from '../auth/Shell'
import { useSession } from '../auth/session'
import { PLAN_LABELS, planSummary, priceText } from './model'
import { getPrices, goToBilling, usePlan } from './store'

const params = new URLSearchParams(window.location.search)

export default function Billing() {
  const session = useSession()
  const [plan, refresh] = usePlan(session)
  const [teamName, setTeamName] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  // Stripe's webhook usually lands within seconds of the redirect back.
  const [waiting, setWaiting] = useState(params.get('checkout') === 'success')

  useEffect(() => {
    if (session === null) window.location.replace(`/login?next=${encodeURIComponent(`/billing${window.location.search}`)}`)
  }, [session])

  const userId = session?.user.id
  const [prices, setPrices] = useState(null)
  const selling = !!userId && plan?.billing_enabled === true
  useEffect(() => {
    if (!selling) return
    let live = true
    getPrices().then((p) => live && setPrices(p))
    return () => { live = false }
  }, [selling])
  const priced = (label, p) => [label, priceText(p)].filter(Boolean).join(': ')
  useEffect(() => {
    if (!waiting || !userId) return
    let tries = 0
    const t = setInterval(async () => {
      tries++
      const p = await refresh().catch(() => null)
      // Only the buyer's own live subscription confirms the purchase.
      if (p?.subscription?.live || tries >= 15) { clearInterval(t); setWaiting(false) }
    }, 2000)
    return () => clearInterval(t)
  }, [waiting, userId, refresh])

  const go = async (key, body) => {
    setBusy(key); setErr('')
    try { await goToBilling(body) } catch (e) { setErr(e.message); setBusy('') }
  }

  const own = plan?.subscription?.live ? plan.subscription.plan : null
  const unpaid = plan?.subscription?.status === 'unpaid'
  return (
    <Shell>
      <h1>Your plan</h1>
      {err && <p role="alert" className="alert">{err}</p>}
      {waiting && <p role="status">Payment received. Activating your plan…</p>}
      {!waiting && params.get('checkout') === 'success' && plan && !own && <p role="status">Your plan is still activating. Reload this page in a minute.</p>}
      {params.get('checkout') === 'canceled' && !own && <p role="status">Checkout canceled. You haven't been charged.</p>}
      {plan === undefined && <p role="status">Loading…</p>}
      {plan === null && <p role="alert">Could not load your plan. Reload to try again.</p>}
      {plan && !plan.billing_enabled && <p>Every feature is included on this site. There is nothing to buy.</p>}
      {plan?.billing_enabled && session && (
        <>
          <section className="card stack">
            <h2 className="h3">{PLAN_LABELS[plan.plan]}</h2>
            <p>{planSummary(plan)}</p>
            <div className="actions">
              {plan.can_manage_billing && <button className="btn btn-secondary" disabled={!!busy} onClick={() => go('portal', { action: 'portal' })}>{busy === 'portal' ? 'Opening…' : 'Manage billing'}</button>}
              {plan.team?.role === 'owner' && <a className="btn btn-primary" href="/team">Manage roster</a>}
            </div>
            {plan.can_manage_billing && <p className="small">Change your card, download invoices or cancel anytime.</p>}
            {plan.team?.role === 'athlete' && own === 'pro' && !plan.subscription.cancel_at_period_end && (
              <p>{plan.team.name} already covers you, so you can cancel your own Athlete Pro plan.</p>
            )}
          </section>

          {!waiting && !own && !unpaid && plan.plan === 'free' && (
            <section className="card stack">
              <h2 className="h3">{priced('Athlete Pro', prices?.pro)}</h2>
              <ul><li>Unlimited pitches, every business category</li><li>Prospect tracker with day-4 and day-10 reminders</li><li>PDF export</li></ul>
              <button className="btn btn-primary" disabled={!!busy} onClick={() => go('pro', { action: 'checkout', plan: 'pro' })}>{busy === 'pro' ? 'Opening checkout…' : 'Upgrade to Athlete Pro'}</button>
              <p className="small">Cancel anytime. You keep access until the end of the period you paid for.</p>
            </section>
          )}

          {!waiting && own !== 'team' && !unpaid && plan.team?.role !== 'athlete' && (
            <form className="card stack" onSubmit={(e) => { e.preventDefault(); go('team', { action: 'checkout', plan: 'team', team_name: teamName }) }}>
              <h2 className="h3">{priced('Team License', prices?.team)}</h2>
              <p>For athletic departments. Every athlete on your roster gets Athlete Pro, with no per-athlete fee.</p>
              {own === 'pro' && <p className="small">Your Athlete Pro plan will stop renewing once the Team License starts.</p>}
              <label className="field"><span>School or team name</span><input required maxLength={120} value={teamName} onChange={(e) => setTeamName(e.target.value)} /></label>
              <button className="btn btn-secondary" disabled={!!busy}>{busy === 'team' ? 'Opening checkout…' : 'Buy a Team License'}</button>
            </form>
          )}
          <p className="small">Payments are handled by Stripe. PitchKit never sees your card number.</p>
        </>
      )}
    </Shell>
  )
}

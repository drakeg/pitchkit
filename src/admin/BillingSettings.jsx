import { useEffect, useState } from 'react'
import { billingSettings } from '../billing/store'
import { selfHosted } from '../lib/config'
import { resyncText } from '../billing/model'

const GUIDE = selfHosted
  ? 'https://github.com/drakeg/pitchkit/blob/main/SELF_HOSTING.md#charge-for-plans'
  : 'https://github.com/drakeg/pitchkit#turn-billing-on-test-mode'

// Turns paid plans on or off. The server checks the Stripe setup before switching on.
export default function BillingSettings() {
  const [s, setS] = useState(undefined)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => {
    let live = true
    billingSettings('settings').then((d) => live && setS(d)).catch(() => live && setS(null))
    return () => { live = false }
  }, [])

  async function change(action) {
    setBusy(true); setErr('')
    // Reload, so the menu and every plan limit follow the new setting.
    try { await billingSettings(action); window.location.reload() } catch (e) { setErr(e.message); setBusy(false) }
  }

  async function check() {
    setBusy(true); setErr('')
    try { const r = await billingSettings('resync'); setS((x) => ({ ...x, last_resync: r.last_resync })) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  return (
    <section className="card stack">
      <h2 className="h3">Billing</h2>
      {s === undefined && <p role="status">Loading…</p>}
      {s === null && <p>Billing isn't available on this site right now. <a href={GUIDE}>How to set it up</a></p>}
      {err && <p role="alert" className="alert">{err}</p>}
      {s && s.enabled && (
        <>
          <p>Paid plans are <strong>on</strong>{s.live ? '.' : ', in Stripe test mode. No real cards are charged.'}</p>
          {s.problem && <p role="alert" className="alert">People can't pay right now: {s.problem}</p>}
          <p className="small">Turning billing off makes every feature free again. It doesn't cancel anyone's subscription: do that in Stripe, or they keep paying.</p>
          <button className="btn btn-secondary" disabled={busy} onClick={() => change('disable')}>Turn billing off</button>
        </>
      )}
      {s && s.ready && (
        <div className="stack">
          <p className="small">{resyncText(s.last_resync)}</p>
          {s.last_resync?.unknown > 0 && <p role="alert" className="alert">{s.last_resync.unknown} active {s.last_resync.unknown === 1 ? 'plan is' : 'plans are'} not in this Stripe account. Check that the key belongs to the right account. Nobody lost access.</p>}
          <button className="btn btn-secondary" disabled={busy} onClick={check}>{busy ? 'Working…' : 'Check with Stripe now'}</button>
        </div>
      )}
      {s && !s.enabled && (
        <>
          <p>Every feature is free. You can charge for Athlete Pro and Team License through your own Stripe account.</p>
          {s.ready ? (
            <>
              <p className="small">Once billing is on, saving a pitch needs an account, free accounts keep one saved pitch, and the tracker and reminders need a paid plan. Nothing is deleted.</p>
              {s.unlicensed_teams > 0 && <p role="note"><strong>{s.unlicensed_teams === 1 ? 'One department has' : `${s.unlicensed_teams} departments have`} no Team License.</strong> Their athletes drop to the Free plan until the department buys one. That includes your own, if you have one.</p>}
              <button className="btn btn-primary" disabled={busy} onClick={() => change('enable')}>{s.live ? 'Turn billing on (real charges)' : 'Turn billing on (test mode)'}</button>
            </>
          ) : <p>{s.problem} <a href={GUIDE}>How to set it up</a></p>}
        </>
      )}
    </section>
  )
}

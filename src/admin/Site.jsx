import { useEffect, useState } from 'react'
import Shell from '../auth/Shell'
import { useSession } from '../auth/session'
import { emailLinks, selfHosted } from '../lib/config'
import { brandChanged, setSiteBranding, useMyBrand, useSite } from '../brand/store'
import BrandingForm from '../team/BrandingForm'
import BillingSettings from './BillingSettings'

const EMPTY = { name: null, logo: null, primary: null, secondary: null }

// Administrator settings for the whole install.
export default function Site() {
  const session = useSession()
  const { is_admin: isAdmin, loaded } = useMyBrand(session)
  const site = useSite()
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (session === null) window.location.replace('/login?next=/admin') }, [session])

  async function save(b) {
    setBusy(true); setMsg(null)
    try { await setSiteBranding(b); brandChanged(); setMsg({ text: 'Saved.' }) } catch (e) { setMsg({ err: true, text: e.message }) } finally { setBusy(false) }
  }

  return (
    <Shell>
      <h1>Site settings</h1>
      {(!loaded || !site) && <p role="status">Loading…</p>}
      {loaded && !isAdmin && <p>Only the administrator can change these settings.</p>}
      {msg && <p role={msg.err ? 'alert' : 'status'} className={msg.err ? 'alert' : ''}>{msg.text}</p>}
      {isAdmin && site && <BrandingForm value={site.brand ?? EMPTY} fallbackName="PitchKit" nameLabel="Site name" busy={busy} onSave={save}
        intro={`Shown on every page, including sign-in, and on shared pitches${selfHosted && emailLinks ? ', and in sign-in and password emails within a minute' : ''}. A department's own branding replaces it for that department.`} />}
      {isAdmin && <BillingSettings />}
    </Shell>
  )
}

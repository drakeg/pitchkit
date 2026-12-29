import { useState } from 'react'
import { emailLinks, selfHosted } from '../lib/config'
import { brandChanged, setSiteBranding, useSite } from '../brand/store'
import { useSettings } from '../starter'
import BrandingForm from '../team/BrandingForm'
import BillingSettings from './BillingSettings'

const EMPTY = { name: null, logo: null, primary: null, secondary: null }

// The starter's admin area shows this tab, to administrators only, at /admin/site.
export default function Site() {
  const { reload } = useSettings()
  const site = useSite()
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  async function save(b) {
    setBusy(true); setMsg(null)
    try { await setSiteBranding(b); brandChanged(); await reload(); setMsg({ text: 'Saved.' }) } catch (e) { setMsg({ err: true, text: e.message }) } finally { setBusy(false) }
  }

  return (
    <div className="site-settings">
      <div className="st-head"><h1>Branding and billing</h1></div>
      {!site && <p role="status">Loading…</p>}
      {msg && <p role={msg.err ? 'alert' : 'status'} className={msg.err ? 'alert' : ''}>{msg.text}</p>}
      {site && <BrandingForm value={site.brand ?? EMPTY} fallbackName="PitchKit" nameLabel="Site name" nameMax={60} busy={busy} onSave={save}
        intro={`Shown on every page, including sign-in, and on shared pitches${selfHosted && emailLinks ? ', and in sign-in and password emails within a minute' : ''}. A department's own branding replaces it for that department.`} />}
      <BillingSettings />
    </div>
  )
}

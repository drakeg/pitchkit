import { useState } from 'react'
import { DIVISIONS, generatePitch, pitchAsText } from './generate'
import { TEMPLATES } from './templates'
import { savePitch } from './store'
import { CopyButton, PitchBody } from './PitchBody'
import PdfButton from './PdfButton'
import { useMyBrand, useSite } from '../brand/store'
import { emailReminders } from '../lib/config'
import Shell from '../auth/Shell'
import { useSession } from '../auth/session'
import { addProspect } from '../tracker/store'
import { isPro, saveGate } from '../billing/model'
import { usePlan } from '../billing/store'
import Upgrade from '../billing/Upgrade'

// Keeps the form through sign-up, which can finish in another tab via an email link.
const DRAFT = 'pk_draft'
function readDraft() {
  try { return JSON.parse(localStorage.getItem(DRAFT)) ?? {} } catch { return {} }
}

const blankProfile = { name: '', school: '', division: '', sport: '', position: '', highlights: '', followers: '' }
const blankBusiness = { name: '', category: '', location: '', contact: '' }

function Field({ label, children }) {
  return <label className="field"><span>{label}</span>{children}</label>
}

export default function Generator() {
  const [profile, setProfile] = useState(() => ({ ...blankProfile, ...readDraft().profile }))
  const [business, setBusiness] = useState(() => ({ ...blankBusiness, ...readDraft().business }))
  const [pitch, setPitch] = useState(null)
  const [status, setStatus] = useState({ s: 'idle' })
  const [link, setLink] = useState('')
  const [tracked, setTracked] = useState(false)
  const session = useSession()
  const [plan, refreshPlan] = usePlan(session)
  const { brand: mine } = useMyBrand(session)
  const site = useSite()
  const brand = mine ?? site?.brand
  const gate = saveGate(plan, !!session)
  const p = (k) => ({ value: profile[k], onChange: (e) => setProfile({ ...profile, [k]: e.target.value }) })
  const b = (k) => ({ value: business[k], onChange: (e) => setBusiness({ ...business, [k]: e.target.value }) })

  async function generate(e) {
    e?.preventDefault()
    setStatus({ s: 'working' }); setLink(''); setTracked(false)
    try {
      setPitch(await generatePitch(profile, business))
      setStatus({ s: 'idle' })
    } catch (err) {
      setStatus({ s: 'error', msg: `${err.message} Fix that and press Generate again.` })
    }
  }

  async function share() {
    setStatus({ s: 'saving' })
    try {
      const slug = await savePitch(profile, business, pitch)
      setLink(`${window.location.origin}/p/${slug}`)
      try { localStorage.removeItem(DRAFT) } catch { /* storage blocked */ }
      if (session) refreshPlan().catch(() => {})
      if (session && isPro(plan)) {
        // The link is already saved; a tracker hiccup shouldn't fail the share.
        try {
          await addProspect({ business_name: business.name.trim().slice(0, 120), pitch_slug: slug, deal_value: Number(pitch.ask?.amount) || null, status: 'drafted' })
          setTracked(true)
        } catch { /* user can add it from the tracker's "saved pitches" list */ }
      }
      setStatus({ s: 'idle' })
    } catch (err) {
      if (err.code === 'P0402') refreshPlan().catch(() => {})
      setStatus({ s: 'error', msg: err.message, retry: /^P04/.test(err.code ?? '') ? undefined : share })
    }
  }

  function saveDraft() {
    try { localStorage.setItem(DRAFT, JSON.stringify({ profile, business })) } catch { /* storage blocked */ }
  }

  return (
    <Shell>
      <h1 className="no-print">Build your free sponsor pitch</h1>
      <p className="lede no-print">Fill in two short sections. You'll get a priced pitch, deliverables and a follow-up plan you can send today.</p>
      <form className="card intake-form no-print" onSubmit={generate} noValidate>
        <fieldset>
          <legend>You</legend>
          <Field label="Full name"><input required autoComplete="name" {...p('name')} /></Field>
          <Field label="School"><input required {...p('school')} /></Field>
          <Field label="Division">
            <select required {...p('division')}><option value="">Choose…</option>{DIVISIONS.map((d) => <option key={d}>{d}</option>)}</select>
          </Field>
          <Field label="Sport"><input required {...p('sport')} /></Field>
          <Field label="Position (optional)"><input {...p('position')} /></Field>
          <Field label="Total social followers (optional)"><input type="number" min="0" inputMode="numeric" {...p('followers')} /></Field>
          <Field label="Season highlights (optional)"><input placeholder="e.g. 8 assists, all-conference" {...p('highlights')} /></Field>
        </fieldset>
        <fieldset>
          <legend>The business</legend>
          <Field label="Business name"><input required {...b('name')} /></Field>
          <Field label="Category">
            <select required {...b('category')}><option value="">Choose…</option>{Object.entries(TEMPLATES).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}</select>
          </Field>
          {TEMPLATES[business.category] && <p className="small form-note" role="status">This pitch leads with {TEMPLATES[business.category].angle}.</p>}
          <Field label="Town or neighborhood (optional)"><input {...b('location')} /></Field>
          <Field label="Owner or manager's first name (optional)"><input {...b('contact')} /></Field>
        </fieldset>
        <button className="btn btn-primary" type="submit" disabled={status.s === 'working'}>{pitch ? 'Generate again' : 'Generate my pitch'}</button>
      </form>

      {status.s === 'error' && (
        <p role="alert" className="alert">{status.msg} {status.retry && <button className="btn btn-secondary" onClick={status.retry}>Retry</button>}</p>
      )}

      {pitch && (
        <section aria-live="polite">
          <PitchBody pitch={pitch} brand={brand} />
          <div className="card no-print">
            <h3>Follow-up plan</h3>
            <ul>{pitch.followUp.map((f) => <li key={f.day}><strong>Day {f.day}:</strong> {f.message}</li>)}</ul>
          </div>
          <div className="actions no-print">
            <CopyButton text={pitchAsText(pitch)} />
            <PdfButton locked={!isPro(plan)} />
            {gate === 'ok' && <button className="btn btn-primary" onClick={share} disabled={status.s === 'saving'}>{status.s === 'saving' ? 'Saving…' : 'Get a shareable link'}</button>}
            {gate === 'signin' && <a className="btn btn-primary" href="/login?next=/app" onClick={saveDraft}>Create a free account to share</a>}
          </div>
          {gate === 'upgrade' && !link && <Upgrade>You've used your free pitch. Athlete Pro gives you unlimited pitches, the prospect tracker and PDF export.</Upgrade>}
          {tracked && <p role="status" className="no-print">Added to your <a href="/tracker">tracker</a>. Mark it Sent once you've pitched them.</p>}
          {link && session === null && <p className="small no-print"><a href="/login?next=/tracker">Create a free account</a> to track this pitch{emailReminders && ' and get follow-up reminders'}.</p>}
          {link && <p role="status" className="no-print">Share this link with the business: <a href={link}>{link}</a> <CopyButton text={link} label="Copy link" /></p>}
        </section>
      )}
    </Shell>
  )
}

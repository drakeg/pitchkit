import { useState } from 'react'
import { CATEGORIES, DIVISIONS, generatePitch, pitchAsText } from './generate'
import { savePitch } from './store'
import { CopyButton, PitchBody } from './PitchBody'
import PdfButton from './PdfButton'
import Shell from '../auth/Shell'
import { useSession } from '../auth/session'
import { addProspect } from '../tracker/store'

const blankProfile = { name: '', school: '', division: '', sport: '', position: '', highlights: '', followers: '' }
const blankBusiness = { name: '', category: '', location: '', contact: '' }

function Field({ label, children }) {
  return <label className="field"><span>{label}</span>{children}</label>
}

export default function Generator() {
  const [profile, setProfile] = useState(blankProfile)
  const [business, setBusiness] = useState(blankBusiness)
  const [pitch, setPitch] = useState(null)
  const [status, setStatus] = useState({ s: 'idle' })
  const [link, setLink] = useState('')
  const [tracked, setTracked] = useState(false)
  const session = useSession()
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
      if (session) {
        // The link is already saved; a tracker hiccup shouldn't fail the share.
        try {
          await addProspect({ business_name: business.name.trim().slice(0, 120), pitch_slug: slug, deal_value: Number(pitch.ask?.amount) || null, status: 'drafted' })
          setTracked(true)
        } catch { /* user can add it from the tracker's "saved pitches" list */ }
      }
      setStatus({ s: 'idle' })
    } catch (err) {
      setStatus({ s: 'error', msg: err.message, retry: share })
    }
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
            <select required {...b('category')}><option value="">Choose…</option>{Object.entries(CATEGORIES).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}</select>
          </Field>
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
          <PitchBody pitch={pitch} />
          <div className="card no-print">
            <h3>Follow-up plan</h3>
            <ul>{pitch.followUp.map((f) => <li key={f.day}><strong>Day {f.day}:</strong> {f.message}</li>)}</ul>
          </div>
          <div className="actions no-print">
            <CopyButton text={pitchAsText(pitch)} />
            <PdfButton />
            <button className="btn btn-primary" onClick={share} disabled={status.s === 'saving'}>{status.s === 'saving' ? 'Saving…' : 'Get a shareable link'}</button>
          </div>
          {tracked && <p role="status" className="no-print">Added to your <a href="/tracker">tracker</a>. Mark it Sent once you've pitched them.</p>}
          {link && !session && session !== undefined && <p className="small no-print"><a href="/login?next=/tracker">Create a free account</a> to track this pitch and get follow-up reminders.</p>}
          {link && <p role="status" className="no-print">Share this link with the business: <a href={link}>{link}</a> <CopyButton text={link} label="Copy link" /></p>}
        </section>
      )}
    </Shell>
  )
}

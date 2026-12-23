import { useState } from 'react'
import { BrandMark } from '../brand/Brand'
import { brandVars } from '../brand/model'
import { readLogo } from '../brand/store'

const DEFAULTS = { primary: '#1e7a3c', secondary: '#17241c' }

function ColorField({ label, value, fallback, onChange }) {
  return (
    <div className="actions">
      <label className="color-field"><input type="color" value={value ?? fallback} onChange={(e) => onChange(e.target.value)} /><span>{label}</span></label>
      {value ? <button type="button" className="linkish" onClick={() => onChange(null)}>Use default<span className="sr-only"> {label.toLowerCase()}</span></button> : <span className="small">Default</span>}
    </div>
  )
}

export default function BrandingForm({ team, busy, onSave }) {
  const [b, setB] = useState(team.branding)
  const [err, setErr] = useState('')
  const set = (patch) => { setErr(''); setB((old) => ({ ...old, ...patch })) }
  const preview = { ...b, name: b.school_name?.trim() || team.name }

  async function pick(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try { set({ logo: await readLogo(file) }) } catch (x) { setErr(x.message) }
  }

  return (
    <form className="card stack" onSubmit={(e) => { e.preventDefault(); onSave(b) }}>
      <h2 className="h3">Branding</h2>
      <p className="small">Shown to your athletes in the app and to businesses on the pitches your athletes share.</p>
      <label className="field"><span>School or department name</span><input maxLength={120} placeholder={team.name} value={b.school_name ?? ''} onChange={(e) => set({ school_name: e.target.value })} /></label>
      <label className="field"><span>Logo (PNG or JPEG)</span><input type="file" accept="image/*" onChange={pick} /></label>
      {b.logo && <button type="button" className="linkish" onClick={() => set({ logo: null })}>Remove logo</button>}
      <ColorField label="Main color" value={b.primary} fallback={DEFAULTS.primary} onChange={(primary) => set({ primary })} />
      <ColorField label="Second color" value={b.secondary} fallback={DEFAULTS.secondary} onChange={(secondary) => set({ secondary })} />
      <div className="brand-preview" style={brandVars(preview)} aria-label="Preview" role="group">
        <span className="brand"><BrandMark brand={preview} /></span>
        <span className="btn btn-primary" aria-hidden="true">Button</span>
      </div>
      {err && <p role="alert" className="alert">{err}</p>}
      <button className="btn btn-primary" disabled={busy}>Save branding</button>
    </form>
  )
}

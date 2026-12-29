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

// `value` is { name, logo, primary, secondary }; `fallbackName` shows while the name is empty.
export default function BrandingForm({ value, fallbackName, nameLabel, nameMax = 120, intro, busy, onSave }) {
  const [b, setB] = useState(value)
  const [err, setErr] = useState('')
  const set = (patch) => { setErr(''); setB((old) => ({ ...old, ...patch })) }
  const preview = { ...b, name: b.name?.trim() || fallbackName }

  async function pick(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try { set({ logo: await readLogo(file) }) } catch (x) { setErr(x.message) }
  }

  return (
    <form className="card stack" onSubmit={(e) => { e.preventDefault(); onSave(b) }}>
      <h2 className="h3">Branding</h2>
      <p className="small">{intro}</p>
      <label className="field"><span>{nameLabel}</span><input maxLength={nameMax} placeholder={fallbackName} value={b.name ?? ''} onChange={(e) => set({ name: e.target.value })} /></label>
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

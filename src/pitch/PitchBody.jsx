import { useState } from 'react'
import { BrandMark } from '../brand/Brand'
import { brandVars } from '../brand/model'

export function PitchBody({ pitch, brand }) {
  return (
    <article className="card pitch" style={brandVars(brand)}>
      {(brand?.name || brand?.logo) && <header className="brand pitch-brand"><BrandMark brand={brand} /></header>}
      <p className="small muted">Subject</p>
      <h2>{pitch.subject}</h2>
      <p>{pitch.opener}</p>
      <h3>What you get</h3>
      <ul>{pitch.offer.map((o) => <li key={o}>{o}</li>)}</ul>
      <h3>The ask</h3>
      <p className="price">${pitch.ask.amount} <span className="small">for {pitch.ask.term}</span></p>
      <p>{pitch.ask.note}</p>
      <h3>Deliverables</h3>
      <ul>{pitch.deliverables.map((d) => <li key={d}>{d}</li>)}</ul>
      <p>{pitch.closing}</p>
    </article>
  )
}

// navigator.clipboard needs HTTPS or localhost; a LAN install on plain HTTP uses the old way.
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true } catch { /* fall through */ }
  const el = Object.assign(document.createElement('textarea'), { value: text })
  el.style.cssText = 'position:fixed;opacity:0'
  document.body.append(el); el.select()
  try { return document.execCommand('copy') } catch { return false } finally { el.remove() }
}

export function CopyButton({ text, label = 'Copy pitch text' }) {
  const [done, setDone] = useState(false)
  return (
    <button type="button" className="btn btn-secondary" onClick={async () => {
      if (await copyText(text)) { setDone(true); setTimeout(() => setDone(false), 2000) }
    }}>{done ? 'Copied' : label}</button>
  )
}

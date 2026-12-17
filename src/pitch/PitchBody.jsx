import { useState } from 'react'

export function PitchBody({ pitch }) {
  return (
    <article className="card pitch">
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

export function CopyButton({ text, label = 'Copy pitch text' }) {
  const [done, setDone] = useState(false)
  return (
    <button type="button" className="btn btn-secondary" onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000) } catch { /* clipboard blocked */ }
    }}>{done ? 'Copied' : label}</button>
  )
}

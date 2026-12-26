import { useEffect, useState } from 'react'
import Shell from '../auth/Shell'
import { useSession } from '../auth/session'
import { isPro } from '../billing/model'
import { usePlan } from '../billing/store'
import { discovery } from '../lib/config'
import { readDraft, saveDraft } from '../pitch/draft'
import { TEMPLATES } from '../pitch/templates'
import { addProspect, listProspects } from '../tracker/store'
import { DISTANCES, countByCategory, filterBusinesses, mapUrl, sameName, toPitchBusiness, toProspect } from './model'
import { findBusinesses } from './store'

const PAGE = 25

export default function Discover() {
  const session = useSession()
  const [plan] = usePlan(session)
  const [near, setNear] = useState(() => readDraft().near ?? readDraft().profile?.school ?? '')
  const [miles, setMiles] = useState(3)
  const [category, setCategory] = useState('')
  const [chains, setChains] = useState(false)
  const [found, setFound] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [tracked, setTracked] = useState([])
  const signedIn = !!session

  useEffect(() => {
    if (!signedIn) return
    let live = true
    // Only marks what is already tracked, so a failure is harmless.
    listProspects().then((rows) => live && setTracked(rows.map((r) => r.business_name))).catch(() => {})
    return () => { live = false }
  }, [signedIn])

  async function search(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    try {
      setFound({ ...await findBusinesses(near, miles), near: near.trim() })
      setShown(PAGE); setCategory(''); saveDraft({ near })
    } catch (x) { setErr(x.message); setFound(null) } finally { setBusy(false) }
  }

  function pitch(b) {
    saveDraft({ business: toPitchBusiness(b, found.near) })
    window.location.href = '/app'
  }
  async function track(b) {
    setErr('')
    try { await addProspect(toProspect(b)); setTracked((t) => [...t, b.name]) } catch (x) { setErr(x.message) }
  }

  const list = found ? filterBusinesses(found.businesses, { category, chains }) : []
  const counts = found ? countByCategory(found.businesses, chains) : {}
  const total = Object.values(counts).reduce((a, b) => a + b, 0)

  return (
    <Shell>
      <h1>Find businesses near campus</h1>
      <p className="lede">Search around your school or town, then pitch the ones you like.</p>
      {!discovery && <p>Business search is turned off on this site. <a href="/app">Type a business in yourself</a>.</p>}
      {discovery && session === null && <p><a className="btn btn-primary" href="/login?next=/discover">Create a free account to search</a></p>}
      {discovery && session && (
        <form className="card tracker-add" onSubmit={search}>
          <label className="field"><span>Campus or town</span><input required minLength={3} maxLength={120} placeholder="Adrian College, Adrian MI" value={near} onChange={(e) => setNear(e.target.value)} /></label>
          <label className="field"><span>Within</span>
            <select value={miles} onChange={(e) => setMiles(Number(e.target.value))}>{DISTANCES.map((d) => <option key={d} value={d}>{d} {d === 1 ? 'mile' : 'miles'}</option>)}</select>
          </label>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Searching…' : 'Search'}</button>
          {busy && <p role="status" className="small form-note">This can take up to half a minute.</p>}
        </form>
      )}
      {err && <p role="alert" className="alert">{err}</p>}

      {found && (
        <>
          <p role="status">{total === 0 ? 'No businesses found' : `${total} ${total === 1 ? 'business' : 'businesses'}`} within {found.miles} {found.miles === 1 ? 'mile' : 'miles'} of <strong>{found.place}</strong>.{' '}
            <span className="small">Wrong place? Add the town and state.</span></p>
          <div className="filters">
            <label className="field"><span>Kind of business</span>
              <select value={category} onChange={(e) => { setCategory(e.target.value); setShown(PAGE) }}>
                <option value="">All ({total})</option>
                {Object.entries(TEMPLATES).filter(([k]) => counts[k] || k === category).map(([k, t]) => <option key={k} value={k}>{t.label} ({counts[k] ?? 0})</option>)}
              </select>
            </label>
            <label className="check"><input type="checkbox" checked={chains} onChange={(e) => { setChains(e.target.checked); setShown(PAGE) }} /><span>Include national chains</span></label>
          </div>
          <ul className="plain businesses">{list.slice(0, shown).map((b) => (
            <li key={b.id} className="card">
              <div>
                <h2 className="h3">{b.name}</h2>
                <p className="small">{TEMPLATES[b.category]?.label} · {b.miles < 0.1 ? 'under 0.1' : b.miles} mi{b.chain && ' · chain'}</p>
                {(b.address || b.town) && <p className="small">{[b.address, b.town].filter(Boolean).join(', ')}</p>}
                <p className="small links">
                  {b.phone && <a href={`tel:${b.phone.split(';')[0].replace(/[^\d+]/g, '')}`}>{b.phone.split(';')[0]}</a>}
                  {b.website && <a href={b.website} target="_blank" rel="noopener noreferrer nofollow">Website</a>}
                  <a href={mapUrl(b)} target="_blank" rel="noopener noreferrer">Map</a>
                </p>
              </div>
              <div className="actions">
                <button className="btn btn-primary" aria-label={`Pitch ${b.name}`} onClick={() => pitch(b)}>Pitch</button>
                {isPro(plan) && (tracked.some((t) => sameName(t, b.name)) ? <span className="small">In your tracker</span>
                  : <button className="linkish" aria-label={`Track ${b.name}`} onClick={() => track(b)}>Track it</button>)}
              </div>
            </li>
          ))}</ul>
          {list.length > shown && <button className="btn btn-secondary" onClick={() => setShown(shown + PAGE)}>Show more</button>}
          <p className="small">Business data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. It can be incomplete or out of date, so check before you visit.</p>
        </>
      )}
    </Shell>
  )
}

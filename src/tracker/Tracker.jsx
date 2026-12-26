import { useCallback, useEffect, useState } from 'react'
import Shell from '../auth/Shell'
import { useSession } from '../auth/session'
import { isPro } from '../billing/model'
import { usePlan } from '../billing/store'
import Upgrade from '../billing/Upgrade'
import { discovery, emailReminders } from '../lib/config'
import { STATUSES, STATUS_LABELS, contactParts, filterProspects, money, nextReminder, parseDealValue, summarize, toCsv } from './model'
import { addProspect, deleteProspect, listMyPitches, listProspects, updateProspect } from './store'

const blank = { business_name: '', contact: '', deal_value: '', status: 'drafted', pitch_slug: '' }

const followUp = emailReminders ? 'Next reminder' : 'Follow up'

function download(rows) {
  const url = URL.createObjectURL(new Blob(['\ufeff', toCsv(rows)], { type: 'text/csv;charset=utf-8' }))
  Object.assign(document.createElement('a'), { href: url, download: 'pitchkit-prospects.csv' }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export default function Tracker() {
  const session = useSession()
  const [plan] = usePlan(session)
  const canEdit = isPro(plan)
  const [rows, setRows] = useState(null)
  const [pitches, setPitches] = useState([])
  const [form, setForm] = useState(blank)
  const [filter, setFilter] = useState({ status: '', text: '' })
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    try {
      const [p, mine] = await Promise.all([listProspects(), listMyPitches()])
      setRows(p); setPitches(mine)
    } catch (e) { setErr(e.message) }
  }, [])

  useEffect(() => {
    if (session === null) window.location.replace('/login?next=/tracker')
    else if (session) load()
  }, [session, load])

  const run = async (fn) => { setErr(''); try { await fn() } catch (e) { setErr(e.message) } }
  const replace = (row) => setRows((rs) => rs.map((r) => (r.id === row.id ? row : r)))

  const add = (e) => { e.preventDefault(); run(async () => {
    const row = await addProspect({
      business_name: form.business_name.trim(), contact: form.contact.trim() || null, status: form.status,
      deal_value: parseDealValue(form.deal_value), pitch_slug: form.pitch_slug || null,
    })
    setRows((rs) => [row, ...rs]); setForm(blank)
  }) }

  const tracked = new Set((rows ?? []).map((r) => r.pitch_slug).filter(Boolean))
  const untracked = pitches.filter((p) => !tracked.has(p.slug))
  const sum = summarize(rows ?? [])
  const visible = filterProspects(rows ?? [], filter)

  return (
    <Shell>
      <h1>Prospect tracker</h1>
      <p className="lede">Mark a pitch <strong>Sent</strong> {emailReminders ? "and we'll email you a follow-up reminder on day 4 and day 10." : 'to see when to follow up: day 4 and day 10.'}</p>
      {err && <p role="alert" className="alert">{err} <button className="btn btn-secondary" onClick={() => { setErr(''); load() }}>Retry</button></p>}
      {rows === null && !err && <p role="status">Loading…</p>}
      {rows && (
        <>
          <dl className="stats">
            <div><dt>Open</dt><dd>{sum.open}</dd></div>
            <div><dt>Pipeline</dt><dd>{money(sum.pipelineValue)}</dd></div>
            <div><dt>Won</dt><dd>{sum.won}</dd></div>
            <div><dt>Won value</dt><dd>{money(sum.wonValue)}</dd></div>
          </dl>

          {!canEdit && <Upgrade>The prospect tracker and follow-up reminders are part of Athlete Pro.{rows.length > 0 && ' Your prospects are saved. You can view or delete them, but not edit them.'}</Upgrade>}

          {canEdit && <form className="card tracker-add" onSubmit={add}>
            <h2 className="h3">Add a prospect</h2>
            <label className="field"><span>Business</span><input required maxLength={120} value={form.business_name} onChange={(e) => setForm({ ...form, business_name: e.target.value })} /></label>
            <label className="field"><span>Contact (optional)</span><input maxLength={200} value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></label>
            <label className="field"><span>Deal value (optional)</span><input inputMode="decimal" placeholder="$250" value={form.deal_value} onChange={(e) => setForm({ ...form, deal_value: e.target.value })} /></label>
            <label className="field"><span>Status</span>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}</select>
            </label>
            <button className="btn btn-primary">Add</button>
          </form>}

          {untracked.length > 0 && (
            <div className="card">
              <h2 className="h3">Your saved pitches</h2>
              <ul className="plain">{untracked.map((p) => (
                <li key={p.slug}>
                  <a href={`/p/${p.slug}`}>{p.business}</a> · {money(p.amount)}{' '}
                  {canEdit && <button className="linkish" onClick={() => run(async () => {
                    const row = await addProspect({ business_name: (p.business || 'Business').slice(0, 120), pitch_slug: p.slug, deal_value: parseDealValue(p.amount), status: 'drafted' })
                    setRows((rs) => [row, ...rs])
                  })}>Track it</button>}
                </li>
              ))}</ul>
            </div>
          )}

          {rows.length === 0 ? canEdit && <p>No prospects yet. <a href="/app">Build a pitch</a>{discovery && <>, <a href="/discover">find businesses near campus</a></>} or add one above.</p> : (
            <>
              <div className="filters">
                <label className="field"><span>Search</span><input type="search" value={filter.text} onChange={(e) => setFilter({ ...filter, text: e.target.value })} /></label>
                <label className="field"><span>Show</span>
                  <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
                    <option value="">All ({rows.length})</option>
                    {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]} ({sum.byStatus[s]})</option>)}
                  </select>
                </label>
                <button className="linkish" onClick={() => download(visible)}>Download CSV</button>
              </div>
              {visible.length === 0 && <p role="status">No prospects match.</p>}
              {/* Phones show each row as a card, which would drop the table's meaning without explicit roles. */}
              {visible.length > 0 && <table className="tracker" role="table">
                <thead role="rowgroup"><tr role="row">{['Business', 'Status', 'Deal value', followUp].map((h) => <th role="columnheader" key={h}>{h}</th>)}<th role="columnheader"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody role="rowgroup">{visible.map((r) => {
                  const next = nextReminder(r)
                  return (
                    <tr role="row" key={r.id}>
                      <td role="cell" className="cell-main">
                        {r.pitch_slug ? <a href={`/p/${r.pitch_slug}`}>{r.business_name}</a> : r.business_name}
                        {r.contact && <div className="small links">{contactParts(r.contact).map((c) => (c.href
                          ? <a key={c.text} href={c.href} {...(/^http/i.test(c.href) && { target: '_blank', rel: 'noopener noreferrer nofollow' })}>{c.text}</a> : <span key={c.text}>{c.text}</span>))}</div>}
                        {(canEdit || r.notes) && <details>
                          <summary className="small">{r.notes ? 'Notes' : 'Add notes'}</summary>
                          <textarea rows={3} maxLength={2000} readOnly={!canEdit} aria-label={`Notes for ${r.business_name}`} defaultValue={r.notes ?? ''}
                            onBlur={(e) => { const v = e.target.value.trim() || null; if (canEdit && v !== (r.notes ?? null)) run(async () => replace(await updateProspect(r.id, { notes: v }))) }} />
                        </details>}
                      </td>
                      <td role="cell" data-label="Status">
                        <select disabled={!canEdit} aria-label={`Status for ${r.business_name}`} value={r.status} onChange={(e) => run(async () => replace(await updateProspect(r.id, { status: e.target.value })))}>
                          {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                        </select>
                      </td>
                      <td role="cell" data-label="Deal value">
                        <input disabled={!canEdit} aria-label={`Deal value for ${r.business_name}`} inputMode="decimal" defaultValue={r.deal_value ?? ''} key={`${r.id}-${r.deal_value}`}
                          onBlur={(e) => { if (e.target.value !== String(r.deal_value ?? '')) run(async () => replace(await updateProspect(r.id, { deal_value: parseDealValue(e.target.value) }))) }} />
                      </td>
                      <td role="cell" className="small" data-label={followUp}>{next && canEdit ? `Day ${next.day} · ${next.at.toLocaleDateString()}` : '—'}</td>
                      <td role="cell"><button className="linkish" aria-label={`Delete ${r.business_name}`} onClick={() => { if (window.confirm(`Delete ${r.business_name}?`)) run(async () => { await deleteProspect(r.id); setRows((rs) => rs.filter((x) => x.id !== r.id)) }) }}>Delete</button></td>
                    </tr>
                  )
                })}</tbody>
              </table>}
            </>
          )}
        </>
      )}
    </Shell>
  )
}

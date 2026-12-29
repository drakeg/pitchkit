import { useCallback, useEffect, useState } from 'react'
import { useAuth } from './auth'
import { sb, q } from './client'
import { useSettings } from './settings'
import { Field, FormError, Shell, useTitle } from './ui'
import { EMAIL_RE, contrastOnWhite } from './util'

// The UI hides admin pages from non-admins; the database enforces it.
// Every admin_* RPC and admin read policy checks public.is_admin() server-side.

const fmt = (d) => (d ? new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '-')
const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : '-')

function Users() {
  const { user, profile } = useAuth()
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(async (text = '') => {
    try { setRows(await q(sb.rpc('admin_users', { q: text }))) } catch { setError('Couldn\'t load users.') }
  }, [])
  useEffect(() => { load() }, [load])

  async function setDisabled(r, disabled) {
    if (!window.confirm(`${disabled ? 'Disable' : 'Re-enable'} ${r.email}?`)) return
    try { await q(sb.rpc('admin_set_disabled', { target: r.user_id, disabled })); setError(''); load(query) } catch (e) { setError(e.message) }
  }

  async function setAdmin(r, makeAdmin) {
    if (!window.confirm(makeAdmin ? `Make ${r.email} an admin? They'll see every user and can disable accounts and delete data.` : `Remove admin access from ${r.email}?`)) return
    try { await q(sb.rpc('admin_set_admin', { target: r.user_id, make_admin: makeAdmin })); setError(''); load(query) } catch (e) { setError(e.message) }
  }

  return (
    <>
      <div className="st-head"><h1>Users</h1></div>
      <form className="st-search" onSubmit={(e) => { e.preventDefault(); load(query) }} role="search">
        <label htmlFor="usearch" className="st-sr">Search users</label>
        <input id="usearch" type="search" placeholder="Email or name" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="st-btn st-btn--ghost" type="submit">Search</button>
      </form>
      <FormError>{error}</FormError>
      {rows === null ? !error && <p className="st-muted">Loading…</p> : (
        <div className="st-tablewrap">
          <table className="st-table">
            <thead><tr><th>Email</th><th>Name</th><th>Signed up</th><th>Last sign-in</th><th>Status</th><th><span className="st-sr">Actions</span></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.user_id}>
                  <td>{r.email}{r.is_admin && <span className="st-tag">{r.is_owner ? 'owner' : 'admin'}</span>}</td>
                  <td>{r.name || '-'}</td>
                  <td>{fmt(r.created_at)}</td>
                  <td>{fmt(r.last_sign_in_at)}</td>
                  <td className={r.disabled_at ? 'st-warn' : r.confirmed ? 'st-ok' : ''}>{r.disabled_at ? 'Disabled' : r.confirmed ? 'Active' : 'Unconfirmed'}</td>
                  <td>
                    <span className="st-row">
                      {r.user_id !== user.id && (profile.is_owner || !r.is_admin) && <button className="st-link st-small" onClick={() => setDisabled(r, !r.disabled_at)}>{r.disabled_at ? 'Enable' : 'Disable'}</button>}
                      {profile.is_owner && !r.is_owner && <button className="st-link st-small" onClick={() => setAdmin(r, !r.is_admin)}>{r.is_admin ? 'Remove admin' : 'Make admin'}</button>}
                    </span>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={6} className="st-muted">No matches.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function Stats() {
  const [days, setDays] = useState(30)
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let stale = false
    q(sb.rpc('admin_stats', { days })).then(
      (data) => { if (!stale) { setRows(data); setError('') } },
      () => { if (!stale) setError('Couldn\'t load stats.') },
    )
    return () => { stale = true }
  }, [days])
  const total = (rows || []).reduce((a, r) => ({ v: a.v + Number(r.views), r: a.r + Number(r.registrations) }), { v: 0, r: 0 })
  const byVariant = ['a', 'b'].map((v) => {
    const rs = (rows || []).filter((r) => r.variant === v)
    const views = rs.reduce((a, r) => a + Number(r.views), 0)
    const regs = rs.reduce((a, r) => a + Number(r.registrations), 0)
    return { v, views, regs }
  })

  return (
    <>
      <div className="st-head">
        <h1>Signups and traffic</h1>
        <div className="st-field st-field--inline">
          <label htmlFor="days">Period</label>
          <select id="days" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[7, 30, 90, 365].map((d) => <option key={d} value={d}>Last {d} days</option>)}
          </select>
        </div>
      </div>
      <FormError>{error}</FormError>
      {rows === null ? !error && <p className="st-muted">Loading…</p> : (
        <>
          <dl className="st-kpis">
            <div><dt>Front-page visits</dt><dd>{total.v}</dd></div>
            <div><dt>Registrations</dt><dd>{total.r}</dd></div>
            <div><dt>Conversion</dt><dd>{pct(total.r, total.v)}</dd></div>
            {byVariant.map((b) => <div key={b.v}><dt>Version {b.v.toUpperCase()}</dt><dd>{pct(b.regs, b.views)}</dd><p className="st-small st-muted">{b.regs} of {b.views}</p></div>)}
          </dl>
          <div className="st-tablewrap">
            <table className="st-table">
              <thead><tr><th>Channel (utm_source)</th><th>Version</th><th>Visits</th><th>Registrations</th><th>Conversion</th></tr></thead>
              <tbody>
                {rows.map((r) => <tr key={`${r.source}-${r.variant}`}><td>{r.source}</td><td>{r.variant}</td><td>{r.views}</td><td>{r.registrations}</td><td>{pct(Number(r.registrations), Number(r.views))}</td></tr>)}
                {rows.length === 0 && <tr><td colSpan={5} className="st-muted">No visits in this period.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="st-small st-muted">Visits are one per browser session on the front page. Registrations count accounts created, confirmed or not.</p>
        </>
      )}
    </>
  )
}

function Removals() {
  const { settings } = useSettings()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    try { setRows(await q(sb.from('removal_requests').select('*').order('created_at', { ascending: false }).limit(500))) } catch { setError('Couldn\'t load removal requests.') }
  }, [])
  useEffect(() => { load() }, [load])

  async function handle(r, deleteData) {
    const msg = deleteData
      ? `Delete all data for ${r.email}? This includes their account if they have one, and it can't be undone. Anyone can submit this form, so check with the owner of the address first.`
      : `Mark the request from ${r.email} handled without deleting anything?`
    if (!window.confirm(msg)) return
    try { await q(sb.rpc('admin_handle_removal', { request_id: r.id, delete_data: deleteData })); setError(''); load() } catch (e) { setError(e.message) }
  }

  return (
    <>
      <div className="st-head"><h1>Removal requests</h1><p className="st-muted">From the public removal form. Handle each one within {settings.removal_days} days.</p></div>
      <FormError>{error}</FormError>
      {rows === null ? !error && <p className="st-muted">Loading…</p> : (
        <div className="st-tablewrap">
          <table className="st-table">
            <thead><tr><th>Email</th><th>Received</th><th>Status</th><th><span className="st-sr">Actions</span></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.email}</td>
                  <td>{fmt(r.created_at)}</td>
                  <td className={r.handled_at ? 'st-ok' : 'st-warn'}>{r.handled_at ? `Handled ${fmt(r.handled_at)}` : 'Open'}</td>
                  <td>{!r.handled_at && <span className="st-row"><button className="st-link st-small" onClick={() => handle(r, true)}>Delete data</button><button className="st-link st-small" onClick={() => handle(r, false)}>Mark handled</button></span>}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={4} className="st-muted">No requests.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function Settings() {
  const { settings, reload } = useSettings()
  const [f, setF] = useState(null)
  const [errs, setErrs] = useState({})
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const v = f || settings
  const set = (k) => (e) => { setSaved(false); setF({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }) }

  async function onSubmit(e) {
    e.preventDefault()
    const x = {}
    const days = Number(v.removal_days)
    if (v.logo_url && !/^https:\/\/[^\s"'<>]+$/.test(v.logo_url)) x.logo_url = 'Use an https:// image address.'
    if (v.accent && !/^#[0-9a-f]{6}$/i.test(v.accent)) x.accent = 'Use a color like #1F4E8C.'
    else if (v.accent && contrastOnWhite(v.accent) < 4.5) x.accent = 'Too light to read on white. Pick a darker color.'
    if (v.support_email && !EMAIL_RE.test(v.support_email)) x.support_email = 'Enter an email address like help@example.com.'
    if (!Number.isInteger(days) || days < 1 || days > 90) x.removal_days = 'Enter 1 to 90 days.'
    setErrs(x)
    if (Object.keys(x).length) return
    try {
      await q(sb.rpc('admin_save_settings', {
        p_app_name: v.app_name, p_logo_url: v.logo_url || '', p_accent: v.accent || '',
        p_support_email: v.support_email || '', p_removal_days: days, p_signups_enabled: v.signups_enabled,
      }))
      await reload()
      setF(null); setError(''); setSaved(true)
    } catch { setError('Couldn\'t save. Try again in a minute.') }
  }

  return (
    <>
      <div className="st-head"><h1>Settings</h1><p className="st-muted">Changes show up on every page right away. Everything here is public.</p></div>
      <form className="st-form st-form--narrow" onSubmit={onSubmit} noValidate>
        <Field label="App name" maxLength={60} value={v.app_name || ''} onChange={set('app_name')} />
        <Field label="Logo address" type="url" hint="An https:// image. Leave blank for none." value={v.logo_url || ''} onChange={set('logo_url')} error={errs.logo_url} />
        <Field label="Accent color" hint="Like #1F4E8C. Leave blank for the default." value={v.accent || ''} onChange={set('accent')} error={errs.accent} />
        <Field label="Support email" type="email" value={v.support_email || ''} onChange={set('support_email')} error={errs.support_email} />
        <Field label="Days to handle a removal request" type="number" min={1} max={90} value={v.removal_days} onChange={set('removal_days')} error={errs.removal_days} />
        <label className="st-check"><input type="checkbox" checked={v.signups_enabled} onChange={set('signups_enabled')} /> Let new people sign up</label>
        <FormError>{error}</FormError>
        {saved && <p className="st-ok" role="status">Saved.</p>}
        <button className="st-btn" type="submit">Save settings</button>
      </form>
    </>
  )
}

function Activity() {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { q(sb.rpc('admin_activity')).then(setRows, () => setError('Couldn\'t load activity.')) }, [])
  return (
    <>
      <div className="st-head"><h1>Activity</h1><p className="st-muted">The last 200 changes made by admins.</p></div>
      <FormError>{error}</FormError>
      {rows === null ? !error && <p className="st-muted">Loading…</p> : (
        <div className="st-tablewrap">
          <table className="st-table">
            <thead><tr><th>When</th><th>Admin</th><th>Action</th><th>User</th><th>Detail</th></tr></thead>
            <tbody>
              {rows.map((r) => <tr key={r.id}><td>{fmt(r.created_at)}</td><td>{r.actor_email || 'deleted account'}</td><td>{r.action}</td><td>{r.target_email || '-'}</td><td>{r.detail || '-'}</td></tr>)}
              {rows.length === 0 && <tr><td colSpan={5} className="st-muted">Nothing yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

const PAGES = [
  { to: '/admin', label: 'Users', Page: Users },
  { to: '/admin/stats', label: 'Stats', Page: Stats },
  { to: '/admin/removals', label: 'Removal requests', Page: Removals },
  { to: '/admin/settings', label: 'Settings', Page: Settings },
  { to: '/admin/activity', label: 'Activity', Page: Activity },
]

// `extraPages` adds app-specific admin tabs: [{ to: '/admin/foo', label: 'Foo', Page: Foo }].
export default function Admin({ path, extraPages = [] }) {
  const { profile } = useAuth()
  const pages = [...PAGES, ...extraPages]
  const found = profile?.is_admin ? pages.find((p) => p.to === path) : null
  useTitle(found ? `${found.label}, admin` : 'Page not found')
  if (!found) return <Shell><p className="st-empty">Page not found.</p></Shell>
  return <Shell tabs={pages}><found.Page /></Shell>
}

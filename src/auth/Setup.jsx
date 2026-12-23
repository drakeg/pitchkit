import { useEffect, useState } from 'react'
import { selfHosted } from '../lib/config'
import { supabase } from '../lib/supabase'
import { useSession } from './session'
import Shell from './Shell'

// First-run administrator setup. Open only while no admin exists, and only with the
// one-time bootstrap token the operator reads from the database (see README).
export default function Setup() {
  const session = useSession()
  const [needsSetup, setNeedsSetup] = useState(supabase ? undefined : false)
  const [token, setToken] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!supabase) return
    supabase.rpc('setup_status').then(({ data, error }) => setNeedsSetup(error ? null : data.needs_setup))
  }, [])

  async function claim(e) {
    e.preventDefault()
    setBusy(true); setMsg(null)
    const { error } = await supabase.rpc('claim_admin', { p_token: token.trim() })
    setBusy(false)
    if (error) return setMsg({ err: true, text: 'That token was not accepted. Setup may already be complete, or the token is mistyped.' })
    setNeedsSetup(false); setMsg({ text: 'You are now the administrator. Setup is closed.' })
  }

  return (
    <Shell>
      <h1>First-run setup</h1>
      {needsSetup === undefined && <p role="status">Checking setup status…</p>}
      {needsSetup === null && <p role="alert">Could not check setup status. Reload to try again.</p>}
      {needsSetup === false && (msg ? <p role="status">{msg.text} <a href="/team">Set up your department</a> or <a href="/app">build a pitch</a></p>
        : <p>Setup is complete. <a href="/login">Sign in</a></p>)}
      {needsSetup && session === null && (
        <div className="card">
          <p><strong>Step 1:</strong> create the administrator account (or sign in to it), then come back here.</p>
          <a className="btn btn-primary" href="/login?next=/setup">Create admin account</a>
        </div>
      )}
      {needsSetup && session && (
        <form className="card auth-form" onSubmit={claim}>
          <p><strong>Step 2:</strong> signed in as {session.user.email}. Paste the one-time setup token. {selfHosted ? <>On the server, run <code>./selfhost/setup-token.sh</code></> : <>Read it in the Supabase SQL editor with <code>select token from private.bootstrap_token;</code></>}</p>
          <label className="field"><span>Setup token</span><input required autoComplete="off" spellCheck="false" value={token} onChange={(e) => setToken(e.target.value)} /></label>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Working…' : 'Make me the administrator'}</button>
          {msg && <p role="alert" className="alert">{msg.text}</p>}
        </form>
      )}
    </Shell>
  )
}

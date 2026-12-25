import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useSession } from './session'
import Shell from './Shell'

// The emailed link signs the person in and lands here.
export default function Reset() {
  const session = useSession()
  const [password, setPassword] = useState('')
  const [done, setDone] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await supabase.auth.updateUser({ password })
    // Whoever else was signed in with the old password is signed out.
    if (!error) await supabase.auth.signOut({ scope: 'others' })
    setBusy(false)
    if (error) setErr(error.message || 'Could not save your password. Please try again.')
    else setDone(true)
  }

  return (
    <Shell>
      <h1>Set a new password</h1>
      {session === undefined && <p role="status">Loading…</p>}
      {session === null && <p>This link has expired or was already used. <a href="/forgot">Get a new one</a></p>}
      {done && <p role="status">Your new password is saved. <a href="/tracker">Go to your tracker</a></p>}
      {session && !done && (
        <form className="card auth-form" onSubmit={submit}>
          <p>For {session.user.email}</p>
          <input type="email" autoComplete="username" value={session.user.email} readOnly hidden />
          <label className="field"><span>New password (at least 8 characters)</span><input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Working…' : 'Save password'}</button>
          {err && <p role="alert" className="alert">{err}</p>}
        </form>
      )}
    </Shell>
  )
}

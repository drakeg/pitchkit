import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useSession } from './session'
import Shell from './Shell'

// First-run setup: whoever finishes this first is the administrator, then it closes.
export default function Setup() {
  const session = useSession()
  const [needsSetup, setNeedsSetup] = useState(supabase ? undefined : false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    if (!supabase) return
    supabase.rpc('setup_status').then(({ data, error }) => setNeedsSetup(error ? null : data.needs_setup))
  }, [])

  async function claim() {
    const { error } = await supabase.rpc('claim_admin')
    if (error?.code === '42501') { setNeedsSetup(false); throw new Error('Someone else has already completed setup.') }
    if (error) throw new Error('Could not finish setup. Please try again.')
    setDone(true); setNeedsSetup(false)
  }

  async function createAccount() {
    const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}/setup` } })
    let active = data?.session
    // The address may already have an account, for example after an interrupted setup.
    if (error?.code === 'user_already_exists') {
      const signIn = await supabase.auth.signInWithPassword({ email, password })
      if (signIn.error) throw new Error('That address already has an account, and the password is different.')
      active = signIn.data.session
    } else if (error) throw error
    if (!active) return setMsg({ text: 'Check your email and open the confirmation link. It brings you back here to finish.' })
    await claim()
  }

  const run = async (fn) => {
    setBusy(true); setMsg(null)
    try { await fn() } catch (e) { setMsg({ err: true, text: e.message || 'Something went wrong. Please try again.' }) } finally { setBusy(false) }
  }

  return (
    <Shell>
      <h1>First-run setup</h1>
      {needsSetup === undefined && <p role="status">Checking setup status…</p>}
      {needsSetup === null && <p role="alert">Could not check setup status. Reload to try again.</p>}
      {done && <p role="status">You are the administrator. <a href="/admin">Set your site name and logo</a>, <a href="/team">create your department</a> or <a href="/app">build a pitch</a>.</p>}
      {needsSetup === false && !done && <p>Setup is complete. <a href="/login">Sign in</a></p>}
      {needsSetup && session === null && (
        <form className="card auth-form" onSubmit={(e) => { e.preventDefault(); run(createAccount) }}>
          <p>Create the administrator account for this site.</p>
          <label className="field"><span>Email</span><input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="field"><span>Password (at least 8 characters)</span><input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Working…' : 'Create administrator'}</button>
        </form>
      )}
      {needsSetup && session && (
        <div className="card stack">
          <p>You are signed in as {session.user.email}.</p>
          <button className="btn btn-primary" disabled={busy} onClick={() => run(claim)}>{busy ? 'Working…' : 'Make this the administrator account'}</button>
        </div>
      )}
      {msg && <p role={msg.err ? 'alert' : 'status'} className={msg.err ? 'alert' : ''}>{msg.text}</p>}
    </Shell>
  )
}

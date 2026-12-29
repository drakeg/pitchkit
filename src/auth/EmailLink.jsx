import { useState } from 'react'
import { emailLinks } from '../lib/config'
import { supabase } from '../lib/supabase'
import { Link, param, starterRoute, useSettings } from '../starter'
import { config } from '../starter.config'
import { safeNext } from '../starter/util'
import Shell from './Shell'

// The starter's sign-in page, plus PitchKit's emailed links.
export function LoginPage() {
  return (
    <div className="st login-page">
      {starterRoute('/login')}
      {supabase && emailLinks && <p className="st-small login-alt"><Link to={`/login/link${window.location.search}`}>Email me a sign-in link instead</Link></p>}
    </div>
  )
}

// Signs in without a password. A new address gets an account, unless sign-ups are closed.
export function EmailLink() {
  const { settings } = useSettings()
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (!supabase) return setMsg({ err: true, text: 'Accounts are not configured on this site.' })
    setBusy(true); setMsg(null)
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: `${window.location.origin}${safeNext(param('next'), config.appPath)}`, shouldCreateUser: settings.signups_enabled },
    })
    setBusy(false)
    // With sign-ups closed, don't tell strangers which addresses have an account.
    if (!error || error.code === 'otp_disabled') {
      return setMsg({ text: settings.signups_enabled ? 'Check your email for a sign-in link.' : `If ${email.trim()} has an account, a sign-in link is on its way.` })
    }
    setMsg({ err: true, text: error.status === 429 ? 'Please wait a minute before asking for another link.' : 'Could not send the link. Please try again.' })
  }

  return (
    <Shell>
      <h1>Email me a sign-in link</h1>
      {emailLinks ? (
        <form className="card auth-form" onSubmit={submit}>
          <label className="field"><span>Email</span><input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Working…' : 'Send the link'}</button>
          {msg && <p role={msg.err ? 'alert' : 'status'} className={msg.err ? 'alert' : ''}>{msg.text}</p>}
        </form>
      ) : <p>This site can't send email. Sign in with your password.</p>}
      <p className="small"><Link to={`/login${window.location.search}`}>Sign in with a password</Link></p>
    </Shell>
  )
}

// Self-hosted without SMTP: a reset email would never arrive.
export function NoResetEmail() {
  return (
    <Shell>
      <h1>Forgot your password?</h1>
      <p>This site can't send email. Ask the person who runs it to set a new password for you.</p>
      <p className="small"><Link to="/login">Back to sign in</Link></p>
    </Shell>
  )
}

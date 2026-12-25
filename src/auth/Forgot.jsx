import { useState } from 'react'
import { emailLinks } from '../lib/config'
import { supabase } from '../lib/supabase'
import Shell from './Shell'

export default function Forgot() {
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (!supabase) return setMsg({ err: true, text: 'Accounts are not configured on this site.' })
    setBusy(true); setMsg(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset` })
    setBusy(false)
    // Same answer whether or not the account exists.
    if (!error) return setMsg({ text: `If ${email} has an account, a link to set a new password is on its way. Check your spam folder too.` })
    setMsg({ err: true, text: error.status === 429 ? 'Please wait a minute before asking for another link.' : 'Could not send the link. Please try again.' })
  }

  return (
    <Shell>
      <h1>Forgot your password?</h1>
      {emailLinks ? (
        <form className="card auth-form" onSubmit={submit}>
          <p>Enter your email address and we'll send you a link to set a new one.</p>
          <label className="field"><span>Email</span><input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Working…' : 'Send the link'}</button>
          {msg && <p role={msg.err ? 'alert' : 'status'} className={msg.err ? 'alert' : ''}>{msg.text}</p>}
        </form>
      ) : <p>This site can't send email. Ask the person who runs it to set a new password for you.</p>}
      <p className="small"><a href="/login">Back to sign in</a></p>
    </Shell>
  )
}

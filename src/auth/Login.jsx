import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { emailLinks, emailReminders } from '../lib/config'
import { nextPath } from './session'
import Shell from './Shell'

export default function Login() {
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (!supabase) return setMsg({ err: true, text: 'Accounts are not configured on this site.' })
    setBusy(true); setMsg(null)
    const redirect = `${window.location.origin}${nextPath()}`
    try {
      if (mode === 'magic') {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } })
        if (error) throw error
        setMsg({ text: 'Check your email for a sign-in link.' })
      } else if (mode === 'signup') {
        if (password.length < 8) throw new Error('Use at least 8 characters for your password.')
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirect } })
        if (error) throw error
        if (data.session) window.location.href = nextPath()
        else setMsg({ text: 'Account created. Confirm your email, then sign in.' })
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
        window.location.href = nextPath()
      }
    } catch (err) {
      setMsg({ err: true, text: err.message || 'Something went wrong. Please try again.' })
    } finally { setBusy(false) }
  }

  const titles = { signin: 'Sign in', signup: 'Create your account', magic: 'Email me a sign-in link' }
  return (
    <Shell>
      <h1>{titles[mode]}</h1>
      <p className="lede">Your account keeps your pitches and prospect tracker{emailReminders && ', and sends you follow-up reminders on day 4 and day 10'}.</p>
      <form className="card auth-form" onSubmit={submit}>
        <label className="field"><span>Email</span><input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {mode !== 'magic' && (
          <label className="field"><span>Password</span>
            <input type="password" required minLength={mode === 'signup' ? 8 : undefined} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
        )}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Working…' : titles[mode]}</button>
        {msg && <p role={msg.err ? 'alert' : 'status'} className={msg.err ? 'alert' : ''}>{msg.text}</p>}
      </form>
      <p className="small">
        {mode !== 'signin' && <button className="linkish" onClick={() => setMode('signin')}>Sign in with password</button>}{' '}
        {mode === 'signin' && <a href="/forgot">Forgot your password?</a>}{' '}
        {mode !== 'signup' && <button className="linkish" onClick={() => setMode('signup')}>Create an account</button>}{' '}
        {emailLinks && mode !== 'magic' && <button className="linkish" onClick={() => setMode('magic')}>Email me a link instead</button>}
      </p>
    </Shell>
  )
}

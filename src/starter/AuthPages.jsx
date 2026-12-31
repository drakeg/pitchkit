import { useEffect, useState } from 'react'
import { config } from '../starter.config'
import { useAuth } from './auth'
import { configured, sb } from './client'
import { Link, navigate, param } from './router'
import { useSettings } from './settings'
import { signupMeta } from './track'
import { Brand, Field, Footer, FormError, useTitle } from './ui'
import { EMAIL_RE, MIN_PW, friendly, safeNext } from './util'

const nextPath = () => safeNext(param('next'), config.appPath)

export function AuthLayout({ title, intro, children, foot }) {
  useTitle(title)
  return (
    <div className="st st-auth">
      <header className="st-nav"><Brand /></header>
      <main className="st-auth__main">
        <div className="st-card">
          <h1>{title}</h1>
          {configured
            ? <>{intro && <p className="st-muted">{intro}</p>}{children}</>
            : <p className="st-error" role="alert">Accounts aren't set up on this site.</p>}
        </div>
        {configured && foot && <p className="st-small st-muted">{foot}</p>}
      </main>
      <Footer />
    </div>
  )
}

function SignupForm({ setupAdmin = false }) {
  const [f, setF] = useState({ email: '', password: '' })
  const [errs, setErrs] = useState({})
  const [error, setError] = useState('')
  const [status, setStatus] = useState('idle')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const home = setupAdmin ? '/admin' : config.appPath

  async function onSubmit(e) {
    e.preventDefault()
    const v = {}
    for (const s of config.signupFields) {
      if (s.required && !f[s.key]?.trim()) v[s.key] = `Enter ${s.label.toLowerCase()}.`
    }
    if (!EMAIL_RE.test(f.email.trim())) v.email = 'Enter an email address like you@example.com.'
    if (f.password.length < MIN_PW) v.password = `Use at least ${MIN_PW} characters.`
    setErrs(v)
    if (Object.keys(v).length) return
    setError('')
    setStatus('sending')
    const extra = Object.fromEntries(config.signupFields.map((s) => [s.key, (f[s.key] || '').trim()]))
    const { data, error: err } = await sb.auth.signUp({
      email: f.email.trim(), password: f.password, next: safeNext(param('next'), home),
      data: signupMeta({ ...extra, ...(setupAdmin ? { setup_admin: 'true' } : {}) }),
    })
    if (err) { setStatus('idle'); setError(friendly(err)); return }
    // The first admin, and everyone on a site that sends no email, is signed in straight away.
    if (data.user) { navigate(setupAdmin ? home : nextPath(), { replace: true }); return }
    setStatus('done')
  }

  if (status === 'done') {
    return <p className="st-notice" role="status"><b>Check your email.</b> We sent a confirmation link to {f.email.trim()}. Open it to finish.</p>
  }
  return (
    <form className="st-form" onSubmit={onSubmit} noValidate>
      {config.signupFields.map((s) => (
        <Field key={s.key} label={s.label} autoComplete={s.autoComplete} maxLength={120} value={f[s.key] || ''} onChange={set(s.key)} error={errs[s.key]} />
      ))}
      <Field label="Email" type="email" inputMode="email" autoComplete="email" value={f.email} onChange={set('email')} error={errs.email} />
      <Field label="Password" type="password" autoComplete="new-password" hint={`At least ${MIN_PW} characters.`} value={f.password} onChange={set('password')} error={errs.password} />
      <FormError>{error}</FormError>
      <button className="st-btn st-btn--block" type="submit" disabled={status === 'sending'}>{setupAdmin ? 'Create admin account' : 'Create account'}</button>
    </form>
  )
}

export function Signup() {
  const { settings } = useSettings()
  return (
    <AuthLayout title="Create your account" intro={config.signupIntro} foot={<>Already have an account? <Link to={`/login${window.location.search}`}>Sign in</Link></>}>
      {settings.signups_enabled ? <SignupForm /> : <p>New accounts are closed right now.</p>}
    </AuthLayout>
  )
}

// First-run setup: only shown while no admin exists. The database decides, not this page.
export function Setup() {
  const [state, setState] = useState('checking')
  const { settings } = useSettings()
  useEffect(() => {
    if (!configured) return
    sb.rpc('admin_exists').then(({ data, error }) => setState(error ? 'error' : data ? 'taken' : 'open'))
  }, [])
  return (
    <AuthLayout title={`Set up ${settings.app_name}`} intro="Create the first admin account. This page closes once an admin exists.">
      {state === 'checking' && <p className="st-muted">Checking…</p>}
      {state === 'error' && <FormError>Setup can't reach the database. Is DATABASE_URL set, and has the site been deployed since?</FormError>}
      {state === 'taken' && <p>Setup is already done. <Link to="/login">Sign in</Link>.</p>}
      {state === 'open' && <SignupForm setupAdmin />}
    </AuthLayout>
  )
}

export function Login() {
  const { session } = useAuth()
  const [f, setF] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [status, setStatus] = useState('idle')
  const [resent, setResent] = useState(false)

  useEffect(() => { if (session) navigate(nextPath(), { replace: true }) }, [session])

  // Fresh install: show owner setup before normal sign-in.
  useEffect(() => {
    if (!configured) return
    sb.rpc('admin_exists').then(({ data }) => { if (data === false) navigate('/setup', { replace: true }) })
  }, [])

  async function onSubmit(e) {
    e.preventDefault()
    if (!EMAIL_RE.test(f.email.trim()) || !f.password) { setError('Enter your email and password.'); return }
    setStatus('sending')
    setError('')
    const { error: err } = await sb.auth.signIn(f.email.trim(), f.password)
    setStatus('idle')
    if (err) setError(friendly(err))
  }

  async function resend() {
    const { error: err } = await sb.auth.resend(f.email.trim(), nextPath())
    if (err) setError(friendly(err))
    else setResent(true)
  }

  const unconfirmed = error.startsWith('Confirm your email')
  return (
    <AuthLayout title="Sign in" foot={<>New here? <Link to={`/signup${window.location.search}`}>Create an account</Link></>}>
      <form className="st-form" onSubmit={onSubmit} noValidate>
        <Field label="Email" type="email" inputMode="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <Field label="Password" type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        <FormError>{error}</FormError>
        {unconfirmed && !resent && <button type="button" className="st-link" onClick={resend}>Send the confirmation email again</button>}
        {resent && <p className="st-small st-muted" role="status">Sent. Check your inbox.</p>}
        <button className="st-btn st-btn--block" type="submit" disabled={status === 'sending'}>Sign in</button>
        <p className="st-small"><Link to="/reset">Forgot your password?</Link></p>
      </form>
    </AuthLayout>
  )
}

export function Reset() {
  const { recovery: choosing } = useAuth()
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('idle')

  async function request(e) {
    e.preventDefault()
    if (!EMAIL_RE.test(email.trim())) { setError('Enter the email you signed up with.'); return }
    setStatus('sending')
    setError('')
    const { error: err } = await sb.auth.recover(email.trim())
    if (err) { setStatus('idle'); setError(friendly(err)); return }
    setStatus('done')
  }

  async function choose(e) {
    e.preventDefault()
    if (pw.length < MIN_PW) { setError(`Use at least ${MIN_PW} characters.`); return }
    setStatus('sending')
    const { error: err } = await sb.auth.setPassword(pw)
    if (err) { setStatus('idle'); setError(friendly(err)); return }
    navigate(config.appPath, { replace: true })
  }

  if (choosing) {
    return (
      <AuthLayout title="Choose a new password">
        <form className="st-form" onSubmit={choose} noValidate>
          <Field label="New password" type="password" autoComplete="new-password" hint={`At least ${MIN_PW} characters.`} value={pw} onChange={(e) => setPw(e.target.value)} />
          <FormError>{error}</FormError>
          <button className="st-btn st-btn--block" type="submit" disabled={status === 'sending'}>Save password</button>
        </form>
      </AuthLayout>
    )
  }
  return (
    <AuthLayout title="Reset your password" intro="We'll email you a link to choose a new one." foot={<Link to="/login">Back to sign in</Link>}>
      {status === 'done'
        ? <p className="st-notice" role="status">If an account uses {email.trim()}, a reset link is on its way.</p>
        : (
          <form className="st-form" onSubmit={request} noValidate>
            <Field label="Email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <FormError>{error}</FormError>
            <button className="st-btn st-btn--block" type="submit" disabled={status === 'sending'}>Send reset link</button>
          </form>
        )}
    </AuthLayout>
  )
}

// Where every emailed link lands. A button, because mail scanners open links by themselves
// and each one works only once.
export function OpenLink() {
  const [token] = useState(() => window.location.hash.slice(1))
  const [error, setError] = useState(token ? '' : 'This link is incomplete. Open it from the email again.')
  const [busy, setBusy] = useState(false)
  async function open() {
    setBusy(true)
    const { data, error: err } = await sb.auth.verify(token)
    if (err) { setBusy(false); setError(err.message); return }
    navigate(data.recovery ? '/reset' : safeNext(data.next, config.appPath), { replace: true })
  }
  return (
    <AuthLayout title="Almost there" foot={<Link to="/login">Back to sign in</Link>}>
      <FormError>{error}</FormError>
      {!error && <button className="st-btn st-btn--block" disabled={busy} onClick={open}>Continue</button>}
    </AuthLayout>
  )
}

// Route guard: send signed-out visitors to /login and back afterwards. This is for
// people, not security: the database enforces access through RLS and is_active().
export function RequireAuth({ children }) {
  const { session, profile, loading, signOut } = useAuth()
  const { settings } = useSettings()
  useEffect(() => {
    if (session === null) navigate(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`, { replace: true })
  }, [session])
  if (loading || !session) return <p className="st st-loading st-muted">Loading…</p>
  if (profile?.disabled_at) {
    return (
      <AuthLayout title="Account disabled">
        <p>This account is disabled. Email {settings.support_email || 'support'} if you think that's a mistake.</p>
        <button className="st-btn st-btn--ghost" onClick={signOut}>Sign out</button>
      </AuthLayout>
    )
  }
  return children
}

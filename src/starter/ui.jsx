import { useEffect, useId, useState } from 'react'
import { config } from '../starter.config'
import { useAuth } from './auth'
import { Link, navigate } from './router'
import { useSettings } from './settings'

export function useTitle(title) {
  const { app_name: name } = useSettings().settings
  useEffect(() => { document.title = `${title} | ${name}` }, [title, name])
}

export function Brand() {
  const { app_name: name, logo_url: logo } = useSettings().settings
  const [broken, setBroken] = useState(null)
  return (
    <Link to="/" className="st-brand">
      {logo && broken !== logo && <img src={logo} alt="" onError={() => setBroken(logo)} />}
      <span>{name}</span>
    </Link>
  )
}

export function Footer() {
  return <footer className="st-footer">Developed by Mad Mallard Solutions · <a href={config.license.url}>{config.license.label}</a></footer>
}

export function Field({ label, hint, error, ...input }) {
  const id = useId()
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
  return (
    <div className="st-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={!!error} aria-describedby={described} {...input} />
      {hint && <p className="st-small st-muted" id={`${id}-hint`}>{hint}</p>}
      {error && <p className="st-error" id={`${id}-error`} role="alert">{error}</p>}
    </div>
  )
}

export function FormError({ children }) {
  return children ? <p className="st-error" role="alert">{children}</p> : null
}

// Header and tabs for signed-in pages. `tabs` is [{ to, label }].
export function Shell({ tabs = [], children }) {
  const { profile, session, signOut } = useAuth()
  const here = window.location.pathname.replace(/\/+$/, '')
  async function out() { await signOut(); navigate('/', { replace: true }) }
  return (
    <div className="st st-shell">
      <header className="st-nav">
        <Brand />
        <nav aria-label="Main" className="st-tabs">
          {tabs.map((t) => <Link key={t.to} to={t.to} aria-current={here === t.to ? 'page' : undefined}>{t.label}</Link>)}
          {profile?.is_admin && (here.startsWith('/admin') ? <Link to={config.appPath}>Back to app</Link> : <Link to="/admin">Admin</Link>)}
        </nav>
        {session && <button className="st-btn st-btn--ghost st-btn--sm" onClick={out}>Sign out</button>}
      </header>
      <main className="st-main">{children}</main>
      <Footer />
    </div>
  )
}

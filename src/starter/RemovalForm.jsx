import { useState } from 'react'
import { saveRemovalRequest } from './client'
import { useSettings } from './settings'
import { Field, FormError } from './ui'
import { EMAIL_RE } from './util'

// Public "remove my data" form for your privacy page. Requests show up in /admin/removals.
export function RemovalForm() {
  const { removal_days: days } = useSettings().settings
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('idle')

  async function onSubmit(e) {
    e.preventDefault()
    if (!EMAIL_RE.test(email.trim())) { setError('Enter an email address like you@example.com.'); return }
    setError('')
    setStatus('sending')
    try {
      await saveRemovalRequest(email.trim().toLowerCase())
      setStatus('done')
    } catch {
      setStatus('idle')
      setError('That didn\'t go through. Try again in a minute.')
    }
  }

  if (status === 'done') return <p className="st-notice" role="status">Request received. We'll handle it within {days} days.</p>
  return (
    <form className="st-form" onSubmit={onSubmit} noValidate>
      <Field label="Email to remove" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <FormError>{error}</FormError>
      <button className="st-btn" type="submit" disabled={status === 'sending'}>Request removal</button>
    </form>
  )
}

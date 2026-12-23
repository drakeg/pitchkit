import { useEffect, useState } from 'react'
import Shell from '../auth/Shell'
import { signOut, useSession } from '../auth/session'
import { acceptInvite, inviteInfo } from './store'

export default function Join({ token }) {
  const session = useSession()
  const [info, setInfo] = useState(undefined)
  const [joined, setJoined] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const login = `/login?next=/join/${token}`

  useEffect(() => { inviteInfo(token).then(setInfo).catch((e) => setErr(e.message)) }, [token])

  async function accept() {
    setBusy(true); setErr('')
    try { setJoined(await acceptInvite(token)) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  return (
    <Shell brand={info?.brand}>
      <h1>{info ? `Join ${info.team}` : 'Team invite'}</h1>
      {err && <p role="alert" className="alert">{err}</p>}
      {info === undefined && !err && <p role="status">Loading…</p>}
      {info === null && <p>This invite isn't valid anymore. Ask your athletic department for a new one.</p>}
      {joined && <p role="status">You're on the {joined} roster. Athlete Pro is on. <a href="/app">Build a pitch</a></p>}
      {info && !joined && !info.active && <p>This team's license isn't active right now. Ask your athletic department.</p>}
      {info?.active && !joined && (
        <div className="card stack">
          <p>{info.team} covers Athlete Pro for you: unlimited pitches, the prospect tracker and PDF export. Your athletic department can see that you joined, not your pitches or deals.{info.brand && ' Its name and logo appear on the pitches you share.'}</p>
          <p className="small">This invite is for {info.email_hint}.</p>
          {session === null && <a className="btn btn-primary" href={login}>Sign in or create an account</a>}
          {session && <button className="btn btn-primary" disabled={busy} onClick={accept}>{busy ? 'Joining…' : `Join as ${session.user.email}`}</button>}
          {session && <button className="linkish" onClick={() => signOut().then(() => { window.location.href = login })}>Use a different account</button>}
        </div>
      )}
    </Shell>
  )
}

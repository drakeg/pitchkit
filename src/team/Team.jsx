import { useCallback, useEffect, useState } from 'react'
import Shell from '../auth/Shell'
import { brandChanged, useMyBrand } from '../brand/store'
import { useSession } from '../auth/session'
import { parseEmails } from '../billing/model'
import { CopyButton } from '../pitch/PitchBody'
import BrandingForm from './BrandingForm'
import { createTeam, inviteAthletes, removeMember, renameTeam, setBranding, teamOverview } from './store'

const inviteUrl = (token) => `${window.location.origin}/join/${token}`
const mailto = (m, team) => `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(`Join ${team} on PitchKit`)}&body=${encodeURIComponent(`${team} has a PitchKit license that covers you. Sign in with this email address to join:\n\n${inviteUrl(m.token)}`)}`

export default function Team() {
  const session = useSession()
  const { can_create_team: canCreate } = useMyBrand(session)
  const [team, setTeam] = useState(undefined)
  const [newName, setNewName] = useState('')
  const [text, setText] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try { setTeam(await teamOverview()) } catch (e) { setMsg({ err: true, text: e.message }) }
  }, [])
  const userId = session?.user.id
  useEffect(() => {
    if (session === null) window.location.replace('/login?next=/team')
    else if (userId) load()
  }, [session, userId, load])

  const run = async (fn) => {
    setBusy(true); setMsg(null)
    try { const m = await fn(); await load(); if (m) setMsg({ text: m }) } catch (e) { setMsg({ err: true, text: e.message }) } finally { setBusy(false) }
  }

  const invite = (e) => { e.preventDefault(); run(async () => {
    const { emails, invalid } = parseEmails(text)
    if (invalid.length) throw new Error(`Check these addresses: ${invalid.slice(0, 5).join(', ')}`)
    if (!emails.length) throw new Error('Enter at least one email address.')
    const added = await inviteAthletes(emails)
    setText('')
    const skipped = emails.length - added
    return `${added} added${skipped ? `, ${skipped} already on the roster` : ''}. Send each athlete their invite link below.`
  }) }

  const pending = team?.members.filter((m) => !m.joined_at) ?? []
  return (
    <Shell>
      <h1>{team ? team.name : 'Team roster'}</h1>
      {msg && <p role={msg.err ? 'alert' : 'status'} className={msg.err ? 'alert' : ''}>{msg.text}</p>}
      {team === undefined && !msg && <p role="status">Loading…</p>}
      {team === null && !canCreate && <p>You don't manage a team. <a href="/billing">See the Team License</a></p>}
      {team === null && canCreate && (
        <form className="card stack" onSubmit={(e) => { e.preventDefault(); run(async () => { await createTeam(newName); window.location.reload() /* the nav gains a Team link */ }) }}>
          <p>Create your department to invite athletes and put your school's name, logo and colors on their pitches.</p>
          <label className="field"><span>Department name</span><input required maxLength={120} value={newName} onChange={(e) => setNewName(e.target.value)} /></label>
          <button className="btn btn-primary" disabled={busy}>Create department</button>
        </form>
      )}
      {team && (
        <>
          {!team.active && <p role="alert" className="alert">Your Team License isn't active, so your athletes are on the Free plan. Your roster is saved. <a href="/billing">Renew it</a></p>}
          <p className="lede">Athletes who join get Athlete Pro. You see who has joined, not their pitches or deals.</p>
          {team.active && (
            <form className="card stack" onSubmit={invite}>
              <h2 className="h3">Add athletes</h2>
              <label className="field"><span>Email addresses, separated by commas or new lines</span><textarea rows={4} required value={text} onChange={(e) => setText(e.target.value)} /></label>
              <button className="btn btn-primary" disabled={busy}>Create invites</button>
            </form>
          )}
          {team.active && <BrandingForm team={team} busy={busy} onSave={(b) => run(async () => { await setBranding(b); brandChanged(); return 'Branding saved.' })} />}
          <div className="actions">
            <span className="small">{team.members.length - pending.length} joined, {pending.length} invited</span>
            {pending.length > 0 && <CopyButton label="Copy all invite links" text={pending.map((m) => `${m.email}\t${inviteUrl(m.token)}`).join('\n')} />}
            <button className="linkish" onClick={() => { const n = window.prompt('Team name', team.name)?.trim(); if (n) run(() => renameTeam(n)) }}>Rename team</button>
          </div>
          {team.members.length > 0 && (
            <div className="table-wrap">
              <table className="tracker">
                <thead><tr><th>Athlete</th><th>Status</th><th>Invite</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{team.members.map((m) => (
                  <tr key={m.id}>
                    <td>{m.email}</td>
                    <td>{m.joined_at ? `Joined ${new Date(m.joined_at).toLocaleDateString()}` : 'Invited'}</td>
                    <td>{m.token ? <div className="actions"><CopyButton label="Copy link" text={inviteUrl(m.token)} /><a className="btn btn-secondary" href={mailto(m, team.name)}>Email</a></div> : '—'}</td>
                    <td><button className="linkish" disabled={busy} onClick={() => { if (window.confirm(`Remove ${m.email}? They will lose access to Athlete Pro.`)) run(() => removeMember(m.id)) }}>Remove</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Shell>
  )
}

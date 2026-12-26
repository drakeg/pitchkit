import { useCallback, useEffect, useState } from 'react'
import Shell from '../auth/Shell'
import { brandChanged, useMyBrand } from '../brand/store'
import { useSession } from '../auth/session'
import { parseEmails } from '../billing/model'
import { CopyButton } from '../pitch/PitchBody'
import { emailInvites } from '../lib/config'
import BrandingForm from './BrandingForm'
import { createTeam, emailInvitesTo, inviteAthletes, removeMember, renameTeam, setBranding, teamOverview } from './store'

const inviteUrl = (token) => `${window.location.origin}/join/${token}`
const EMAIL_STATUS = { queued: 'Email waiting to send', sent: 'Emailed', failed: 'Email failed' }
const mailto = (m, team) => `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(`Join ${team} on PitchKit`)}&body=${encodeURIComponent(`${team} has a PitchKit license that covers you. Sign in with this email address to join:\n\n${inviteUrl(m.token)}`)}`

export default function Team() {
  const session = useSession()
  const { can_create_team: canCreate } = useMyBrand(session)
  const [team, setTeam] = useState(undefined)
  const [newName, setNewName] = useState('')
  const [text, setText] = useState('')
  const [sendNow, setSendNow] = useState(true)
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
    if (emailInvites && sendNow) {
      const wanted = new Set(emails)
      const queued = await emailInvitesTo((await teamOverview()).members.filter((m) => m.token && !m.email_status && wanted.has(m.email)).map((m) => m.id))
      return `${added} added${skipped ? `, ${skipped} already on the roster` : ''}. ${queued} invite ${queued === 1 ? 'email' : 'emails'} will go out in the next few minutes.`
    }
    return `${added} added${skipped ? `, ${skipped} already on the roster` : ''}. Send each athlete their invite link below.`
  }) }

  const pending = team?.members.filter((m) => !m.joined_at) ?? []
  const unsent = pending.filter((m) => !m.email_status || m.email_status === 'failed')
  const email = (members) => run(async () => {
    const n = await emailInvitesTo(members.map((m) => m.id))
    return n ? `${n} invite ${n === 1 ? 'email' : 'emails'} will go out in the next few minutes.` : 'Already emailed within the last hour.'
  })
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
              {emailInvites && <label className="check"><input type="checkbox" checked={sendNow} onChange={(e) => setSendNow(e.target.checked)} /><span>Email each athlete their invite link</span></label>}
              <button className="btn btn-primary" disabled={busy}>Create invites</button>
            </form>
          )}
          {team.active && <BrandingForm value={{ ...team.branding, name: team.branding.school_name }} fallbackName={team.name} nameLabel="School or department name"
            intro="Shown to your athletes in the app and to businesses on the pitches your athletes share." busy={busy} onSave={(b) => run(async () => { await setBranding(b); brandChanged(); return 'Branding saved.' })} />}
          <div className="actions">
            <span className="small">{team.members.length - pending.length} joined, {pending.length} invited</span>
            {pending.length > 0 && <CopyButton label="Copy all invite links" text={pending.map((m) => `${m.email}\t${inviteUrl(m.token)}`).join('\n')} />}
            {emailInvites && team.active && unsent.length > 0 && <button className="linkish" disabled={busy} onClick={() => email(unsent)}>Email {unsent.length} unsent {unsent.length === 1 ? 'invite' : 'invites'}</button>}
            <button className="linkish" onClick={() => { const n = window.prompt('Team name', team.name)?.trim(); if (n) run(() => renameTeam(n)) }}>Rename team</button>
          </div>
          {team.members.length > 0 && (
              <table className="tracker" role="table">
                <thead role="rowgroup"><tr role="row"><th role="columnheader">Athlete</th><th role="columnheader">Status</th><th role="columnheader">Invite</th><th role="columnheader"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody role="rowgroup">{team.members.map((m) => (
                  <tr role="row" key={m.id}>
                    <td role="cell" className="cell-main">{m.email}</td>
                    <td role="cell" data-label="Status">{m.joined_at ? `Joined ${new Date(m.joined_at).toLocaleDateString()}` : EMAIL_STATUS[m.email_status] ?? 'Invited'}</td>
                    <td role="cell" data-label="Invite">{m.token ? <div className="actions"><CopyButton label="Copy link" text={inviteUrl(m.token)} />{!emailInvites ? <a className="btn btn-secondary" href={mailto(m, team.name)}>Email</a>
                      : team.active && m.email_status !== 'queued' && <button className="btn btn-secondary" disabled={busy} onClick={() => email([m])}>{m.email_status ? 'Email again' : 'Email'}</button>}</div> : '—'}</td>
                    <td role="cell"><button className="linkish" disabled={busy} aria-label={`Remove ${m.email}`} onClick={() => { if (window.confirm(`Remove ${m.email}? They will lose access to Athlete Pro.`)) run(() => removeMember(m.id)) }}>Remove</button></td>
                  </tr>
                ))}</tbody>
              </table>
          )}
        </>
      )}
    </Shell>
  )
}

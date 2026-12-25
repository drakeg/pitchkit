// The two mail jobs. `rpc(name, args)` and `send({ to, subject, text })` are passed in,
// so tests need no database or mail server. Results are counts only: never log addresses.
import { inviteEmail, reminderEmail } from '../../supabase/functions/send-reminders/message.js'

// The address itself is bad (RFC 3463 class 5.1), as opposed to a policy or setup problem.
const badAddress = (e) => e.responseCode >= 500 && e.command === 'RCPT TO' && /\b5\.1\.\d+\b/.test(e.response ?? '')
// The server answered about this one message; anything else means no mail is getting out.
const oneMessage = (e) => e.responseCode > 0 && (e.command === 'RCPT TO' || e.command === 'DATA')

async function deliver(send, mail) {
  try { await send(mail); return 'sent' } catch (e) {
    if (badAddress(e)) return 'refused'
    if (oneMessage(e)) return 'failed'
    throw e
  }
}

export async function sendReminders({ rpc, send, site }) {
  const count = { due: 0, sent: 0, failed: 0 }
  for (;;) {
    const due = await rpc('due_reminders', {})
    if (!due.length) return count
    const brands = new Map((await rpc('reminder_brands', { p_ids: due.map((r) => r.prospect_id) })).map((b) => [b.prospect_id, b.brand]))
    const failedBefore = count.failed
    for (const r of due) {
      count.due++
      const result = await deliver(send, { to: r.email, ...reminderEmail({ ...r, brand: brands.get(r.prospect_id) }, site) })
      if (result === 'sent') count.sent++; else count.failed++
      // A bad address is marked too, or it would be tried again every day.
      if (result !== 'failed') await rpc('mark_reminder_sent', { p_prospect_id: r.prospect_id, p_day: r.day })
    }
    // due_reminders returns 500 at most. Unmarked rows would come straight back, so leave them for tomorrow.
    if (due.length < 500 || count.failed > failedBefore) return count
  }
}

export async function sendInvites({ rpc, send, site, max = 500 }) {
  const count = { sent: 0, failed: 0 }
  while (count.sent + count.failed < max) {
    const [m] = await rpc('claim_invite_emails', { p_limit: 1 })
    if (!m) break
    const result = await deliver(send, { to: m.email, ...inviteEmail(m, site) })
    if (result === 'sent') count.sent++; else count.failed++
    if (result !== 'failed') await rpc('finish_invite_email', { p_member_id: m.member_id, p_sent: result === 'sent' })
  }
  return count
}

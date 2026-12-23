// Sends day-4 / day-10 follow-up reminders. Invoke daily (see README "Reminders").
// Env: CRON_SECRET (required), SITE_URL, RESEND_API_KEY + REMINDER_FROM (optional:
// without them the function runs in dry-run mode and marks nothing as sent).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { reminderEmail } from './message.js'

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET')
  if (!secret || req.headers.get('x-cron-secret') !== secret) return new Response('forbidden', { status: 403 })

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const site = Deno.env.get('SITE_URL') ?? 'https://pitchkit-topaz.vercel.app'
  const key = Deno.env.get('RESEND_API_KEY'); const from = Deno.env.get('REMINDER_FROM')
  const dryRun = !key || !from

  const { data: due, error } = await db.rpc('due_reminders')
  if (error) return Response.json({ error: 'could not load reminders' }, { status: 500 })

  // Department names are optional: a failure here must not hold up reminders.
  const { data: brands } = await db.rpc('reminder_brands', { p_ids: (due ?? []).map((r: { prospect_id: number }) => r.prospect_id) })
  const brandOf = new Map((brands ?? []).map((b: { prospect_id: number; brand: string | null }) => [b.prospect_id, b.brand]))

  let sent = 0, failed = 0
  for (const r of due ?? []) {
    if (dryRun) continue
    const { subject, text } = reminderEmail({ ...r, brand: brandOf.get(r.prospect_id) }, site)
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: r.email, subject, text }),
    })
    if (!res.ok) { failed++; continue }
    const { error: markErr } = await db.rpc('mark_reminder_sent', { p_prospect_id: r.prospect_id, p_day: r.day })
    if (markErr) failed++; else sent++
  }
  // Counts only — never log recipient addresses.
  return Response.json({ due: due?.length ?? 0, sent, failed, dryRun })
})

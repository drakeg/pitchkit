// Daily check of every subscription against Stripe, for webhooks missed during a long outage.
// Schedule it once a day (README "Daily Stripe check"). Env: CRON_SECRET and the billing secrets.
import { createClient } from 'npm:@supabase/supabase-js@2'
import Stripe from 'npm:stripe@23'
import { readConfig, resyncSubscriptions } from '../_shared/billing.js'

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET')
  if (!secret || req.headers.get('x-cron-secret') !== secret) return new Response('forbidden', { status: 403 })
  const cfg = readConfig((k: string) => Deno.env.get(k))
  if ('error' in cfg) return Response.json({ error: cfg.error }, { status: 503 })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  try {
    return Response.json(await resyncSubscriptions({ stripe: new Stripe(cfg.secretKey), db, cfg })) // counts only
  } catch (e) {
    console.error('resync failed', (e as { type?: string }).type ?? '', (e as { code?: string }).code ?? '')
    return Response.json({ error: 'resync failed' }, { status: 502 })
  }
})

// Creates Stripe Checkout and customer-portal sessions for the signed-in user.
// Card details are entered on Stripe's pages only. Setup: README "Billing".
import { createClient } from 'npm:@supabase/supabase-js@2'
import Stripe from 'npm:stripe@23'
import { handleBilling, readConfig } from '../_shared/billing.js'

const cors = {
  'Access-Control-Allow-Origin': '*', // bearer-token auth, no cookies
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (status: number, body: unknown) => Response.json(body, { status, headers: cors })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'POST only.' })
  const cfg = readConfig((k: string) => Deno.env.get(k))
  if ('error' in cfg) return json(503, { error: cfg.error })

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data } = await db.auth.getUser(token)
  if (!data?.user) return json(401, { error: 'Sign in first.' })

  try {
    const body = await req.json().catch(() => null)
    const res = await handleBilling(body, data.user, { stripe: new Stripe(cfg.secretKey), db, cfg })
    return json(res.status, res.body)
  } catch (e) {
    console.error('billing error', (e as { type?: string }).type ?? '', (e as { code?: string }).code ?? (e as Error).message)
    return json(502, { error: 'Could not reach the billing service. Please try again.' })
  }
})

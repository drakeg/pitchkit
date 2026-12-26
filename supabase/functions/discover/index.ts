// Finds local businesses near a campus in OpenStreetMap. Signed-in users only.
// Optional env: DISCOVERY=off, NOMINATIM_URL, OVERPASS_URL (your own map servers).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { discoveryConfig, handleDiscover } from '../_shared/discover.js'

const cors = {
  'Access-Control-Allow-Origin': '*', // bearer-token auth, no cookies
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (status: number, body: unknown) => Response.json(body, { status, headers: cors })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'POST only.' })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data } = await db.auth.getUser((req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, ''))
  if (!data?.user) return json(401, { error: 'Sign in first.' })
  const r = await handleDiscover(await req.json().catch(() => null), data.user, { db, cfg: discoveryConfig((k: string) => Deno.env.get(k)) })
  return json(r.status, r.body)
})

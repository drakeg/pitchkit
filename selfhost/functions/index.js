// Self-hosted `functions` service: Stripe billing, business search, and the site's branding for auth emails.
import { createServer } from 'node:http'
import Stripe from 'stripe'
import { readConfig, resyncSubscriptions } from '../../supabase/functions/_shared/billing.js'
import { discoveryConfig } from '../../supabase/functions/_shared/discover.js'
import { createRpc } from '../lib/rpc.js'
import { createSchedule } from '../lib/schedule.js'
import { asDb, createHandler, createResync } from './server.js'

const env = process.env
const cfg = readConfig((k) => env[k])
const stripe = cfg.error ? null : new Stripe(cfg.secretKey, { timeout: 20_000 })

// Asking the auth service also refuses deleted accounts and signed-out sessions.
async function getUser(token) {
  if (!token) return null
  const res = await fetch(`${env.AUTH_URL}/user`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) })
  if (res.status >= 500) throw new Error(`auth answered ${res.status}`)
  return res.ok ? res.json() : null
}

const rpc = createRpc({ url: env.REST_URL, secret: env.JWT_SECRET })
const server = createServer(createHandler({ rpc, getUser, stripe, cfg, discovery: discoveryConfig((k) => env[k]), site: env.SITE_URL }))
server.listen(Number(env.PORT || 8000), () => console.log(`functions ready; billing: ${cfg.error ?? 'configured'}`))
if (stripe) {
  // Due from midnight UTC, so the first check runs right after a start.
  const run = createResync({ schedule: createSchedule({ time: '00:00', tz: 'UTC' }), resync: () => resyncSubscriptions({ stripe, cfg, db: asDb(rpc) }) })
  run(); setInterval(() => run(), 60_000).unref()
}
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5_000).unref() })

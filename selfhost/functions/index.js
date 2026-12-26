// Self-hosted `functions` service: Stripe billing, and the site's branding for auth emails.
import { createServer } from 'node:http'
import Stripe from 'stripe'
import { readConfig } from '../../supabase/functions/_shared/billing.js'
import { createRpc } from '../lib/rpc.js'
import { createHandler } from './server.js'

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

const server = createServer(createHandler({ rpc: createRpc({ url: env.REST_URL, secret: env.JWT_SECRET }), getUser, stripe, cfg, site: env.SITE_URL }))
server.listen(Number(env.PORT || 8000), () => console.log(`functions ready; billing: ${cfg.error ?? 'configured'}`))
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5_000).unref() })

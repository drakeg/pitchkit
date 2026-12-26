// HTTP handler for the self-hosted `functions` service. nginx publishes four of these paths:
//   /functions/v1/billing, /functions/v1/stripe-webhook   same handlers as the Supabase functions
//   /functions/v1/discover                                business search near campus
//   /brand/logo                                           the site logo, for emails
// /email/<kind> is internal: only the auth service reads it.
import { handleBilling, handleStripeEvent } from '../../supabase/functions/_shared/billing.js'
import { handleDiscover } from '../../supabase/functions/_shared/discover.js'
import { emailTemplate, logoFile } from './email.js'

const MAX_BODY = 1024 * 1024

async function readBody(req) {
  const chunks = []; let size = 0
  for await (const c of req) {
    size += c.length
    if (size > MAX_BODY) return null
    chunks.push(c)
  }
  return Buffer.concat(chunks).toString('utf8')
}
const parse = (text) => { try { return JSON.parse(text) } catch { return null } }

// The supabase-js shape the shared handlers expect.
export const asDb = (rpc) => ({ rpc: async (name, args) => { try { return { data: await rpc(name, args), error: null } } catch (e) { return { data: null, error: { code: e.message } } } } })

// rpc(name, args) calls the database; getUser(token) returns { id, email } or null;
// stripe is a Stripe client, or null while cfg has an error.
export function createHandler({ rpc, getUser, stripe, cfg, discovery = { off: true }, fetch, site, log = console.error }) {
  const db = asDb(rpc)
  const brand = async () => (await rpc('site_info')).brand
  const json = (status, body) => [status, 'application/json', JSON.stringify(body)]

  async function billing(req) {
    const user = await getUser((req.headers.authorization ?? '').replace(/^Bearer\s+/i, ''))
    if (!user) return json(401, { error: 'Sign in first.' })
    const r = await handleBilling(parse(await readBody(req)), user, { stripe, db, cfg })
    return json(r.status, r.body)
  }

  async function discover(req) {
    const user = await getUser((req.headers.authorization ?? '').replace(/^Bearer\s+/i, ''))
    if (!user) return json(401, { error: 'Sign in first.' })
    const r = await handleDiscover(parse(await readBody(req)), user, { db, cfg: discovery, log, ...(fetch && { fetch }) })
    return json(r.status, r.body)
  }

  async function webhook(req) {
    if (cfg.error || !cfg.webhookSecret) return json(503, { error: 'billing not configured' })
    let event
    try { event = await stripe.webhooks.constructEventAsync(await readBody(req), req.headers['stripe-signature'] ?? '', cfg.webhookSecret) } catch { return json(400, { error: 'bad signature' }) }
    // An error here becomes a 5xx, and Stripe tries again for up to three days.
    return json(200, await handleStripeEvent(event, { stripe, db, cfg }))
  }

  async function route(req) {
    const path = req.url.split('?')[0]
    if (req.method === 'POST' && path === '/billing') return billing(req)
    if (req.method === 'POST' && path === '/stripe-webhook') return webhook(req)
    if (req.method === 'POST' && path === '/discover') return discover(req)
    if (req.method === 'GET' && path === '/health') return json(200, { status: 'ok' })
    if (req.method === 'GET' && path === '/logo') {
      const f = logoFile(await brand())
      return f ? [200, f.type, f.bytes, { 'Cache-Control': 'public, max-age=300' }] : json(404, { error: 'no logo' })
    }
    const kind = req.method === 'GET' && /^\/email\/([a-z_]+)$/.exec(path)?.[1]
    const html = kind && emailTemplate(kind, await brand(), site)
    return html ? [200, 'text/html; charset=utf-8', html] : json(404, { error: 'not found' })
  }

  return async (req, res) => {
    let out
    try { out = await route(req) } catch (e) {
      // Stripe and database messages can quote customer details, so log codes only.
      log('request failed:', req.url.split('?')[0], e.type ?? '', e.code ?? (e.type ? '' : e.message))
      out = json(502, { error: 'Something went wrong. Please try again.' })
    }
    const [status, type, body, headers] = out
    res.writeHead(status, { 'Content-Type': type, ...headers }).end(body)
  }
}

// Checks every subscription against Stripe at start (it may have been down for days), then daily.
// Call run() often. `schedule` decides when it is due and retries an hour after a failure.
export function createResync({ resync, schedule, log = console.log }) {
  let running = false
  return async function run(now = new Date()) {
    if (running || !schedule.due(now)) return
    running = true
    try {
      const n = await resync()
      log('stripe check', JSON.stringify(n))
      schedule.finished(now, n.failed === 0)
    } catch (e) {
      log('stripe check stopped, retrying in an hour:', e.type ?? '', e.code ?? (e.type ? '' : e.message))
      schedule.finished(now, false)
    } finally { running = false }
  }
}

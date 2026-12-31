// The whole API: takes a web Request, returns a Response. api/index.js runs it on Vercel,
// server/index.js on any machine with Node. Paths, all under /api:
//   auth/<action>, auth/session   our own sign-in (auth.js)
//   rpc/<name>                    database functions, as the caller's role
//   me, settings, removal-requests, prospects[/id], add/<table>
//   billing, stripe-webhook, discover, cron, health, live, logo
import { handleBilling, handleStripeEvent, resyncSubscriptions } from './billing.js'
import { ApiError } from './db.js'
import { handleDiscover } from './discover.js'
import { logoFile } from './email.js'

const MAX_BODY = 1024 * 1024
const COLS = 'id, business_name, contact, pitch_slug, status, deal_value, notes, sent_at, reminded_day4_at, reminded_day10_at, created_at'
const EDITABLE = ['business_name', 'contact', 'pitch_slug', 'status', 'deal_value', 'notes']
// What a visitor may add, and nothing else. The tables grant INSERT on these columns only.
const ADDABLE = {
  leads: ['email', 'source', 'tier', 'ref'], page_visits: ['ref'], removal_requests: ['email'],
  page_views: ['path', 'source', 'medium', 'campaign', 'variant'],
}
const json = (status, body, headers) => Response.json(body ?? null, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
const pick = (row, allowed) => {
  const keys = Object.keys(row ?? {})
  if (!keys.length || keys.some((k) => !allowed.includes(k))) throw new ApiError(400, 'bad_fields', 'Check the fields and try again.')
  return [keys.map((k) => `"${k}"`), keys.map((k) => row[k])]
}
const slots = (list, from = 1) => list.map((_, i) => `$${i + from}`).join(', ')

// Database errors: our own messages pass through, anything else is a code only.
const OWN = /^(P0\d\d\d|42501|28000)$/
const STATUS = { 28000: 401, P0401: 401, 42501: 403, P0403: 403, P0404: 404, P0429: 429 }
function failure(e, log, where) {
  if (e instanceof ApiError) return json(e.status, { code: e.code, message: e.message })
  if (/^[0-9A-Z]{5}$/.test(e.code ?? '') && !/^(08|53|57|58|XX)/.test(e.code)) return json(STATUS[e.code] ?? 400, { code: e.code, message: OWN.test(e.code) ? e.message : 'That did not work. Check the fields and try again.' })
  // Stripe and database messages can quote customer details, so log codes only.
  log('request failed:', where, e.type ?? '', e.code ?? (e.type ? '' : e.message))
  return json(e.type ? 502 : 503, { code: 'unavailable', message: 'Something went wrong. Please try again.' })
}

export function createApp({ db, auth, stripe = null, cfg, discovery = { off: true }, fetch, site, cronSecret, sendInvites = null, sendReminders = null, log = console.error }) {
  const host = new URL(site).host

  // Browsers send Origin with every cross-site write, so a session cookie can't be used from another site.
  function sameSite(req) {
    const origin = req.headers.get('origin')
    if (!origin) return req.headers.get('sec-fetch-site') !== 'cross-site'
    let from; try { from = new URL(origin).host } catch { return false }
    return from === host || from === req.headers.get('host')
  }
  async function text(req) {
    const body = await req.text()
    if (body.length > MAX_BODY) throw new ApiError(413, 'too_large', 'That is too large.')
    return body
  }
  async function data(req) {
    let v; try { v = JSON.parse(await text(req) || '{}') } catch (e) { if (e instanceof ApiError) throw e }
    if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new ApiError(400, 'bad_json', 'Send a JSON object.')
    return v
  }

  async function route(req, path, ip, setCookie) {
    const { method } = req
    const [head, tail, ...rest] = path.split('/')
    if (rest.length) return null

    if (method === 'GET' && path === 'live') return json(200, { status: 'ok' })
    if (method === 'GET' && path === 'health') {
      try { return json(200, await db.rpc({ role: 'anon' }, 'health')) } catch { return json(503, { status: 'error', database: 'unavailable' }) }
    }
    if (method === 'GET' && path === 'logo') {
      const f = logoFile((await db.rpc({ role: 'anon' }, 'site_info')).brand)
      return f ? new Response(f.bytes, { headers: { 'Content-Type': f.type, 'Cache-Control': 'public, max-age=300' } }) : json(404, { code: 'no_logo' })
    }
    if (method === 'POST' && path === 'stripe-webhook') {
      if (cfg.error || !cfg.webhookSecret) return json(503, { error: 'billing not configured' })
      let event
      try { event = await stripe.webhooks.constructEventAsync(await text(req), req.headers.get('stripe-signature') ?? '', cfg.webhookSecret) } catch { return json(400, { error: 'bad signature' }) }
      // An error here becomes a 5xx, and Stripe tries again for up to three days.
      return json(200, await handleStripeEvent(event, { stripe, db: db.forJobs, cfg }))
    }
    if (method === 'GET' && path === 'cron') {
      if (!cronSecret || req.headers.get('authorization') !== `Bearer ${cronSecret}`) return json(403, { code: 'forbidden' })
      const out = {} // counts only; one job failing must not stop the others
      for (const [name, job] of Object.entries({ invites: sendInvites, reminders: sendReminders, stripe: stripe && (() => resyncSubscriptions({ stripe, cfg, db: db.forJobs })) })) {
        if (job) try { out[name] = await job() } catch (e) { log(`${name} stopped:`, e.type ?? '', e.code ?? ''); out[name] = 'failed' }
      }
      return json(Object.values(out).includes('failed') ? 502 : 200, out)
    }

    if (method !== 'GET' && !sameSite(req)) return json(403, { code: 'cross_site', message: 'Open the site directly and try again.' })
    const cookies = req.headers.get('cookie')

    if (method === 'POST' && head === 'auth' && Object.hasOwn(auth.actions, tail ?? '')) {
      const r = await auth.actions[tail](await data(req), { ip, cookies })
      if (r.cookie) setCookie(r.cookie)
      return json(200, r.body)
    }

    if (method === 'POST' && head === 'add' && Object.hasOwn(ADDABLE, tail ?? '')) {
      const [cols, values] = pick(await data(req), ADDABLE[tail])
      await db.as({ role: 'anon', ip }, (c) => c.query(`insert into public.${tail} (${cols.join(', ')}) values (${slots(cols)})`, values))
      return json(201, {})
    }
    if (method === 'GET' && path === 'settings') return json(200, (await db.as({ role: 'anon' }, (c) => c.query('select to_jsonb(s) as v from public.app_settings s'))).rows[0]?.v)

    const session = await auth.session(cookies)
    if (session?.cookie) setCookie(session.cookie)
    if (method === 'GET' && path === 'auth/session') return json(200, session && { user: session.user, recovery: session.recovery })
    const user = session?.user
    const who = { role: user ? 'authenticated' : 'anon', userId: user?.id, ip }

    if (method === 'POST' && head === 'rpc' && tail) {
      const out = await db.rpc(who, tail, await data(req))
      // Without a mailer loop (Vercel), queued invites go out with the request that queued them.
      if (tail === 'email_invites' && sendInvites) await sendInvites().catch((e) => log('invites stopped:', e.code ?? ''))
      return json(200, out)
    }

    const known = ['me', 'removal-requests', 'prospects', 'billing', 'discover'].includes(head)
    if (!known) return null
    if (!user) return json(401, { code: 'signed_out', error: 'Sign in first.', message: 'Sign in first.' })
    const rows = async (sql, values) => (await db.as(who, (c) => c.query(sql, values))).rows.map((r) => r.v)

    if (method === 'POST' && path === 'billing') { const r = await handleBilling(await data(req), user, { stripe, db: db.forJobs, cfg }); return json(r.status, r.body) }
    if (method === 'POST' && path === 'discover') { const r = await handleDiscover(await data(req), user, { db: db.forJobs, cfg: discovery, log, ...(fetch && { fetch }) }); return json(r.status, r.body) }
    if (method === 'GET' && path === 'me') return json(200, (await rows('select to_jsonb(p) as v from public.profiles p'))[0])
    if (method === 'GET' && path === 'removal-requests') return json(200, await rows('select to_jsonb(r) as v from public.removal_requests r order by created_at desc limit 500'))
    if (head === 'prospects' && !tail) {
      if (method === 'GET') return json(200, await rows(`select to_jsonb(t) as v from (select ${COLS} from public.prospects order by created_at desc) t`))
      if (method === 'POST') {
        const [cols, values] = pick(await data(req), EDITABLE)
        return json(201, (await rows(`with r as (insert into public.prospects (${cols.join(', ')}) values (${slots(cols)}) returning ${COLS}) select to_jsonb(r) as v from r`, values))[0])
      }
    }
    if (head === 'prospects' && /^\d{1,18}$/.test(tail ?? '')) {
      if (method === 'PATCH') {
        const [cols, values] = pick(await data(req), EDITABLE)
        const [row] = await rows(`with r as (update public.prospects set ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} where id = $1 returning ${COLS}) select to_jsonb(r) as v from r`, [tail, ...values])
        return row ? json(200, row) : json(404, { code: 'not_found', message: 'Not found.' })
      }
      if (method === 'DELETE') { await rows('delete from public.prospects where id = $1 returning to_jsonb(id) as v', [tail]); return json(200, {}) }
    }
    return null
  }

  return async function handle(req) {
    const path = new URL(req.url).pathname.replace(/^\/api\//, '').replace(/\/$/, '')
    // Set by the proxy in front (Vercel or our nginx), never by the visitor.
    const ip = req.headers.get('x-real-ip') ?? 'unknown'
    const cookies = []
    let res
    try { res = await route(req, path, ip, (c) => cookies.push(c)) ?? json(404, { code: 'not_found', message: 'Not found.' }) } catch (e) { res = failure(e, log, path.split('/')[0]) }
    for (const c of cookies) res.headers.append('Set-Cookie', c)
    return res
  }
}

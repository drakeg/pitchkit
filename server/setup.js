// Puts the app together from environment variables. Used by both entry points.
import Stripe from 'stripe'
import { createApp } from './app.js'
import { createAuth } from './auth.js'
import { readConfig, resyncSubscriptions } from './billing.js'
import { createDb } from './db.js'
import { discoveryConfig } from './discover.js'
import { linkEmail } from './email.js'
import { sendInvites, sendReminders } from './jobs.js'
import { createMailer, mailReady } from './mail.js'

export const siteUrl = (env) => (env.SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`) || 'http://localhost:5173').replace(/\/$/, '')

export function setup(env, { inlineInvites = false, max } = {}) {
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is not set')
  const site = siteUrl(env)
  const db = createDb(env.DATABASE_URL, { max })
  const send = mailReady(env) ? createMailer(env) : null
  const sendLink = send && (async ({ kind, to, url }) => {
    const { brand } = await db.rpc({ role: 'anon' }, 'site_info')
    await send({ to, ...linkEmail(kind, url, brand, site) })
  })
  const jobs = send ? { invites: (o) => sendInvites({ rpc: db.service, send, site, ...o }), reminders: () => sendReminders({ rpc: db.service, send, site }) } : null
  const get = (k) => (k === 'SITE_URL' ? site : env[k])
  const cfg = readConfig(get)
  const stripe = cfg.error ? null : new Stripe(cfg.secretKey, { timeout: 20_000 })
  const auth = createAuth({ db, sendLink, confirm: Boolean(send) && env.EMAIL_AUTOCONFIRM !== 'true', site, signupsOff: env.DISABLE_SIGNUP === 'true' })
  const handle = createApp({
    db, auth, stripe, cfg, site, discovery: discoveryConfig(get), cronSecret: env.CRON_SECRET,
    sendInvites: inlineInvites && jobs ? () => jobs.invites({ max: 50 }) : null, sendReminders: jobs?.reminders,
  })
  return { handle, db, send, jobs, cfg, site, resync: stripe && (() => resyncSubscriptions({ stripe, cfg, db: db.forJobs })) }
}

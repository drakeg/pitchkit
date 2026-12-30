// PitchKit's own sign-in: email and password, emailed links, and sessions in our database.
// No outside login service (owner decision, see AGENTS.md).
//
// A session is a random token in an HttpOnly cookie. The database keeps only its hash, and
// every request looks it up, so signing out or disabling an account takes effect at once.
import { createHash, randomBytes } from 'node:crypto'
import { EMAIL_RE, MIN_PW, safeNext } from '../src/starter/util.js'
import { ApiError } from './db.js'
import { hashPassword, verifyPassword } from './passwords.js'

export const COOKIE = 'pk_session'
const SESSION_DAYS = 60
const LINK_MINUTES = { confirm: 24 * 60, recover: 60, link: 60 }
const sha = (t) => createHash('sha256').update(t).digest()
const newToken = () => randomBytes(32).toString('base64url')
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms) })
const day = 86_400

// `sendLink({ kind, to, url })` sends mail, or is null when the site has no mail server.
// `confirm` = new accounts must open an emailed link before they can sign in.
export function createAuth({ db, sendLink = null, confirm = Boolean(sendLink), site, signupsOff = false, log = console.error, pad = 1_000 }) {
  const secure = site.startsWith('https://') ? '; Secure' : ''
  const cookie = (token, age) => `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure}`
  const readToken = (header) => new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{43})(?:;|$)`).exec(header ?? '')?.[1] ?? null
  const one = async (sql, v) => (await db.query(sql, v))[0] ?? null
  const findUser = (email) => one('select id, email, encrypted_password, email_confirmed_at, banned_until > now() as banned from auth.users where lower(email) = $1', [email])

  async function limit(...pairs) {
    for (const [bucket, max] of pairs) {
      if (!(await one('select auth.app_hit($1, $2) as ok', [bucket, max])).ok) throw new ApiError(429, 'rate_limit', 'Too many tries. Please wait an hour and try again.')
    }
  }
  function cleanEmail(v) {
    const email = typeof v === 'string' ? v.trim().toLowerCase() : ''
    if (email.length > 254 || !EMAIL_RE.test(email)) throw new ApiError(400, 'bad_email', 'Enter an email address like you@example.com.')
    return email
  }
  function checkPassword(v) {
    if (typeof v !== 'string' || v.length < MIN_PW) throw new ApiError(400, 'weak_password', `Use a password of at least ${MIN_PW} characters.`)
    if (v.length > 200) throw new ApiError(400, 'weak_password', 'Use a password of at most 200 characters.')
  }

  async function openSession(userId, { recovery = false } = {}) {
    const token = newToken()
    await db.query('delete from auth.app_sessions where expires_at < now()')
    await db.query(`insert into auth.app_sessions (token_hash, user_id, expires_at, recovery_until)
      values ($1, $2, now() + make_interval(days => $3), case when $4 then now() + interval '1 hour' end)`, [sha(token), userId, SESSION_DAYS, recovery])
    await db.query('update auth.users set last_sign_in_at = now() where id = $1', [userId])
    return cookie(token, SESSION_DAYS * day)
  }

  // { user: { id, email }, recovery, cookie? } or null. The cookie comes back about once a day to extend it.
  async function session(cookieHeader) {
    const token = readToken(cookieHeader)
    if (!token) return null // no database call for visitors
    const s = await one(`select u.id, u.email, s.recovery_until > now() as recovery, s.seen_at < now() - interval '1 day' as stale
      from auth.app_sessions s join auth.users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now() and (u.banned_until is null or u.banned_until < now())`, [sha(token)])
    if (!s) return null
    if (s.stale) await db.query('update auth.app_sessions set seen_at = now(), expires_at = now() + make_interval(days => $2) where token_hash = $1', [sha(token), SESSION_DAYS])
    return { user: { id: s.id, email: s.email }, recovery: s.recovery === true, ...(s.stale && { cookie: cookie(token, SESSION_DAYS * day) }) }
  }

  // The token rides in the fragment, which browsers never send to a server or log.
  async function mailLink(kind, email, userId, next) {
    const token = newToken()
    await db.query('delete from auth.app_tokens where expires_at < now()')
    await db.query('insert into auth.app_tokens (token_hash, kind, email, user_id, next, expires_at) values ($1, $2, $3, $4, $5, now() + make_interval(mins => $6))',
      [sha(token), kind, email, userId, safeNext(next, null), LINK_MINUTES[kind]])
    await sendLink({ kind, to: email, url: `${site}/link#${token}` })
  }
  // Answers the same, after about the same time, whether or not the address has an account.
  async function quietly(work) {
    await Promise.all([sleep(pad), work().catch((e) => log('email link not sent:', e.code ?? '', e.responseCode ?? ''))])
    return { body: { sent: true } }
  }
  const needMail = () => { if (!sendLink) throw new ApiError(409, 'no_email', "This site can't send email.") }
  const mailLimits = (email, ip) => limit([`mail-ip:${ip}`, 20], [`mail:${email}`, 5], ['mail-all', 500])
  const signupsOpen = async () => !signupsOff && (await db.as({ role: 'anon' }, (c) => c.query('select signups_enabled from public.app_settings'))).rows[0]?.signups_enabled !== false

  async function addUser({ email, hash, confirmed, meta }) {
    try {
      return await one(`insert into auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
        values (gen_random_uuid(), $1, $2, case when $3 then now() end, $4, now(), now()) returning id, email`, [email, hash, confirmed, JSON.stringify(meta)])
    } catch (e) {
      if (e.code === '23505') return null
      if (/signups are closed/.test(e.message)) throw new ApiError(403, 'signup_disabled', 'New accounts are closed right now.')
      throw e
    }
  }

  const actions = {
    async signup({ email: raw, password, data, next }, { ip }) {
      const email = cleanEmail(raw); checkPassword(password)
      await limit([`signup-ip:${ip}`, 20])
      const meta = Object.fromEntries(Object.entries(data ?? {}).filter(([k, v]) => /^[a-z_]{1,40}$/.test(k) && typeof v === 'string' && v.length <= 200).slice(0, 20))
      const setup = meta.setup_admin === 'true' && !(await db.as({ role: 'anon' }, (c) => c.query('select public.admin_exists() as x'))).rows[0].x
      if (!setup) { delete meta.setup_admin; if (!(await signupsOpen())) throw new ApiError(403, 'signup_disabled', 'New accounts are closed right now.') }
      const hash = await hashPassword(password)
      const user = await addUser({ email, hash, confirmed: !confirm, meta })
      if (user) {
        // Whoever sets the site up is let in at once, before any email works.
        const owner = setup && (await one('select auth.app_is_admin($1) as x', [user.id])).x
        if (owner) await db.query('update auth.users set email_confirmed_at = now() where id = $1', [user.id])
        if (owner || !confirm) return { body: { user, recovery: false }, cookie: await openSession(user.id) }
        await limit([`mail-ip:${ip}`, 20], ['mail-all', 500])
        await mailLink('confirm', email, user.id, next)
        return { body: { sent: true } }
      }
      if (!confirm) throw new ApiError(409, 'user_exists', 'An account is already registered with that email. Sign in or reset your password.')
      await mailLimits(email, ip)
      return quietly(async () => {
        const old = await findUser(email)
        if (!old || old.banned) return
        // Never confirmed: nobody has shown they own the address, so the latest password counts.
        if (!old.email_confirmed_at) await db.query('update auth.users set encrypted_password = $2 where id = $1 and email_confirmed_at is null', [old.id, hash])
        await mailLink(old.email_confirmed_at ? 'link' : 'confirm', email, old.id, next)
      })
    },

    async signin({ email: raw, password }, { ip }) {
      const email = cleanEmail(raw)
      await limit([`signin-ip:${ip}`, 100], [`signin:${email}`, 30])
      const user = await findUser(email)
      const pw = typeof password === 'string' ? password.slice(0, 200) : ''
      const { ok, rehash } = await verifyPassword(pw, user?.encrypted_password,
        async (h) => (await one('select extensions.crypt($1, $2) = $2 as ok', [pw, h])).ok)
      if (!ok) throw new ApiError(400, 'invalid_login', "That email and password don't match an account.")
      if (user.banned) throw new ApiError(403, 'banned', 'This account is disabled. It was banned by an administrator.')
      if (!user.email_confirmed_at) throw new ApiError(403, 'email_not_confirmed', 'Email not confirmed')
      if (rehash) await db.query('update auth.users set encrypted_password = $2 where id = $1', [user.id, await hashPassword(pw)])
      return { body: { user: { id: user.id, email: user.email }, recovery: false }, cookie: await openSession(user.id) }
    },

    // A sign-in link. For a new address the account is made when the link is opened, not before.
    async link({ email: raw, next }, { ip }) {
      needMail(); const email = cleanEmail(raw); await mailLimits(email, ip)
      return quietly(async () => {
        const user = await findUser(email)
        if (user ? !user.banned : await signupsOpen()) await mailLink('link', email, user?.id ?? null, next)
      })
    },
    async recover({ email: raw }, { ip }) {
      needMail(); const email = cleanEmail(raw); await mailLimits(email, ip)
      return quietly(async () => { const user = await findUser(email); if (user && !user.banned) await mailLink('recover', email, user.id, null) })
    },
    async resend({ email: raw, next }, { ip }) {
      needMail(); const email = cleanEmail(raw); await mailLimits(email, ip)
      return quietly(async () => { const user = await findUser(email); if (user && !user.banned && !user.email_confirmed_at) await mailLink('confirm', email, user.id, next) })
    },

    // Opens an emailed link. Deleting the row is what makes it work only once.
    async verify({ token }, { ip }) {
      await limit([`verify-ip:${ip}`, 100])
      const t = typeof token === 'string' && token.length === 43
        ? await one('delete from auth.app_tokens where token_hash = $1 returning kind, email, user_id, next, expires_at > now() as live', [sha(token)]) : null
      const gone = () => new ApiError(400, 'link_expired', 'This link has expired or was already used. Ask for a new one.')
      if (!t?.live) throw gone()
      let user = t.user_id ? await one('select id, email, email_confirmed_at, banned_until > now() as banned from auth.users where id = $1 and lower(email) = $2', [t.user_id, t.email]) : await findUser(t.email)
      if (!user && !t.user_id) user = { ...await addUser({ email: t.email, hash: null, confirmed: true, meta: {} }), email_confirmed_at: true }
      if (!user?.id || user.banned) throw gone()
      // A password chosen before the address was confirmed may be a stranger's. Only the
      // confirmation link, sent for that very sign-up, keeps it.
      if (!user.email_confirmed_at) await db.query('update auth.users set email_confirmed_at = now(), encrypted_password = case when $2 then encrypted_password end where id = $1', [user.id, t.kind === 'confirm'])
      const recovery = t.kind === 'recover'
      return { body: { user: { id: user.id, email: user.email }, recovery, next: t.next }, cookie: await openSession(user.id, { recovery }) }
    },

    // Only right after a password link, so a borrowed, signed-in device can't change it.
    async password({ password }, { cookies }) {
      checkPassword(password)
      const s = await session(cookies)
      if (!s?.recovery) throw new ApiError(403, 'recovery_needed', 'Ask for a new password link first.')
      const hash = await hashPassword(password)
      await db.tx(async (c) => {
        await c.query('update auth.users set encrypted_password = $2, updated_at = now() where id = $1', [s.user.id, hash])
        await c.query('delete from auth.app_sessions where user_id = $1 and token_hash <> $2', [s.user.id, sha(readToken(cookies))])
        await c.query('delete from auth.app_tokens where user_id = $1', [s.user.id])
        await c.query('update auth.app_sessions set recovery_until = null where user_id = $1', [s.user.id])
      })
      return { body: { user: s.user, recovery: false } }
    },

    async signout(_, { cookies }) {
      const token = readToken(cookies)
      if (token) await db.query('delete from auth.app_sessions where token_hash = $1', [sha(token)])
      return { body: {}, cookie: cookie('', 0) }
    },
  }
  return { session, actions }
}

// Our own sign-in, end to end over HTTP semantics: real handler, real database, and the
// limited login role that self-hosted installs use. Run by run.sh.
import assert from 'node:assert/strict'
import { createApp } from '../../server/app.js'
import { createAuth } from '../../server/auth.js'
import { createDb } from '../../server/db.js'

const root = createDb(process.env.DATABASE_URL)
const db = createDb(process.env.DATABASE_URL.replace(/\/\/[^@]*@/, '//authenticator:ci-only@'))
const site = 'https://pk.test'; const logs = []; const box = []
const log = (...a) => logs.push(a.join(' '))
const make = (o = {}) => createApp({ db, site, log, cfg: { error: 'off' }, auth: createAuth({ db, site, log, pad: 0, sendLink: async (m) => { box.push(m) }, ...o }) })
const app = make(); const noMail = make({ sendLink: null })
let ips = 0
// A browser: keeps its cookie. Each has its own address unless told otherwise.
function browser(handle = app, ip = `10.0.0.${++ips}`) {
  let jar = ''
  const go = async (method, path, body, headers = {}) => {
    const res = await handle(new Request(`${site}/api/${path}`, { method, headers: { 'x-real-ip': ip, cookie: jar, ...(method !== 'GET' && { origin: site }), ...headers }, ...(body && { body: JSON.stringify(body) }) }))
    const set = res.headers.get('set-cookie')
    if (set) jar = set.split(';')[0]
    return { status: res.status, set, data: await res.json() }
  }
  return { go, post: (p, b = {}, h) => go('POST', p, b, h), get: (p, h) => go('GET', p, undefined, h), jar: () => jar, use: (c) => { jar = c } }
}
const token = () => box.at(-1).url.split('#')[1]
const PW = 'correct-horse-1'
await root.query('update public.profiles set is_admin = false, is_owner = false where is_admin')
await root.query('update public.app_settings set signups_enabled = true')
const [{ billing }] = await root.query('update private.app_settings s set billing_enabled = false from private.app_settings o returning o.billing_enabled as billing')

// Setup: the first account is in at once, even though this site confirms addresses by email
const boss = browser()
let r = await boss.post('auth/signup', { email: 'Boss@own.test', password: PW, data: { setup_admin: 'true' } })
assert.equal(r.status, 200); assert.equal(r.data.user.email, 'boss@own.test'); assert.equal(box.length, 0)
assert.match(r.set, /^pk_session=[\w-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/)
assert.deepEqual([(await boss.get('me')).data.is_owner, (await boss.post('rpc/is_admin')).data], [true, true])
assert.equal((await browser().get('auth/session')).data, null)

// Sign-up: nothing until the emailed link is opened, once; `next` survives
const amy = browser()
const next = `/join/${'a'.repeat(32)}`
r = await amy.post('auth/signup', { email: 'amy@own.test', password: PW, next, data: { setup_admin: 'true', evil: { a: 1 } } })
assert.deepEqual([r.status, r.data, r.set], [200, { sent: true }, null]); assert.equal(box.at(-1).kind, 'confirm')
assert.equal((await amy.post('auth/signin', { email: 'amy@own.test', password: PW })).data.code, 'email_not_confirmed')
const first = token(); const other = browser()
r = await other.post('auth/verify', { token: first })
assert.deepEqual([r.status, r.data.next, r.data.recovery], [200, next, false])
assert.equal((await browser().post('auth/verify', { token: first })).data.code, 'link_expired')
assert.equal((await other.post('rpc/is_admin')).data, false, 'setup is closed')
assert.equal((await amy.post('auth/signin', { email: ' AMY@own.test ', password: PW })).status, 200)
for (const bad of ['//evil.test', 'https://evil.test', '/\\evil.test']) { await browser().post('auth/link', { email: 'amy@own.test', next: bad }); await root.query('delete from private.rate_limits') }
assert.equal((await browser().post('auth/verify', { token: token() })).data.next, null)

// Nobody learns who has an account
const sent = box.length
const dup = await browser().post('auth/signup', { email: 'amy@own.test', password: 'someone-else-1' })
const missing = await browser().post('auth/recover', { email: 'nobody@own.test' })
assert.deepEqual([dup.status, dup.data, missing.status, missing.data], [200, { sent: true }, 200, { sent: true }])
assert.deepEqual([box.length, box.at(-1).kind], [sent + 1, 'link'])
const wrong = await Promise.all([['amy@own.test', 'nope-nope'], ['nobody@own.test', PW], ['amy@own.test', 'someone-else-1'], ['amy@own.test', '']].map(([email, password]) => browser().post('auth/signin', { email, password })))
assert.deepEqual(new Set(wrong.map((w) => `${w.status} ${w.data.code}`)), new Set(['400 invalid_login']))

// Someone who signs up with an address that isn't theirs can't get in once its owner does
await browser().post('auth/signup', { email: 'vic@own.test', password: 'attacker-pass' })
await browser().post('auth/link', { email: 'vic@own.test' })
assert.equal((await browser().post('auth/verify', { token: token() })).status, 200)
assert.equal((await browser().post('auth/signin', { email: 'vic@own.test', password: 'attacker-pass' })).data.code, 'invalid_login')

// A link for a new address makes the account when it is opened, not before
await browser().post('auth/link', { email: 'new@own.test', next: '/app' })
assert.equal((await root.query("select count(*)::int as n from auth.users where email = 'new@own.test'"))[0].n, 0)
r = await browser().post('auth/verify', { token: token() }); assert.deepEqual([r.data.user.email, r.data.next], ['new@own.test', '/app'])

// Password reset: needs the link, ends every other session, and the old password
assert.equal((await amy.post('auth/password', { password: 'brand-new-pass' })).data.code, 'recovery_needed')
await browser().post('auth/recover', { email: 'amy@own.test' })
const fix = browser(); r = await fix.post('auth/verify', { token: token() }); assert.equal(r.data.recovery, true)
assert.equal((await fix.post('auth/password', { password: 'short' })).data.code, 'weak_password')
assert.equal((await fix.post('auth/password', { password: 'brand-new-pass' })).status, 200)
assert.equal((await fix.post('auth/password', { password: 'another-pass-1' })).data.code, 'recovery_needed', 'once per link')
assert.equal((await amy.get('auth/session')).data, null); assert.equal((await fix.get('auth/session')).data.user.email, 'amy@own.test')
assert.equal((await browser().post('auth/signin', { email: 'amy@own.test', password: PW })).status, 400)
await amy.post('auth/signin', { email: 'amy@own.test', password: 'brand-new-pass' })

// Tracker rows are the owner's only, through the API
r = await amy.post('prospects', { business_name: 'Cafe', deal_value: 250, status: 'drafted' })
assert.equal(r.status, 201); assert.equal(r.data.deal_value, 250); const { id } = r.data
assert.equal((await amy.go('PATCH', `prospects/${id}`, { status: 'sent' })).data.sent_at !== null, true)
for (const row of [{ user_id: '00000000-0000-0000-0000-000000000001' }, { 'status" = null --': 1 }, {}]) assert.equal((await amy.go('PATCH', `prospects/${id}`, row)).status, 400)
assert.deepEqual((await boss.get('prospects')).data, []); assert.equal((await boss.go('PATCH', `prospects/${id}`, { status: 'no' })).status, 404)
await boss.go('DELETE', `prospects/${id}`); assert.equal((await amy.get('prospects')).data.length, 1)
assert.equal((await browser().get('prospects')).status, 401)

// Database functions keep their grants; table-returning ones answer with rows
assert.equal((await browser().post('rpc/my_pitches')).status, 403)
assert.equal((await amy.post('rpc/admin_users')).data.code, '42501')
for (const f of ['due_reminders', 'billing_settings', 'delete_email_data', 'sync_subscription']) assert.ok([400, 403, 404].includes((await boss.post(`rpc/${f}`)).status), f)
for (const f of ['nope', 'pg_sleep', 'is_admin()--', '__proto__']) assert.equal((await boss.post(`rpc/${encodeURIComponent(f)}`)).status, 404, f)
assert.equal((await boss.post('rpc/is_admin', { 'x => 1); drop table y; --': 1 })).status, 404)
r = await boss.post('rpc/admin_users', { q: 'amy@' }); assert.equal(r.data[0].email, 'amy@own.test'); const amyId = r.data[0].user_id
const slug = (await browser().post('rpc/create_pitch', { p_profile: {}, p_business: { name: 'Biz' }, p_pitch: { ask: { amount: 100 }, deliverables: ['post'] } })).data
assert.match(slug, /^[a-f0-9]{32}$/); assert.equal((await browser().post('rpc/get_pitch', { p_slug: slug })).data.pitch.ask.amount, 100)

// Disabling an account ends it at once, everywhere
await boss.post('rpc/admin_set_disabled', { target: amyId, disabled: true })
assert.equal((await amy.get('auth/session')).data, null); assert.equal((await amy.get('prospects')).status, 401)
assert.equal((await browser().post('auth/signin', { email: 'amy@own.test', password: 'brand-new-pass' })).data.code, 'banned')
const mails = box.length; await browser().post('auth/link', { email: 'amy@own.test' }); assert.equal(box.length, mails)

// Closed sign-ups: no new accounts by either door
await boss.post('rpc/admin_save_settings', { p_app_name: '', p_logo_url: '', p_accent: '', p_support_email: '', p_removal_days: 7, p_signups_enabled: false })
assert.equal((await browser().post('auth/signup', { email: 'x1@own.test', password: PW })).data.code, 'signup_disabled')
await browser().post('auth/link', { email: 'x1@own.test' }); assert.equal(box.length, mails)
await root.query('update public.app_settings set signups_enabled = true')

// Other sites can't act for a signed-in person; visitors can add only what the forms add
assert.equal((await boss.post('auth/signout', {}, { origin: 'https://evil.test' })).status, 403)
assert.equal((await boss.post('rpc/is_admin', {}, { origin: 'null' })).status, 403)
assert.equal((await browser().post('add/leads', { email: 'lead@own.test', source: 'hero' })).status, 201)
assert.equal((await browser().post('add/leads', { email: 'LEAD@own.test', source: 'hero' })).data.code, '23505')
for (const [t, row] of [['leads', { email: 'a@b.c', id: 1 }], ['removal_requests', { email: 'a@b.cd', handled_at: 'now' }]]) assert.equal((await browser().post(`add/${t}`, row)).status, 400, t)
assert.equal((await browser().post('add/profiles', { email: 'x' })).status, 404)

// Signing out ends the session itself, not just the cookie
const kept = boss.jar(); r = await boss.post('auth/signout'); assert.match(r.set, /Max-Age=0/)
const thief = browser(); thief.use(kept); assert.equal((await thief.get('auth/session')).data, null)

// Without a mail server: accounts work at once, and links say why not
const bob = browser(noMail)
assert.equal((await bob.post('auth/signup', { email: 'bob@own.test', password: PW })).data.user.email, 'bob@own.test')
assert.equal((await browser(noMail).post('auth/signup', { email: 'bob@own.test', password: PW })).data.code, 'user_exists')
assert.equal((await browser(noMail).post('auth/recover', { email: 'bob@own.test' })).data.code, 'no_email')

// Guessing is limited per account, whatever the address
const guesses = []; for (let i = 0; i < 31; i++) guesses.push((await browser().post('auth/signin', { email: 'bob@own.test', password: 'guess' })).status)
assert.deepEqual([guesses[0], guesses.at(-1)], [400, 429])

// Nothing usable is stored or logged
const stored = JSON.stringify(await root.query("select encrypted_password from auth.users where email like '%@own.test'")) + JSON.stringify(await root.query("select encode(token_hash, 'base64') from auth.app_sessions"))
assert.ok(!stored.includes(PW) && !stored.includes(kept.split('=')[1])); assert.ok(!/@own\.test/.test(logs.join()), logs.join())

await root.query("delete from auth.users where email like '%@own.test'"); await root.query("delete from public.leads where email like '%@own.test'")
await root.query("delete from private.rate_limits"); await root.query('delete from public.pitches where slug = $1', [slug])
await root.query('update private.app_settings set billing_enabled = $1', [billing])
await root.query("update public.profiles set is_admin = true, is_owner = true where id = (select id from public.profiles order by created_at limit 1)")
await Promise.all([db.close(), root.close()])
console.log('auth.e2e passed: setup, sign-up, links, reset, sessions, disabling, limits, cross-site')

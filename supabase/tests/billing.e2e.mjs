// Purchase, upgrade, cancel and roster invite, end to end: the real handlers and the real
// database functions, with an in-memory Stripe. Run by run.sh (uses pitchkit_test).
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { handleBilling, handleStripeEvent, resyncSubscriptions } from '../functions/_shared/billing.js'
import { fakeStripe } from '../functions/_shared/fake-stripe.js'

const psql = (sql) => execFileSync('psql', ['-qXtA', '-U', 'postgres', '-d', 'pitchkit_test', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=sqlstate'], { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim()
const lit = (v) => v == null ? 'null' : typeof v === 'boolean' ? String(v)
  : typeof v === 'object' && !Array.isArray(v) ? `'${JSON.stringify(v).replaceAll("'", "''")}'`
  : Array.isArray(v) ? `array[${v.map(lit).join(',')}]::text[]` : `'${String(v).replaceAll("'", "''")}'`
function call(role, uid, name, args = {}) {
  const list = Object.entries(args).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')
  try {
    const out = psql(`select set_config('request.jwt.claim.sub', '${uid ?? ''}', false) \\g /dev/null\nset role ${role};\nselect to_jsonb(x) from (select public.${name}(${list}) as x) q;`)
    return { data: out ? JSON.parse(out) : null, error: null }
  } catch (e) { return { data: null, error: { code: /ERROR:\s+(\w{5})/.exec(e.stderr)?.[1] ?? e.stderr } } }
}

const stripe = fakeStripe()
const deps = { stripe, db: { rpc: async (n, a) => call('service_role', null, n, a) }, cfg: { secretKey: 'sk_test_x', webhookSecret: 'whsec_x', prices: { pro: 'price_pro', team: 'price_team' }, site: 'https://site.test', foundingCoupon: null } }
const user = (n, email) => ({ id: `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`, email })
const [solo, admin, jake, amy] = [user(1, 'solo@e2e.test'), user(2, 'ad@college.test'), user(3, 'Jake@college.test'), user(4, 'amy@college.test')]
for (const u of [solo, admin, jake, amy]) psql(`insert into auth.users (id, email) values ('${u.id}', '${u.email}')`)

const as = (u, name, args) => call('authenticated', u.id, name, args)
const plan = (u) => as(u, 'my_plan').data
const save = (u) => as(u, 'create_pitch', { p_profile: '{}', p_business: '{"name":"Biz"}', p_pitch: '{"ask":{"amount":100},"deliverables":["post"]}' })
const buy = async (u, body) => {
  const r = await handleBilling({ action: 'checkout', ...body }, u, deps)
  assert.equal(r.status, 200, JSON.stringify(r))
  const event = stripe.pay(stripe.state.sessions.at(-1).id)
  await handleStripeEvent(event, deps)
  await handleStripeEvent(event, deps) // Stripe may deliver twice
  return event.data.object.subscription
}
const change = (id, patch) => handleStripeEvent(stripe.updated(id, patch), deps)

// Purchase: free limit lifts
assert.equal(save(solo).error, null)
assert.equal(save(solo).error.code, 'P0402')
const soloSub = await buy(solo, { plan: 'pro' })
assert.equal(plan(solo).plan, 'pro')
assert.equal(save(solo).error, null)
assert.equal((await handleBilling({ action: 'checkout', plan: 'pro' }, solo, deps)).status, 409)
assert.equal((await handleBilling({ action: 'portal' }, solo, deps)).status, 200)

// Cancel in the portal: access until period end, then Free
await change(soloSub, { cancel_at_period_end: true })
assert.equal(plan(solo).plan, 'pro'); assert.equal(plan(solo).subscription.cancel_at_period_end, true)
await change(soloSub, { status: 'canceled' })
assert.equal(plan(solo).plan, 'free')
assert.equal(save(solo).error.code, 'P0402')

// Upgrade Pro -> Team: team is created, the Pro plan stops renewing
const adminPro = await buy(admin, { plan: 'pro' })
const teamSub = await buy(admin, { plan: 'team', team_name: "St. Mary's Athletics" })
assert.equal(stripe.state.subs[adminPro].cancel_at_period_end, true)
assert.deepEqual([plan(admin).plan, plan(admin).team], ['team', { name: "St. Mary's Athletics", role: 'owner' }])
assert.equal(stripe.state.customers.filter((c) => c.metadata.user_id === admin.id).length, 1)

// Roster invites
assert.equal(as(solo, 'invite_athletes', { p_emails: ['x@y.zz'] }).error.code, '42501')
assert.equal(as(admin, 'invite_athletes', { p_emails: ['jake@college.test', 'JAKE@college.test', 'amy@college.test'] }).data, 2)
assert.equal(as(admin, 'invite_athletes', { p_emails: ['amy@college.test'] }).data, 0)
assert.equal(as(admin, 'invite_athletes', { p_emails: ['nope'] }).error.code, '22023')
const roster = () => as(admin, 'team_overview').data.members
const member = (email) => roster().find((m) => m.email === email)
const token = member('jake@college.test').token
assert.deepEqual(call('anon', null, 'invite_info', { p_token: token }).data, { team: "St. Mary's Athletics", active: true, accepted: false, email_hint: 'j***@college.test', brand: null })
assert.equal(as(solo, 'accept_invite', { p_token: token }).error.code, 'P0403', 'forwarded link')
assert.equal(as(jake, 'accept_invite', { p_token: 'f'.repeat(32) }).error.code, 'P0404')
assert.equal(as(jake, 'accept_invite', { p_token: token }).data, "St. Mary's Athletics")
assert.equal(as(jake, 'accept_invite', { p_token: token }).error, null, 'accepting twice is harmless')
assert.deepEqual([plan(jake).plan, plan(jake).team.role], ['team', 'athlete'])
assert.equal(save(jake).error, null); assert.equal(save(jake).error, null)
assert.equal(member('jake@college.test').token, null)
assert.equal(as(jake, 'team_overview').data, null, 'athletes cannot see the roster')

// Another team's owner can't remove them; the owner can
as(solo, 'remove_team_member', { p_id: member('jake@college.test').id })
assert.equal(plan(jake).plan, 'team')
as(admin, 'remove_team_member', { p_id: member('jake@college.test').id })
assert.equal(plan(jake).plan, 'free')

// Branding: only the licensed owner sets it; it reaches the app, invites and shared pitches
const logo = 'data:image/png;base64,iVBORw0KGgo='
const brandArgs = { p_school_name: "St. Mary's", p_logo: logo, p_primary: '#AA0000', p_secondary: null }
const brand = { name: "St. Mary's", logo, primary: '#aa0000', secondary: null }
assert.equal(as(solo, 'set_team_branding', brandArgs).error.code, '42501')
assert.equal(as(admin, 'set_team_branding', brandArgs).error, null)
for (const bad of [{ p_logo: 'https://evil.test/x.png' }, { p_logo: 'data:image/svg+xml;base64,PHN2Zz4=' }, { p_primary: 'red' }, { p_logo: `data:image/png;base64,${'A'.repeat(1500)}`.padEnd(150001, 'A') }]) {
  assert.equal(as(admin, 'set_team_branding', { ...brandArgs, ...bad }).error.code, '23514')
}
assert.deepEqual(as(admin, 'my_brand').data, { brand, is_admin: false, can_create_team: false })
assert.deepEqual(call('anon', null, 'invite_info', { p_token: member('amy@college.test').token }).data.brand, brand)

// License ends: athletes drop to Free, the roster survives, renewal restores access
assert.equal(as(amy, 'accept_invite', { p_token: member('amy@college.test').token }).error, null)
const amySlug = save(amy).data
const shown = () => call('anon', null, 'get_pitch', { p_slug: amySlug }).data.brand
assert.deepEqual(shown(), brand)
await change(teamSub, { status: 'canceled' })
await change(adminPro, { status: 'canceled' })
assert.equal(shown(), null, 'branding ends with the license')
assert.equal(as(admin, 'set_team_branding', brandArgs).error.code, '42501')
assert.equal(plan(amy).plan, 'free'); assert.equal(plan(admin).plan, 'free')
assert.equal(as(admin, 'invite_athletes', { p_emails: ['new@college.test'] }).error.code, '42501')
await buy(admin, { plan: 'team', team_name: 'ignored' })
assert.equal(plan(amy).plan, 'team'); assert.equal(plan(amy).team.name, "St. Mary's Athletics")
assert.deepEqual(shown(), brand, 'renewal brings branding back')

// The administrator turns billing off (everything unlocks) and on again, through the same handler
psql(`insert into public.admins (user_id) values ('${solo.id}') on conflict do nothing`)
assert.equal((await handleBilling({ action: 'disable' }, jake, deps)).status, 403)
assert.equal((await handleBilling({ action: 'disable' }, solo, deps)).body.enabled, false)
assert.equal(save(solo).error, null)
assert.equal((await handleBilling({ action: 'enable' }, solo, deps)).body.enabled, true)
assert.equal(save(solo).error.code, 'P0402')
psql(`delete from public.admins where user_id = '${solo.id}'`)
// Webhooks lost during an outage: the daily check brings the database back in line, once
const lostCancel = stripe.state.subs[plan(admin).plan === 'team' && Object.keys(stripe.state.subs).findLast((id) => stripe.state.subs[id].metadata.user_id === admin.id)]
lostCancel.status = 'canceled'
await handleBilling({ action: 'checkout', plan: 'pro' }, solo, deps)
stripe.pay(stripe.state.sessions.at(-1).id) // paid, but the event never arrives
assert.deepEqual([plan(solo).plan, plan(admin).plan], ['free', 'team'])
const first = await resyncSubscriptions(deps)
assert.deepEqual([first.fixed, first.failed], [2, 0])
assert.deepEqual([plan(solo).plan, plan(admin).plan], ['pro', 'free'])
assert.equal((await resyncSubscriptions(deps)).fixed, 0, 'nothing left to repair')
assert.equal((await handleBilling({ action: 'resync' }, jake, deps)).status, 403)
psql(`insert into public.admins (user_id) values ('${solo.id}') on conflict do nothing`)
assert.equal((await handleBilling({ action: 'resync' }, solo, deps)).body.last_resync.fixed, 0)
assert.equal((await handleBilling({ action: 'settings' }, solo, deps)).body.last_resync.checked, Object.keys(stripe.state.subs).length)
psql(`delete from public.admins where user_id = '${solo.id}'`)
// The wrong Stripe account: reported, nobody loses access
const empty = await resyncSubscriptions({ ...deps, stripe: fakeStripe() })
assert.deepEqual([empty.unknown > 0, plan(solo).plan], [true, 'pro'])
console.log('billing.e2e passed: daily check, on/off, purchase, upgrade, cancel, roster invite, branding')

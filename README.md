# PitchKit

<!-- madmallard-badges:start -->
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white) ![Docker Compose](https://img.shields.io/badge/Docker%20Compose-2496ED?logo=docker&logoColor=white) ![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white) ![React 19.3.1 (locked)](https://img.shields.io/badge/React%2019.3.1%20%28locked%29-149ECA?logo=react&logoColor=white) ![Vercel](https://img.shields.io/badge/Vercel-000000?logo=vercel&logoColor=white)

[![ci](https://github.com/drakeg/pitchkit/actions/workflows/ci.yml/badge.svg)](https://github.com/drakeg/pitchkit/actions/workflows/ci.yml) [![License](https://img.shields.io/github/license/drakeg/pitchkit)](https://github.com/drakeg/pitchkit/blob/HEAD/LICENSE) [![Issues](https://img.shields.io/github/issues/drakeg/pitchkit)](https://github.com/drakeg/pitchkit/issues) [![Pull requests](https://img.shields.io/github/issues-pr/drakeg/pitchkit)](https://github.com/drakeg/pitchkit/pulls)
<!-- madmallard-badges:end -->

Local sponsor pitches for small-college athletes. PitchKit helps D2, D3, NAIA and JUCO athletes turn their profile into a clear, priced offer a nearby business can say yes to, then keeps them following up until the deal closes.

**Status:** Sprint 9 — pitch builder with a template per business category, business finder, accounts, an admin area, prospect tracker, Stripe test-mode billing, Team License rosters, department and site branding, and Docker Compose self-hosting with reminder emails (see [SPRINTS.md](SPRINTS.md)). The landing page at **https://pitchkit-topaz.vercel.app** still collects founding-user signups.

## Plans (as shown on the landing page)

| Plan | Price | For |
| --- | --- | --- |
| Free Pitch | $0 | One full pitch to one local business |
| Athlete Pro | $15/mo | Unlimited pitches, prospect tracker, follow-up reminders, PDF export |
| Team License | $2,500/yr | Whole roster for an athletic department |

## How it works today

- Vite + React single-page landing page (`src/App.jsx`, `src/index.css`)
- Email captures write `{ email, source, tier, ref }` to the Supabase `leads` table using the public publishable key (`src/lib/supabase.js`, configured from env)
- Email is unique case-insensitively; a repeat signup shows the same success message and stores no second row
- Visit → signup funnel: one anonymous `page_visits` row per tab session with a coarse traffic source (`utm_source` or referrer host). No cookies, IPs or user agents; skipped under Do Not Track / Global Privacy Control
- Row-level security allows inserts only; anonymous clients cannot read leads, visits or the reporting views
- Hosted on Vercel; any static host works (`dist/` after build)

## Pitch builder (Sprint 2)

- `/app` — athlete profile + business form → priced pitch, deliverables and a day-4/day-10 follow-up plan; copy as text or save for a share link
- `/p/<id>` — public pitch page; the id is 128 random bits and pitches can only be read by exact id (`get_pitch` RPC), never listed
- Each business category has its own subject, angle, offer, deliverables and follow-up in `src/pitch/templates.js`.
- Generation runs through `src/pitch/generate.js`. The built-in `template` provider needs no external service; set `VITE_PITCH_PROVIDER` to choose another registered provider. AI providers must run server-side so no key reaches the browser.
- Static hosts must rewrite unknown paths to `index.html` (see `vercel.json`).

## Business finder (Sprint 8)

`/discover` lists businesses within 1 to 10 miles of a campus or town, nearest first, by pitch category. **Pitch** opens the builder with the business filled in; **Track it** adds it to the tracker with its phone and website. National chains are hidden unless asked for. It needs a free account.

- Data comes from OpenStreetMap through Nominatim and Overpass, called from the server, so no key or paid account is needed. Those servers receive the place typed in, the site's address and the server's IP, and nothing about the athlete. Coverage varies by town, and typing a business in always works.
- Answers are cached for 30 days. Limits per hour: 20 new searches per account, 200 per site. Requests are spaced at least a second apart, as the public servers require. For heavy use, run your own and set the addresses below.
- Hosted: `supabase functions deploy discover --no-verify-jwt` (it checks the session itself). Optional secrets: `SITE_URL`, `DISCOVERY=off`, `NOMINATIM_URL`, `OVERPASS_URL`.

## Accounts, tracker and reminders (Sprint 3)

- `/login`, `/signup` — email + password (Supabase Auth; passwords are hashed by Supabase, min 8 chars). `/login/link` emails a sign-in link instead.
- `/admin` — users (disable, make admin), stats, removal requests, settings, activity, and **Branding and billing** (`/admin/site`)
- `/privacy` — form to ask for removal of an account and its data
- `/tracker` — prospect tracker: business, status (drafted / sent / follow-up / yes / no), deal value, pipeline and won totals, notes, search and CSV download. Rows are owner-only by RLS. Signed-in pitches are saved to the account and added to the tracker automatically.
- **Download PDF** on the pitch builder and pitch pages opens the print dialog with print styles, so *Save as PDF* gives a clean pitch.
- `create_pitch` is rate-limited per hour: 20 per anonymous IP, 60 per account, 2,000 site-wide (error `P0429`).

### First-run administrator setup

A fresh database has no administrator and ships no default credentials.

1. Open `/setup` right after deploying and create the administrator account. There is no token or code. A self-hosted install opens this page by itself.
2. The first person to finish becomes the owner and setup closes in the same transaction, so concurrent attempts produce exactly one. Later sign-ups are ordinary users. The owner can make others administrators at `/admin`.

**Do it before sharing the address**, because until then anyone who opens `/setup` can claim the site. Re-running migrations and redeploying never reopen setup. **Deleting the only administrator's account from the database or the Supabase dashboard does**, so make someone else the owner first.

**Recovery** (lost administrator), as the database owner, for an existing account: `update public.profiles set is_admin = true, is_owner = true where email = 'you@example.com';`

### Accounts and the auth starter

Sign-in, sign-up, setup, password reset and `/admin` come from [madmallard-auth-starter](https://github.com/drakeg/madmallard-auth-starter), copied unchanged into `src/starter/`. To update, replace that folder; keep PitchKit's changes in `src/starter.config.js` and `src/auth/`. Roles are in `public.profiles`. The older `public.admins` table is no longer read.

### Forgotten password

`/reset` emails a link that opens the same page, where the person sets a new password. Their other devices are signed out. On Supabase, allow `https://<your-site>/**` under Auth → URL Configuration.

### Reminders

When a prospect is marked **Sent**, the athlete gets a follow-up email on day 4 and day 10 (day 4 is skipped once day 10 has come, day 10 is dropped after day 20; *Yes*/*No* stops reminders). Due rows come from `due_reminders()`; the edge function `supabase/functions/send-reminders` (hosted) or the `mailer` service over SMTP ([self-hosted](SELF_HOSTING.md#email)) sends them and records each with `mark_reminder_sent()`.

For the hosted function:

- Secrets: `CRON_SECRET` (required), `SITE_URL`, and `RESEND_API_KEY` + `REMINDER_FROM`. Without the Resend pair the function runs in **dry-run mode** (reports counts, sends and marks nothing).
- Deploy: `supabase functions deploy send-reminders --no-verify-jwt` (the function checks `x-cron-secret` itself).
- Schedule daily with `pg_cron` + `pg_net`, keeping the secret in Vault:

```sql
select cron.schedule('pitchkit-reminders', '0 14 * * *', $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object('x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'pitchkit_cron_secret')));
$$);
```

## Billing (Sprint 4)

- `/billing` — current plan, upgrade, and Stripe's customer portal (card, invoices, cancel). Cards are entered on Stripe's pages only; the database stores Stripe ids and subscription state.
- `/team` — the Team License buyer adds athletes by email and shares each invite link. `/join/<token>` works only for a confirmed account with the invited address. The department sees who joined, not their pitches or deals.

**Billing is off by default and every feature is unlocked**, so self-hosted copies need no Stripe account. Once it is on, the limits below apply. The database enforces them, except the PDF button, which is hidden in the UI (a browser can always print a page):

| | Free | Athlete Pro / Team |
| --- | --- | --- |
| Saved, shareable pitches | 1 (account required) | Unlimited |
| Tracker and reminders | View and delete existing rows | Full |
| PDF export button | No | Yes |

A failed payment (`past_due`) keeps access while Stripe retries the card. When a plan ends, nothing is deleted. Buying a Team License stops the buyer's own Athlete Pro plan from renewing.

### Turn billing on (test mode)

1. Create the products, prices, portal settings and webhook in your Stripe **test** account. Secrets go to a gitignored file, not the terminal:
   ```bash
   STRIPE_SECRET_KEY=sk_test_... SUPABASE_URL=https://<project-ref>.supabase.co npm run stripe:setup
   ```
2. Apply the migration, then set the secrets and deploy (both functions check their caller themselves):
   ```bash
   supabase secrets set --env-file supabase/functions/.env.stripe
   supabase functions deploy billing --no-verify-jwt
   supabase functions deploy stripe-webhook --no-verify-jwt
   ```
3. On `/admin/site`, choose **Turn billing on**. It checks the key, prices and webhook secret first. Turn it off there to unlock everything again.

   Self-hosted installs use `./selfhost/stripe-setup.sh` instead of steps 1 and 2 ([guide](SELF_HOSTING.md#charge-for-plans)).
4. Buy with card `4242 4242 4242 4242` at `/billing`.

| Function secret | Required | Purpose |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | yes | Test key. A live key is refused unless `STRIPE_ALLOW_LIVE=true` |
| `STRIPE_WEBHOOK_SECRET` | yes | Webhook signature check |
| `STRIPE_PRICE_PRO`, `STRIPE_PRICE_TEAM` | yes | Price ids |
| `SITE_URL` | no | Where Stripe sends people back; defaults to production |
| `STRIPE_FOUNDING_COUPON` | no | Coupon id applied to Athlete Pro for confirmed emails in `leads`. Set `private.app_settings.founding_cutoff` to stop later signups from qualifying |

Keep **Confirm email** on in Supabase Auth: invites and founding pricing rely on confirmed addresses. In Supabase Auth → URL Configuration, allow `https://<your-site>/**` so sign-in links can return to `/join/...`. Before going live, clear test data: `delete from public.subscriptions; delete from public.billing_customers;`.

### Daily Stripe check

Stripe retries a failed webhook for up to three days. For longer outages, a daily check compares every subscription with Stripe and corrects what differs. A plan Stripe doesn't list is reported on `/admin/site`, not ended, because the usual cause is a key for another account. **Check with Stripe now** on `/admin/site` runs it at any time. Self-hosted installs run it at start and daily by themselves. Hosted:

```bash
supabase functions deploy billing-resync --no-verify-jwt   # checks x-cron-secret itself; uses CRON_SECRET and the billing secrets
```
```sql
select cron.schedule('pitchkit-billing-resync', '30 7 * * *', $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/billing-resync', timeout_milliseconds := 120000,
    headers := jsonb_build_object('x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'pitchkit_cron_secret')));
$$);
```

## Department branding (Sprint 5)

On `/team`, the Team License owner sets a school name, logo and two colors. They appear in the app for the owner and athletes, on invite pages, and on every pitch the athletes share or print. Branding shows only while the license is active; it is saved if the license lapses.

- Logos are shrunk in the browser and stored in the database as a small PNG (150,000 characters at most). Links to outside images and SVG are rejected.
- Button text switches between black and white so it stays readable on any color.
- While billing is off there is no purchase to create a team, so the administrator creates one on `/team`. If billing is turned on later, that team needs a license.

## Site branding (Sprint 6)

On `/admin/site`, an administrator sets a name, logo and colors for the whole install. They show on signed-out pages, in the app, on shared pitches, in reminder footers and, on self-hosted installs, in sign-in and password emails wherever no department branding applies. The hosted landing page keeps the PitchKit brand. The name is the same one as on `/admin/settings`; the logo address and accent color there change only the sign-in and admin pages.

## Self-hosting

Run the whole app on your own machine with Docker, without Vercel or Supabase accounts:

```bash
git clone https://github.com/drakeg/pitchkit && cd pitchkit
./selfhost/init.sh http://<this-machine>:8080
docker compose up -d --build
```

[SELF_HOSTING.md](SELF_HOSTING.md) covers first-run setup, settings, HTTPS, backup and restore, upgrades and current limits.

## Health check

`GET /healthz` returns `200 {"status":"ok","database":"ok"}` when the app can query a migrated database, otherwise `503`. Self-hosted installs answer it from nginx, Vercel from `api/health.js`. Self-hosted installs also have `/livez`, which only says the web server is up.

## Setup

Prerequisites: Node.js 20.19+ (22 recommended) and npm.

```bash
npm ci
npm run dev       # http://localhost:5173 (add --host for LAN testing)
npm run lint
npm test          # node:test unit tests
npm run build     # outputs dist/
npm run preview
```

### Run against your own Supabase project

1. Create a Supabase project and apply the SQL in [`supabase/migrations/`](supabase/migrations) in filename order (SQL editor, `psql`, or `supabase db push`).
2. `cp .env.example .env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (publishable/anon key only — never a service-role key).
3. `npm run dev` and submit an email; a row appears in `leads`.

Without the env vars the page still builds and renders, but signups show an error and the console explains what is missing.

### Signup reporting

Run in the Supabase SQL editor (owner access; test addresses `pitchkit-test+*@example.com` are excluded):

```sql
select * from signup_funnel;      -- visits, signups and conversion % by traffic source
select * from signups_by_source;  -- signups by capture point and chosen tier
```

## Deploy

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the Production and Preview environments in the Vercel project (Vite inlines them at build time), then:

```bash
vercel --prod
```

## Testing

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs lint, unit tests and the build, `npm run test:db` on Postgres 15, 17 and 19, and `npm run test:selfhost` on pushes to `main` and on PRs.

`npm run test:db` applies every migration to a throwaway local Postgres (15+; set `PGHOST`/`PGPORT`, user `postgres`) with a small Supabase stub, then tests first-run setup (repeat, 12-way concurrent, moving an older install onto the auth starter, re-run), tracker RLS, day-4/day-10 reminder scheduling, `create_pitch` rate limits, plan gating, and the purchase, upgrade, cancel and roster invite flows, the daily Stripe check, business search limits, branding, the invite email queue and the health check (needs `npm ci`; Stripe is simulated in memory).

`npm run test:selfhost` builds the Compose stack in a clean checkout and checks install, first-run setup, branding, email confirmation, password links, invites, reminders, backup and restore, restarts, a database outage, billing guards and the Postgres 17 to 19 upgrade (needs Docker, `curl` and `jq`).

Landing-page signup is verified manually by submitting a `pitchkit-test+<date>@example.com` address and checking the `leads` table.

## Project docs

[SELF_HOSTING.md](SELF_HOSTING.md) · [SPRINTS.md](SPRINTS.md) · [BACKLOG.md](BACKLOG.md) · [AGENTS.md](AGENTS.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [RELEASES.md](RELEASES.md) · [SECURITY.md](SECURITY.md) · [DEPLOYMENT_PORTABILITY.md](DEPLOYMENT_PORTABILITY.md)

## License

The bundled Archivo and Inter fonts are under the SIL Open Font License 1.1.

[MIT](LICENSE) · Developed by Mad Mallard Solutions

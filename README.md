# PitchKit

<!-- madmallard-badges:start -->
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white) ![Docker Compose](https://img.shields.io/badge/Docker%20Compose-2496ED?logo=docker&logoColor=white) ![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white) ![React 19.3.1 (locked)](https://img.shields.io/badge/React%2019.3.1%20%28locked%29-149ECA?logo=react&logoColor=white) ![Vercel](https://img.shields.io/badge/Vercel-000000?logo=vercel&logoColor=white)

[![ci](https://github.com/drakeg/pitchkit/actions/workflows/ci.yml/badge.svg)](https://github.com/drakeg/pitchkit/actions/workflows/ci.yml) [![License](https://img.shields.io/github/license/drakeg/pitchkit)](https://github.com/drakeg/pitchkit/blob/HEAD/LICENSE) [![Issues](https://img.shields.io/github/issues/drakeg/pitchkit)](https://github.com/drakeg/pitchkit/issues) [![Pull requests](https://img.shields.io/github/issues-pr/drakeg/pitchkit)](https://github.com/drakeg/pitchkit/pulls)
<!-- madmallard-badges:end -->

Local sponsor pitches for small-college athletes. PitchKit helps D2, D3, NAIA and JUCO athletes turn their profile into a clear, priced offer a nearby business can say yes to, then keeps them following up until the deal closes.

**Status:** Sprint 10 — pitch builder with a template per business category, business finder, accounts, an admin area, prospect tracker, Stripe test-mode billing, Team License rosters, department and site branding, and Docker Compose self-hosting with reminder emails (see [SPRINTS.md](SPRINTS.md)). The landing page at **https://pitchkit-topaz.vercel.app** still collects founding-user signups.

## Plans (as shown on the landing page)

| Plan | Price | For |
| --- | --- | --- |
| Free Pitch | $0 | One full pitch to one local business |
| Athlete Pro | $15/mo | Unlimited pitches, prospect tracker, follow-up reminders, PDF export |
| Team License | $2,500/yr | Whole roster for an athletic department |

## How it works today

- Vite + React single-page landing page (`src/App.jsx`, `src/index.css`)
- Email captures write `{ email, source, tier, ref }` to the `leads` table through the site's own API (`server/app.js`)
- Email is unique case-insensitively; a repeat signup shows the same success message and stores no second row
- Visit → signup funnel: one anonymous `page_visits` row per tab session with a coarse traffic source (`utm_source` or referrer host). No cookies, IPs or user agents; skipped under Do Not Track / Global Privacy Control
- Row-level security allows inserts only; anonymous clients cannot read leads, visits or the reporting views
- Pages and API run together on Vercel (`api/index.js`) with a Neon database, or on any machine with Node or Docker and Postgres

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
- Optional settings: `SITE_URL`, `DISCOVERY=off`, `NOMINATIM_URL`, `OVERPASS_URL`.

## Accounts, tracker and reminders (Sprint 3)

- `/login`, `/signup` — email + password (min 8 chars). `/login/link` emails a sign-in link instead, once email is set up.
- `/admin` — users (disable, make admin), stats, removal requests, settings, activity, and **Branding and billing** (`/admin/site`)
- `/privacy` — form to ask for removal of an account and its data
- `/tracker` — prospect tracker: business, status (drafted / sent / follow-up / yes / no), deal value, pipeline and won totals, notes, search and CSV download. Rows are owner-only by RLS. Signed-in pitches are saved to the account and added to the tracker automatically.
- **Download PDF** on the pitch builder and pitch pages opens the print dialog with print styles, so *Save as PDF* gives a clean pitch.
- `create_pitch` is rate-limited per hour: 20 per anonymous IP, 60 per account, 2,000 site-wide (error `P0429`).

### First-run administrator setup

A fresh database has no administrator and ships no default credentials.

1. Open `/setup` right after deploying and create the administrator account. There is no token or code. A self-hosted install opens this page by itself.
2. The first person to finish becomes the owner and setup closes in the same transaction, so concurrent attempts produce exactly one. Later sign-ups are ordinary users. The owner can make others administrators at `/admin`.

**Do it before sharing the address**, because until then anyone who opens `/setup` can claim the site. Re-running migrations and redeploying never reopen setup. **Deleting the only administrator's account from the database does**, so make someone else the owner first.

**Recovery** (lost administrator), as the database owner, for an existing account: `update public.profiles set is_admin = true, is_owner = true where email = 'you@example.com';`

### How sign-in works

Sign-in is PitchKit's own code. No other company is involved, and none can lock you or your users out.

- **Passwords** are hashed with scrypt, built into Node (`server/passwords.js`).
- **Sessions** are random tokens in an HttpOnly cookie. The database stores only their hashes and checks them on every request, so signing out or disabling an account works at once. They last 60 days from the last visit.
- **Emailed links** (confirm, sign in, new password) work once and expire within an hour, or a day for confirming.
- **Attempts are limited** per address and per account.
- **Without email set up**, accounts work as soon as they are created, and the emailed links are hidden. The administrator never needs an email to get in.

The pages and `/admin` started as a copy of [madmallard-auth-starter](https://github.com/drakeg/madmallard-auth-starter) and live in `src/starter/`; the server side is `server/auth.js`. Roles are in `public.profiles`. The older `public.admins` table is no longer read.

### Forgotten password

`/reset` emails a link that opens the same page, where the person sets a new password. Their other devices are signed out. It needs email to be set up.

### Reminders

When a prospect is marked **Sent**, the athlete gets a follow-up email on day 4 and day 10 (day 4 is skipped once day 10 has come, day 10 is dropped after day 20; *Yes*/*No* stops reminders). They go out over your own mail server.

On Vercel, set the `SMTP_*` settings and `CRON_SECRET` (any long random text). `vercel.json` runs `/api/cron` daily at 14:00 UTC; it sends reminders and does the Stripe check. Self-hosted installs run both by themselves ([email guide](SELF_HOSTING.md#email)).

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
   STRIPE_SECRET_KEY=sk_test_... SITE_URL=https://<your site> npm run --silent stripe:setup > .env.stripe
   ```
2. Add the lines in `.env.stripe`, and your `STRIPE_SECRET_KEY`, to the Vercel project's environment variables, then deploy.
3. On `/admin/site`, choose **Turn billing on**. It checks the key, prices and webhook secret first. Turn it off there to unlock everything again.

   Self-hosted installs use `./selfhost/stripe-setup.sh` instead of steps 1 and 2 ([guide](SELF_HOSTING.md#charge-for-plans)).
4. Buy with card `4242 4242 4242 4242` at `/billing`.

| Setting | Required | Purpose |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | yes | Test key. A live key is refused unless `STRIPE_ALLOW_LIVE=true` |
| `STRIPE_WEBHOOK_SECRET` | yes | Webhook signature check |
| `STRIPE_PRICE_PRO`, `STRIPE_PRICE_TEAM` | yes | Price ids |
| `SITE_URL` | no | Where Stripe sends people back; defaults to the Vercel production address |
| `STRIPE_FOUNDING_COUPON` | no | Coupon id applied to Athlete Pro for confirmed emails in `leads`. Set `private.app_settings.founding_cutoff` to stop later signups from qualifying |

Set up email before selling: invites and founding pricing rely on confirmed addresses, and without email an address is taken at its word. Before going live, clear test data: `delete from public.subscriptions; delete from public.billing_customers;`.

### Daily Stripe check

Stripe retries a failed webhook for up to three days. For longer outages, a daily check compares every subscription with Stripe and corrects what differs. A plan Stripe doesn't list is reported on `/admin/site`, not ended, because the usual cause is a key for another account. **Check with Stripe now** on `/admin/site` runs it at any time. Self-hosted installs run it at start and daily by themselves; on Vercel it is part of the daily `/api/cron`.

## Department branding (Sprint 5)

On `/team`, the Team License owner sets a school name, logo and two colors. They appear in the app for the owner and athletes, on invite pages, and on every pitch the athletes share or print. Branding shows only while the license is active; it is saved if the license lapses.

- Logos are shrunk in the browser and stored in the database as a small PNG (150,000 characters at most). Links to outside images and SVG are rejected.
- Button text switches between black and white so it stays readable on any color.
- While billing is off there is no purchase to create a team, so the administrator creates one on `/team`. If billing is turned on later, that team needs a license.

## Site branding (Sprint 6)

On `/admin/site`, an administrator sets a name, logo and colors for the whole install. They show on signed-out pages, in the app, on shared pitches, in reminder footers and, on self-hosted installs, in sign-in and password emails wherever no department branding applies. The hosted landing page keeps the PitchKit brand. The name is the same one as on `/admin/settings`; the logo address and accent color there change only the sign-in and admin pages.

## Self-hosting

Run the whole app on your own machine with Docker, without any account anywhere:

```bash
git clone https://github.com/drakeg/pitchkit && cd pitchkit
./selfhost/init.sh http://<this-machine>:8080
docker compose up -d --build
```

[SELF_HOSTING.md](SELF_HOSTING.md) covers first-run setup, settings, HTTPS, backup and restore, upgrades and current limits.

## Health check

`GET /healthz` returns `200 {"status":"ok","database":"ok"}` when the app can query a migrated database, otherwise `503`. Self-hosted installs answer it from nginx, Vercel from the API. Self-hosted installs also have `/livez`, which only says the web server is up.

## Setup

Prerequisites: Node.js 22+, npm and a Postgres 15+ database.

```bash
npm ci
export DATABASE_URL=postgres://user:password@localhost:5432/pitchkit
npm run db:migrate
npm run api       # the API on port 8000; leave it running
npm run dev       # in another terminal: http://localhost:5173 (add --host for LAN testing)
npm run lint
npm test          # node:test unit tests
npm run build     # outputs dist/
npm run preview
```

Open `/setup` to create the administrator. All settings are in [`.env.example`](.env.example).

### Signup reporting

Run in Neon's SQL editor or `psql` (owner access; test addresses `pitchkit-test+*@example.com` are excluded):

```sql
select * from signup_funnel;      -- visits, signups and conversion % by traffic source
select * from signups_by_source;  -- signups by capture point and chosen tier
```

## Deploy

1. In the Vercel project: **Storage → Create Database → Neon** (free plan), and connect it to the project. That sets `DATABASE_URL`.
2. Deploy: `vercel --prod`. The build creates or updates the tables first. If that fails, or there is no database, the deploy stops and the running site stays as it is.
3. Open `/setup` at once and create the administrator.

Optional, in the project's environment variables: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` for email, and `CRON_SECRET` for the daily jobs. Deploy again after changing them.

Preview deployments never change the database, but they use the one they are connected to.

## Testing

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs lint, unit tests and the build, `npm run test:db` on Postgres 15, 17 and 19, and `npm run test:selfhost` on pushes to `main` and on PRs.

`npm run test:db` applies every migration to a throwaway local Postgres (15+; set `PGHOST`/`PGPORT`, user `postgres`) with the same migrate script a deploy uses, then tests our own sign-in (sign-up, links, reset, sessions, limits, requests from other sites), first-run setup (repeat, 12-way concurrent, moving an older install onto the auth starter, re-run), tracker RLS, day-4/day-10 reminder scheduling, `create_pitch` rate limits, plan gating, and the purchase, upgrade, cancel and roster invite flows, the daily Stripe check, business search limits, branding, the invite email queue and the health check (needs `npm ci`; Stripe is simulated in memory).

`npm run test:selfhost` builds the Compose stack in a clean checkout and checks install, first-run setup, branding, email confirmation, password links, invites, reminders, backup and restore, restarts, a database outage, billing guards and the Postgres 17 to 19 upgrade (needs Docker, `curl` and `jq`).

Landing-page signup is verified manually by submitting a `pitchkit-test+<date>@example.com` address and checking the `leads` table.

## Project docs

[SELF_HOSTING.md](SELF_HOSTING.md) · [SPRINTS.md](SPRINTS.md) · [BACKLOG.md](BACKLOG.md) · [AGENTS.md](AGENTS.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [RELEASES.md](RELEASES.md) · [SECURITY.md](SECURITY.md) · [DEPLOYMENT_PORTABILITY.md](DEPLOYMENT_PORTABILITY.md)

## License

The bundled Archivo and Inter fonts are under the SIL Open Font License 1.1.

[MIT](LICENSE) · Developed by Mad Mallard Solutions

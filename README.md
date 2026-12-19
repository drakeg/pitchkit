# PitchKit

<!-- madmallard-badges:start -->
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=white) ![React 19.3.1 (locked)](https://img.shields.io/badge/React%2019.3.1%20%28locked%29-149ECA?logo=react&logoColor=white)

[![ci](https://github.com/drakeg/pitchkit/actions/workflows/ci.yml/badge.svg)](https://github.com/drakeg/pitchkit/actions/workflows/ci.yml) [![License](https://img.shields.io/github/license/drakeg/pitchkit)](https://github.com/drakeg/pitchkit/blob/HEAD/LICENSE) [![Issues](https://img.shields.io/github/issues/drakeg/pitchkit)](https://github.com/drakeg/pitchkit/issues) [![Pull requests](https://img.shields.io/github/issues-pr/drakeg/pitchkit)](https://github.com/drakeg/pitchkit/pulls)
<!-- madmallard-badges:end -->

Local sponsor pitches for small-college athletes. PitchKit helps D2, D3, NAIA and JUCO athletes turn their profile into a clear, priced offer a nearby business can say yes to, then keeps them following up until the deal closes.

**Status:** Sprint 1 — validation landing page collecting founding-user signups, hardened for portability. Live at **https://pitchkit-topaz.vercel.app**. The pitch generator is planned for Sprint 2 (see [SPRINTS.md](SPRINTS.md)).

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
- Generation runs through `src/pitch/generate.js`. The built-in `template` provider needs no external service; set `VITE_PITCH_PROVIDER` to choose another registered provider. AI providers must run server-side so no key reaches the browser.
- Static hosts must rewrite unknown paths to `index.html` (see `vercel.json`).

## Accounts, tracker and reminders (Sprint 3)

- `/login` — email + password or emailed magic link (Supabase Auth; passwords are hashed by Supabase, min 8 chars)
- `/tracker` — prospect tracker: business, status (drafted / sent / follow-up / yes / no), deal value, pipeline and won totals. Rows are owner-only by RLS. Signed-in pitches are saved to the account and added to the tracker automatically.
- **Download PDF** on the pitch builder and pitch pages opens the print dialog with print styles, so *Save as PDF* gives a clean pitch.
- `create_pitch` is rate-limited per hour: 20 per anonymous IP, 60 per account, 2,000 site-wide (error `P0429`).

### First-run administrator setup

A fresh database (no row in `public.admins`) holds a one-time setup token generated inside the database; no default credentials ship.

1. Open `/setup`, create the administrator account (or sign in), and return to `/setup`.
2. In the Supabase SQL editor run `select token from private.bootstrap_token;` and paste the token.
3. The token is deleted in the same statement that creates the admin, so concurrent attempts produce exactly one admin and setup closes for good. Later sign-ups are ordinary users.

Re-running migrations or redeploying never issues a new token once an admin exists. **Recovery** (lost admin): as the database owner run `insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';`, or to reopen setup: `delete from public.admins; insert into private.bootstrap_token default values;`.

### Reminders

When a prospect is marked **Sent**, the athlete gets a follow-up email on day 4 and day 10 (day 4 is skipped if it is already past day 10; *Yes*/*No* stops reminders). Due rows come from `due_reminders()`; the edge function `supabase/functions/send-reminders` sends them and records each with `mark_reminder_sent()`.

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

### Run against your own backend

1. Create a Supabase project (or Postgres + PostgREST) and apply the SQL in [`supabase/migrations/`](supabase/migrations) in filename order (SQL editor, `psql`, or `supabase db push`).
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

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs `npm ci`, `npm run lint`, `npm test` and `npm run build` on pushes to `main` and on PRs.

`npm run test:db` applies every migration to a throwaway local Postgres (15+; set `PGHOST`/`PGPORT`, user `postgres`) with a small Supabase stub, then tests first-run setup (wrong token, repeat, 12-way concurrent claim, upgrade re-run), tracker RLS, day-4/day-10 reminder scheduling and `create_pitch` rate limits. Signup is verified manually by submitting a `pitchkit-test+<date>@example.com` address and checking the `leads` table.

## Project docs

[SPRINTS.md](SPRINTS.md) · [BACKLOG.md](BACKLOG.md) · [AGENTS.md](AGENTS.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [RELEASES.md](RELEASES.md) · [SECURITY.md](SECURITY.md) · [DEPLOYMENT_PORTABILITY.md](DEPLOYMENT_PORTABILITY.md)

## License

[MIT](LICENSE) · Developed by Mad Mallard Solutions

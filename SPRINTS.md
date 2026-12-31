# Product vision and sprint plan

**Vision:** Help D2, D3, NAIA and JUCO athletes land local NIL sponsorships by turning their profile into a clear, priced pitch a small business can say yes to, then making sure they follow up until the deal closes.

**Customer:** individual small-college athletes (Free / Athlete Pro) and athletic departments (Team License). **Buyer of the deal:** local small businesses near campus.

Sprints run sequentially; scope and dates adjust to capacity. Each sprint records goal, deliverables, acceptance and outcome. Commercial validation runs alongside development and never blocks ready engineering work (see AGENTS.md).

## Sprint 0 — Validation landing page ✅ (Dec 2026)

**Goal:** Ship a public landing page that explains the offer, shows pricing, and collects founding-user emails.

- [x] Vite + React landing page with hero, demo, pricing (Free / Athlete Pro $15/mo / Team License $2,500/yr), FAQ
- [x] Supabase `leads` table (`email`, `source`, `tier`, `created_at`) with insert-only row-level security
- [x] Signup capture tagged by page `source` and chosen `tier`
- [x] Deployed to Vercel production: https://pitchkit-topaz.vercel.app
- [x] End-to-end test signup recorded (`pitchkit-test+20261217@example.com`)
- [x] Repository standards docs, CI and license (PR #2)

**Acceptance:** A visitor can submit an email from every capture point and a row appears in `leads`; reads are blocked for anonymous clients; production build and lint pass.

**Outcome:** Live and collecting leads. Remove the test row before reporting signup counts.

## Sprint 1 — Repo hardening and portability

**Goal:** Bring the landing page up to Mad Mallard standards so anyone can run it against their own backend.

- [x] CI (lint + build) on every PR; README badges verified by `badges.py --mode check`
- [x] Move Supabase URL/key to `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`, add `.env.example`
- [x] Commit the `leads` schema and RLS policy as a versioned SQL migration
- [x] Case-insensitive unique email (duplicate signup shows success, stores one row)
- [x] Footer attribution: "Developed by Mad Mallard Solutions · MIT License"
- [x] Lightweight, privacy-respecting page analytics (visits → signups by `source`)
- [x] ~~Vercel Production/Preview env vars set before the next `vercel --prod` (owner)~~ (dropped: Sprint 10 replaced the Supabase project)

**Acceptance:** Clean checkout + `.env` pointing at a fresh Supabase/Postgres project reproduces the page and signup flow; CI green; no hardcoded project IDs in source.

**Outcome:** Migration `unique_email_and_funnel` applied to the `pitchkit` project and verified with the anon key: insert 201, case-variant duplicate 409/23505 (UI shows success), invalid `ref` rejected, reads of `leads`/`page_visits`/views denied, delete denied; test rows removed. Supabase security advisor: no findings. Lint/build pass.

## Sprint 2 — MVP pitch generator (Free tier)

**Goal:** An athlete can generate one complete, priced pitch for one local business.

- [x] Athlete profile form: name, school, division, sport, position, season highlights, social reach (`/app`)
- [x] Business picker: category + name/location (manual entry first)
- [x] Pitch generation behind a provider adapter (`src/pitch/generate.js`; built-in `template` provider, `VITE_PITCH_PROVIDER` selects; AI provider = future server-side adapter)
- [x] Pitch output: opener, what the business gets, a dollar ask, deliverables, follow-up plan (day 4 / day 10)
- [x] Shareable public pitch page with unguessable URL (`/p/<128-bit hex>`, RPC-only access)
- [ ] Founding-user email to leads announcing the free pitch (needs owner OK)
- [ ] Link `/app` from the landing page (owner decision: ends the pre-launch "waitlist" framing)
- [ ] Browser walk-through on a preview deployment (blocked by Vercel deployment protection login)

**Acceptance:** From a blank profile to a shareable pitch page in under 5 minutes; every pitch contains a specific price and deliverables; generation failures show a clear retry message.

**Outcome (PR):** Unit tests (`npm test`, node:test) cover price/deliverables/follow-up presence, price scaling and caps, and validation errors. Migration `create_pitches` applied; anon RPC tests: create 200, missing price rejected (22023), get by slug 200, unknown slug `null`, direct table read denied. Full path (generate → save → load) ~0.8 s. Preview deploy serves `/`, `/app`, `/p/<slug>` via SPA rewrite.

## Sprint 3 — Accounts, tracker and reminders (Athlete Pro features)

**Goal:** Turn one-off pitches into a pipeline the athlete actually follows up on.

- [x] Database-backed auth: email + password and magic link (`/login`, Supabase Auth)
- [x] First-run admin setup (`/setup`): one-time DB-generated token, claimed atomically; closes after the first admin
- [x] Prospect tracker (`/tracker`): business, status (drafted / sent / follow-up / yes / no), deal value, totals; owner-only RLS
- [x] Follow-up reminders on day 4 and day 10 (`due_reminders` + `send-reminders` edge function; dry-run until an email provider is approved)
- [x] PDF export of a pitch (print-to-PDF with print styles)
- [x] Unlimited pitches, every business category (gated to Pro in Sprint 4); `create_pitch` rate limits
- [x] ~~Apply migration to the Supabase project and deploy `send-reminders` (owner)~~ (dropped: Sprint 10 replaced the Supabase project)
- [ ] Email provider account (Resend) + daily schedule (needs owner OK)

**Acceptance:** Reminder emails send on schedule in a test environment; concurrent first-run setup attempts create exactly one admin; existing data survives redeploys.

**Outcome (PR):** `npm run test:db` on local Postgres 16: 12 concurrent setup claims → 1 admin, 0 tokens left; wrong/anon/repeat claims rejected; re-applying the migration keeps the admin and issues no token; tracker rows invisible to other users and anon; clients can't forge `sent_at`/reminder fields or change owner; reminders due exactly on day 4 and day 10, once each, late runs send only day 10, won deals stop; 21st anonymous pitch in an hour rejected. Live email sending not yet run (no provider account).

## Sprint 4 — Payments and Team License

**Goal:** First paying customer.

- [x] Stripe Checkout and customer portal for Athlete Pro ($15/mo) and Team License ($2,500/yr); live keys refused unless opted in (`/billing`, `billing` + `stripe-webhook` edge functions)
- [x] Founding-user pricing for leads: applied automatically when `STRIPE_FOUNDING_COUPON` is set
- [x] Team License: department admin, bulk roster invite, per-athlete accounts under one license (`/team`, `/join/<token>`)
- [x] Plan gating (Free: 1 saved pitch; Pro/Team: unlimited + tracker + reminders + PDF), off until the operator enables billing
- [x] Cancel anytime (portal, end of period)
- [ ] Stripe test account, `npm run stripe:setup`, deploy migration + functions, enable billing (owner)
- [ ] Test-card purchase, cancel and roster invite against real Stripe test mode (after the step above)
- [ ] Founding-user discount amount (owner decision; create the coupon in Stripe)
- [ ] Receipt/invoice emails: turn on in Stripe → Settings → Customer emails (owner; Stripe sends none in test mode)

**Acceptance:** Test-mode purchase, upgrade, cancel and roster invite flows pass end to end; no card data touches PitchKit servers.

**Outcome (PR):** Purchase, Pro → Team upgrade, cancel, license lapse/renewal and roster invites pass end to end through the real handlers and database functions on local Postgres 16 with an in-memory Stripe (`npm run test:db`). Request shapes accepted by Stripe's `stripe-mock`; webhook signatures verified with the Stripe SDK; both functions type-check and run under Deno. Not yet run against a real Stripe account or the hosted Supabase project, so acceptance stays open until the owner steps are done.

## Sprint 5 — Self-hosting and operations

**Goal:** Independent operators can run PitchKit without Vercel or Supabase.

- [x] Docker Compose (app, Postgres, and the open-source auth and API services the app needs) with a settings reference (`compose.yaml`, SELF_HOSTING.md)
- [x] Backup, restore and upgrade scripts and docs (`selfhost/`); `/healthz` on self-hosted and Vercel deployments
- [x] Branding for Team License departments: school name, logo, two colors, on the app, invites, shared pitches and PDFs
- [x] `npm run test:db` in CI (Postgres 15 and 17) and a full self-host smoke test in CI
- [x] ~~Apply migration `20261223010000_branding_health.sql` to the hosted Supabase project and redeploy (owner, after the Sprint 4 steps)~~ (dropped: Sprint 10 replaced the Supabase project)

**Acceptance:** Fresh `docker compose up` on a LAN host reaches a working first-run setup and pitch flow.

**Outcome (PR):** In CI, `npm run test:selfhost` starts from a clean checkout and passes: install, first-run admin setup, anonymous and branded pitches, closed tables, email confirmation, backup, rejected bad backup, restore, container recreation and database outage. Branding UI checked in a browser against a mocked API. Not yet run: the hosted Supabase project, the Vercel `/healthz` function against a live database, and a physical LAN host. Self-hosted reminders and billing are not included (BACKLOG.md).

## Sprint 6 — Self-hosted email, account recovery and site identity

**Goal:** A self-hosted install follows up with athletes by itself, looks like the operator's own site, and needs nothing looked up to get started.

- [x] `mailer` service in Compose: day-4/day-10 reminders on a daily schedule over any SMTP server, with `--test` and `--now` commands
- [x] Roster invites emailed from `/team` on self-hosted installs, with sent/failed status and resend
- [x] Forgotten-password pages (`/forgot`, `/reset`), hosted and self-hosted
- [x] Install-wide name, logo and colors (`/admin`) on signed-out pages, the app, shared pitches and reminder footers
- [x] First-run setup without a token: one form, first person to finish is the administrator, then closed for good
- [x] Fonts bundled; a self-hosted install makes no outside requests from the browser
- [x] ~~Apply migration `20261225170000_setup_site_branding_mail.sql` to the hosted Supabase project, redeploy, and open `/setup` at once (owner, after the Sprint 5 step)~~ (dropped: Sprint 10 replaced the Supabase project)

**Acceptance:** From a clean checkout with SMTP set, invites, password links and due reminders arrive once each; a mail outage loses nothing; signed-out pages show the site's branding.

**Outcome (PR):** Unit and database tests cover the schedule, mail failures, invite queue and permissions. Setup, branding, invites, password reset and reminders were run in a browser against the real auth and API servers with a local mail server. `npm run test:selfhost` covers the same in Compose. Not yet run: a commercial SMTP provider and the hosted Supabase project (paused as of 2026-12-25).

## Sprint 7 — Category templates, branded account emails and self-hosted billing

**Goal:** Pitches read as if written for that kind of business, and a self-hosted operator can sell plans under their own name.

- [x] Pitch template per business category (14): own subject, angle, offer, deliverables, trade option and follow-up
- [x] Site name, logo and colors in self-hosted sign-in, confirmation and password emails, with plain ones as fallback
- [x] Self-hosted billing: `functions` service, `selfhost/stripe-setup.sh`, own prices
- [x] Billing on/off switch on `/admin`, refused until Stripe is set up correctly (hosted and self-hosted)
- [x] Plan prices on `/billing` read from Stripe
- [x] Postgres 19 for self-hosting, with `selfhost/upgrade-db.sh` for existing installs (replaces Renovate #18)
- [x] ~~Apply migration `20261225190000_billing_admin.sql` to the hosted Supabase project and redeploy `billing` (owner, after the Sprint 6 step)~~ (dropped: Sprint 10 replaced the Supabase project)
- [ ] Self-hosted purchase, cancel and portal against a real Stripe test account (owner)

**Acceptance:** Every category gives a distinct, complete pitch; account emails show the site's branding; billing can't be turned on without a working Stripe setup; a Postgres 17 install upgrades with its data.

**Outcome (PR):** Unit and database tests pass on Postgres 19. Branded emails, the billing switch, a purchase and its webhook were run in a browser against the real auth and API servers, with an in-memory Stripe. `npm run test:selfhost` covers the service, its guards and the 17 to 19 upgrade in Compose. Not yet run: a real Stripe account, and the hosted Supabase project.

## Sprint 8 — Phone tracker, daily Stripe check and business discovery

**Goal:** An athlete with only a phone can find a local business, pitch it and follow up, and a missed payment event never leaves an account on the wrong plan.

- [x] Tracker and roster tables become cards on phones; no page scrolls sideways from 320 px up
- [x] Tracker notes, search, status filter, tap-to-call/email/website contacts and CSV download
- [x] Daily comparison of every subscription with Stripe (`resyncSubscriptions`): the self-hosted `functions` service runs it at start and daily, the hosted `billing-resync` function on a schedule; result and **Check with Stripe now** on `/admin`
- [x] Business finder at `/discover`: OpenStreetMap search around a campus or town, by distance and category, chains hidden by default; one tap to pitch or track
- [x] The builder remembers the athlete between pitches on the same device, until sign-out
- [x] ~~Apply migration `20261226090000_resync_discovery.sql` to the hosted Supabase project (paused as of 2026-12-25), deploy `billing`, `billing-resync` and `discover`, and schedule the daily check (owner, after the Sprint 7 step)~~ (dropped: Sprint 10 replaced the Supabase project)
- [ ] One live search against OpenStreetMap, and the daily check against a real Stripe test account

**Acceptance:** At 320 px every tracker field is readable and editable without sideways scrolling; a purchase and a cancellation whose webhooks were lost are repaired by the next check, and a key for the wrong Stripe account locks nobody out; a campus search leads to a filled-in pitch in two taps.

**Outcome (PR):** Unit and database tests pass, including lost purchase and cancellation events through the real handlers and database functions with an in-memory Stripe. The finder, tracker, roster and `/admin` were run in Chromium at 320 to 1100 px against a mocked API with sample map data. Not yet run: OpenStreetMap's live servers, a real Stripe account, and the hosted Supabase project.

## Sprint 9 — Shared auth and admin starter

**Goal:** PitchKit uses the same accounts and admin code as the other Mad Mallard apps, without losing anything it already had.

- [x] Sign-in, sign-up, setup, reset and `/admin` from `madmallard-auth-starter`, unchanged in `src/starter/`
- [x] Existing administrator carried over as owner; setup token table and claim functions removed
- [x] Emailed sign-in links kept (`/login/link`), and invites still survive sign-up and email confirmation
- [x] `is_active()` on every `prospects` policy, so a disabled account loses its tracker at once
- [x] One site name for both admin forms; branding and billing at `/admin/site`
- [x] Removal requests at `/privacy`, covering leads, invites and shared pitches; refused while a paid plan is live
- [x] ~~Apply migration `20261229030000_auth_admin_starter.sql` to the hosted Supabase project, after the Sprint 6 to 8 migrations (needs owner approval; do not apply before)~~ (dropped: Sprint 10 replaced the Supabase project)

**Acceptance:** An install with an administrator upgrades with setup closed and that person as owner; a re-run changes nothing; a fresh install has exactly one owner after concurrent setups; a disabled account can't read or change its tracker with a token it already holds.

**Outcome (PR):** Unit and database tests pass, including an upgrade from the Sprint 8 schema. Sign-in, setup, reset, invites, admin and phone widths were run in Chromium against a mocked API. The self-host smoke test covers the real auth server in CI. Not run: the hosted Supabase project.

## Sprint 10 — Our own sign-in, on plain Postgres

**Goal:** PitchKit depends on no other company for logins, and its database can live on Neon or anywhere else.

- [x] Own accounts: scrypt passwords, HttpOnly cookie sessions, single-use emailed links, attempt limits (`server/auth.js`)
- [x] One Node API for Vercel and self-hosting, in place of the login, REST, mailer and functions services
- [x] Same tables, functions and access rules; a new migrate script runs them on Neon, Docker or any Postgres 15+
- [x] Production deploys update the database first and stop if that fails
- [x] Self-hosted installs keep their accounts and passwords
- [x] Disabling an account ends its sessions at once
- [ ] Connect Neon in the Vercel project, deploy, open `/setup` (owner)
- [ ] SMTP settings and `CRON_SECRET` in Vercel, for emailed links, reminders and the daily Stripe check (owner, optional)

**Acceptance:** No code or service from an outside login provider remains; a fresh database goes from nothing to a signed-in administrator without an email or a code; every sign-in flow works in a browser against the real API.

**Outcome (PR):** Unit, database and browser runs pass, the browser against the real API, a real database with a non-superuser owner as on Neon, and a local mail server. Not yet run: Neon itself and a Vercel deployment.

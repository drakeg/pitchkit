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
- [ ] Vercel Production/Preview env vars set before the next `vercel --prod` (owner)

**Acceptance:** Clean checkout + `.env` pointing at a fresh Supabase/Postgres project reproduces the page and signup flow; CI green; no hardcoded project IDs in source.

**Outcome:** Migration `unique_email_and_funnel` applied to the `pitchkit` project and verified with the anon key: insert 201, case-variant duplicate 409/23505 (UI shows success), invalid `ref` rejected, reads of `leads`/`page_visits`/views denied, delete denied; test rows removed. Supabase security advisor: no findings. Lint/build pass.

## Sprint 2 — MVP pitch generator (Free tier)

**Goal:** An athlete can generate one complete, priced pitch for one local business.

- Athlete profile form: name, school, division, sport, position, season highlights, social reach
- Business picker: category + name/location (manual entry first)
- Pitch generation behind a provider adapter (AI provider configurable by env; no hardwired vendor)
- Pitch output: opener, what the business gets, a dollar ask, deliverables, follow-up plan (day 4 / day 10)
- Shareable public pitch page with unguessable URL
- Founding-user email to leads announcing the free pitch

**Acceptance:** From a blank profile to a shareable pitch page in under 5 minutes; every pitch contains a specific price and deliverables; generation failures show a clear retry message.

## Sprint 3 — Accounts, tracker and reminders (Athlete Pro features)

**Goal:** Turn one-off pitches into a pipeline the athlete actually follows up on.

- Database-backed auth (email + password and/or magic link)
- First-run admin setup page: when no admin exists, enter email + password; closes atomically after the first admin is created
- Prospect tracker: business, status (drafted / sent / follow-up / yes / no), deal value
- Follow-up reminders by email on day 4 and day 10
- PDF export of a pitch
- Unlimited pitches, every business category (gated to Pro in Sprint 4)

**Acceptance:** Reminder emails send on schedule in a test environment; concurrent first-run setup attempts create exactly one admin; existing data survives redeploys.

## Sprint 4 — Payments and Team License

**Goal:** First paying customer.

- Stripe checkout and customer portal for Athlete Pro ($15/mo); founding-user pricing honored for leads
- Team License ($2,500/yr): department admin, roster invite, per-athlete accounts under one license
- Plan gating (Free: 1 pitch; Pro/Team: unlimited + tracker + PDF)
- Invoice/receipt emails; cancel anytime

**Acceptance:** Test-mode purchase, upgrade, cancel and roster invite flows pass end to end; no card data touches PitchKit servers.

## Sprint 5 — Self-hosting and operations

**Goal:** Independent operators can run PitchKit without Vercel or Supabase.

- Docker Compose (app + Postgres) with documented env reference
- Backup/restore and upgrade docs; health endpoint
- Customer branding settings for Team License departments (school name, logo, colors)

**Acceptance:** Fresh `docker compose up` on a LAN host reaches a working first-run setup and pitch flow.

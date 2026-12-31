# Prioritized backlog

| Priority | Item | Target | Status |
| --- | --- | --- | --- |
| P0 | Standards docs (README, AGENTS, SPRINTS, BACKLOG, CONTRIBUTING, RELEASES, SECURITY), MIT LICENSE, PR template | Sprint 0 | Done (#2) |
| P0 | GitHub Actions CI: `npm ci`, `npm run lint`, `npm run build` | Sprint 0 | Done (#2) |
| P0 | Delete test lead `pitchkit-test+20261217@example.com` before reporting counts | Sprint 0 | Done (table empty; views exclude test rows) |
| P1 | Supabase URL/key from `VITE_*` env vars + `.env.example` | Sprint 1 | Done (Sprint 1 PR) |
| P1 | `leads` schema + insert-only RLS as versioned migration in `supabase/migrations/` | Sprint 1 | Done (Sprint 1 PR) |
| P1 | Case-insensitive unique email on `leads`; duplicate submit still shows success | Sprint 1 | Done (Sprint 1 PR) |
| P1 | Footer attribution "Developed by Mad Mallard Solutions · MIT License" | Sprint 1 | Done (Sprint 1 PR) |
| P1 | Visit → signup funnel by `source` (privacy-respecting analytics) | Sprint 1 | Done (Sprint 1 PR) |
| P1 | Athlete profile + business picker + priced pitch generation (provider adapter) | Sprint 2 | Done (Sprint 2 PR, template provider) |
| P1 | Shareable pitch page | Sprint 2 | Done (Sprint 2 PR) |
| P2 | Server-side AI pitch provider (Vercel/Node function, provider via env) | Future | Backlog — needs owner OK for a paid AI account |
| P2 | Rate limiting / abuse protection on `create_pitch` | Sprint 3 | Done (Sprint 3 PR) |
| P1 | Founding-user launch email to `leads` (needs owner OK before sending) | Sprint 2 | Planned |
| P1 | Auth + first-run admin setup page | Sprint 3 | Done (Sprint 3 PR) |
| P1 | Prospect tracker + day-4/day-10 reminder emails | Sprint 3 | Done (Sprint 3 PR); live sending needs owner OK for an email provider |
| P2 | PDF export of pitches | Sprint 3 | Done (print-to-PDF) |
| P1 | Stripe checkout: Athlete Pro $15/mo, Team License $2,500/yr | Sprint 4 | Built (Sprint 4 PR); real test-mode run needs owner's Stripe account |
| P2 | Team License roster management | Sprint 4 | Done (Sprint 4 PR) |
| P1 | Plan gating (Free 1 pitch; Pro/Team unlimited + tracker + PDF) | Sprint 4 | Done (Sprint 4 PR); off until billing is enabled |
| P2 | Run `npm run test:db` in CI (Postgres service) | Sprint 5 | Done (Sprint 5 PR) |
| P2 | Purchase orders / pay-by-invoice for Team License | Future | Backlog |
| P2 | Roster invites sent by PitchKit | Sprint 6 | Done for self-hosting (Sprint 6 PR); hosted still uses copy link or the admin's own email until an email provider is approved |
| P2 | Docker Compose (app + Postgres) self-host path | Sprint 5 | Done (Sprint 5 PR) |
| P2 | Department branding (school name/logo/colors) | Sprint 5 | Done (Sprint 5 PR) |
| P1 | Self-hosted reminder emails (SMTP sender + daily schedule in Compose) | Sprint 6 | Done (Sprint 6 PR) |
| P2 | Self-hosted billing (run the Stripe functions in Compose) | Sprint 7 | Done (Sprint 7 PR); a real Stripe test account run is open |
| P1 | Postgres 19 for self-hosting, with a data upgrade (Renovate #18) | Sprint 7 | Done (Sprint 7 PR) |
| P2 | Free department features for the administrator while billing is on | Future | Needs owner decision: today their own department needs a license too |
| P1 | Daily re-sync with Stripe, for webhooks missed during a long outage | Sprint 8 | Done (Sprint 8 PR); a real Stripe test account run is open |
| P1 | Tracker table on phones scrolls the whole page sideways | Sprint 8 | Done (Sprint 8 PR) |
| P2 | Tracker notes, search, filter and CSV download | Sprint 8 | Done (Sprint 8 PR) |
| P2 | Install-wide branding for signed-out pages (login, setup) | Sprint 6 | Done (Sprint 6 PR) |
| P2 | Forgotten-password page | Sprint 6 | Done (Sprint 6 PR) |
| P1 | First-run setup without a token | Sprint 6 | Done (Sprint 6 PR) |
| P2 | Site branding in sign-in and password emails (GoTrue templates) | Sprint 7 | Done for self-hosting (Sprint 7 PR); hosted Supabase templates are set in its dashboard |
| P2 | Bundle fonts instead of loading Google Fonts | Sprint 6 | Done (Sprint 6 PR) |
| P1 | Business discovery near campus (map/search) instead of manual entry | Sprint 8 | Done as a list (Sprint 8 PR); a live OpenStreetMap run is open |
| P1 | Move accounts and admin onto madmallard-auth-starter | Sprint 9 | Done (Sprint 9 PR); superseded for hosting by Sprint 10 |
| P2 | Drop the unused `public.admins` table | Future | Backlog — after the Sprint 9 release has settled |
| P1 | Our own sign-in and API on plain Postgres (Neon), no Supabase | Sprint 10 | Done (Sprint 10 PR); connecting Neon in Vercel is the owner's step |
| P1 | Bring our own sign-in to madmallard-auth-starter, which still uses Supabase | Future | Backlog |
| P2 | Stop reminder emails for disabled accounts | Future | Backlog |
| P2 | Map view of discovered businesses (needs a tile source the self-hosted CSP allows) | Future | Backlog |
| P2 | Pitch templates per business category (pizza, gym, car wash, dentist…) | Sprint 7 | Done (Sprint 7 PR) |

## Parallel commercial workstream (never blocks development)

| Item | Status |
| --- | --- |
| Track signups by `source` and `tier` weekly | Open |
| Reach out to 3–5 D3/NAIA/JUCO athletic departments about Team License | Needs owner OK |
| Collect first athlete feedback on a generated pitch | After Sprint 2 |

Prioritization: P0 blocks safe operation or the current sprint; P1 delivers the MVP path to a paying customer; P2 is enhancement. Presence on this list does not mean an item is done.

# Releases and versioning

Use Semantic Versioning: MAJOR for incompatible data, URL or API changes; MINOR for backward-compatible new features; PATCH for backward-compatible fixes and documentation corrections where a release is justified.

Initial stable `v1.0.0` ships with the first paid plan (Sprint 4) and validated CI. Prior to stability use `v0.x.y` if releases are needed. No release is created simply because a PR merged; publish when a meaningful, tested change is ready for consumers.

**Release checklist:** reviewed changes, green required tests, no exposed secrets, verified README badges, updated roadmap/backlog, release notes with migration/compatibility guidance, and signed-off version/tag selection. Publish a GitHub release tied to the version tag. Reverts and security fixes may justify an expedited PATCH. Breaking behavior must state migration steps and target the next MAJOR version.

Prefer Conventional Commits to clarify changes, but manually verify impact before choosing a release version; no workflow assumes commit prefixes are sufficient evidence of compatibility.

## History

- Unreleased — Sprint 7: pitch templates for 14 business categories, site branding in self-hosted account emails, self-hosted Stripe billing, billing switch on `/admin`, Postgres 19 for self-hosting. Requires migration `20261225190000_billing_admin.sql`; on Supabase also redeploy the `billing` function. **Self-hosted installs on Postgres 17 must run `./selfhost/upgrade-db.sh` after `git pull`**, before `docker compose up`; until then the database refuses to start and the data is untouched.
- Unreleased — Sprint 6: self-hosted `mailer` (reminders and roster invites over SMTP), forgotten-password pages (`/forgot`, `/reset`), site branding (`/admin`), first-run setup without a token, bundled fonts. Requires migration `20261225170000_setup_site_branding_mail.sql`. **Create the administrator right after deploying**: until then the first person to finish `/setup` becomes it, including on existing installs that never finished setup. `claim_admin(text)` and `selfhost/setup-token.sh` are gone. Self-hosted installs that already have SMTP set up start sending reminders after this upgrade.
- Unreleased — Sprint 5: Docker Compose self-hosting (SELF_HOSTING.md), `/healthz`, department branding on `/team`, administrator-created teams while billing is off, CI database and self-host tests. Requires migration `20261223010000_branding_health.sql`; until it is applied `/healthz` reports 503 and saving branding fails, and everything else works as before. Redeploy `send-reminders` to put the department name in reminder emails.
- Unreleased — Sprint 4: Stripe checkout and portal (`/billing`), Team License rosters (`/team`, `/join/<token>`), plan gating. Requires migration `20261222200000_billing_teams.sql`; selling also needs the `billing` and `stripe-webhook` functions and their secrets (README "Billing"). Nothing is gated until `billing_enabled` is set. When it is, saving a pitch needs an account and Free accounts keep one saved pitch; existing pitches and tracker rows are kept.
- Unreleased — Sprint 3: accounts (`/login`), first-run admin setup (`/setup`), prospect tracker (`/tracker`), day-4/day-10 reminder edge function, PDF export, `create_pitch` rate limiting, `npm run test:db`. Requires migration `20261219120000_accounts_tracker_reminders.sql`; reminders also need the `send-reminders` function, its secrets and a daily schedule (README).
- Unreleased — Sprint 2: free pitch builder at `/app`, shareable pitch pages at `/p/<id>`, `npm test` in CI. Requires migration `20261217203000_create_pitches.sql`.
- Unreleased — Sprint 1: env-based Supabase config, versioned migrations, case-insensitive unique email, visit→signup funnel, footer attribution. **Deploy note:** set `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` in Vercel before deploying.
- Unreleased — Sprint 0 landing page live at https://pitchkit-topaz.vercel.app (`0.0.0`).

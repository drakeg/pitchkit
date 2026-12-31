# Agent operating instructions — PitchKit

## Project context (read first)

- **What:** PitchKit generates priced local-sponsor pitches for D2/D3/NAIA/JUCO athletes. Current state: Sprint 10 — pitch builder with per-category templates, business finder, own accounts and admin area, tracker, reminders, Stripe billing, Team License rosters, department and site branding, and Compose self-hosting with its own mailer (see SPRINTS.md).
- **Sign-in is always our own (owner decision, applies to every project).** Never add or move to an outside login service: not Supabase Auth, Neon Auth, Auth0, Clerk, Firebase, GoTrue or anything similar, hosted or self-hosted. Ours is `server/auth.js`, `server/passwords.js` and `db/migrations/*_own_auth.sql`. Store only hashes of session and link tokens, keep the cookie HttpOnly, and never reveal whether an address has an account when email is on.
- **Stack:** Vite 8 + React 19, oxlint; Node API in `server/` (`pg`, `nodemailer`, `stripe`); Postgres. `server/app.js` is the whole API, run by `api/index.js` on Vercel and `server/index.js` elsewhere. The browser calls it through `src/lib/api.js`. Each request runs in one transaction as `anon`, `authenticated` or `service_role`, so grants and row-level security decide access. Self-host: `compose.yaml` runs nginx, Postgres, `migrate` and `api`; the browser learns it is self-hosted from `/config.js` (`src/lib/config.js`).
- **Production:** https://pitchkit-topaz.vercel.app, deployed from the owner's machine with `vercel --prod` (Vercel project `pitchkit`). Do not change Vercel project settings or domains without the owner.
- **Data:** Neon Postgres, connected in the Vercel project (`DATABASE_URL`). Nothing may depend on Neon features: any Postgres 15+ must work. The browser can add to `leads` but never read, update or delete it. `DATABASE_URL` must never enter the repo or the client bundle. The old Supabase project is unused.
- **Lead data is real customer contact info.** Don't export, print or email lead lists in logs or PRs. Report counts, not addresses. Exclude test rows (`pitchkit-test+*@example.com`).
- **Sending email to leads, outreach to schools, or creating paid services/accounts** (Stripe, email provider, AI provider) needs owner approval; keep building other ready items meanwhile.
- **Schema:** every database change is a new file in `db/migrations/` (timestamped, applied in order by `server/migrate.js`, which production deploys and self-hosted starts run); never edit an applied migration. `page_visits` is insert-only like `leads`; `prospects` is owner-only and needs `is_active()`; `admins` (unused since Sprint 9), `subscriptions`, `billing_customers`, `teams`, `team_members`, `private.*` are closed to browser roles; reporting views `signup_funnel` / `signups_by_source` are owner-only.
- **Billing:** the database enforces every plan limit; UI gates are only hints. Only the webhook and the daily check (`resyncSubscriptions`) change subscription state, both through `sync_subscription`. The check never ends a plan just because Stripe doesn't list it. Billing is switched on only through the billing function (`enable`), which checks Stripe first. Stripe test mode only: never use or commit a live key without the owner. New public functions must be revoked from `public, anon, authenticated` before granting: `/api/rpc/<name>` can call any public function its role may execute.
- **Commands:** `npm ci` · `npm run db:migrate` · `npm run api` · `npm run dev` · `npm run lint` · `npm run build` · `npm run preview` · `npm test` · `npm run test:db` (local Postgres) · `npm run test:selfhost` (Docker; also runs in CI).
- **Self-host rules:** migrations must run on plain Postgres after `db/bootstrap.sql`, as an owner who is not a superuser (Neon), so use no provider features in them. Only `web` publishes a port. A Postgres major version bump needs `selfhost/upgrade-db.sh` to handle the old data first; never merge the image change alone. Never add default secrets to `compose.yaml` or `selfhost/.env.example`.
- **Accounts and admin pages:** `src/starter/` began as a copy of madmallard-auth-starter and is PitchKit's own since Sprint 10. PitchKit's settings are in `src/starter.config.js` and `src/auth/`. Roles live in `public.profiles`; check them with `is_admin()` / `is_owner()`, and add `public.is_active()` to every new policy. The site name is `public.app_settings.app_name`; logo, colors and billing are in `private.app_settings`. Anything new stored by email address must also be deleted in `delete_email_data()`.
- **First-run setup has no token (owner decision).** The owner opens `/setup` right after deploying; the first person to finish is the administrator, and setup closes atomically while an administrator exists. Don't add tokens or codes. This overrides the bootstrap-authorization wording below and in DEPLOYMENT_PORTABILITY.md.
- **Business discovery:** `server/discover.js` is the only code that calls OpenStreetMap's servers. Keep it server-side, signed-in only, cached and paced through `discovery_begin` (their limit is one request a second), keep the attribution on the page, never log searches, and treat map data as untrusted.
- **Mailer:** log counts and error codes, never addresses. Mail text lives in `server/message.js` and `server/email.js`.
- **Standards:** follows [madmallard-repository-standards](https://github.com/drakeg/madmallard-repository-standards) and DEPLOYMENT_PORTABILITY.md in this repo. Project rules here win where they conflict.

## Mad Mallard standard instructions

Scope: this repository. Preserve application architecture, credentials, deployment constraints, product-specific instructions, and any stricter security or quality rules. Project-level requirements take precedence where appropriate; escalate material conflicts for review.

1. Read README, SPRINTS, BACKLOG, CONTRIBUTING, RELEASES, SECURITY and existing workflow definitions before editing.
2. Associate ordinary changes with a planned sprint issue or prioritized backlog item. Break/fix changes may be expedited, then documented.
3. Use feature branches and pull requests; document changes, tests, risk and rollback. Formal review approval is optional by default; owners may merge directly when GitHub permits it. Never silently merge or deploy to another project.
4. Keep the standard README badges directly beneath the first project H1. Inspect configuration, lockfiles, workflows, releases, licenses and infrastructure **before claiming** a technology or status.
5. Use official dynamic GitHub Actions badges, Shields.io dynamic release/license/issues/PR badges. Never hardcode passing results or invent licenses or supported versions.
6. Run the standards repo `scripts/badges.py --repo . --mode dry-run`, then `--mode write`, review the diff and run `--mode check`. Do not duplicate markers or replace application-specific sections.
7. Update standards and badges in the same feature PR when supported technologies/workflows change. Include regression tests for generator behavior.
8. Request minimal `contents: read` permissions for validation. Write automations require explicit opting in and narrow `contents: write` / `pull-requests: write` permissions.
9. Never expose secrets in command output, logs or PR comments. Run local tests and report failures accurately.
10. Keep changelog/release documentation aligned with SemVer; no release without user-visible change and validated tag.

## Development continuity and commercialization

**Commercialization is an ultimate goal, never a development gate.** The owner explicitly permits build-first, exploratory, personal-use, community, open-source, and "if you build it, they will come" development. Do not require customer interviews, outreach, pricing evidence, revenue, product-market fit, or sales validation before continuing approved implementation.

- Follow **Build → Deploy → Test → Fix → Redeploy → Continue** when a deployment/test environment is available. Do not claim unrun tests or deployments.
- Read the current Sprint and prioritized backlog; implement the next ready task, satisfy acceptance criteria, test, fix defects, update docs, and proceed to the next ready Sprint or backlog item **within the current authorized execution session**. A completed PR, Sprint, milestone, or release is not a stopping condition.
- Treat customer discovery, pricing, sales, and outreach as **parallel, optional workstreams**, not prerequisites. Record opportunities honestly; never fabricate demand, customers, feedback, or revenue.
- If external outreach or another action needs permission, pause **only that action** and continue unrelated authorized work. If a task is blocked, select another ready task rather than declaring the whole project blocked.
- Make ordinary technical decisions autonomously; ask only for consequential authorization, genuinely missing essential information, or unavoidable dependencies. Maintain CI, security and existing branch protections; formal GitHub PR review approval remains optional by default.
- Development runs during authorized sessions only. Do not promise unattended/background work or imply activity continues after the session ends.

## First-deployment account setup

Every application with authentication must provide a documented, usable first-run administrator setup workflow. On a fresh installation, guide the operator to create their own initial administrator account before normal login. Require a trusted installation context or one-time bootstrap authorization; never expose unrestricted administrator registration on a public endpoint. Use database-backed authentication and framework password hashing and validation. Close bootstrap registration atomically after successful setup, including concurrent requests; never promote subsequent registrants automatically. Preserve existing accounts and data on upgrades and restarts. Do not ship default credentials or log passwords. Document administrator recovery and test fresh installation, successful setup, repeat/concurrent attempts, existing installations, and normal login. Include these acceptance criteria in the MVP deployment checklist.

## Mandatory pre-merge code review

Run OpenCodeReview delegation against the final PR diff after tests; inspect actual changes, callers and applicable rules. Fix verified security/correctness defects and rerun tests and review. Style findings are non-blocking. Record reviewed SHA, findings, disposition and limitations in the PR. If OCR is unavailable, document an equivalent manual/agent review; never claim an unperformed review. Preserve required CI and branch protections. See the [central review policy](https://github.com/drakeg/madmallard-repository-standards/blob/main/CODE_REVIEW.md).

# PitchKit

<!-- madmallard-badges:start -->
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=white) ![React 19.3.1 (locked)](https://img.shields.io/badge/React%2019.3.1%20%28locked%29-149ECA?logo=react&logoColor=white)

[![ci](https://github.com/drakeg/pitchkit/actions/workflows/ci.yml/badge.svg)](https://github.com/drakeg/pitchkit/actions/workflows/ci.yml) [![License](https://img.shields.io/github/license/drakeg/pitchkit)](https://github.com/drakeg/pitchkit/blob/HEAD/LICENSE) [![Issues](https://img.shields.io/github/issues/drakeg/pitchkit)](https://github.com/drakeg/pitchkit/issues) [![Pull requests](https://img.shields.io/github/issues-pr/drakeg/pitchkit)](https://github.com/drakeg/pitchkit/pulls)
<!-- madmallard-badges:end -->

Local sponsor pitches for small-college athletes. PitchKit helps D2, D3, NAIA and JUCO athletes turn their profile into a clear, priced offer a nearby business can say yes to, then keeps them following up until the deal closes.

**Status:** Sprint 0 — validation landing page collecting founding-user signups. Live at **https://pitchkit-topaz.vercel.app**. The pitch generator is planned for Sprint 2 (see [SPRINTS.md](SPRINTS.md)).

## Plans (as shown on the landing page)

| Plan | Price | For |
| --- | --- | --- |
| Free Pitch | $0 | One full pitch to one local business |
| Athlete Pro | $15/mo | Unlimited pitches, prospect tracker, follow-up reminders, PDF export |
| Team License | $2,500/yr | Whole roster for an athletic department |

## How it works today

- Vite + React single-page landing page (`src/App.jsx`, `src/index.css`)
- Email captures write `{ email, source, tier }` to the Supabase `leads` table using the public publishable key
- Row-level security allows inserts only; anonymous clients cannot read leads
- Hosted on Vercel; any static host works (`dist/` after build)

## Setup

Prerequisites: Node.js 20.19+ (22 recommended) and npm.

```bash
npm ci
npm run dev       # http://localhost:5173 (add --host for LAN testing)
npm run lint
npm run build     # outputs dist/
npm run preview
```

To point at your own backend, create a Supabase (or Postgres + PostgREST) project with a `leads` table (`email text`, `source text`, `tier text null`, `created_at timestamptz default now()`), enable RLS with an insert-only policy for `anon`, and update the URL/key in `src/App.jsx`. Env-based config and a committed migration are Sprint 1 items.

## Deploy

```bash
vercel --prod
```

## Testing

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs `npm ci`, `npm run lint` and `npm run build` on pushes to `main` and on PRs. There are no unit tests yet; signup is verified manually by submitting a `pitchkit-test+<date>@example.com` address and checking the `leads` table.

## Project docs

[SPRINTS.md](SPRINTS.md) · [BACKLOG.md](BACKLOG.md) · [AGENTS.md](AGENTS.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [RELEASES.md](RELEASES.md) · [SECURITY.md](SECURITY.md) · [DEPLOYMENT_PORTABILITY.md](DEPLOYMENT_PORTABILITY.md)

## License

[MIT](LICENSE) · Developed by Mad Mallard Solutions

# Self-hosting PitchKit

Runs on one machine with Docker. No Vercel, Supabase or Mad Mallard account is needed.

## What runs

| Service | Image | Job |
| --- | --- | --- |
| `web` | built from this repo (nginx) | Serves the app and forwards `/auth/v1`, `/rest/v1` and `/functions/v1`. The only service with an open port |
| `db` | `postgres:19-alpine` | All data, in the `db-data` volume |
| `auth` | `supabase/gotrue` | Accounts and password hashing |
| `rest` | `postgrest/postgrest` | API over the database functions |
| `mailer` | built from this repo (Node) | Roster invites and day-4/day-10 reminder emails. Idle until SMTP is set up |
| `functions` | built from this repo (Node) | Your branding in sign-in and password emails, [business search](#business-search), and [billing](#charge-for-plans) once you connect Stripe |
| `db-roles`, `migrate` | `postgres:19-alpine` | Run once on each start, then exit |

You need Docker with Compose v2, `openssl`, and internet access for the first build. CI tests this on Linux x86-64. Other platforms, Kubernetes and ECS are untested.

## Install

```bash
git clone https://github.com/drakeg/pitchkit && cd pitchkit
./selfhost/init.sh http://192.168.1.20:8080   # the address people will type
docker compose up -d --build
```

`init.sh` writes `.env` with random secrets and never overwrites an existing one.

### Create the administrator

1. Open `http://192.168.1.20:8080`. A new install goes straight to setup. Enter your email and a password.
2. Optional: on **Admin → Branding and billing** (`/admin/site`), set the name, logo and colors people see on every page, including sign-in.
3. Optional: on **Team**, create your department, add its own logo and colors, and invite athletes.

**Do this as soon as the site is up.** The first person to finish setup becomes the administrator, so create yours before opening the site to the internet. After that, setup is closed and new accounts are ordinary users. Deleting the only administrator's account from the database opens it again.

## Settings

Edit `.env`, then run `docker compose up -d`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PUBLIC_URL` | set by `init.sh` | Address used in email links, without a trailing slash |
| `HTTP_PORT` | `8080` | Port on this machine |
| `BIND_ADDRESS` | `0.0.0.0` | `127.0.0.1` keeps the port off the network (use behind a reverse proxy) |
| `TRUSTED_PROXY` | `127.0.0.1` | CIDR of a reverse proxy whose `X-Forwarded-For` is believed |
| `POSTGRES_PASSWORD` | generated | Set when the database is first created; editing it later doesn't change the database |
| `API_DB_PASSWORD`, `AUTH_DB_PASSWORD` | generated | Service logins. To rotate, edit and run `docker compose up -d`. Letters and digits only |
| `JWT_SECRET` | generated | Signs sessions. Changing it signs everyone out |
| `EMAIL_AUTOCONFIRM` | `true` | `true`: accounts work without confirming the address. Set `false` on the internet |
| `DISABLE_SIGNUP` | `false` | `true` stops new registrations |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_SENDER_NAME` | empty, port `587` | Mail server for all email. Needs at least `SMTP_HOST` and `SMTP_FROM`. See [Email](#email) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_TEAM`, `STRIPE_ALLOW_LIVE` | empty, `false` | Written by `./selfhost/stripe-setup.sh`. See [Charge for plans](#charge-for-plans) |
| `STRIPE_FOUNDING_COUPON` | empty | Optional Stripe coupon id for Athlete Pro, applied to confirmed emails in the `leads` table |
| `REMINDER_TIME`, `REMINDER_TZ` | `09:00`, `UTC` | When daily reminders go out: 24-hour time, and a time zone name such as `America/New_York` |
| `DISCOVERY` | `on` | `off` removes [business search](#business-search) |
| `NOMINATIM_URL`, `OVERPASS_URL` | empty | Your own map servers, instead of OpenStreetMap's public ones |

### Business search

**Find businesses** (`/discover`) looks up businesses near a campus in OpenStreetMap. Your server asks `nominatim.openstreetmap.org` and `overpass-api.de`, so it needs outgoing internet access. They receive the place typed in, your `PUBLIC_URL` and your server's IP address, and nothing about the person searching. Browsers contact only your site. Set `DISCOVERY=off` to stop all of this; people then type businesses in themselves.

### Email

Any SMTP server works. Set the `SMTP_*` values in `.env`, run `docker compose up -d`, then send yourself a test:

```bash
docker compose exec mailer node index.js --test you@example.com
```

Once `SMTP_HOST` is set, the app offers sign-in links, forgotten-password links and emailed roster invites, and athletes get a reminder 4 and 10 days after marking a pitch sent. Port 465 uses TLS from the start. On other ports the connection is upgraded to TLS, and the mailer refuses to send a password without it.

- Sign-in, confirmation and password emails show the name, logo and colors from **Admin → Branding and billing** (`/admin/site`). A change takes up to a minute. The logo is loaded from your site, so it appears only where the reader can reach `PUBLIC_URL`. If the `functions` service is down, plain versions are sent instead.
- Reminders run once a day. If the machine was off at that time, they go out when it is back. If the mail server is down, they are retried every hour.
- Turning email on later doesn't flood anyone: a day-10 reminder is dropped after day 20, and existing invites are emailed only when you ask.
- An invite that can't be delivered is tried five times over about five hours, then shows **Email failed** on `/team`.
- `docker compose logs mailer` shows counts and errors, never addresses. To send everything due right now: `docker compose exec mailer node index.js --now`.

### Charge for plans

Optional. Without it every feature is free. You need your own [Stripe](https://stripe.com) account, and the site must be [on the internet over HTTPS](#putting-it-on-the-internet), because Stripe calls it to confirm each payment. Keep `EMAIL_AUTOCONFIRM=false`: roster invites rely on confirmed addresses.

1. Connect Stripe with a **test** secret key. The script asks for it, creates the prices, customer portal settings and webhook, and stores the settings in `.env`:
   ```bash
   ./selfhost/stripe-setup.sh                     # $15 a month, $2,500 a year
   ./selfhost/stripe-setup.sh --pro 10 --team 900 # or your own prices, in US dollars
   docker compose up -d
   ```
2. On **Admin → Branding and billing** (`/admin/site`), choose **Turn billing on**. It checks the key and prices with Stripe first.
3. Buy a plan at `/billing` with card `4242 4242 4242 4242`.
4. To charge real cards, clear the test data, then run step 1 again with a live key and `--live`:
   ```bash
   docker compose exec db psql -U postgres -d pitchkit -c 'delete from subscriptions; delete from billing_customers;'
   ./selfhost/stripe-setup.sh --live && docker compose up -d
   ```

- With billing on, saving a pitch needs an account, free accounts keep one saved pitch, and the tracker and reminders need a paid plan. A department needs a Team License, **including the administrator's own**. Nothing is deleted.
- Turning billing off makes everything free again but does not cancel subscriptions. Cancel those in Stripe.
- Running the script with a new price affects new buyers only. Existing subscribers keep theirs.
- Every subscription is compared with Stripe when the `functions` service starts and once a day, which repairs anything missed while your server was offline. **Site** shows the last result and a button to check now.
- Card numbers are entered on Stripe's pages and never reach your server.

### Putting it on the internet

The defaults suit a trusted LAN: plain HTTP and unconfirmed email addresses. Create the administrator first. Then, before exposing it:

1. Put a TLS reverse proxy in front. With [Caddy](https://caddyserver.com) on the same host:
   ```
   pitchkit.example.edu {
     reverse_proxy 127.0.0.1:8080
   }
   ```
2. In `.env` set `PUBLIC_URL=https://pitchkit.example.edu`, `BIND_ADDRESS=127.0.0.1`, `EMAIL_AUTOCONFIRM=false` and the `SMTP_*` values.
3. Set `TRUSTED_PROXY` to the Docker network the proxy's requests arrive from. Otherwise all visitors share one rate limit (20 anonymous pitches an hour):
   ```bash
   docker network inspect pitchkit_default --format '{{(index .IPAM.Config 0).Subnet}}'
   ```

## Health

| URL | Meaning |
| --- | --- |
| `/healthz` | `200` when the app can query the migrated database, otherwise `503`. Point monitoring here |
| `/livez` | `200` when the web server is up |

`docker compose ps` shows each service; `docker compose logs auth rest web mailer` shows why one is failing.

## Back up

```bash
./selfhost/backup.sh                # backups/pitchkit-<UTC time>.dump
./selfhost/backup.sh /mnt/nas/pitchkit
```

It is safe to run while people use the app. Each dump holds everything in the database, including email addresses and password hashes, so store it privately. Keep a copy of `.env` too. Nightly, with cron:

```
15 2 * * * /path/to/pitchkit/selfhost/backup.sh /mnt/nas/pitchkit
```

Old dumps are not deleted for you.

## Restore

```bash
./selfhost/restore.sh backups/pitchkit-20261222T021500Z.dump
```

- The dump is loaded beside the live database and swapped in only if it loads cleanly. A bad file changes nothing.
- Anything saved after the backup disappears from the app. The replaced database is kept as `pitchkit_replaced` until the next restore. To delete it sooner: `docker compose exec db dropdb -U postgres pitchkit_replaced`.
- **On a new machine:** clone the same or a newer version, put your saved `.env` in place (or run `init.sh`; people then sign in again), run `docker compose up -d --build`, then restore.

Test a restore on a spare machine before you need one. Leave `SMTP_HOST` and `STRIPE_SECRET_KEY` empty there, or the copy will email your real athletes and act on your real Stripe account.

## Upgrade

```bash
./selfhost/backup.sh
git pull
docker compose up -d --build
```

If the database is on Postgres 17 or older, use the steps [below](#postgres-17-to-19) instead of the last line. Nothing is lost if you forget: the database refuses to start until you do.

New database migrations run automatically, each in one transaction, and are never applied twice. If one fails, the previous schema stays and `docker compose logs migrate` shows the reason.

**Roll back:** `git checkout <previous commit>`, `docker compose up -d --build`, then restore the backup you took before upgrading.

### Postgres 17 to 19

Installs made before Sprint 7 run Postgres 17, whose files version 19 can't read. After `git pull`, run:

```bash
./selfhost/upgrade-db.sh
```

It downloads and builds everything first, takes the site offline, copies the data into the new version and starts the site again. Allow free disk space for a second copy of the database. If a step fails, the old files go back in place. Afterwards:

- The dump it used is in `backups/`.
- The old files stay in the volume until you delete them with the command it prints.
- **To go back to 17**, check out the previous commit, run `docker compose down -v` (**this deletes the database, old files included**, so copy the dump somewhere safe first), start it, and restore the dump. Anything saved since the upgrade is lost.

## Recover access

A forgotten password: with SMTP set up, use **Forgot your password?** on the sign-in page. Otherwise set a new one on the server. The prompts keep it out of your shell history:

```bash
docker compose exec db psql -U postgres -d pitchkit
```
```
\prompt 'Email: ' email
\prompt 'New password: ' pw
update auth.users set encrypted_password = extensions.crypt(:'pw', extensions.gen_salt('bf', 10)) where email = lower(:'email');
```

No administrator left: `update public.profiles set is_admin = true, is_owner = true where email = 'you@example.com';`

## Uninstall

`docker compose down` stops everything and keeps the data. `docker compose down -v` also deletes the database.

## Current limits

- **Email subject lines are the auth service's own.** `SMTP_SENDER_NAME` sets the sender name.
- **Billing needs a public HTTPS address**, so it can't run on a LAN-only install.
- **PostgreSQL only.** Access rules and plan limits live in Postgres functions and row-level security, so SQLite and MySQL would need a separate backend. An external Postgres server is untested.
- The home page opens the pitch builder, not the hosted plan's landing page.

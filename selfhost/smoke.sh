#!/usr/bin/env bash
# End-to-end check of the Compose stack from an empty checkout: install, first-run
# setup, pitches, branding, email links, invites, reminders, backup/restore, restart and outage.
# Needs Docker, curl, jq. Refuses to run where a .env (a real install) exists.
set -euo pipefail
cd "$(dirname "$0")/.."
[ ! -e .env ] || { echo "Found .env: this looks like a real install. Run the smoke test in a separate clone." >&2; exit 1; }
export COMPOSE_PROJECT_NAME=pitchkit-smoke
PORT=${SMOKE_PORT:-18080}; URL=http://localhost:$PORT; WORK=$(mktemp -d)
cleanup() {
  S=$?
  [ $S = 0 ] || { docker compose ps -a; docker inspect --format '{{.Name}} {{if .State.Health}}{{(index .State.Health.Log 0).Output}}{{end}}' $(docker compose ps -aq); docker compose logs --no-color --tail 25; } || true
  docker rm -f pitchkit-smoke-mail >/dev/null 2>&1 || true
  docker compose down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf .env "$WORK"
  exit $S
}
trap cleanup EXIT
step() { echo "== $*"; }
fail() { echo "FAILED: $*" >&2; exit 1; }
eq() { [ "$1" = "$2" ] || fail "$3: expected '$2', got '$1'"; }
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
wait_healthy() { for _ in $(seq 60); do [ "$(status $URL/healthz)" = 200 ] && return; sleep 1; done; fail "not healthy"; }
# Sign-in answers with a cookie; these helpers pass its value around as the session.
auth() { curl -s -D - -o "$WORK/body" "$URL/api/auth/$1" -H 'Content-Type: application/json' -d "$2" | sed -n 's/^[Ss]et-[Cc]ookie: pk_session=\([^;]*\).*/\1/p' | tr -d '\r'; }
code() { jq -r '.code // "none"' "$WORK/body"; }
# api <method> <path> [session] [json]
api() { curl -s -X "$1" "$URL/api/$2" -H "Cookie: pk_session=${3:-}" -H 'Content-Type: application/json' ${4:+-d "$4"}; }
rpc() { api POST "rpc/$1" "${3:-}" "$2"; }
psql_() { docker compose exec -T db psql -v ON_ERROR_STOP=1 -qXtA -U postgres "$@"; }
PITCH='{"p_profile":{},"p_business":{"name":"Biz"},"p_pitch":{"ask":{"amount":100},"deliverables":["post"]}}'

step "fresh install"
./selfhost/init.sh "$URL"
sed -i.bak "s/^HTTP_PORT=.*/HTTP_PORT=$PORT/" .env && rm .env.bak
! ./selfhost/init.sh "$URL" 2>/dev/null || fail "init.sh overwrote .env"
docker compose up -d --build
wait_healthy
eq "$(curl -s $URL/healthz | jq -c '[.status, .database]')" '["ok","ok"]' "health body"
eq "$(status $URL/livez)" 200 "liveness"
eq "$(status $URL/setup)" 200 "SPA route"
eq "$(status $URL/assets/nope.js)" 404 "missing asset"
curl -s $URL/config.js | grep -q 'selfHosted: true, email: false' || fail "config.js"
curl -sI $URL/ | grep -qi '^content-security-policy:' || fail "security headers"

step "first-run setup"
eq "$(rpc admin_exists '{}')" false "needs setup"
eq "$(rpc site_info '{}' | jq .needs_setup)" true "the app opens setup"
SETUP='"data":{"setup_admin":"true"}' # what /setup sends
ADMIN=$(auth signup "{\"email\":\"admin@smoke.test\",\"password\":\"correct-horse-1\",$SETUP}")
[ -n "$ADMIN" ] || fail "sign up"
eq "$(rpc is_owner '{}' "$ADMIN")" true "first account owns the site"
eq "$(rpc admin_exists '{}')" true "setup closed"
LATE=$(auth signup "{\"email\":\"late@smoke.test\",\"password\":\"correct-horse-9\",$SETUP}")
eq "$(rpc is_admin '{}' "$LATE")" false "second setup"
eq "$(rpc admin_users '{}' "$LATE" | jq -r .code)" 42501 "user list is for administrators"

step "pitches and branding"
ANON=$(rpc create_pitch "$PITCH" | jq -r .)
eq "$(rpc get_pitch "{\"p_slug\":\"$ANON\"}" | jq -r .pitch.ask.amount)" 100 "anonymous pitch"
rpc create_team '{"p_name":"State"}' "$ADMIN" >/dev/null
rpc set_team_branding '{"p_school_name":"State Athletics","p_logo":null,"p_primary":"#aa0000","p_secondary":null}' "$ADMIN" >/dev/null
SLUG=$(rpc create_pitch "$PITCH" "$ADMIN" | jq -r .)
brand() { rpc get_pitch "{\"p_slug\":\"$SLUG\"}" | jq -r .brand.name; }
eq "$(brand)" "State Athletics" "branded pitch"

eq "$(rpc set_site_branding '{"p_name":"Nope","p_logo":null,"p_primary":null,"p_secondary":null}' "$LATE" | jq -r .code)" 42501 "site branding is for the administrator"
rpc set_site_branding '{"p_name":"City Sports","p_logo":null,"p_primary":"#0000aa","p_secondary":null}' "$ADMIN" >/dev/null
eq "$(rpc site_info '{}' | jq -r .brand.name)" "City Sports" "site branding when signed out"

step "billing and branded email service, before Stripe is set up"
bill() { api POST billing "$2" "{\"action\":\"$1\"}"; }
eq "$(status "$URL/api/billing" -d '{"action":"settings"}')" 401 "billing needs a sign-in"
eq "$(bill settings "$LATE" | jq -r .error)" "Only the administrator can change this." "billing settings are for the administrator"
eq "$(bill settings "$ADMIN" | jq -c '[.enabled, .ready]')" '[false,false]' "billing starts off"
eq "$(bill enable "$ADMIN" | jq -r .error)" "Billing is not configured yet." "billing can't be turned on without Stripe"
eq "$(status "$URL/api/stripe-webhook" -d '{}')" 503 "webhook without Stripe"
eq "$(status "$URL/functions/v1/stripe-webhook" -d '{}')" 503 "webhook at its old address"
eq "$(status "$URL/api/cron")" 403 "the schedule needs its secret"
eq "$(status "$URL/api/discover" -d '{"near":"Adrian MI"}')" 401 "business search needs a sign-in"
eq "$(api POST discover "$LATE" '{"near":"x"}' | jq -r .error | cut -c1-17)" "Enter your campus" "business search answers"
psql_ -d pitchkit -c "insert into private.discovery_cache (key, result) values ('v1|3|smoke town', '{\"place\":\"Smoke Town\",\"miles\":3,\"businesses\":[]}')"
eq "$(api POST discover "$LATE" '{"near":"Smoke  Town","miles":3}' | jq -r .place)" "Smoke Town" "cached business search"
eq "$(status "$URL/brand/logo")" 404 "no logo yet"
rpc set_site_branding '{"p_name":"City Sports","p_logo":"data:image/png;base64,iVBORw0KGgo=","p_primary":"#0000aa","p_secondary":null}' "$ADMIN" >/dev/null
eq "$(curl -s -o /dev/null -w '%{http_code} %{content_type}' "$URL/brand/logo")" "200 image/png" "site logo for emails"

step "disabled accounts and removal requests"
GONE=$(auth signup '{"email":"gone@smoke.test","password":"correct-horse-4"}')
GONE_ID=$(rpc admin_users '{"q":"gone@"}' "$ADMIN" | jq -r '.[0].user_id')
prospect() { status "$URL/api/prospects" -H "Cookie: pk_session=$GONE" -H 'Content-Type: application/json' -d '{"business_name":"Cafe"}'; }
eq "$(prospect)" 201 "tracker before disabling"
rpc admin_set_disabled "{\"target\":\"$GONE_ID\",\"disabled\":true}" "$ADMIN" >/dev/null
eq "$(prospect)" 401 "tracker with a session from before disabling"
auth signin '{"email":"gone@smoke.test","password":"correct-horse-4"}'; eq "$(code)" banned "disabled sign-in"
eq "$(status "$URL/api/add/removal_requests" -H 'Content-Type: application/json' -d '{"email":"gone@smoke.test"}')" 201 "removal request"
rpc admin_handle_removal '{"request_id":1,"delete_data":true}' "$ADMIN" >/dev/null
eq "$(psql_ -d pitchkit -c "select count(*) from auth.users where email = 'gone@smoke.test'")" 0 "account deleted"

step "closed doors"
for f in due_reminders claim_invite_emails subscription_states; do
  eq "$(rpc "$f" '{}' | jq -r .code)" 42501 "anonymous call of $f"
done
NOBODY='"p_user_id":"00000000-0000-0000-0000-000000000000"'
eq "$(rpc billing_settings "{$NOBODY}" | jq -r .code)" 42501 ""anonymous call of billing_settings"
eq "$(rpc set_billing_enabled "{$NOBODY,\"p_enabled\":true}" "$ADMIN" | jq -r .code)" 42501 "billing switch straight from a browser"
for t in me prospects removal-requests; do eq "$(status "$URL/api/$t")" 401 "anonymous read of $t"; done
eq "$(status "$URL/api/auth/signout" -H 'Origin: https://evil.test' -d '{}')" 403 "a request from another site"
eq "$(docker compose exec -T -e PGPASSWORD="$(sed -n 's/^API_DB_PASSWORD=//p' .env)" db psql -h 127.0.0.1 -U authenticator -d pitchkit -tAc 'select rolsuper from pg_roles where rolname = current_user')" f "the API's database login is limited"
KEYS=$(psql_ -d pitchkit -c "select count(*) from private.rate_limits where bucket like 'ip:%'")
rpc create_pitch "$PITCH" >/dev/null
curl -s "$URL/api/rpc/create_pitch" -H 'X-Forwarded-For: 203.0.113.9' -H 'X-Real-IP: 203.0.113.9' -H 'Content-Type: application/json' -d "$PITCH" >/dev/null
eq "$(psql_ -d pitchkit -c "select count(*) from private.rate_limits where bucket like 'ip:%'")" "$KEYS" "forged X-Forwarded-For must not get a new rate limit"

step "backup and restore"
DUMP=$(./selfhost/backup.sh "$WORK")
rpc set_team_branding '{"p_school_name":"Changed","p_logo":null,"p_primary":null,"p_secondary":null}' "$ADMIN" >/dev/null
psql_ -d pitchkit -c 'delete from auth.users'
eq "$(brand)" "City Sports" "department data is gone, site branding remains"
echo junk > "$WORK/bad.dump"
! ./selfhost/restore.sh "$WORK/bad.dump" --yes 2>/dev/null || fail "accepted a bad backup"
eq "$(status $URL/healthz)" 200 "bad backup must not take the app down"
./selfhost/restore.sh "$DUMP" --yes
wait_healthy
eq "$(brand)" "State Athletics" "restored branding"
ADMIN=$(auth signin '{"email":"admin@smoke.test","password":"correct-horse-1"}')
eq "$(rpc is_admin '{}' "$ADMIN")" true "restored admin can sign in"

step "email confirmation"
docker run -d --name pitchkit-smoke-mail --network ${COMPOSE_PROJECT_NAME}_default --network-alias mail axllent/mailpit:v1.27 >/dev/null
sed -i.bak -e 's/^SMTP_HOST=.*/SMTP_HOST=mail/' -e 's/^SMTP_PORT=.*/SMTP_PORT=1025/' -e 's/^SMTP_FROM=.*/SMTP_FROM=app@smoke.test/' -e 's/^EMAIL_AUTOCONFIRM=.*/EMAIL_AUTOCONFIRM=false/' .env && rm .env.bak
docker compose up -d
wait_healthy
curl -s $URL/config.js | grep -q 'email: true' || fail "config.js after enabling email"
mail_has() { # <recipient> <text>: waits for a message to <recipient> containing <text>, prints it
  for _ in $(seq 20); do
    M=$(docker compose exec -T web wget -qO- "http://mail:8025/view/latest.txt?query=to:$1" 2>/dev/null) && grep -q "$2" <<<"$M" && { echo "$M"; return; }; sleep 1
  done; fail "no email to $1 with '$2'"
}
link_for() { mail_has "$1" "$2" | grep -Eo "$URL/link#[A-Za-z0-9_-]{43}" | head -1 | cut -d'#' -f2; }
eq "$(auth signup '{"email":"amy@smoke.test","password":"correct-horse-2"}')" "" "no session before confirming"
T=$(link_for amy@smoke.test 'Confirm your email')
AMY=$(auth verify "{\"token\":\"$T\"}")
eq "$(api GET auth/session "$AMY" | jq -r .user.email)" amy@smoke.test "the confirmation link signs in"
auth verify "{\"token\":\"$T\"}"; eq "$(code)" link_expired "a link works once"

step "password link, roster invites and reminders"
auth recover '{"email":"admin@smoke.test"}'
mail_has admin@smoke.test "City Sports" >/dev/null # the site's name
RESET=$(auth verify "{\"token\":\"$(link_for admin@smoke.test 'Set a new password')\"}")
eq "$(api POST auth/password "$RESET" '{"password":"correct-horse-7"}' | jq -r .user.email)" admin@smoke.test "new password"
eq "$(api GET auth/session "$ADMIN")" null "a new password ends other sessions"
ADMIN=$RESET
rpc invite_athletes '{"p_emails":["zoe@smoke.test"]}' "$ADMIN" >/dev/null
ID=$(rpc team_overview '{}' "$ADMIN" | jq '.members[] | select(.email == "zoe@smoke.test") | .id')
eq "$(rpc email_invites "{\"p_ids\":[$ID]}" "$ADMIN")" 1 "queue an invite"
psql_ -d pitchkit <<'SQL'
insert into public.prospects (user_id, business_name, status) select id, 'Smoke Cafe', 'sent' from auth.users where email = 'admin@smoke.test';
set session_replication_role = replica; -- the trigger owns sent_at
update public.prospects set sent_at = now() - interval '5 days';
SQL
docker compose exec -T api node server/index.js --now
mail_has zoe@smoke.test "$URL/join/" >/dev/null
mail_has admin@smoke.test "Smoke Cafe" >/dev/null
eq "$(psql_ -d pitchkit -c "select count(*) from public.prospects where reminded_day4_at is not null")" 1 "reminder marked"
eq "$(docker compose exec -T api node server/index.js --now | jq -c .)" '{"invites":{"sent":0,"failed":0},"reminders":{"due":0,"sent":0,"failed":0}}' "nothing is sent twice"
docker compose logs api | grep -q 'mailer ready: reminders daily at 09:00 UTC' || fail "mailer schedule"

step "operator password reset (SELF_HOSTING.md)"
psql_ -d pitchkit <<'SQL'
\set email Admin@smoke.test
\set pw new-password-3
update auth.users set encrypted_password = extensions.crypt(:'pw', extensions.gen_salt('bf', 10)) where email = lower(:'email');
SQL
[ -n "$(auth signin '{"email":"admin@smoke.test","password":"new-password-3"}')" ] || fail "sign in after reset"

step "recreate containers, data stays"
docker compose down
docker compose up -d
wait_healthy
eq "$(brand)" "State Athletics" "data after down/up"

step "database outage"
docker compose stop db
eq "$(status $URL/healthz)" 503 "health without a database"
eq "$(status $URL/livez)" 200 "liveness without a database"
docker compose start db
wait_healthy

step "Stripe settings reach the billing service"
cat >> .env <<'ENV'
STRIPE_SECRET_KEY=sk_live_smoke
STRIPE_WEBHOOK_SECRET=whsec_smoke
STRIPE_PRICE_PRO=price_a
STRIPE_PRICE_TEAM=price_b
DISCOVERY=off
ENV
docker compose up -d --wait api web
curl -s $URL/config.js | grep -q 'discovery: false' || fail "config.js with business search off"
eq "$(api POST discover "$LATE" '{"near":"Smoke Town"}' | jq -r .error)" "Business search is turned off on this site." "business search off"
ADMIN=$(auth signin '{"email":"admin@smoke.test","password":"new-password-3"}')
eq "$(bill settings "$ADMIN" | jq -r .problem)" "Billing is in test mode only." "a live key needs an explicit opt-in"
sed -i.bak 's/sk_live_smoke/sk_test_smoke/' .env && rm .env.bak
docker compose up -d --wait api
eq "$(bill settings "$ADMIN" | jq -c '[.ready, .live]')" '[true,false]' "test key accepted"
for _ in $(seq 20); do docker compose logs api | grep -q 'stripe check' && break; sleep 1; done
docker compose logs api | grep -q 'stripe check stopped, retrying in an hour' || fail "Stripe check runs at start and reports a bad key"
eq "$(status "$URL/api/stripe-webhook" -H 'stripe-signature: t=1,v1=00' -d '{}')" 400 "forged webhook"
! echo sk_test_x | ./selfhost/stripe-setup.sh 2>/dev/null || fail "Stripe setup must refuse a plain http address"

step "upgrade an install that runs Postgres 17"
docker compose down -v
cat > "$WORK/pg17.yaml" <<'YAML'
services:
  db:
    image: postgres:17-alpine
    volumes: !override ["db-data:/var/lib/postgresql/data"]
YAML
docker compose -f compose.yaml -f "$WORK/pg17.yaml" up -d
wait_healthy
OLD=$(rpc create_pitch "$PITCH" | jq -r .)
old_pitch() { rpc get_pitch "{\"p_slug\":\"$OLD\"}" | jq -r .pitch.ask.amount; }
eq "$(old_pitch)" 100 "pitch saved on 17"
docker compose down
! docker compose up -d --wait db 2>/dev/null || fail "Postgres 19 must not start beside unconverted data"
docker compose down
# Break it after the switch to 19: the old database must come back untouched.
cp selfhost/restore.sh "$WORK/restore.sh"
printf '#!/bin/sh\ndocker compose up -d --wait db\nexit 1\n' > selfhost/restore.sh
! ./selfhost/upgrade-db.sh > "$WORK/upgrade.log" 2>&1 || fail "a failed restore must fail the upgrade"
grep -q '^Upgrade failed' "$WORK/upgrade.log" || { cat "$WORK/upgrade.log"; fail "the upgrade stopped before the switch"; }
cp "$WORK/restore.sh" selfhost/restore.sh
docker compose -f compose.yaml -f "$WORK/pg17.yaml" up -d
wait_healthy
eq "$(old_pitch)" 100 "data after a failed upgrade"
docker compose down
./selfhost/upgrade-db.sh
wait_healthy
eq "$(psql_ -d pitchkit -c "select current_setting('server_version_num')::int / 10000")" 19 "version after the upgrade"
eq "$(old_pitch)" 100 "data after the upgrade"
./selfhost/upgrade-db.sh | grep -q 'Nothing to upgrade' || fail "a second upgrade run must do nothing"
wait_healthy
echo "SELF-HOST SMOKE TEST PASSED"

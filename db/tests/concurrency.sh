#!/usr/bin/env bash
# Concurrent first-run setup: many users race to claim it; exactly one wins.
set -uo pipefail
P="psql -qXtA -U postgres -d pitchkit_test"
N=12
$P -c "update public.profiles set is_admin = false, is_owner = false where is_admin" >/dev/null
claim() { # $1 = user number, $2 = seconds to hold the transaction open
  $P >/dev/null 2>&1 <<SQL
begin;
insert into auth.users (id, email, raw_user_meta_data)
values ('00000000-0000-0000-0001-$(printf %012d "$1")', 'race$1@example.com', '{"setup_admin":"true"}');
select pg_sleep($2);
commit;
SQL
}
claim 1 2 &                 # holds the setup lock for 2s
sleep 0.3
for i in $(seq 2 $N); do claim "$i" 0 & done
wait
SIGNED_UP=$($P -c "select count(*) from public.profiles where email like 'race%'"); OWNERS=$($P -c 'select count(*) from public.profiles where is_admin and is_owner')
echo "concurrency: sign-ups=$SIGNED_UP owners=$OWNERS"
[ "$SIGNED_UP" = "$N" ] && [ "$OWNERS" = 1 ] || { echo "concurrency test FAILED"; exit 1; }

# Parallel saves on the Free plan: exactly one pitch gets through.
$P -c "update private.app_settings set billing_enabled = true"
save() {
  $P >/dev/null 2>&1 <<SQL
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0001-000000000005', false);
set role authenticated;
begin;
select public.create_pitch('{}', '{"name":"Biz"}', '{"ask":{"amount":100},"deliverables":["post"]}');
select pg_sleep(0.3);
commit;
SQL
}
for _ in $(seq 1 8); do save & done
wait
SAVED=$($P -c "select count(*) from public.pitches where user_id = '00000000-0000-0000-0001-000000000005'")
echo "concurrency: free pitches saved=$SAVED"
[ "$SAVED" = 1 ] || { echo "free plan concurrency test FAILED"; exit 1; }

#!/usr/bin/env bash
# Concurrent first-run setup: many users race to claim one token; exactly one wins.
set -uo pipefail
P="psql -qXtA -U postgres -d pitchkit_test"
N=12
$P -v ON_ERROR_STOP=1 >/dev/null <<SQL
delete from public.admins;
insert into private.bootstrap_token (singleton) values (true);
insert into auth.users (id, email) select ('00000000-0000-0000-0001-' || lpad(i::text, 12, '0'))::uuid, 'race' || i || '@example.com' from generate_series(1, $N) i;
SQL
TOK=$($P -c 'select token from private.bootstrap_token')
claim() { # $1 = user number, $2 = seconds to hold the transaction open
  $P 2>/dev/null <<SQL
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0001-$(printf %012d "$1")', false);
set role authenticated;
begin;
select 'WON' where public.claim_admin('$TOK');
select pg_sleep($2);
commit;
SQL
}
OUT=$(mktemp)
claim 1 2 >>"$OUT" &        # holds the row lock for 2s
sleep 0.3
for i in $(seq 2 $N); do claim "$i" 0 >>"$OUT" & done
wait
WINS=$(grep -c WON "$OUT"); ADMINS=$($P -c 'select count(*) from public.admins'); TOKENS=$($P -c 'select count(*) from private.bootstrap_token')
echo "concurrency: wins=$WINS admins=$ADMINS tokens_left=$TOKENS"
[ "$WINS" = 1 ] && [ "$ADMINS" = 1 ] && [ "$TOKENS" = 0 ] || { echo "concurrency test FAILED"; exit 1; }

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

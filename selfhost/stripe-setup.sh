#!/usr/bin/env bash
# Connects a self-hosted install to your own Stripe account: creates the two prices, the
# customer portal settings and the webhook, and stores the settings in .env.
#   ./selfhost/stripe-setup.sh [--pro 15] [--team 2500] [--live]     (US dollars)
# Asks for the key, so it stays out of your shell history. Safe to run again, for example to change a price.
set -euo pipefail
cd "$(dirname "$0")/.."
usage() { echo "usage: $0 [--pro <dollars a month>] [--team <dollars a year>] [--live]" >&2; exit 2; }
PRO=15; TEAM=2500; LIVE=
while [ $# -gt 0 ]; do
  case "$1" in
    --pro) PRO=${2:-}; shift 2 || usage ;;
    --team) TEAM=${2:-}; shift 2 || usage ;;
    --live) LIVE=true; shift ;;
    *) usage ;;
  esac
done
[ -f .env ] || { echo "No .env here. Run ./selfhost/init.sh first." >&2; exit 1; }
URL=$(sed -n 's/^PUBLIC_URL=//p' .env | tail -1)
[[ $URL == https://* ]] || { echo "Stripe has to reach this site to confirm payments, so PUBLIC_URL must be a public https:// address (now: ${URL:-empty}). See SELF_HOSTING.md, \"Putting it on the internet\"." >&2; exit 1; }

if [ -t 0 ]; then read -r -s -p "Stripe secret key (hidden): " KEY; echo; else read -r KEY; fi
case "$KEY" in
  sk_test_* | rk_test_*) [ -z "$LIVE" ] || { echo "That is a test key; leave out --live." >&2; exit 1; } ;;
  sk_live_* | rk_live_*) [ -n "$LIVE" ] || { echo "That is a live key, which charges real cards. Try a test key first, then run again with --live." >&2; exit 1; } ;;
  *) echo "That isn't a Stripe secret key (sk_test_... or sk_live_...)." >&2; exit 1 ;;
esac

export STRIPE_SECRET_KEY=$KEY PRO_PRICE=$PRO TEAM_PRICE=$TEAM
MADE=$(docker compose run --rm --no-deps -T -e STRIPE_SECRET_KEY -e PRO_PRICE -e TEAM_PRICE api node server/stripe-setup-cli.js < /dev/null)
grep -q '^STRIPE_WEBHOOK_SECRET=.' <<<"$MADE" || { echo "Stripe setup did not finish; .env is unchanged." >&2; exit 1; }

umask 077
{ grep -vE '^STRIPE_(SECRET_KEY|WEBHOOK_SECRET|PRICE_PRO|PRICE_TEAM|ALLOW_LIVE)=' .env
  echo "STRIPE_SECRET_KEY=$KEY"; echo "$MADE" | grep -E '^STRIPE_[A-Z_]+=[A-Za-z0-9_]+$'; echo "STRIPE_ALLOW_LIVE=${LIVE:-false}"; } > .env.tmp
mv .env.tmp .env
echo "Saved to .env. Next: docker compose up -d, then turn billing on at $URL/admin/site"

#!/usr/bin/env bash
# Prints the one-time token for /setup. Empty once an administrator exists.
set -euo pipefail
cd "$(dirname "$0")/.."
TOKEN=$(docker compose exec -T db psql -qXtA -U postgres -d pitchkit -c 'select token from private.bootstrap_token')
[ -n "$TOKEN" ] || { echo "Setup is already complete; there is no token." >&2; exit 1; }
echo "$TOKEN"

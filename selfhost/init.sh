#!/usr/bin/env bash
# Creates .env with random secrets. Usage: ./selfhost/init.sh [public-url]
#   ./selfhost/init.sh http://192.168.1.20:8080
set -euo pipefail
cd "$(dirname "$0")/.."
URL=${1:-http://localhost:8080}; URL=${URL%/}
[[ $URL =~ ^https?://[A-Za-z0-9.:-]+$ ]] || { echo "Not a site address: $URL (example: http://192.168.1.20:8080)" >&2; exit 2; }
[ ! -e .env ] || { echo ".env already exists; leaving it alone. New secrets would lock you out of the existing database." >&2; exit 1; }
umask 077
while IFS= read -r line; do
  case "$line" in
    PUBLIC_URL=*) echo "PUBLIC_URL=$URL" ;;
    POSTGRES_PASSWORD=|API_DB_PASSWORD=|AUTH_DB_PASSWORD=|JWT_SECRET=) echo "$line$(openssl rand -hex 32)" ;;
    *) printf '%s\n' "$line" ;;
  esac
done < selfhost/.env.example > .env.tmp
mv .env.tmp .env
echo "Created .env for $URL. Next: docker compose up -d --build"

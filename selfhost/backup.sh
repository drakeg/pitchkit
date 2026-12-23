#!/usr/bin/env bash
# Writes a compressed dump of everything (accounts, pitches, teams, settings).
# Usage: ./selfhost/backup.sh [directory]   Safe while the app is running.
set -euo pipefail
START=$PWD; cd "$(dirname "$0")/.."
DIR=${1:-backups}; [[ -z ${1:-} || $DIR = /* ]] || DIR=$START/$DIR
umask 077 # contains email addresses and password hashes
mkdir -p "$DIR"
FILE=$DIR/pitchkit-$(date -u +%Y%m%dT%H%M%SZ).dump
trap 'rm -f "$FILE.part"' EXIT
docker compose exec -T db pg_dump -U postgres -Fc pitchkit > "$FILE.part"
docker compose exec -T db pg_restore -l < "$FILE.part" > /dev/null # readable archive?
mv "$FILE.part" "$FILE"
echo "$FILE"

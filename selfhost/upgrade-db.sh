#!/usr/bin/env bash
# Moves an install's data from Postgres 17 or older to the version in compose.yaml.
# Usage: ./selfhost/upgrade-db.sh   (after git pull, before docker compose up)
# The site is offline while it runs. A dump is kept in backups/, and the old data files stay
# in the volume under old-<version>/ until you delete them. If a step fails, they go back in place.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "No .env here: this isn't an installed copy." >&2; exit 1; }
PROJECT=$(docker compose config | sed -n 's/^name: //p')
VOLUME=$(docker volume ls -q -f "label=com.docker.compose.project=$PROJECT" -f label=com.docker.compose.volume=db-data)
[ -n "$VOLUME" ] || { echo "No existing database. Nothing to upgrade: run docker compose up -d --build"; exit 0; }
in_volume() { docker run --rm -v "$VOLUME:/v" --entrypoint sh "$IMAGE" -c "$1"; }

IMAGE=$(docker compose config --images db)
OLD=$(in_volume 'cat /v/PG_VERSION 2>/dev/null || true')
[ -n "$OLD" ] || { echo "The database is already in the new layout. Nothing to upgrade."; exit 0; }
in_volume "[ ! -e /v/old-$OLD ]" || { echo "The volume already has old-$OLD/ from an earlier run. Move it away first." >&2; exit 1; }
NEW=$(in_volume 'echo "$PG_MAJOR"')
# Starting the new version too early leaves empty folders behind; anything more is someone's data.
[[ $NEW =~ ^[0-9]+$ ]] && in_volume "[ -z \"\$(find /v/$NEW -type f 2>/dev/null | head -1)\" ] && rm -rf /v/$NEW" || { echo "Unexpected files in the volume; nothing changed." >&2; exit 1; }
echo "Upgrading Postgres $OLD to ${IMAGE#*:}"

# Everything that can be slow or fail on the network happens while the site is still up.
docker pull -q "postgres:$OLD-alpine" > /dev/null
docker compose pull -q db
docker compose build -q
umask 077; mkdir -p backups
DUMP=backups/pitchkit-before-upgrade-$(date -u +%Y%m%dT%H%M%SZ).dump
TEMP=$PROJECT-upgrade-$OLD
STEP=dump
undo() {
  S=$?; [ $S != 0 ] || return 0
  docker rm -f "$TEMP" > /dev/null 2>&1 || true
  if [ $STEP = moved ]; then
    docker compose down > /dev/null 2>&1 || true
    # Deletes only the new version's folder, which this run created.
    in_volume "cd /v && rm -rf ./$NEW && find old-$OLD -mindepth 1 -maxdepth 1 -exec mv {} . \; && rmdir old-$OLD"
  fi
  rm -f "$DUMP.part"
  echo "Upgrade failed; the Postgres $OLD data is unchanged. To run the previous version again: git checkout <previous commit>, then docker compose up -d --build" >&2
}
trap undo EXIT

docker compose down --remove-orphans # nothing may write between the dump and the switch
docker run -d --name "$TEMP" -v "$VOLUME:/var/lib/postgresql/data" "postgres:$OLD-alpine" > /dev/null
for _ in $(seq 60); do docker exec "$TEMP" pg_isready -q -U postgres -d pitchkit && break; sleep 1; done
docker exec "$TEMP" pg_dump -U postgres -Fc pitchkit > "$DUMP.part"
docker exec -i "$TEMP" pg_restore -l < "$DUMP.part" > /dev/null # readable archive?
mv "$DUMP.part" "$DUMP"
docker stop -t 60 "$TEMP" > /dev/null && docker rm "$TEMP" > /dev/null

STEP=moved
in_volume "cd /v && mkdir old-$OLD && find . -mindepth 1 -maxdepth 1 ! -name old-$OLD -exec mv {} old-$OLD/ \;"
./selfhost/restore.sh "$DUMP" --yes
STEP=done
echo "Upgraded. The dump is $DUMP. Once you are happy, free the space the old files use:"
echo "  docker compose exec db rm -rf /var/lib/postgresql/old-$OLD"

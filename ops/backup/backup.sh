#!/bin/sh
# Nightly backup (design §8.3). Runs inside the `backup` container (see docker-compose.prod.yml).
#   - database:    pg_dump custom format  → /backups/db/db-YYYY-MM-DD.dump
#   - attachments: tar.gz                 → /backups/files/files-YYYY-MM-DD.tar.gz
#   - retention:   30 newest daily + first of each of the last 12 months (retention.ts)
#   - off-site:    rclone sync to $BACKUP_REMOTE (use an rclone "crypt" remote so copies are encrypted)
#   - status:      /backups/last-status.json (shown in the app under Settings → Backup)
set -eu

B=${BACKUP_ROOT:-/backups}
ATT=${ATTACHMENTS_SRC:-/attachments}
RETENTION=${RETENTION_SCRIPT:-/opt/backup/retention.ts}
DAY=$(date +%F)
STATUS="$B/last-status.json"
mkdir -p "$B/db" "$B/files"

prev_success() { sed -n 's/.*"lastSuccessAt":"\([^"]*\)".*/\1/p' "$STATUS" 2>/dev/null || true; }
PREV=$(prev_success)

fail() {
  rm -f "$B"/db/*.tmp "$B"/files/*.tmp
  now=$(date -u +%FT%TZ)
  printf '{"at":"%s","ok":false,"error":"%s"%s}\n' "$now" "$1" "${PREV:+,\"lastSuccessAt\":\"$PREV\"}" > "$STATUS"
  echo "BACKUP FAILED: $1" >&2
  exit 1
}

echo "$(date) backup start"
pg_dump -Fc -h "${PGHOST:-db}" -U "${PGUSER:-mt}" -d "${PGDATABASE:-machine_tracker}" -f "$B/db/db-$DAY.dump.tmp" || fail "pg_dump failed"
mv "$B/db/db-$DAY.dump.tmp" "$B/db/db-$DAY.dump"
tar -czf "$B/files/files-$DAY.tar.gz.tmp" -C "$ATT" . || fail "attachments archive failed"
mv "$B/files/files-$DAY.tar.gz.tmp" "$B/files/files-$DAY.tar.gz"

for d in db files; do
  node --experimental-strip-types --no-warnings "$RETENTION" "$B/$d" | while read -r f; do rm -f "$B/$d/$f"; done
done

OFFSITE=true
if [ -n "${BACKUP_REMOTE:-}" ]; then
  rclone sync "$B" "$BACKUP_REMOTE" --exclude "*.tmp" --exclude "backup.log" || OFFSITE=false
fi

NOW=$(date -u +%FT%TZ)
DBB=$(wc -c < "$B/db/db-$DAY.dump" | tr -d ' ')
FB=$(wc -c < "$B/files/files-$DAY.tar.gz" | tr -d ' ')
printf '{"at":"%s","ok":true,"lastSuccessAt":"%s","dbBytes":%s,"filesBytes":%s,"offsiteOk":%s,"offsiteConfigured":%s}\n' \
  "$NOW" "$NOW" "$DBB" "$FB" "$OFFSITE" "$( [ -n "${BACKUP_REMOTE:-}" ] && echo true || echo false )" > "$STATUS"
echo "$(date) backup done (db $DBB bytes, files $FB bytes, offsite $OFFSITE)"

#!/bin/sh
# Restore a backup. STOP THE APP FIRST:  docker compose -f docker-compose.prod.yml stop app
# Usage (from the project folder):
#   docker compose -f docker-compose.prod.yml run --rm backup /opt/backup/restore.sh db-2027-02-20.dump [files-2027-02-20.tar.gz]
set -eu
B=${BACKUP_ROOT:-/backups}
ATT=${ATTACHMENTS_SRC:-/attachments}
DB_FILE="$B/db/${1:?give the db-YYYY-MM-DD.dump file name}"
[ -f "$DB_FILE" ] || { echo "Not found: $DB_FILE" >&2; exit 1; }
echo "Restoring database from $DB_FILE ..."
pg_restore --clean --if-exists --no-owner -h "${PGHOST:-db}" -U "${PGUSER:-mt}" -d "${PGDATABASE:-machine_tracker}" "$DB_FILE"
if [ -n "${2:-}" ]; then
  FILES="$B/files/$2"
  [ -f "$FILES" ] || { echo "Not found: $FILES" >&2; exit 1; }
  echo "Restoring attachments from $FILES ..."
  tar -xzf "$FILES" -C "$ATT"
fi
echo "Restore complete. Start the app again:  docker compose -f docker-compose.prod.yml start app"

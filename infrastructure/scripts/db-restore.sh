#!/usr/bin/env bash
# Restore a pg_dump file into a local SYNTRA PostgreSQL database.
# The target database is created if it does not exist. Use an empty target for
# a clean restore. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

CONTAINER="${SYNTRA_POSTGRES_CONTAINER:-syntra-postgres}"
file="${1:-}"
target="${2:-}"

if [ ! -f "$file" ] || [ -z "$target" ]; then
  echo "Usage: bash infrastructure/scripts/db-restore.sh <backup.sql> <target_db>" >&2
  exit 2
fi

if ! [[ "$target" =~ ^[a-z_][a-z0-9_]{0,62}$ ]]; then
  echo "FAIL target db name must match ^[a-z_][a-z0-9_]{0,62}$" >&2
  exit 1
fi

if ! docker inspect "$CONTAINER" >/dev/null 2>&1; then
  echo "FAIL container $CONTAINER not found. Run: docker compose up -d" >&2
  exit 1
fi

exists="$(docker exec -e TARGET_DB="$target" "$CONTAINER" sh -c \
  'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '\''$TARGET_DB'\''"')"

if [ "$exists" != "1" ]; then
  docker exec -e TARGET_DB="$target" "$CONTAINER" sh -c \
    'PGPASSWORD="$POSTGRES_PASSWORD" createdb -U "$POSTGRES_USER" "$TARGET_DB"'
  echo "OK   created database: $target"
fi

docker exec -i -e TARGET_DB="$target" "$CONTAINER" sh -c \
  'PGPASSWORD="$POSTGRES_PASSWORD" psql -v ON_ERROR_STOP=1 --single-transaction -U "$POSTGRES_USER" -d "$TARGET_DB"' \
  < "$file" > /dev/null

echo "OK   restored $file into $target"

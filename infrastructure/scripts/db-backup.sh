#!/usr/bin/env bash
# Dump the local SYNTRA PostgreSQL database into backups/ (gitignored).
# Passwords stay inside the container. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

CONTAINER="${SYNTRA_POSTGRES_CONTAINER:-syntra-postgres}"

if ! docker inspect "$CONTAINER" >/dev/null 2>&1; then
  echo "FAIL container $CONTAINER not found. Run: docker compose up -d" >&2
  exit 1
fi

mkdir -p backups
stamp="$(date +%Y%m%d-%H%M%S)"
out="backups/syntra-db-$stamp.sql"

docker exec "$CONTAINER" sh -c \
  'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges' \
  > "$out"

if [ ! -s "$out" ]; then
  echo "FAIL backup file is empty" >&2
  rm -f "$out"
  exit 1
fi

echo "OK   backup written: $out ($(wc -c < "$out") bytes)"

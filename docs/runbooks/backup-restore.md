# Backup and Restore Runbook — Local PostgreSQL

Scope: local development PostgreSQL 16 in Compose (`syntra-postgres`, volume `postgres_data`).
Object storage, Qdrant and Redis backups are not covered here (see "Not covered").

## Rules

- Backup files go to `backups/`, which is gitignored. Do not commit dumps; they contain local data.
- Passwords stay inside the container. The scripts never print secret values.
- Restore only into a local target. Use a scratch database for tests.
- Tested against the local stack. This is not a production backup plan.

## Backup

```bash
docker compose up -d                # stack must be running and healthy
bash infrastructure/scripts/db-backup.sh
# OK   backup written: backups/syntra-db-YYYYMMDD-HHMMSS.sql (N bytes)
```

The script runs `pg_dump --no-owner --no-privileges` inside `syntra-postgres` and writes a plain SQL file.

## Restore

```bash
# Restore into an existing or new database (created if missing)
bash infrastructure/scripts/db-restore.sh backups/syntra-db-YYYYMMDD-HHMMSS.sql <target_db>
# OK   restored backups/... into <target_db>
```

- Target name must match `^[a-z_][a-z0-9_]{0,62}$`.
- The restore runs in one transaction with `ON_ERROR_STOP=1`, so a failed restore leaves no partial data.
- To restore over the live app database, stop writers (API, workers) first, then restore into `syntra`.

## Restore test procedure (scratch database)

```bash
bash infrastructure/scripts/db-backup.sh
# Add a marker row after the backup to prove the restore is real
docker exec syntra-postgres sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "INSERT INTO workspaces (name, slug) VALUES ('\''After Backup'\'', '\''after-backup'\'')"'
# Restore the dump into a scratch database
bash infrastructure/scripts/db-restore.sh backups/<dump>.sql syntra_restore_test
# Check: tables exist, the marker row is absent, schema_migrations matches
docker exec syntra-postgres sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d syntra_restore_test -tAc "SELECT count(*) FROM information_schema.tables WHERE table_schema = '\''public'\''; SELECT count(*) FROM workspaces WHERE slug = '\''after-backup'\''; SELECT count(*) FROM schema_migrations;"'
# Clean up the scratch database and the test row
docker exec syntra-postgres sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" dropdb -U "$POSTGRES_USER" syntra_restore_test'
docker exec syntra-postgres sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "DELETE FROM workspaces WHERE slug = '\''after-backup'\''"'
```

Expected result: 5 tables in the restored database, marker row count `0` (it was added after the backup), `schema_migrations` count equal to the backup source. The marker row must be deleted after the test.

## Verification record

| Date | Result | Notes |
|---|---|---|
| 2026-12-23 | Pass | Dump 8720 bytes. Marker workspace row added after the dump. Restore created scratch DB `syntra_restore_test`: 5 tables, marker rows 0, `schema_migrations` rows 1, trigger `audit_events_no_update` present. Scratch DB dropped and marker row deleted after the test. |

## Not covered (follow-ups)

- Backup files are not encrypted and are not copied off the machine.
- No automated schedule or retention policy.
- Object storage (`minio_data`), Qdrant (`qdrant_data`) and Redis (`redis_data`) are not backed up here.
- Whole-volume backup/restore (`docker run --rm -v ...`) and restore after `docker compose down -v`.
- Restore into a deployed or shared environment needs a separate plan and approval.

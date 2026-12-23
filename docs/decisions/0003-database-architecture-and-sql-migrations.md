# ADR 0003 — Database Architecture, SQL Migrations and Access Layer

| Field | Value |
|---|---|
| Date | 2026-12-23 |
| Status | Accepted for Phase 1 / CORE-03 |
| Related | ADR 0001, ADR 0002, `docs/architecture/database.md`, `docs/source/SYNTRA_04_Technical_Architecture_v1.1.pdf` §3, §5, §6, §9, §11 |

## Context

- PDF 04 §3 names **PostgreSQL local** as the primary database and **Prisma** as the ORM for schema migrations and query access from Node.
- PDF 04 §5 and §11 require migrations, indexes, backups, resource-level authorization, connection pooling and tested restore procedures.
- PDF 04 §6 defines the key relationships: User ↔ Membership ↔ Workspace; every durable resource carries workspace ownership and division scope.
- CORE-02 left no database schema, migration tool or data-access layer. The stack runs PostgreSQL 16 in Compose.
- The project is local-first, zero-budget, JavaScript, and CI installs with `npm ci --ignore-scripts`. Prisma adds engine downloads at install and generate steps in CI. The first schema needs visible SQL for security review and small, testable increments.

## Decision

1. **Source of truth:** PostgreSQL 16, one database (`POSTGRES_DB`, local `syntra`). It stores users, memberships, workspaces, workflow/task state, approvals and audit metadata. Redis, Qdrant and S3 are never the durable source of truth.
2. **Migrations:** forward-only SQL files in `infrastructure/database/migrations/NNNN_short_name.sql`. A small runner in `@syntra/database` records each applied file in `schema_migrations` with a SHA-256 checksum, takes a PostgreSQL advisory lock, and runs each file in one transaction. A changed file that was already applied fails closed.
3. **Access layer:** `@syntra/database` wraps the `pg` driver in a bounded pool (`max 10`, `statement_timeout 15s`). It takes the URL from `DATABASE_URL_LOCAL` for host processes and `DATABASE_URL` for container processes. It removes the Prisma-only `schema` query parameter and provides safe URL masking helpers.
4. **ORM deferral (deviation from PDF 04 §3):** Prisma is not used in CORE-03. SQL migrations plus `pg` need no engine download, work with `npm ci --ignore-scripts`, and keep the schema readable for security review. Prisma or another typed query layer can be added later over the same tables. This deviation is recorded and reviewed in the CORE-03 DUCK review.
5. **Schema rules:** `uuid` primary keys (`gen_random_uuid()`), `timestamptz` timestamps, snake_case plural names, check constraints for enums, `workspace_id` on every workspace-owned table with tenant-first indexes, and append-only audit events enforced by a trigger. Applied migrations are never edited.
6. **Data safety:** no secrets stored in table rows (passwords and tokens are hashed in CORE-04). The database URL is a secret: it is never logged, and status output uses `describeDatabaseUrl()`.
7. **Backup and restore:** `pg_dump` backup script, restore script and runbook (`docs/runbooks/backup-restore.md`). Restore is tested against a scratch database.
8. **Roles:** the local `syntra` database user is the container superuser. A least-privilege application role is required before any shared or deployed use. Recorded as a follow-up.

## Consequences

- Later CORE subparts add tables by new migration files (`0002_...`, `0003_...`); they do not edit `0001_control_plane_foundation.sql`.
- CORE-04 extends `users` (credentials, sessions) and CORE-05 extends `workspace_members` (roles, permissions).
- The CI database check is static. The live integration test (`npm run test:integration:db`) needs the running Compose stack.
- The README technology row is updated to show the current database tooling.

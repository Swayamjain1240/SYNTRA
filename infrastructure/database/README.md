# Database — Migrations (CORE-03)

Forward-only SQL migrations for the local SYNTRA PostgreSQL database.

- Folder: `infrastructure/database/migrations/`
- File name: `NNNN_short_name.sql` (four digits, lower-case, underscores).
- Runner: `@syntra/database` (`packages/database/src/cli.js`).
- History table: `schema_migrations` (version, name, checksum, applied_at). Owned by the runner.
- Never edit an applied file. The runner fails closed if its checksum changed.

## Commands

```bash
npm run db:status             # applied, pending, drift
npm run db:migrate            # apply pending migrations
npm run db:status -- --container   # inside Compose: uses DATABASE_URL
npm run test:integration:db   # live test; needs the stack
npm run verify:database       # static checks
```

The CLI reads the root `.env` through `@syntra/shared-config`. Host processes use
`DATABASE_URL_LOCAL`; container processes use `DATABASE_URL`. The CLI prints only
`user@host:port/database`, never the password.

## Rules for new migrations

1. Add a new higher version. Do not change old files.
2. Use `uuid` keys, `timestamptz`, check constraints and `workspace_id` on workspace-owned tables.
3. Keep the SQL forward-only. No `DROP DATABASE`, no `TRUNCATE`.
4. No literal credentials or secret values.
5. Run `npm run db:migrate` and `npm run test:integration:db` against the local stack.

## Current migrations

| Version | File | Content |
|---|---|---|
| 0001 | `0001_control_plane_foundation.sql` | `workspaces`, `users`, `workspace_members`, `audit_events`, updated-at triggers, append-only audit trigger |
| 0002 | `0002_auth_sessions.sql` | `users` credential columns and `sessions` table for refresh-token rotation |
| 0003 | `0003_workspaces_roles.sql` | `workspace_members.updated_at`, SRS §5 role check, updated-at trigger and role index |
| 0004 | `0004_agent_registry.sql` | `agents` and immutable `agent_versions` tables, lifecycle/division checks, composite workspace FK, indexes |
| 0005 | `0005_agent_runtime_jobs.sql` | `agent_runs` with composite version FK and idempotency, `background_jobs` queue with leases/retries/dead-letter, indexes and triggers |
| 0006 | `0006_llm_usage.sql` | append-only `llm_usage` ledger: provider, model, task class, tokens, latency, estimated cost, workflow attribution, safe error/request ids, indexes and `llm_usage_no_update` trigger |
| 0007 | `0007_workflows_memory.sql` | workflows, workflow tasks, task dependencies, approvals with final-decision trigger, append-only checkpoints, and scoped memory records with expiry and idempotency indexes |
| 0008 | `0008_command_center_observability.sql` | `command_requests`, `command_workflows`, `command_approvals` (final-decision trigger), per-user `notifications` with dedupe key, plus correlation and audit filter indexes |
| 0009 | `0009_genesis_projects.sql` | `genesis_projects` with lifecycle check, active-name unique index and idempotency key; `workflows.project_id` with GENESIS-only composite FK and partial index |
| 0010 | `0010_genesis_requirements.sql` | `genesis_requirements` versioned per project with status/analysis checks, review columns, one-approved unique index, project composite FK and immutability/transition guard trigger |
| 0011 | `0011_genesis_designs.sql` | `genesis_designs` versioned per project and kind (`architecture`/`database`) with requirement composite FK, status/checks, review columns, one-approved-per-kind unique index and immutability/transition guard trigger; adds unique project link on `genesis_requirements` |

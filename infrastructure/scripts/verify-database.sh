#!/usr/bin/env bash
# Static checks for the SYNTRA database layer (Phase 1 / CORE-03).
# Works without a database. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

MIG_DIR="infrastructure/database/migrations"
PKG="packages/database/package.json"
fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

[ -d "$MIG_DIR" ] || { echo "FAIL $MIG_DIR missing"; exit 1; }

count=0
versions=""
for f in "$MIG_DIR"/*.sql; do
  [ -e "$f" ] || continue
  base="$(basename "$f")"
  count=$((count + 1))
  if [[ "$base" =~ ^[0-9]{4}_[a-z0-9_]+\.sql$ ]]; then
    versions="${versions}${base:0:4}"$'\n'
  else
    bad "invalid migration filename: $base"
  fi
done

if [ "$count" -ge 1 ]; then ok "migrations present: $count"; else bad "no migrations found"; fi

total="$(printf '%s' "$versions" | grep -c . || true)"
unique="$(printf '%s' "$versions" | sort -u | grep -c . || true)"
if [ "$total" -eq "$unique" ]; then ok "migration versions unique"; else bad "duplicate migration version"; fi

if grep -qiE '^[[:space:]]*CREATE TABLE (IF NOT EXISTS )?schema_migrations' "$MIG_DIR"/*.sql; then
  bad "schema_migrations must be owned by the runner, not by a migration"
else
  ok "schema_migrations is runner-owned"
fi

if grep -qiE 'DROP[[:space:]]+DATABASE|TRUNCATE' "$MIG_DIR"/*.sql; then
  bad "destructive statement (DROP DATABASE or TRUNCATE) found in migrations"
else
  ok "no destructive statements in migrations"
fi

if grep -qiE '(password|secret)[[:space:]]*=' "$MIG_DIR"/*.sql; then
  bad "possible literal credential in migrations"
else
  ok "no literal credential in migrations"
fi

if [ -f "$PKG" ]; then ok "database package present"; else bad "$PKG missing"; fi
if grep -q '"pg"' "$PKG" 2>/dev/null; then ok "pg dependency declared"; else bad "pg dependency missing"; fi
if grep -q '"@syntra/shared-config"' "$PKG" 2>/dev/null; then
  ok "shared-config dependency declared"
else
  bad "shared-config dependency missing"
fi

if grep -rnE 'postgres(ql)?://[^:]*:[^@]*@' packages/database/src >/dev/null 2>&1; then
  bad "hard-coded database URL with password in packages/database/src"
else
  ok "no hard-coded database URL with password"
fi

if grep -rnE 'console\.(log|error)\(.*(connectionString|password)' packages/database/src >/dev/null 2>&1; then
  bad "possible secret logging in packages/database/src"
else
  ok "no direct secret logging in packages/database/src"
fi

for doc in docs/architecture/database.md docs/architecture/workspaces.md \
  docs/architecture/agent-registry.md docs/architecture/agent-contracts.md \
  docs/architecture/agent-runtime.md docs/architecture/background-jobs.md \
  docs/architecture/llm-gateway.md docs/architecture/usage.md \
  docs/architecture/orchestrator.md docs/architecture/memory.md \
  docs/architecture/command-center.md docs/architecture/observability.md \
  docs/architecture/notifications.md docs/architecture/genesis-projects.md \
  docs/architecture/genesis-agents.md docs/architecture/genesis-requirements.md \
  docs/architecture/genesis-designs.md \
  docs/runbooks/backup-restore.md \
  docs/decisions/0003-database-architecture-and-sql-migrations.md \
  docs/decisions/0005-workspace-memberships-and-role-authorization.md \
  docs/decisions/0006-agent-registry-and-contracts.md \
  docs/decisions/0007-agent-runtime-and-background-jobs.md \
  docs/decisions/0008-llm-gateway-and-usage.md \
  docs/decisions/0009-orchestrator-workflow-engine-and-memory.md \
  docs/decisions/0010-command-center-observability-notifications.md \
  docs/decisions/0011-genesis-foundation-project-management.md \
  docs/decisions/0012-genesis-product-business-analyst-agents.md \
  docs/decisions/0013-genesis-requirements-approval-workflow.md \
  docs/decisions/0014-genesis-architecture-database-design.md \
  packages/contracts/package.json \
  tests/integration/database.integration.test.js \
  tests/integration/workspaces.integration.test.js \
  tests/integration/agents.integration.test.js \
  tests/integration/runtime.integration.test.js \
  tests/integration/usage.integration.test.js \
  tests/integration/workflows.integration.test.js \
  tests/integration/command-center.integration.test.js \
  tests/integration/genesis.integration.test.js \
  tests/integration/genesis-agents.integration.test.js \
  tests/integration/genesis-requirements.integration.test.js \
  tests/integration/genesis-designs.integration.test.js; do
  if [ -f "$doc" ]; then ok "file present: $doc"; else bad "file missing: $doc"; fi
done

if [ "$fail" -ne 0 ]; then
  echo "verify-database: FAILED"
  exit 1
fi
echo "verify-database: PASSED"

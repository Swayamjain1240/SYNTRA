#!/usr/bin/env bash
# Static checks for the SYNTRA GENESIS foundation and project management (GEN-01).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  apps/api/src/genesis/validation.js \
  apps/api/src/genesis/presenters.js \
  apps/api/src/genesis/context.js \
  apps/api/src/genesis/operations-core.js \
  apps/api/src/genesis/operations-config.js \
  apps/api/src/genesis/service.js \
  apps/api/src/genesis/store-reads.js \
  apps/api/src/genesis/store-writes.js \
  apps/api/src/genesis/store-lifecycle.js \
  apps/api/src/genesis/store.js \
  apps/api/src/genesis/routes.js \
  apps/api/src/genesis/index.js \
  infrastructure/database/migrations/0009_genesis_projects.sql \
  apps/api/test/genesis-service.test.js \
  apps/api/test/genesis-routes.test.js \
  tests/integration/genesis.integration.test.js \
  docs/architecture/genesis-projects.md \
  docs/decisions/0011-genesis-foundation-project-management.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

MIG="infrastructure/database/migrations/0009_genesis_projects.sql"
if grep -q '^CREATE TABLE genesis_projects' "$MIG" && grep -q 'ALTER TABLE workflows ADD COLUMN project_id' "$MIG"; then
  ok "migration 0009 defines genesis_projects and the workflow project link"
else
  bad "migration 0009 definitions incomplete"
fi

if grep -q "status IN ('DRAFT', 'CONFIGURED', 'ACTIVE', 'ARCHIVED')" "$MIG" \
  && grep -q 'workflows_project_genesis_only' "$MIG" \
  && grep -q 'genesis_projects_active_name' "$MIG"; then
  ok "migration 0009 lifecycle check, name index and GENESIS-only project constraint present"
else
  bad "migration 0009 constraints incomplete"
fi

if grep -rnE '0\.0\.0\.0' apps/api/src/genesis >/dev/null 2>&1; then
  bad "service binds to 0.0.0.0 in genesis code"
else
  ok "no 0.0.0.0 bind in genesis code"
fi

for perm in "'projects.read'" "'projects.manage'"; do
  if grep -q "$perm" apps/api/src/workspaces/permissions.js; then
    ok "permission defined: $perm"
  else
    bad "permission missing: $perm"
  fi
done

if grep -q 'createProjectRouter' apps/api/src/app.js && grep -q 'createProjectService' apps/api/src/server.js; then
  ok "app.js and server.js wire the GENESIS project module"
else
  bad "GENESIS project wiring missing"
fi

if grep -q 'projectId' apps/api/src/workflows/service.js && grep -q 'genesis_projects' apps/api/src/workflows/store.js; then
  ok "workflow creation checks the GENESIS project boundary"
else
  bad "workflow project boundary wiring missing"
fi

if grep -rnE 'bansos\.gratis|/chat/completions' apps/api/src/genesis >/dev/null 2>&1; then
  bad "genesis code references a model provider endpoint"
else
  ok "no provider endpoint in genesis code"
fi

if grep -rnE '(__proto__|eval\(|new Function\()' apps/api/src/genesis >/dev/null 2>&1; then
  bad "unsafe dynamic code pattern in genesis code"
else
  ok "no unsafe dynamic code pattern in genesis code"
fi

if grep -rnE 'metadata:.*\b(objective|stack|constraints)\b' apps/api/src/genesis >/dev/null 2>&1; then
  bad "audit metadata may include project content fields"
else
  ok "genesis audit metadata source lines exclude objective, stack and constraints"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-genesis: FAILED"
  exit 1
fi
echo "verify-genesis: PASSED"

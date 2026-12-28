#!/usr/bin/env bash
# Static checks for the SYNTRA AEGIS foundation and investigation management (AEG-01).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  apps/api/src/aegis/validation.js \
  apps/api/src/aegis/presenters.js \
  apps/api/src/aegis/context.js \
  apps/api/src/aegis/operations-core.js \
  apps/api/src/aegis/operations-config.js \
  apps/api/src/aegis/service.js \
  apps/api/src/aegis/store-reads.js \
  apps/api/src/aegis/store-writes.js \
  apps/api/src/aegis/store-lifecycle.js \
  apps/api/src/aegis/store.js \
  apps/api/src/aegis/routes.js \
  apps/api/src/aegis/index.js \
  infrastructure/database/migrations/0012_aegis_investigations.sql \
  apps/api/test/aegis-service.test.js \
  apps/api/test/aegis-routes.test.js \
  tests/integration/aegis.integration.test.js \
  docs/architecture/aegis-investigations.md \
  docs/decisions/0021-aegis-foundation-investigation-management.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

MIG="infrastructure/database/migrations/0012_aegis_investigations.sql"
if grep -q '^CREATE TABLE aegis_investigations' "$MIG" \
  && grep -q 'ALTER TABLE workflows ADD COLUMN investigation_id' "$MIG"; then
  ok "migration 0012 defines aegis_investigations and the workflow investigation link"
else
  bad "migration 0012 definitions incomplete"
fi

if grep -q "status IN ('DRAFT', 'CONFIGURED', 'ACTIVE', 'ARCHIVED')" "$MIG" \
  && grep -q 'workflows_investigation_aegis_only' "$MIG" \
  && grep -q 'aegis_investigations_active_name' "$MIG" \
  && grep -q "incident_type IN" "$MIG"; then
  ok "migration 0012 lifecycle check, incident type check, name index and AEGIS-only investigation constraint present"
else
  bad "migration 0012 constraints incomplete"
fi

if grep -rnE '0\.0\.0\.0' apps/api/src/aegis >/dev/null 2>&1; then
  bad "service binds to 0.0.0.0 in aegis code"
else
  ok "no 0.0.0.0 bind in aegis code"
fi

for perm in "'investigations.read'" "'investigations.manage'"; do
  if grep -q "$perm" apps/api/src/workspaces/permissions.js; then
    ok "permission defined: $perm"
  else
    bad "permission missing: $perm"
  fi
done

if grep -q 'createInvestigationRouter' apps/api/src/app.js \
  && grep -q 'createInvestigationService' apps/api/src/server.js; then
  ok "app.js and server.js wire the AEGIS investigation module"
else
  bad "AEGIS investigation wiring missing"
fi

if grep -q 'investigationId' apps/api/src/workflows/service.js \
  && grep -q 'aegis_investigations' apps/api/src/workflows/store.js; then
  ok "workflow creation checks the AEGIS investigation boundary"
else
  bad "workflow investigation boundary wiring missing"
fi

if grep -rnE 'bansos\.gratis|/chat/completions' apps/api/src/aegis >/dev/null 2>&1; then
  bad "aegis code references a model provider endpoint"
else
  ok "no provider endpoint in aegis code"
fi

if grep -rnE '(__proto__|eval\(|new Function\()' apps/api/src/aegis >/dev/null 2>&1; then
  bad "unsafe dynamic code pattern in aegis code"
else
  ok "no unsafe dynamic code pattern in aegis code"
fi

if grep -rnE 'metadata:.*\b(objective|name|incidentType)\b' apps/api/src/aegis >/dev/null 2>&1; then
  bad "audit metadata may include investigation content fields"
else
  ok "aegis audit metadata source lines exclude objective, name and incidentType"
fi

if grep -rnE 'authorization|evidence|scope' apps/api/src/aegis >/dev/null 2>&1; then
  bad "AEG-01 aegis code claims scope, authorization or evidence handling before AEG-02"
else
  ok "AEG-01 aegis code stays at investigation management only"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-aegis: FAILED"
  exit 1
fi
echo "verify-aegis: PASSED"

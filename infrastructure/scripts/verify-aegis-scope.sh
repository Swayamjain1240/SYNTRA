#!/usr/bin/env bash
# Static checks for SYNTRA AEGIS authorization, scope and evidence ingestion (AEG-02).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  apps/api/src/aegis/scope-validation.js \
  apps/api/src/aegis/readiness.js \
  apps/api/src/aegis/store-scope.js \
  apps/api/src/aegis/store-evidence.js \
  apps/api/src/aegis/operations-scope.js \
  apps/api/src/aegis/operations-evidence.js \
  apps/api/src/workflows/aegis-gate.js \
  infrastructure/database/migrations/0013_aegis_scope_evidence.sql \
  apps/api/test/aegis-scope.test.js \
  apps/api/test/aegis-scope-routes.test.js \
  tests/integration/aegis.integration.test.js \
  docs/architecture/aegis-scope-evidence.md \
  docs/decisions/0022-aegis-authorization-scope-evidence.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

MIG="infrastructure/database/migrations/0013_aegis_scope_evidence.sql"
if grep -q 'ALTER TABLE aegis_investigations' "$MIG" \
  && grep -q '^CREATE TABLE aegis_evidence' "$MIG" \
  && grep -q 'scope_assets' "$MIG" \
  && grep -q 'authorization_authority' "$MIG"; then
  ok "migration 0013 adds investigation scope, authorization and evidence table"
else
  bad "migration 0013 definitions incomplete"
fi

if grep -q 'size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 12288)' "$MIG" \
  && grep -q "sha256 ~ '^\[0-9a-f\]{64}\$'" "$MIG" \
  && grep -q 'aegis_evidence_investigation_sha256' "$MIG" \
  && grep -q 'guard_aegis_evidence_update' "$MIG" \
  && grep -q 'FOREIGN KEY (workspace_id, investigation_id)' "$MIG"; then
  ok "migration 0013 has bounded content, sha256, duplicate guard, immutability and workspace boundary"
else
  bad "migration 0013 integrity rules incomplete"
fi

if grep -q 'scope_locked' apps/api/src/aegis/store-scope.js \
  && grep -q 'authorization_authority = NULL' apps/api/src/aegis/store-scope.js \
  && grep -q 'authorizationCleared' apps/api/src/aegis/store-scope.js; then
  ok "scope changes are locked after ACTIVE and clear prior authorization"
else
  bad "scope lock or authorization clear rule missing"
fi

if grep -q 'evidence_source_outside_scope' apps/api/src/aegis/store-evidence.js \
  && grep -q 'evidence_time_outside_scope' apps/api/src/aegis/store-evidence.js \
  && grep -q 'authorization_required' apps/api/src/aegis/store-evidence.js \
  && grep -q 'scope_not_defined' apps/api/src/aegis/store-evidence.js; then
  ok "evidence ingestion requires ACTIVE, scope, authorization, source and time checks"
else
  bad "evidence scope/authorization checks missing"
fi

if [ "$(grep -c 'enforceAegisGate(actorId, workspaceId, workflow' apps/api/src/workflows/service.js)" -ge 3 ] \
  && grep -q 'getAegisGate' apps/api/src/workflows/store.js \
  && grep -q 'aegisGate' apps/api/src/workflows/service.js; then
  ok "AEGIS workflow gate is wired for plan, start and approval decisions"
else
  bad "AEGIS workflow gate wiring incomplete"
fi

if grep -q 'confirmed' apps/api/src/aegis/operations-scope.js \
  && grep -q 'invalid_authorization_confirmation' apps/api/src/aegis/scope-validation.js; then
  ok "authorization needs explicit confirmation and authority"
else
  bad "authorization confirmation rule missing"
fi

if grep -q 'content' apps/api/src/aegis/presenters.js; then
  bad "presenter exposes evidence content"
else
  ok "evidence presenters omit stored content"
fi

if grep -rnE '0\.0\.0\.0|bansos\.gratis|/chat/completions|child_process|fetch\(' apps/api/src/aegis >/dev/null 2>&1; then
  bad "AEG-02 aegis code has an unsafe bind, provider endpoint, shell or network call"
else
  ok "no unsafe bind, provider endpoint, shell or network call in AEG-02 code"
fi

if grep -rnE 'metadata:.*\b(filename|source|content|authority|reference|assets|timeRange|collectedAt)\b' apps/api/src/aegis >/dev/null 2>&1; then
  bad "audit metadata source lines may include scope, authorization or evidence content"
else
  ok "AEG-02 audit metadata source lines exclude scope, authorization and evidence content"
fi

if grep -rnE '(__proto__|eval\(|new Function\()' apps/api/src/aegis >/dev/null 2>&1; then
  bad "unsafe dynamic code pattern in aegis code"
else
  ok "no unsafe dynamic code pattern in aegis code"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-aegis-scope: FAILED"
  exit 1
fi
echo "verify-aegis-scope: PASSED"

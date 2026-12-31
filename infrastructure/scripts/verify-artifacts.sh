#!/usr/bin/env bash
# Static checks for the SYNTRA workspace artifact service (CORE-12).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  infrastructure/database/migrations/0015_artifacts.sql \
  apps/api/src/artifacts/validation.js \
  apps/api/src/artifacts/service.js \
  apps/api/src/artifacts/store.js \
  apps/api/src/artifacts/routes.js \
  apps/api/src/artifacts/index.js \
  apps/api/test/artifacts-service.test.js \
  apps/api/test/artifacts-routes.test.js \
  apps/api/src/workflows/artifact-capture.js \
  apps/api/test/artifact-capture.test.js \
  tests/integration/artifacts.integration.test.js \
  tests/integration/mvp.integration.test.js \
  docs/architecture/artifacts.md \
  docs/decisions/0033-artifact-service.md \
  docs/architecture/artifact-capture.md \
  docs/decisions/0034-workflow-artifact-capture.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

MIG="infrastructure/database/migrations/0015_artifacts.sql"
if grep -q '^CREATE TABLE artifacts' "$MIG" \
  && grep -q 'size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 12288)' "$MIG" \
  && grep -q 'sha256 text NOT NULL' "$MIG" \
  && grep -q 'octet_length(content) = size_bytes' "$MIG" \
  && grep -q 'artifacts_no_update' "$MIG" \
  && grep -q 'UNIQUE (workspace_id, id)' "$MIG"; then
  ok "migration 0015 has immutable artifact table, limits, hash and workspace boundary"
else
  bad "migration 0015 definitions incomplete"
fi

for perm in "'artifacts.read'" "'artifacts.manage'"; do
  if grep -q "$perm" apps/api/src/workspaces/permissions.js; then
    ok "permission defined: $perm"
  else
    bad "permission missing: $perm"
  fi
done

if grep -q "hasPermission(role, 'artifacts.read')" apps/api/src/artifacts/service.js \
  && grep -q "hasPermission(role, 'artifacts.manage')" apps/api/src/artifacts/service.js \
  && grep -q 'canManageDivision(role, division)' apps/api/src/artifacts/service.js \
  && grep -q 'canReadDivision(role, row.division)' apps/api/src/artifacts/service.js \
  && grep -q 'readDivisionsForRole(role)' apps/api/src/artifacts/service.js; then
  ok "artifact service checks role permission and division scope"
else
  bad "artifact role or division checks missing"
fi

for code in invalid_division invalid_kind invalid_title invalid_filename invalid_media_type \
  invalid_content content_too_large artifact_hash_mismatch invalid_workflow invalid_task \
  invalid_agent invalid_run artifact_not_found; do
  if grep -q "'$code'" apps/api/src/artifacts/validation.js apps/api/src/artifacts/service.js; then
    ok "error code present: $code"
  else
    bad "error code missing: $code"
  fi
done

if grep -q "action: 'artifact.create'" apps/api/src/artifacts/service.js \
  && grep -q "action: 'artifact.download'" apps/api/src/artifacts/service.js \
  && grep -q "'artifact.access'" apps/api/src/artifacts/service.js; then
  ok "artifact service records create, download and access audit rows"
else
  bad "artifact audit rows missing"
fi

if grep -q 'createArtifactRouter' apps/api/src/app.js \
  && grep -q 'createArtifactStore' apps/api/src/server.js \
  && grep -q 'createArtifactService' apps/api/src/server.js; then
  ok "artifact routes and service are wired into the API"
else
  bad "artifact routes or service wiring missing"
fi

if grep -q 'INSERT INTO artifacts' apps/api/src/artifacts/store.js \
  && grep -q 'INSERT INTO audit_events' apps/api/src/artifacts/store.js \
  && grep -q 'workspace_members m' apps/api/src/artifacts/store.js; then
  ok "artifact store persists artifacts, checks membership and writes audit rows"
else
  bad "artifact store persistence incomplete"
fi

if grep -rnE '0\.0\.0\.0|bansos\.gratis|/chat/completions|child_process|node:fs|process\.env|fetch\(|eval\(|new Function\(|__proto__|MINIO|S3' apps/api/src/artifacts >/dev/null 2>&1; then
  bad "artifact code has an unsafe bind, provider endpoint, shell, filesystem, env, object storage or network call"
else
  ok "no unsafe bind, provider endpoint, shell, filesystem, env, object storage or network call in artifact code"
fi

if grep -q 'SYNTRA artifact body' apps/api/test/artifacts-service.test.js \
  && grep -q 'secret-marker' tests/integration/artifacts.integration.test.js; then
  ok "tests assert that audit rows exclude artifact content"
else
  bad "artifact content exclusion test missing"
fi

if grep -q "buildTaskArtifact" apps/api/src/workflows/engine-store.js \
  && grep -q "buildWorkflowArtifact" apps/api/src/workflows/engine-store.js \
  && grep -q "INSERT INTO artifacts" apps/api/src/workflows/engine-store.js \
  && grep -q "artifactExists" apps/api/src/workflows/engine-store.js; then
  ok "workflow engine captures task and workflow artifacts inside the tick transaction"
else
  bad "workflow artifact capture wiring missing"
fi

if grep -q 'MAX_CAPTURE_BYTES = 12288' apps/api/src/workflows/artifact-capture.js \
  && grep -q 'createHash' apps/api/src/workflows/artifact-capture.js \
  && grep -q 'Structured output omitted' apps/api/src/workflows/artifact-capture.js; then
  ok "artifact capture bounds content and computes a SHA-256 hash"
else
  bad "artifact capture bounds or hash missing"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-artifacts: FAILED"
  exit 1
fi
echo "verify-artifacts: PASSED"

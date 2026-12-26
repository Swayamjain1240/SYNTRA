#!/usr/bin/env bash
# Static checks for the SYNTRA GENESIS requirements analysis and approval workflow (GEN-03).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  infrastructure/database/migrations/0010_genesis_requirements.sql \
  apps/api/src/genesis/requirements-validation.js \
  apps/api/src/genesis/operations-requirements.js \
  apps/api/src/genesis/operations-requirement-flow.js \
  apps/api/src/genesis/requirements-access.js \
  apps/api/src/genesis/store-requirements.js \
  apps/api/src/genesis/store-requirement-flow.js \
  apps/api/src/genesis/store-requirement-review.js \
  apps/api/src/genesis/requirements-routes.js \
  apps/api/test/genesis-requirements.test.js \
  apps/api/test/genesis-requirements-routes.test.js \
  tests/integration/genesis-requirements.integration.test.js \
  docs/architecture/genesis-requirements.md \
  docs/decisions/0013-genesis-requirements-approval-workflow.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

MIG="infrastructure/database/migrations/0010_genesis_requirements.sql"
if grep -q '^CREATE TABLE genesis_requirements' "$MIG" \
  && grep -q 'genesis_requirements_one_approved' "$MIG" \
  && grep -q 'REFERENCES genesis_projects (workspace_id, id) ON DELETE CASCADE' "$MIG"; then
  ok "migration 0010 defines the table, one-approved index and project composite FK"
else
  bad "migration 0010 definitions incomplete"
fi

if grep -q 'genesis_requirements_guard' "$MIG" \
  && grep -q 'immutable after draft' "$MIG" \
  && grep -q 'decision is final' "$MIG" \
  && grep -q "status IN ('DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'SUPERSEDED')" "$MIG"; then
  ok "migration 0010 status check and immutability guard present"
else
  bad "migration 0010 guard or status check incomplete"
fi

if grep -q 'createRequirementRouter' apps/api/src/app.js \
  && grep -q 'createRequirementOperations' apps/api/src/genesis/service.js \
  && grep -q 'createRequirementReads' apps/api/src/genesis/store.js; then
  ok "app.js, service.js and store.js wire the requirement module"
else
  bad "GENESIS requirement wiring missing"
fi

if grep -q 'validateProductBrief' apps/api/src/genesis/requirements-validation.js \
  && grep -q 'validateRequirementsBaseline' apps/api/src/genesis/requirements-validation.js; then
  ok "analysis validates GEN-02 role outputs with the shared contracts"
else
  bad "role output contract validation missing"
fi

if grep -q 'reviewed_by_user_id' apps/api/src/genesis/store-requirement-review.js \
  && grep -q "status = 'SUPERSEDED'" apps/api/src/genesis/store-requirement-review.js \
  && grep -q "status = 'IN_REVIEW'" apps/api/src/genesis/store-requirement-flow.js; then
  ok "review records actor/time and supersedes the previous approved version"
else
  bad "review or supersede logic missing"
fi

if grep -q 'cleanDecision' apps/api/src/genesis/operations-requirement-flow.js \
  && grep -q 'invalid_review_decision' apps/api/src/genesis/requirements-validation.js \
  && grep -q 'requirement_not_reviewable' apps/api/src/genesis/context.js; then
  ok "review decision validation and stable error codes present"
else
  bad "review decision validation or error code missing"
fi

if grep -q 'requirements.review' apps/api/src/genesis/operations-requirement-flow.js \
  && grep -q 'supersededVersions' apps/api/src/genesis/operations-requirement-flow.js \
  && grep -q 'functionalCount' apps/api/src/genesis/operations-requirements.js; then
  ok "requirement audit actions carry counts, changed fields and decisions only"
else
  bad "requirement audit actions missing"
fi

if grep -rnE 'metadata:.*\b(summary|note|objective|requirement_text|functionalRequirements)\b' \
  apps/api/src/genesis/operations-requirements.js apps/api/src/genesis/operations-requirement-flow.js >/dev/null 2>&1; then
  bad "requirement audit metadata may include content fields"
else
  ok "requirement audit metadata lines exclude content fields"
fi

if grep -rnE '0\.0\.0\.0' apps/api/src/genesis >/dev/null 2>&1; then
  bad "service binds to 0.0.0.0 in genesis code"
else
  ok "no 0.0.0.0 bind in genesis code"
fi

if grep -rnE 'bansos\.gratis|/chat/completions' apps/api/src/genesis >/dev/null 2>&1; then
  bad "genesis code references a model provider endpoint"
else
  ok "genesis requirement code calls no model provider"
fi

if grep -rnE '(__proto__|eval\(|new Function\()' apps/api/src/genesis >/dev/null 2>&1; then
  bad "unsafe dynamic code pattern in genesis code"
else
  ok "no unsafe dynamic code pattern in genesis code"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-genesis-requirements: FAILED"
  exit 1
fi
echo "verify-genesis-requirements: PASSED"

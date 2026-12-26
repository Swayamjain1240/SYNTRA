#!/usr/bin/env bash
# Static checks for the SYNTRA GENESIS System Architect and Database Architect design layer (GEN-04).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  packages/contracts/schemas/v1/architecture-proposal.schema.json \
  packages/contracts/schemas/v1/database-proposal.schema.json \
  services/ai-runtime/app/agents/system_architect.py \
  services/ai-runtime/app/agents/database_architect.py \
  services/ai-runtime/app/agents/roles.py \
  services/ai-runtime/app/agents/executor.py \
  services/ai-runtime/tests/test_roles.py \
  apps/api/src/genesis/roster.js \
  apps/api/src/genesis/designs-validation.js \
  apps/api/src/genesis/designs-baseline.js \
  apps/api/src/genesis/designs-access.js \
  apps/api/src/genesis/store-designs.js \
  apps/api/src/genesis/store-design-flow.js \
  apps/api/src/genesis/operations-designs.js \
  apps/api/src/genesis/operations-design-flow.js \
  apps/api/src/genesis/designs-routes.js \
  infrastructure/database/migrations/0011_genesis_designs.sql \
  apps/api/test/genesis-designs.test.js \
  apps/api/test/genesis-designs-routes.test.js \
  tests/integration/genesis-designs.integration.test.js \
  docs/architecture/genesis-designs.md \
  docs/decisions/0014-genesis-architecture-database-design.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

for schema in "architecture-proposal" "database-proposal"; do
  if grep -q "'$schema'" packages/contracts/src/index.js; then
    ok "contract schema registered in JS: $schema"
  else
    bad "contract schema missing in JS: $schema"
  fi
  if grep -q "\"$schema\"" services/ai-runtime/app/contracts.py; then
    ok "contract schema registered in Python: $schema"
  else
    bad "contract schema missing in Python: $schema"
  fi
done

if grep -q '"role": { "const": "system_architect" }' packages/contracts/schemas/v1/architecture-proposal.schema.json \
  && grep -q '"role": { "const": "database_architect" }' packages/contracts/schemas/v1/database-proposal.schema.json; then
  ok "design schemas pin their role constants"
else
  bad "role constant missing in design schema"
fi

if grep -q 'def build_architecture_proposal' services/ai-runtime/app/agents/system_architect.py \
  && grep -q 'def build_database_proposal' services/ai-runtime/app/agents/database_architect.py \
  && grep -q 'architecture-proposal' services/ai-runtime/app/agents/executor.py \
  && grep -q 'database-proposal' services/ai-runtime/app/agents/executor.py \
  && grep -q 'system_architect.build_architecture_proposal' services/ai-runtime/app/agents/executor.py \
  && grep -q 'database_architect.build_database_proposal' services/ai-runtime/app/agents/executor.py; then
  ok "runtime exposes the System Architect and Database Architect baselines and validators"
else
  bad "runtime architect role wiring missing"
fi

if grep -q '"system_architect"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"database_architect"' services/ai-runtime/app/agents/roles.py \
  && grep -q 'run_default_task' services/ai-runtime/app/main.py; then
  ok "runtime role catalog includes both architect roles"
else
  bad "runtime role catalog missing architect roles"
fi

if grep -q "slug: 'system-architect'" apps/api/src/genesis/roster.js \
  && grep -q "slug: 'database-architect'" apps/api/src/genesis/roster.js \
  && grep -q "architecture.design" apps/api/src/genesis/roster.js \
  && grep -q "database.design" apps/api/src/genesis/roster.js; then
  ok "GENESIS roster defines both architect agents and capabilities"
else
  bad "architect roster definitions missing"
fi

MIG="infrastructure/database/migrations/0011_genesis_designs.sql"
if grep -q '^CREATE TABLE genesis_designs' "$MIG" \
  && grep -q 'genesis_designs_one_approved' "$MIG" \
  && grep -q 'genesis_requirements_project_id_key' "$MIG" \
  && grep -q 'REFERENCES genesis_requirements (workspace_id, project_id, id) ON DELETE CASCADE' "$MIG"; then
  ok "migration 0011 defines the table, one-approved index and requirement project link"
else
  bad "migration 0011 definitions incomplete"
fi

if grep -q 'genesis_designs_guard' "$MIG" \
  && grep -q 'genesis design content is immutable after draft' "$MIG" \
  && grep -q 'genesis design decision is final' "$MIG" \
  && grep -q "kind IN ('architecture', 'database')" "$MIG"; then
  ok "migration 0011 kind check and immutability guard present"
else
  bad "migration 0011 guard or kind check incomplete"
fi

if grep -q 'createDesignRouter' apps/api/src/app.js \
  && grep -q 'createDesignOperations' apps/api/src/genesis/service.js \
  && grep -q 'createDesignReads' apps/api/src/genesis/store.js \
  && grep -q 'reviewDesign' apps/api/src/genesis/store.js; then
  ok "app.js, service.js and store.js wire the design module"
else
  bad "GENESIS design wiring missing"
fi

if grep -q 'getApprovedRequirement' apps/api/src/genesis/operations-designs.js \
  && grep -q 'requirement_not_approved' apps/api/src/genesis/operations-designs.js \
  && grep -q 'requirement_not_approved' apps/api/src/genesis/context.js \
  && grep -q "AND status = 'APPROVED'" apps/api/src/genesis/store-designs.js; then
  ok "design creation requires the current approved requirements version"
else
  bad "approved requirement gate missing"
fi

if grep -q 'validateArchitectureProposal' apps/api/src/genesis/designs-validation.js \
  && grep -q 'validateDatabaseProposal' apps/api/src/genesis/designs-validation.js; then
  ok "design create validates role outputs with the shared contracts"
else
  bad "design role output contract validation missing"
fi

if grep -q "status = 'SUPERSEDED'" apps/api/src/genesis/store-design-flow.js \
  && grep -q 'supersededVersions' apps/api/src/genesis/store-design-flow.js \
  && grep -q "status = 'IN_REVIEW'" apps/api/src/genesis/store-design-flow.js; then
  ok "review supersedes the previous approved version of the same kind"
else
  bad "design review or supersede logic missing"
fi

if grep -q "designs.review" apps/api/src/genesis/operations-design-flow.js \
  && grep -q 'componentCount' apps/api/src/genesis/operations-designs.js \
  && grep -q 'entityCount' apps/api/src/genesis/operations-designs.js \
  && grep -q 'supersededVersions' apps/api/src/genesis/operations-design-flow.js; then
  ok "design audit actions carry counts, changed fields and decisions only"
else
  bad "design audit actions missing"
fi

if grep -rnE 'metadata:.*\b(summary|proposal|note|objective|statement|title|description)\b' \
  apps/api/src/genesis/operations-designs.js apps/api/src/genesis/operations-design-flow.js >/dev/null 2>&1; then
  bad "design audit metadata may include content fields"
else
  ok "design audit metadata lines exclude content fields"
fi

if grep -rnE 'bansos\.gratis|/chat/completions' services/ai-runtime/app/agents apps/api/src/genesis >/dev/null 2>&1; then
  bad "design code references a model provider endpoint"
else
  ok "design code calls only the LLM Gateway"
fi

if grep -rnE '0\.0\.0\.0' apps/api/src/genesis >/dev/null 2>&1; then
  bad "service binds to 0.0.0.0 in genesis code"
else
  ok "no 0.0.0.0 bind in genesis code"
fi

if grep -rnE '(__proto__|eval\(|new Function\()' apps/api/src/genesis >/dev/null 2>&1; then
  bad "unsafe dynamic code pattern in genesis code"
else
  ok "no unsafe dynamic code pattern in genesis code"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-genesis-designs: FAILED"
  exit 1
fi
echo "verify-genesis-designs: PASSED"

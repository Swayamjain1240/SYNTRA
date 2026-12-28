#!/usr/bin/env bash
# Static checks for the SYNTRA GENESIS planning gate, coordination, project and release roles (GEN-10).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  packages/contracts/schemas/v1/coordination-brief.schema.json \
  packages/contracts/schemas/v1/project-plan.schema.json \
  packages/contracts/schemas/v1/release-plan.schema.json \
  services/ai-runtime/app/agents/ceo_coordinator.py \
  services/ai-runtime/app/agents/project_manager.py \
  services/ai-runtime/app/agents/release_manager.py \
  services/ai-runtime/app/agents/roles.py \
  services/ai-runtime/app/agents/executor.py \
  services/ai-runtime/tests/test_planning_release_roles.py \
  packages/contracts/test/planning-release.test.js \
  apps/api/src/genesis/roster.js \
  apps/api/src/workflows/genesis-gate.js \
  apps/api/src/workflows/task-builder.js \
  apps/api/src/workflows/store.js \
  apps/api/src/workflows/service.js \
  apps/api/src/workflows/engine-store.js \
  apps/api/test/genesis-planning-release.test.js \
  apps/api/test/genesis-roster.test.js \
  tests/integration/genesis-agents.integration.test.js \
  docs/architecture/genesis-planning-release.md \
  docs/decisions/0020-genesis-planning-gate-roles-and-integration.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

if grep -q "'coordination-brief'" packages/contracts/src/index.js \
  && grep -q "'project-plan'" packages/contracts/src/index.js \
  && grep -q "'release-plan'" packages/contracts/src/index.js \
  && grep -q '"coordination-brief"' services/ai-runtime/app/contracts.py \
  && grep -q '"project-plan"' services/ai-runtime/app/contracts.py \
  && grep -q '"release-plan"' services/ai-runtime/app/contracts.py; then
  ok "GEN-10 contracts registered in JS and Python"
else
  bad "GEN-10 contract registration missing"
fi

if grep -q 'validateCoordinationBrief' packages/contracts/src/index.js \
  && grep -q 'validateProjectPlan' packages/contracts/src/index.js \
  && grep -q 'validateReleasePlan' packages/contracts/src/index.js \
  && grep -q 'validate_coordination_brief' services/ai-runtime/app/contracts.py \
  && grep -q 'validate_project_plan' services/ai-runtime/app/contracts.py \
  && grep -q 'validate_release_plan' services/ai-runtime/app/contracts.py; then
  ok "GEN-10 validators exist in JS and Python"
else
  bad "GEN-10 validator missing"
fi

if grep -q '"role": { "const": "ceo_coordinator" }' packages/contracts/schemas/v1/coordination-brief.schema.json \
  && grep -q '"role": { "const": "project_manager" }' packages/contracts/schemas/v1/project-plan.schema.json \
  && grep -q '"role": { "const": "release_manager" }' packages/contracts/schemas/v1/release-plan.schema.json; then
  ok "GEN-10 schemas pin their role constants"
else
  bad "GEN-10 role constant missing"
fi

if grep -q 'def build_coordination_brief' services/ai-runtime/app/agents/ceo_coordinator.py \
  && grep -q 'def build_project_plan' services/ai-runtime/app/agents/project_manager.py \
  && grep -q 'def build_release_plan' services/ai-runtime/app/agents/release_manager.py \
  && grep -q 'build_coordination_brief' services/ai-runtime/app/agents/executor.py \
  && grep -q 'build_project_plan' services/ai-runtime/app/agents/executor.py \
  && grep -q 'build_release_plan' services/ai-runtime/app/agents/executor.py; then
  ok "runtime exposes the CEO, Project Manager and Release Manager baselines and dispatch"
else
  bad "GEN-10 runtime baseline or dispatch missing"
fi

if grep -q '"ceo_coordinator"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"project_manager"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"release_manager"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"coordination-brief"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"project-plan"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"release-plan"' services/ai-runtime/app/agents/roles.py; then
  ok "runtime role catalog includes the GEN-10 roles"
else
  bad "runtime role catalog missing a GEN-10 role"
fi

if grep -q "slug: 'ceo-coordinator'" apps/api/src/genesis/roster.js \
  && grep -q "capability: 'coordination.escalation'" apps/api/src/genesis/roster.js \
  && grep -q "slug: 'project-manager'" apps/api/src/genesis/roster.js \
  && grep -q "capability: 'project.planning'" apps/api/src/genesis/roster.js \
  && grep -q "slug: 'release-manager'" apps/api/src/genesis/roster.js \
  && grep -q "capability: 'release.management'" apps/api/src/genesis/roster.js \
  && [ "$(grep -c ': defineRole({' apps/api/src/genesis/roster.js)" -eq 18 ]; then
  ok "GENESIS roster has eighteen role definitions including GEN-10"
else
  bad "GENESIS roster missing a GEN-10 role or does not have eighteen roles"
fi

if grep -q 'export function evaluateGenesisGate' apps/api/src/workflows/genesis-gate.js \
  && grep -q 'export async function loadApprovedGenesis' apps/api/src/workflows/genesis-gate.js \
  && grep -q 'getGenesisGate' apps/api/src/workflows/store.js \
  && grep -q 'enforceGenesisGate' apps/api/src/workflows/service.js \
  && grep -q "requirement_not_approved" apps/api/src/workflows/service.js \
  && grep -q "design_not_approved" apps/api/src/workflows/service.js; then
  ok "GENESIS planning gate is wired into workflow store and service"
else
  bad "GENESIS planning gate wiring missing"
fi

if grep -q "workflow.action === 'workflow.plan'\|'workflow.plan'" apps/api/src/workflows/service.js >/dev/null \
  && grep -q 'genesisGate: gateVersions(gate)' apps/api/src/workflows/service.js \
  && grep -q 'projectContext' apps/api/src/workflows/engine-store.js \
  && grep -q 'projectContext' apps/api/src/workflows/task-builder.js \
  && grep -q "design.architecture" apps/api/src/workflows/task-builder.js \
  && grep -q "design.database" apps/api/src/workflows/task-builder.js \
  && grep -q "requirements.summary" apps/api/src/workflows/task-builder.js; then
  ok "approved requirement and design context is loaded and passed to task builder"
else
  bad "approved context wiring missing"
fi

if grep -rnE 'bansos\.gratis|/chat/completions|openai' services/ai-runtime/app/agents >/dev/null 2>&1; then
  bad "role agent code references a model provider endpoint"
else
  ok "role agent code calls only the LLM Gateway"
fi

if grep -rnE '0\.0\.0\.0' apps/api/src/genesis apps/api/src/workflows >/dev/null 2>&1; then
  bad "service binds to 0.0.0.0 in genesis or workflow code"
else
  ok "no 0.0.0.0 bind in genesis or workflow code"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-genesis-planning-release: FAILED"
  exit 1
fi
echo "verify-genesis-planning-release: PASSED"

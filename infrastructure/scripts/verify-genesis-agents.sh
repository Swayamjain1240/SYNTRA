#!/usr/bin/env bash
# Static checks for the SYNTRA GENESIS Product Manager and Business Analyst agents (GEN-02).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  packages/contracts/schemas/v1/product-brief.schema.json \
  packages/contracts/schemas/v1/requirements-baseline.schema.json \
  services/ai-runtime/app/agents/__init__.py \
  services/ai-runtime/app/agents/roles.py \
  services/ai-runtime/app/agents/inputs.py \
  services/ai-runtime/app/agents/product_manager.py \
  services/ai-runtime/app/agents/business_analyst.py \
  services/ai-runtime/app/agents/executor.py \
  services/ai-runtime/tests/test_roles.py \
  apps/api/src/genesis/roster.js \
  apps/api/src/genesis/operations-roster.js \
  apps/api/test/genesis-roster.test.js \
  apps/api/test/genesis-roster-routes.test.js \
  apps/api/test/agent-role-task.test.js \
  tests/integration/genesis-agents.integration.test.js \
  docs/architecture/genesis-agents.md \
  docs/decisions/0012-genesis-product-business-analyst-agents.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

for schema in "product-brief" "requirements-baseline"; do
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

if grep -q '"role": { "const": "product_manager" }' packages/contracts/schemas/v1/product-brief.schema.json \
  && grep -q '"role": { "const": "business_analyst" }' packages/contracts/schemas/v1/requirements-baseline.schema.json; then
  ok "role schemas pin their role constant"
else
  bad "role constant missing in role schema"
fi

if grep -q 'run_default_task' services/ai-runtime/app/main.py \
  && grep -q 'role_for_task' services/ai-runtime/app/agents/executor.py \
  && grep -q '"agentRole"' services/ai-runtime/app/agents/roles.py; then
  ok "runtime dispatches GENESIS role tasks from task metadata"
else
  bad "runtime role dispatch wiring missing"
fi

if grep -q 'def build_product_brief' services/ai-runtime/app/agents/product_manager.py \
  && grep -q 'def build_requirements_baseline' services/ai-runtime/app/agents/business_analyst.py \
  && grep -q 'invalid_role_output' services/ai-runtime/app/agents/executor.py; then
  ok "deterministic baselines and safe invalid_role_output handling present"
else
  bad "role baseline or invalid_role_output handling missing"
fi

if grep -rnE 'bansos\.gratis|/chat/completions|openai' services/ai-runtime/app/agents >/dev/null 2>&1; then
  bad "role agent code references a model provider endpoint"
else
  ok "role agent code calls only the LLM Gateway"
fi

if grep -rnE '0\.0\.0\.0' apps/api/src/genesis >/dev/null 2>&1; then
  bad "service binds to 0.0.0.0 in genesis code"
else
  ok "no 0.0.0.0 bind in genesis code"
fi

if grep -q 'createRosterRouter' apps/api/src/app.js \
  && grep -q 'createRosterOperations' apps/api/src/genesis/service.js \
  && grep -q 'agentStore: createAgentStore(pool)' apps/api/src/server.js; then
  ok "app.js and server.js wire the GENESIS roster module"
else
  bad "GENESIS roster wiring missing"
fi

if grep -q "metadata.agentRole" apps/api/src/workflows/task-builder.js \
  && grep -q "a.slug, a.role" apps/api/src/workflows/engine-store.js; then
  ok "workflow task dispatch passes the agent role to the runtime"
else
  bad "workflow role metadata wiring missing"
fi

if grep -rnE 'metadata:.*\b(goal|objective|feature|assumption|requirement)\b' apps/api/src/genesis/operations-roster.js >/dev/null 2>&1; then
  bad "roster audit metadata may include content fields"
else
  ok "roster audit metadata carries role slugs only"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-genesis-agents: FAILED"
  exit 1
fi
echo "verify-genesis-agents: PASSED"

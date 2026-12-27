#!/usr/bin/env bash
# Static checks for the SYNTRA GENESIS Frontend Engineer agent (GEN-05).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  packages/contracts/schemas/v1/frontend-implementation.schema.json \
  services/ai-runtime/app/agents/frontend_engineer.py \
  services/ai-runtime/app/agents/frontend_spec.py \
  services/ai-runtime/app/agents/roles.py \
  services/ai-runtime/app/agents/inputs.py \
  services/ai-runtime/app/agents/executor.py \
  services/ai-runtime/tests/test_roles.py \
  services/ai-runtime/tests/test_contracts.py \
  apps/api/src/genesis/roster.js \
  apps/api/test/genesis-roster.test.js \
  tests/integration/genesis-agents.integration.test.js \
  docs/architecture/genesis-frontend.md \
  docs/decisions/0015-genesis-frontend-engineer-agent.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

if grep -q "'frontend-implementation'" packages/contracts/src/index.js; then
  ok "frontend contract schema registered in JS"
else
  bad "frontend contract schema missing in JS"
fi
if grep -q '"frontend-implementation"' services/ai-runtime/app/contracts.py; then
  ok "frontend contract schema registered in Python"
else
  bad "frontend contract schema missing in Python"
fi
if grep -q '"role": { "const": "frontend_engineer" }' packages/contracts/schemas/v1/frontend-implementation.schema.json; then
  ok "frontend schema pins its role constant"
else
  bad "frontend role constant missing in schema"
fi

if grep -q 'def build_frontend_implementation' services/ai-runtime/app/agents/frontend_engineer.py \
  && grep -q 'safe_path' services/ai-runtime/app/agents/frontend_spec.py \
  && grep -q 'frontend-implementation' services/ai-runtime/app/agents/executor.py \
  && grep -q 'frontend_engineer.build_frontend_implementation' services/ai-runtime/app/agents/executor.py \
  && grep -q 'frontend_engineer.build_prompt' services/ai-runtime/app/agents/executor.py; then
  ok "runtime exposes the Frontend Engineer baseline, prompt and validator"
else
  bad "runtime frontend role wiring missing"
fi

if grep -q '"frontend_engineer"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"frontend-implementation"' services/ai-runtime/app/agents/roles.py \
  && grep -q 'run_default_task' services/ai-runtime/app/main.py; then
  ok "runtime role catalog includes the Frontend Engineer"
else
  bad "runtime role catalog missing the Frontend Engineer"
fi

if grep -q "slug: 'frontend-engineer'" apps/api/src/genesis/roster.js \
  && grep -q "capability: 'frontend.implementation'" apps/api/src/genesis/roster.js \
  && grep -q "outputSchema: 'frontend-implementation'" apps/api/src/genesis/roster.js; then
  ok "GENESIS roster includes the Frontend Engineer"
else
  bad "GENESIS roster missing the Frontend Engineer"
fi

if grep -q 'design_summary' services/ai-runtime/app/agents/inputs.py \
  && grep -q 'design_database' services/ai-runtime/app/agents/inputs.py; then
  ok "role inputs read approved architecture and database design text"
else
  bad "approved design inputs missing"
fi

if grep -q 'safe_path' packages/contracts/src/index.js \
  && grep -q 'safe_path' services/ai-runtime/app/contracts.py; then
  ok "frontend file paths reject parent directory segments in JS and Python"
else
  bad "frontend safe path check missing"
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

if [ "$fail" -ne 0 ]; then
  echo "verify-genesis-frontend: FAILED"
  exit 1
fi
echo "verify-genesis-frontend: PASSED"

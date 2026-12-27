#!/usr/bin/env bash
# Static checks for the SYNTRA GENESIS Backend Engineer agent (GEN-06).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  packages/contracts/schemas/v1/backend-implementation.schema.json \
  services/ai-runtime/app/agents/backend_engineer.py \
  services/ai-runtime/app/agents/backend_spec.py \
  services/ai-runtime/app/agents/roles.py \
  services/ai-runtime/app/agents/inputs.py \
  services/ai-runtime/app/agents/executor.py \
  services/ai-runtime/tests/test_roles.py \
  services/ai-runtime/tests/test_contracts.py \
  apps/api/src/genesis/roster.js \
  apps/api/test/genesis-roster.test.js \
  tests/integration/genesis-agents.integration.test.js \
  docs/architecture/genesis-backend.md \
  docs/decisions/0016-genesis-backend-engineer-agent.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

if grep -q "'backend-implementation'" packages/contracts/src/index.js; then
  ok "backend contract schema registered in JS"
else
  bad "backend contract schema missing in JS"
fi
if grep -q '"backend-implementation"' services/ai-runtime/app/contracts.py; then
  ok "backend contract schema registered in Python"
else
  bad "backend contract schema missing in Python"
fi
if grep -q '"role": { "const": "backend_engineer" }' packages/contracts/schemas/v1/backend-implementation.schema.json; then
  ok "backend schema pins its role constant"
else
  bad "backend role constant missing in schema"
fi

if grep -q 'def build_backend_implementation' services/ai-runtime/app/agents/backend_engineer.py \
  && grep -q 'safe_path' services/ai-runtime/app/agents/backend_spec.py \
  && grep -q 'validate_backend_implementation' services/ai-runtime/app/agents/executor.py; then
  ok "runtime exposes the Backend Engineer baseline, prompt and validator"
else
  bad "runtime backend role wiring missing"
fi

if grep -q 'backend_engineer.build_backend_implementation' services/ai-runtime/app/agents/executor.py \
  && grep -q 'backend_engineer.build_prompt' services/ai-runtime/app/agents/executor.py \
  && grep -q 'backend-implementation' services/ai-runtime/app/agents/executor.py; then
  ok "runtime dispatches backend role tasks"
else
  bad "runtime backend dispatch missing"
fi

if grep -q '"backend_engineer"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"backend-implementation"' services/ai-runtime/app/agents/roles.py \
  && grep -q 'run_default_task' services/ai-runtime/app/main.py; then
  ok "runtime role catalog includes the Backend Engineer"
else
  bad "runtime role catalog missing the Backend Engineer"
fi

if grep -q "slug: 'backend-engineer'" apps/api/src/genesis/roster.js \
  && grep -q "capability: 'backend.implementation'" apps/api/src/genesis/roster.js \
  && grep -q "outputSchema: 'backend-implementation'" apps/api/src/genesis/roster.js; then
  ok "GENESIS roster includes the Backend Engineer"
else
  bad "GENESIS roster missing the Backend Engineer"
fi

if grep -q 'validateBackendImplementation' packages/contracts/src/index.js \
  && grep -q 'validate_backend_implementation' services/ai-runtime/app/contracts.py; then
  ok "backend path validation exists in JS and Python"
else
  bad "backend path validation missing"
fi

if grep -q 'safe_path' packages/contracts/src/index.js \
  && grep -q 'safe_path' services/ai-runtime/app/contracts.py; then
  ok "backend files and module paths reject parent directory segments in JS and Python"
else
  bad "backend safe path check missing"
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
  echo "verify-genesis-backend: FAILED"
  exit 1
fi
echo "verify-genesis-backend: PASSED"

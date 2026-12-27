#!/usr/bin/env bash
# Static checks for the SYNTRA GENESIS AI Engineer and Data Engineer agents (GEN-07).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  packages/contracts/schemas/v1/ai-integration.schema.json \
  packages/contracts/schemas/v1/data-pipeline.schema.json \
  services/ai-runtime/app/agents/ai_engineer.py \
  services/ai-runtime/app/agents/ai_spec.py \
  services/ai-runtime/app/agents/data_engineer.py \
  services/ai-runtime/app/agents/data_spec.py \
  services/ai-runtime/app/agents/roles.py \
  services/ai-runtime/app/agents/executor.py \
  services/ai-runtime/tests/test_roles.py \
  services/ai-runtime/tests/test_contracts.py \
  apps/api/src/genesis/roster.js \
  apps/api/test/genesis-roster.test.js \
  tests/integration/genesis-agents.integration.test.js \
  docs/architecture/genesis-ai-data.md \
  docs/decisions/0017-genesis-ai-data-engineer-agents.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

if grep -q "'ai-integration'" packages/contracts/src/index.js \
  && grep -q "'data-pipeline'" packages/contracts/src/index.js; then
  ok "AI and data contracts registered in JS"
else
  bad "AI or data contract missing in JS"
fi
if grep -q '"ai-integration"' services/ai-runtime/app/contracts.py \
  && grep -q '"data-pipeline"' services/ai-runtime/app/contracts.py; then
  ok "AI and data contracts registered in Python"
else
  bad "AI or data contract missing in Python"
fi
if grep -q '"role": { "const": "ai_engineer" }' packages/contracts/schemas/v1/ai-integration.schema.json \
  && grep -q '"role": { "const": "data_engineer" }' packages/contracts/schemas/v1/data-pipeline.schema.json; then
  ok "AI and data schemas pin their role constants"
else
  bad "role constant missing in AI or data schema"
fi

if grep -q 'def build_ai_integration' services/ai-runtime/app/agents/ai_engineer.py \
  && grep -q 'def build_data_pipeline' services/ai-runtime/app/agents/data_engineer.py \
  && grep -q 'safe_path' services/ai-runtime/app/agents/ai_spec.py \
  && grep -q 'safe_path' services/ai-runtime/app/agents/data_spec.py \
  && grep -q 'validate_ai_integration' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_data_pipeline' services/ai-runtime/app/agents/executor.py; then
  ok "runtime exposes the AI and Data Engineer baselines, prompts and validators"
else
  bad "runtime AI or data role wiring missing"
fi

if grep -q 'ai_engineer.build_ai_integration' services/ai-runtime/app/agents/executor.py \
  && grep -q 'ai_engineer.build_prompt' services/ai-runtime/app/agents/executor.py \
  && grep -q 'data_engineer.build_data_pipeline' services/ai-runtime/app/agents/executor.py \
  && grep -q 'data_engineer.build_prompt' services/ai-runtime/app/agents/executor.py; then
  ok "runtime dispatches AI and data role tasks"
else
  bad "runtime AI or data dispatch missing"
fi

if grep -q '"ai_engineer"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"data_engineer"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"ai-integration"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"data-pipeline"' services/ai-runtime/app/agents/roles.py; then
  ok "runtime role catalog includes the AI and Data Engineers"
else
  bad "runtime role catalog missing the AI or Data Engineer"
fi

if grep -q "slug: 'ai-engineer'" apps/api/src/genesis/roster.js \
  && grep -q "capability: 'ai.integration'" apps/api/src/genesis/roster.js \
  && grep -q "outputSchema: 'ai-integration'" apps/api/src/genesis/roster.js \
  && grep -q "slug: 'data-engineer'" apps/api/src/genesis/roster.js \
  && grep -q "capability: 'data.pipeline'" apps/api/src/genesis/roster.js \
  && grep -q "outputSchema: 'data-pipeline'" apps/api/src/genesis/roster.js; then
  ok "GENESIS roster includes the AI and Data Engineers"
else
  bad "GENESIS roster missing the AI or Data Engineer"
fi

if grep -q 'validateAiIntegration' packages/contracts/src/index.js \
  && grep -q 'validateDataPipeline' packages/contracts/src/index.js \
  && grep -q 'validate_ai_integration' services/ai-runtime/app/contracts.py \
  && grep -q 'validate_data_pipeline' services/ai-runtime/app/contracts.py; then
  ok "AI and data validation exists in JS and Python"
else
  bad "AI or data validation missing"
fi

if grep -q 'safePathErrors(data, \[\[.files., .path.\]\]);' packages/contracts/src/index.js \
  && grep -q '_safe_path_errors(data, (("files", "path"),))' services/ai-runtime/app/contracts.py; then
  ok "AI and data file paths reject parent directory segments in JS and Python"
else
  bad "AI or data safe path check missing"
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
  echo "verify-genesis-ai-data: FAILED"
  exit 1
fi
echo "verify-genesis-ai-data: PASSED"

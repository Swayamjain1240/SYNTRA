#!/usr/bin/env bash
# Static checks for the SYNTRA GENESIS QA, Performance, Code Review and Documentation Engineer agents (GEN-09).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  packages/contracts/schemas/v1/qa-test-plan.schema.json \
  packages/contracts/schemas/v1/performance-plan.schema.json \
  packages/contracts/schemas/v1/code-review.schema.json \
  packages/contracts/schemas/v1/documentation-plan.schema.json \
  services/ai-runtime/app/agents/qa_engineer.py \
  services/ai-runtime/app/agents/performance_engineer.py \
  services/ai-runtime/app/agents/code_reviewer.py \
  services/ai-runtime/app/agents/documentation_engineer.py \
  services/ai-runtime/app/agents/roles.py \
  services/ai-runtime/app/agents/executor.py \
  services/ai-runtime/tests/test_roles.py \
  services/ai-runtime/tests/test_contracts.py \
  apps/api/src/genesis/roster.js \
  apps/api/test/genesis-roster.test.js \
  tests/integration/genesis-agents.integration.test.js \
  docs/architecture/genesis-quality-docs.md \
  docs/decisions/0019-genesis-qa-performance-code-review-documentation.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

if grep -q "'qa-test-plan'" packages/contracts/src/index.js \
  && grep -q "'performance-plan'" packages/contracts/src/index.js \
  && grep -q "'code-review'" packages/contracts/src/index.js \
  && grep -q "'documentation-plan'" packages/contracts/src/index.js; then
  ok "QA, performance, code review and documentation contracts registered in JS"
else
  bad "QA, performance, code review or documentation contract missing in JS"
fi
if grep -q '"qa-test-plan"' services/ai-runtime/app/contracts.py \
  && grep -q '"performance-plan"' services/ai-runtime/app/contracts.py \
  && grep -q '"code-review"' services/ai-runtime/app/contracts.py \
  && grep -q '"documentation-plan"' services/ai-runtime/app/contracts.py; then
  ok "QA, performance, code review and documentation contracts registered in Python"
else
  bad "QA, performance, code review or documentation contract missing in Python"
fi
if grep -q '"role": { "const": "qa_engineer" }' packages/contracts/schemas/v1/qa-test-plan.schema.json \
  && grep -q '"role": { "const": "performance_engineer" }' packages/contracts/schemas/v1/performance-plan.schema.json \
  && grep -q '"role": { "const": "code_reviewer" }' packages/contracts/schemas/v1/code-review.schema.json \
  && grep -q '"role": { "const": "documentation_engineer" }' packages/contracts/schemas/v1/documentation-plan.schema.json; then
  ok "QA, performance, code review and documentation schemas pin their role constants"
else
  bad "role constant missing in QA, performance, code review or documentation schema"
fi

if grep -q 'def build_qa_test_plan' services/ai-runtime/app/agents/qa_engineer.py \
  && grep -q 'def build_performance_plan' services/ai-runtime/app/agents/performance_engineer.py \
  && grep -q 'def build_code_review' services/ai-runtime/app/agents/code_reviewer.py \
  && grep -q 'def build_documentation_plan' services/ai-runtime/app/agents/documentation_engineer.py \
  && grep -q 'validate_qa_test_plan' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_performance_plan' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_code_review' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_documentation_plan' services/ai-runtime/app/agents/executor.py; then
  ok "runtime exposes the QA, Performance, Code Review and Documentation Engineer baselines, prompts and validators"
else
  bad "runtime QA, performance, code review or documentation role wiring missing"
fi

if grep -q 'qa_engineer.build_qa_test_plan' services/ai-runtime/app/agents/executor.py \
  && grep -q 'qa_engineer.build_prompt' services/ai-runtime/app/agents/executor.py \
  && grep -q 'performance_engineer.build_performance_plan' services/ai-runtime/app/agents/executor.py \
  && grep -q 'performance_engineer.build_prompt' services/ai-runtime/app/agents/executor.py \
  && grep -q 'code_reviewer.build_code_review' services/ai-runtime/app/agents/executor.py \
  && grep -q 'code_reviewer.build_prompt' services/ai-runtime/app/agents/executor.py \
  && grep -q 'documentation_engineer.build_documentation_plan' services/ai-runtime/app/agents/executor.py \
  && grep -q 'documentation_engineer.build_prompt' services/ai-runtime/app/agents/executor.py; then
  ok "runtime dispatches QA, performance, code review and documentation role tasks"
else
  bad "runtime QA, performance, code review or documentation dispatch missing"
fi

if grep -q '"qa_engineer"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"performance_engineer"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"code_reviewer"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"documentation_engineer"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"qa-test-plan"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"performance-plan"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"code-review"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"documentation-plan"' services/ai-runtime/app/agents/roles.py; then
  ok "runtime role catalog includes the QA, Performance, Code Review and Documentation Engineers"
else
  bad "runtime role catalog missing a GEN-09 role"
fi

if grep -q "slug: 'qa-engineer'" apps/api/src/genesis/roster.js \
  && grep -q "capability: 'qa.testing'" apps/api/src/genesis/roster.js \
  && grep -q "outputSchema: 'qa-test-plan'" apps/api/src/genesis/roster.js \
  && grep -q "slug: 'performance-engineer'" apps/api/src/genesis/roster.js \
  && grep -q "capability: 'performance.optimization'" apps/api/src/genesis/roster.js \
  && grep -q "outputSchema: 'performance-plan'" apps/api/src/genesis/roster.js \
  && grep -q "slug: 'code-reviewer'" apps/api/src/genesis/roster.js \
  && grep -q "capability: 'code.review'" apps/api/src/genesis/roster.js \
  && grep -q "outputSchema: 'code-review'" apps/api/src/genesis/roster.js \
  && grep -q "slug: 'documentation-engineer'" apps/api/src/genesis/roster.js \
  && grep -q "capability: 'documentation.authoring'" apps/api/src/genesis/roster.js \
  && grep -q "outputSchema: 'documentation-plan'" apps/api/src/genesis/roster.js; then
  ok "GENESIS roster includes the QA, Performance, Code Review and Documentation Engineers"
else
  bad "GENESIS roster missing a GEN-09 role"
fi

if grep -q 'validateQaTestPlan' packages/contracts/src/index.js \
  && grep -q 'validatePerformancePlan' packages/contracts/src/index.js \
  && grep -q 'validateCodeReview' packages/contracts/src/index.js \
  && grep -q 'validateDocumentationPlan' packages/contracts/src/index.js \
  && grep -q 'validate_qa_test_plan' services/ai-runtime/app/contracts.py \
  && grep -q 'validate_performance_plan' services/ai-runtime/app/contracts.py \
  && grep -q 'validate_code_review' services/ai-runtime/app/contracts.py \
  && grep -q 'validate_documentation_plan' services/ai-runtime/app/contracts.py; then
  ok "QA, performance, code review and documentation validation exists in JS and Python"
else
  bad "QA, performance, code review or documentation validation missing"
fi

if grep -q "safePathErrors(data, \\[\\['files', 'path'\\]\\]);" packages/contracts/src/index.js \
  && grep -q '_safe_path_errors(data, (("files", "path"),))' services/ai-runtime/app/contracts.py; then
  ok "GEN-09 file paths reject parent directory segments in JS and Python"
else
  bad "GEN-09 safe path check missing"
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
  echo "verify-genesis-quality-docs: FAILED"
  exit 1
fi
echo "verify-genesis-quality-docs: PASSED"

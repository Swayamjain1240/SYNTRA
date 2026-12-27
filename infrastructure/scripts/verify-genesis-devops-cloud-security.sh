#!/usr/bin/env bash
# Static checks for the SYNTRA GENESIS DevOps, Cloud and Security Engineer agents (GEN-08).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  packages/contracts/schemas/v1/devops-automation.schema.json \
  packages/contracts/schemas/v1/cloud-deployment.schema.json \
  packages/contracts/schemas/v1/security-review.schema.json \
  services/ai-runtime/app/agents/devops_engineer.py \
  services/ai-runtime/app/agents/cloud_engineer.py \
  services/ai-runtime/app/agents/security_engineer.py \
  services/ai-runtime/app/agents/delivery_spec.py \
  services/ai-runtime/app/agents/roles.py \
  services/ai-runtime/app/agents/executor.py \
  services/ai-runtime/tests/test_roles.py \
  services/ai-runtime/tests/test_contracts.py \
  apps/api/src/genesis/roster.js \
  apps/api/test/genesis-roster.test.js \
  tests/integration/genesis-agents.integration.test.js \
  docs/architecture/genesis-devops-cloud-security.md \
  docs/decisions/0018-genesis-devops-cloud-security-engineers.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

if grep -q "'devops-automation'" packages/contracts/src/index.js \
  && grep -q "'cloud-deployment'" packages/contracts/src/index.js \
  && grep -q "'security-review'" packages/contracts/src/index.js; then
  ok "DevOps, cloud and security contracts registered in JS"
else
  bad "DevOps, cloud or security contract missing in JS"
fi
if grep -q '"devops-automation"' services/ai-runtime/app/contracts.py \
  && grep -q '"cloud-deployment"' services/ai-runtime/app/contracts.py \
  && grep -q '"security-review"' services/ai-runtime/app/contracts.py; then
  ok "DevOps, cloud and security contracts registered in Python"
else
  bad "DevOps, cloud or security contract missing in Python"
fi
if grep -q '"role": { "const": "devops_engineer" }' packages/contracts/schemas/v1/devops-automation.schema.json \
  && grep -q '"role": { "const": "cloud_engineer" }' packages/contracts/schemas/v1/cloud-deployment.schema.json \
  && grep -q '"role": { "const": "security_engineer" }' packages/contracts/schemas/v1/security-review.schema.json; then
  ok "DevOps, cloud and security schemas pin their role constants"
else
  bad "role constant missing in devops, cloud or security schema"
fi

if grep -q 'def build_devops_automation' services/ai-runtime/app/agents/devops_engineer.py \
  && grep -q 'def build_cloud_deployment' services/ai-runtime/app/agents/cloud_engineer.py \
  && grep -q 'def build_security_review' services/ai-runtime/app/agents/security_engineer.py \
  && grep -q 'def safe_path' services/ai-runtime/app/agents/delivery_spec.py \
  && grep -q 'validate_devops_automation' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_cloud_deployment' services/ai-runtime/app/agents/executor.py \
  && grep -q 'validate_security_review' services/ai-runtime/app/agents/executor.py; then
  ok "runtime exposes the DevOps, Cloud and Security Engineer baselines, prompts and validators"
else
  bad "runtime devops, cloud or security role wiring missing"
fi

if grep -q 'devops_engineer.build_devops_automation' services/ai-runtime/app/agents/executor.py \
  && grep -q 'devops_engineer.build_prompt' services/ai-runtime/app/agents/executor.py \
  && grep -q 'cloud_engineer.build_cloud_deployment' services/ai-runtime/app/agents/executor.py \
  && grep -q 'cloud_engineer.build_prompt' services/ai-runtime/app/agents/executor.py \
  && grep -q 'security_engineer.build_security_review' services/ai-runtime/app/agents/executor.py \
  && grep -q 'security_engineer.build_prompt' services/ai-runtime/app/agents/executor.py; then
  ok "runtime dispatches DevOps, cloud and security role tasks"
else
  bad "runtime devops, cloud or security dispatch missing"
fi

if grep -q '"devops_engineer"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"cloud_engineer"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"security_engineer"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"devops-automation"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"cloud-deployment"' services/ai-runtime/app/agents/roles.py \
  && grep -q '"security-review"' services/ai-runtime/app/agents/roles.py; then
  ok "runtime role catalog includes the DevOps, Cloud and Security Engineers"
else
  bad "runtime role catalog missing the DevOps, Cloud or Security Engineer"
fi

if grep -q "slug: 'devops-engineer'" apps/api/src/genesis/roster.js \
  && grep -q "capability: 'devops.automation'" apps/api/src/genesis/roster.js \
  && grep -q "outputSchema: 'devops-automation'" apps/api/src/genesis/roster.js \
  && grep -q "slug: 'cloud-engineer'" apps/api/src/genesis/roster.js \
  && grep -q "capability: 'cloud.deployment'" apps/api/src/genesis/roster.js \
  && grep -q "outputSchema: 'cloud-deployment'" apps/api/src/genesis/roster.js \
  && grep -q "slug: 'security-engineer'" apps/api/src/genesis/roster.js \
  && grep -q "capability: 'security.review'" apps/api/src/genesis/roster.js \
  && grep -q "outputSchema: 'security-review'" apps/api/src/genesis/roster.js; then
  ok "GENESIS roster includes the DevOps, Cloud and Security Engineers"
else
  bad "GENESIS roster missing the DevOps, Cloud or Security Engineer"
fi

if grep -q 'validateDevopsAutomation' packages/contracts/src/index.js \
  && grep -q 'validateCloudDeployment' packages/contracts/src/index.js \
  && grep -q 'validateSecurityReview' packages/contracts/src/index.js \
  && grep -q 'validate_devops_automation' services/ai-runtime/app/contracts.py \
  && grep -q 'validate_cloud_deployment' services/ai-runtime/app/contracts.py \
  && grep -q 'validate_security_review' services/ai-runtime/app/contracts.py; then
  ok "DevOps, cloud and security validation exists in JS and Python"
else
  bad "DevOps, cloud or security validation missing"
fi

if grep -q "safePathErrors(data, \[\['files', 'path'\]\]);" packages/contracts/src/index.js \
  && grep -q '_safe_path_errors(data, (("files", "path"),))' services/ai-runtime/app/contracts.py; then
  ok "DevOps, cloud and security file paths reject parent directory segments in JS and Python"
else
  bad "DevOps, cloud or security safe path check missing"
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
  echo "verify-genesis-devops-cloud-security: FAILED"
  exit 1
fi
echo "verify-genesis-devops-cloud-security: PASSED"

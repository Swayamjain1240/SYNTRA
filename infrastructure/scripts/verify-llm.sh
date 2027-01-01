#!/usr/bin/env bash
# Static checks for the SYNTRA LLM Gateway and usage management (CORE-08).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

REQ="services/ai-runtime/requirements.txt"
if [ -f "$REQ" ]; then
  if grep -vE '^\s*(#|$)' "$REQ" | grep -qvE '^[A-Za-z0-9_.-]+==[0-9][A-Za-z0-9.]*$'; then
    bad "requirements.txt has an unpinned or invalid line"
  else
    ok "requirements.txt lines are pinned"
  fi
else
  bad "$REQ missing"
fi

for f in \
  services/ai-runtime/app/llm/__init__.py \
  services/ai-runtime/app/llm/config.py \
  services/ai-runtime/app/llm/redact.py \
  services/ai-runtime/app/llm/provider.py \
  services/ai-runtime/app/llm/gateway.py \
  services/ai-runtime/app/llm/executor.py \
  services/ai-runtime/tests/test_llm_config.py \
  services/ai-runtime/tests/test_llm_provider.py \
  services/ai-runtime/tests/test_llm_gateway.py \
  services/ai-runtime/tests/test_llm_executor.py \
  services/ai-runtime/tests/test_llm_p2_01.py \
  apps/api/src/usage/store.js \
  apps/api/src/usage/service.js \
  apps/api/src/usage/routes.js \
  apps/api/src/usage/index.js \
  infrastructure/database/migrations/0006_llm_usage.sql \
  infrastructure/database/migrations/0018_llm_provider_evaluation.sql \
  tests/integration/usage.integration.test.js \
  docs/architecture/llm-gateway.md \
  docs/architecture/llm-provider-evaluation.md \
  docs/architecture/usage.md \
  docs/decisions/0008-llm-gateway-and-usage.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

# Only the gateway adapter may call a provider endpoint.
if grep -rnE --exclude-dir=__pycache__ '(/chat/completions|api\.openai\.com|bansos\.gratis)' \
  services/ai-runtime/app apps/api/src 2>/dev/null \
  | grep -v '^services/ai-runtime/app/llm/provider.py:' >/tmp/syntra-llm-direct.txt; then
  if [ -s /tmp/syntra-llm-direct.txt ]; then
    bad "provider endpoint referenced outside services/ai-runtime/app/llm/provider.py"
  fi
else
  ok "provider calls live only in the gateway adapter"
fi
rm -f /tmp/syntra-llm-direct.txt

if grep -rnE 'LLM_API_KEY\s*=\s*["'\''][^"'\'']+' services/ai-runtime/app apps/api/src tests services/ai-runtime/tests \
  --exclude='test_llm_config.py' >/dev/null 2>&1; then
  bad "hard-coded LLM_API_KEY value found"
else
  ok "no hard-coded LLM_API_KEY value"
fi

if grep -rnE 'CHANGE_ME' services/ai-runtime/app/llm services/ai-runtime/app/main.py services/ai-runtime/app/server.py \
  apps/api/src/usage apps/api/src/jobs apps/api/src/runtime apps/api/src/runs >/dev/null 2>&1; then
  bad "placeholder secret text found in LLM code"
else
  ok "no CHANGE_ME placeholder in LLM code"
fi

if grep -rnE '(print|console\.(log|error))\(.*(LLM_API_KEY|api_key|Authorization)' services/ai-runtime/app apps/api/src/usage apps/api/src/jobs >/dev/null 2>&1; then
  bad "possible API key logging in gateway or usage code"
else
  ok "no direct API key logging"
fi

if [ -f .env.example ]; then
  for key in LLM_ENABLED LLM_API_KEY LLM_TASK_CLASS_MODELS LLM_MAX_PROMPT_TOKENS \
    LLM_MAX_COMPLETION_TOKENS LLM_WORKSPACE_DAILY_REQUEST_LIMIT LLM_WORKFLOW_DAILY_REQUEST_LIMIT \
    LLM_PROMPT_VERSION LLM_FALLBACK_PROVIDER LLM_FALLBACK_BASE_URL LLM_FALLBACK_MODEL \
    LLM_FALLBACK_API_KEY LLM_WORKFLOW_COST_BUDGET_USD; do
    if grep -q "^${key}=" .env.example; then ok ".env.example defines $key"; else bad ".env.example missing $key"; fi
  done
  if grep -q '^LLM_ENABLED=false$' .env.example; then ok "LLM disabled by default in .env.example"; else bad "LLM_ENABLED must default to false"; fi
  if grep -q '^LLM_API_KEY=$' .env.example; then ok "LLM_API_KEY is empty in .env.example"; else bad "LLM_API_KEY must be empty in .env.example"; fi
  if grep -q '^LLM_FALLBACK_API_KEY=$' .env.example; then ok "LLM_FALLBACK_API_KEY is empty in .env.example"; else bad "LLM_FALLBACK_API_KEY must be empty in .env.example"; fi
  if grep -q '^LLM_FALLBACK_PROVIDER=none$' .env.example; then ok "fallback disabled by default in .env.example"; else bad "LLM_FALLBACK_PROVIDER must default to none"; fi
  if grep -q '^LLM_WORKFLOW_COST_BUDGET_USD=0$' .env.example; then ok "workflow cost budget defaults to 0 (unlimited)"; else bad "LLM_WORKFLOW_COST_BUDGET_USD must default to 0"; fi
else
  bad ".env.example missing"
fi

if grep -q 'prevent_llm_usage_mutation' infrastructure/database/migrations/0006_llm_usage.sql \
  && grep -q 'llm_usage_no_update' infrastructure/database/migrations/0006_llm_usage.sql; then
  ok "llm_usage append-only trigger defined"
else
  bad "llm_usage append-only trigger missing"
fi

if grep -rnE 'INSERT INTO llm_usage' apps/api/src/usage | grep -q 'prompt|response|content'; then
  bad "usage insert must not store prompt or response content"
else
  ok "usage ledger stores no prompt or response content"
fi

if grep -rnE 'UPDATE llm_usage|DELETE FROM llm_usage' apps/api/src >/dev/null 2>&1; then
  bad "usage code must not update or delete ledger rows"
else
  ok "usage code is append-only"
fi

if grep -q 'usage.read' apps/api/src/workspaces/permissions.js; then
  ok "usage.read permission defined"
else
  bad "usage.read permission missing"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-llm: FAILED"
  exit 1
fi
echo "verify-llm: PASSED"

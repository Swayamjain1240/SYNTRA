#!/usr/bin/env bash
# Static checks for the SYNTRA AI runtime and worker foundation (CORE-07).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

REQ="services/ai-runtime/requirements.txt"
if [ -f "$REQ" ]; then
  ok "requirements.txt present"
  if grep -vE '^\s*(#|$)' "$REQ" | grep -qvE '^[A-Za-z0-9_.-]+==[0-9][A-Za-z0-9.]*$'; then
    bad "requirements.txt has an unpinned or invalid line"
  else
    ok "requirements.txt lines are pinned"
  fi
else
  bad "$REQ missing"
fi

for f in \
  services/ai-runtime/app/config.py \
  services/ai-runtime/app/contracts.py \
  services/ai-runtime/app/runtime.py \
  services/ai-runtime/app/main.py \
  services/ai-runtime/app/server.py \
  apps/api/src/runtime/client.js \
  apps/api/src/jobs/store.js \
  apps/api/src/jobs/worker.js \
  apps/api/src/jobs/agent-run-handler.js \
  apps/api/src/jobs/worker-cli.js \
  apps/api/src/runs/store.js \
  apps/api/src/runs/service.js \
  apps/api/src/runs/routes.js \
  tests/integration/runtime.integration.test.js \
  docs/architecture/agent-runtime.md \
  docs/architecture/background-jobs.md \
  docs/decisions/0007-agent-runtime-and-background-jobs.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

if grep -rnE '0\.0\.0\.0' services/ai-runtime/app apps/api/src/jobs apps/api/src/runs apps/api/src/runtime >/dev/null 2>&1; then
  bad "service binds to 0.0.0.0 in runtime/worker code"
else
  ok "no 0.0.0.0 bind in runtime/worker code"
fi

if grep -rnE 'AI_RUNTIME_INTERNAL_TOKEN\s*=\s*["'\''][^"'\'']+' services/ai-runtime/app apps/api/src >/dev/null 2>&1; then
  bad "hard-coded internal token found"
else
  ok "no hard-coded internal token"
fi

if grep -rnE 'CHANGE_ME' services/ai-runtime/app services/ai-runtime/tests apps/api/src/jobs apps/api/src/runs apps/api/src/runtime >/dev/null 2>&1; then
  bad "placeholder secret text found in runtime code or tests"
else
  ok "no CHANGE_ME placeholder in runtime code"
fi

if grep -rnE 'console\.(log|error)\(.*(x-internal-token|AI_RUNTIME_INTERNAL_TOKEN|token\))' apps/api/src/jobs apps/api/src/runtime >/dev/null 2>&1; then
  bad "possible internal token logging in worker/runtime client"
else
  ok "no direct token logging in worker/runtime client"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-runtime: FAILED"
  exit 1
fi
echo "verify-runtime: PASSED"

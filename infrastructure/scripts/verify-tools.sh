#!/usr/bin/env bash
# Static checks for SYNTRA tool registry and execution broker (CORE-11).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  infrastructure/database/migrations/0014_tool_registry.sql \
  apps/api/src/tools/handlers.js \
  apps/api/src/tools/service.js \
  apps/api/src/tools/store.js \
  apps/api/src/tools/routes.js \
  apps/api/src/tools/index.js \
  apps/api/test/tools-service.test.js \
  apps/api/test/tools-routes.test.js \
  tests/integration/tools.integration.test.js \
  docs/architecture/tools.md \
  docs/decisions/0032-tool-registry-and-execution-broker.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

MIG="infrastructure/database/migrations/0014_tool_registry.sql"
if grep -q '^CREATE TABLE tools' "$MIG" \
  && grep -q '^CREATE TABLE tool_executions' "$MIG" \
  && grep -q 'requires_approval' "$MIG" \
  && grep -q 'max_input_bytes integer NOT NULL DEFAULT 4096' "$MIG" \
  && grep -q 'max_output_bytes integer NOT NULL DEFAULT 4096' "$MIG" \
  && grep -q 'timeout_ms integer NOT NULL DEFAULT 1000' "$MIG" \
  && grep -q 'tool_executions_no_update' "$MIG" \
  && grep -q 'FOREIGN KEY (workspace_id, tool_id)' "$MIG"; then
  ok "migration 0014 has tool tables, limits, append-only executions and workspace boundary"
else
  bad "migration 0014 definitions incomplete"
fi

if grep -q "'core.echo'" apps/api/src/tools/handlers.js \
  && grep -q "'core.text.keywords'" apps/api/src/tools/handlers.js \
  && grep -q "'core.text.summary'" apps/api/src/tools/handlers.js \
  && grep -q 'TOOL_HANDLERS' apps/api/src/tools/handlers.js; then
  ok "handler allowlist is defined with bounded deterministic handlers"
else
  bad "handler allowlist missing or incomplete"
fi

for perm in "'tools.read'" "'tools.manage'" "'tools.execute'"; do
  if grep -q "$perm" apps/api/src/workspaces/permissions.js; then
    ok "permission defined: $perm"
  else
    bad "permission missing: $perm"
  fi
done

if grep -q "hasPermission(role, 'tools.execute')" apps/api/src/tools/service.js \
  && grep -q 'canManageDivision(role, tool.division)' apps/api/src/tools/service.js \
  && grep -q 'canReadDivision(role' apps/api/src/tools/service.js \
  && grep -q 'readDivisionsForRole(role)' apps/api/src/tools/service.js; then
  ok "broker checks role permission and division scope"
else
  bad "broker role or division checks missing"
fi

for code in tool_not_allowlisted tool_denied_by_policy tool_not_active agent_not_active \
  agent_division_mismatch approval_required approval_not_approved input_too_large \
  tool_timeout output_too_large; do
  if grep -q "'$code'" apps/api/src/tools/service.js; then
    ok "policy code present: $code"
  else
    bad "policy code missing: $code"
  fi
done

if grep -q 'recordExecution' apps/api/src/tools/service.js \
  && grep -q 'action: '\''tool.execute'\''' apps/api/src/tools/service.js \
  && grep -q 'action: '\''tool.register'\''' apps/api/src/tools/service.js \
  && grep -q 'action: '\''tool.status_change'\''' apps/api/src/tools/service.js; then
  ok "broker records executions and audit rows"
else
  bad "execution or audit recording missing"
fi

if grep -q "createToolRouter" apps/api/src/app.js \
  && grep -q "createToolStore" apps/api/src/server.js \
  && grep -q "createToolService" apps/api/src/server.js; then
  ok "tool routes and service are wired into the API"
else
  bad "tool routes or service wiring missing"
fi

if grep -q 'max_input_bytes' apps/api/src/tools/store.js \
  && grep -q 'INSERT INTO tool_executions' apps/api/src/tools/store.js \
  && grep -q 'INSERT INTO audit_events' apps/api/src/tools/store.js; then
  ok "tool store persists definitions, executions and audit events"
else
  bad "tool store persistence incomplete"
fi

if grep -rnE '0\.0\.0\.0|bansos\.gratis|/chat/completions|child_process|node:fs|process\.env|fetch\(|eval\(|new Function\(|__proto__' apps/api/src/tools >/dev/null 2>&1; then
  bad "tool code has an unsafe bind, provider endpoint, shell, filesystem, env or network call"
else
  ok "no unsafe bind, provider endpoint, shell, filesystem, env or network call in tool code"
fi

if grep -rnE 'metadata:.*\b(input|output|text|content)\b' apps/api/src/tools >/dev/null 2>&1; then
  bad "audit metadata source lines may include tool input or output content"
else
  ok "audit metadata source lines exclude tool input and output content"
fi

if grep -q 'secret-marker' apps/api/test/tools-service.test.js \
  && grep -q 'secret-marker' tests/integration/tools.integration.test.js; then
  ok "tests assert that audit rows exclude tool input content"
else
  bad "audit content exclusion test missing"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-tools: FAILED"
  exit 1
fi
echo "verify-tools: PASSED"

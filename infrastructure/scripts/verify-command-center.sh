#!/usr/bin/env bash
# Static checks for the SYNTRA Command Center, observability and notifications (CORE-10).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  apps/api/src/commands/classifier.js \
  apps/api/src/commands/store.js \
  apps/api/src/commands/store-utils.js \
  apps/api/src/commands/store-reads.js \
  apps/api/src/commands/store-create.js \
  apps/api/src/commands/store-plan.js \
  apps/api/src/commands/store-plan-workflow.js \
  apps/api/src/commands/store-approval.js \
  apps/api/src/commands/store-approval-steps.js \
  apps/api/src/commands/service.js \
  apps/api/src/commands/validation.js \
  apps/api/src/commands/presenters.js \
  apps/api/src/commands/context.js \
  apps/api/src/commands/operations-query.js \
  apps/api/src/commands/operations-approval.js \
  apps/api/src/commands/routes.js \
  apps/api/src/commands/index.js \
  apps/api/src/notifications/store.js \
  apps/api/src/notifications/service.js \
  apps/api/src/notifications/routes.js \
  apps/api/src/notifications/index.js \
  apps/api/src/observability/store.js \
  apps/api/src/observability/service.js \
  apps/api/src/observability/routes.js \
  apps/api/src/observability/metrics.js \
  apps/api/src/observability/index.js \
  infrastructure/database/migrations/0008_command_center_observability.sql \
  apps/api/test/commands-classifier.test.js \
  apps/api/test/commands-service.test.js \
  apps/api/test/commands-routes.test.js \
  apps/api/test/notifications-service.test.js \
  apps/api/test/notifications-routes.test.js \
  apps/api/test/observability-service.test.js \
  apps/api/test/observability-routes.test.js \
  tests/integration/command-center.integration.test.js \
  docs/architecture/command-center.md \
  docs/architecture/observability.md \
  docs/architecture/notifications.md \
  docs/decisions/0010-command-center-observability-notifications.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

if grep -E '^CREATE TABLE (command_requests|command_workflows|command_approvals|notifications)' \
  infrastructure/database/migrations/0008_command_center_observability.sql | wc -l | grep -q '^4$'; then
  ok "migration 0008 defines the four command center and notification tables"
else
  bad "migration 0008 table definitions incomplete"
fi

if grep -q 'command_approvals_final' infrastructure/database/migrations/0008_command_center_observability.sql; then
  ok "migration trigger present: command_approvals_final"
else
  bad "migration trigger missing: command_approvals_final"
fi

if grep -rnE '0\.0\.0\.0' apps/api/src/commands apps/api/src/notifications apps/api/src/observability >/dev/null 2>&1; then
  bad "service binds to 0.0.0.0 in command center code"
else
  ok "no 0.0.0.0 bind in command center code"
fi

for perm in "'commands.read'" "'commands.manage'" "'observability.read'" "'audit.read'" "'notifications.read'" "'notifications.manage'"; do
  if grep -q "$perm" apps/api/src/workspaces/permissions.js; then
    ok "permission defined: $perm"
  else
    bad "permission missing: $perm"
  fi
done

if grep -q 'createCommandRouter' apps/api/src/app.js \
  && grep -q 'createNotificationRouter' apps/api/src/app.js \
  && grep -q 'createObservabilityRouter' apps/api/src/app.js; then
  ok "app.js mounts command, notification and observability routers"
else
  bad "app.js router mounts missing"
fi

if grep -q 'createCommandService' apps/api/src/server.js \
  && grep -q 'createNotificationService' apps/api/src/server.js \
  && grep -q 'createObservabilityService' apps/api/src/server.js; then
  ok "server.js wires command, notification and observability services"
else
  bad "server.js service wiring missing"
fi

if grep -q 'notifyWorkflowFinished' apps/api/src/jobs/workflow-tick-handler.js \
  && grep -q 'checkQuotaAlerts' apps/api/src/jobs/worker-cli.js \
  && grep -q 'notifyManagers' apps/api/src/workflows/service.js; then
  ok "worker and workflow service emit notifications"
else
  bad "notification wiring missing in worker or workflow service"
fi

if grep -rnE 'bansos\.gratis|/chat/completions' apps/api/src/commands apps/api/src/notifications apps/api/src/observability >/dev/null 2>&1; then
  bad "command center code references a model provider endpoint"
else
  ok "no provider endpoint in command center code"
fi

if grep -rnE '(__proto__|eval\(|new Function\()' apps/api/src/commands apps/api/src/notifications apps/api/src/observability >/dev/null 2>&1; then
  bad "unsafe dynamic code pattern in command center code"
else
  ok "no unsafe dynamic code pattern in command center code"
fi

if grep -rnE 'metadata:.*(objective|handoff|decisionNote|decision_note)' apps/api/src/commands apps/api/src/notifications apps/api/src/observability >/dev/null 2>&1; then
  bad "audit metadata may include objective, handoff or decision content"
else
  ok "command center audit metadata source lines exclude content fields"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-command-center: FAILED"
  exit 1
fi
echo "verify-command-center: PASSED"

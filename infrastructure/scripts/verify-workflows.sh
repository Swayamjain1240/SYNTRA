#!/usr/bin/env bash
# Static checks for the SYNTRA orchestrator, workflow engine and memory (CORE-09).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  apps/api/src/workflows/planner.js \
  apps/api/src/workflows/store.js \
  apps/api/src/workflows/service.js \
  apps/api/src/workflows/routes.js \
  apps/api/src/workflows/engine.js \
  apps/api/src/workflows/engine-store.js \
  apps/api/src/workflows/task-builder.js \
  apps/api/src/workflows/index.js \
  apps/api/src/memory/store.js \
  apps/api/src/memory/service.js \
  apps/api/src/memory/routes.js \
  apps/api/src/memory/index.js \
  apps/api/src/jobs/workflow-tick-handler.js \
  infrastructure/database/migrations/0007_workflows_memory.sql \
  apps/api/test/workflow-planner.test.js \
  apps/api/test/workflow-service.test.js \
  apps/api/test/workflow-routes.test.js \
  apps/api/test/workflow-engine.test.js \
  apps/api/test/memory-service.test.js \
  apps/api/test/memory-routes.test.js \
  tests/integration/workflows.integration.test.js \
  docs/architecture/orchestrator.md \
  docs/architecture/memory.md \
  docs/decisions/0009-orchestrator-workflow-engine-and-memory.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

if grep -E '^CREATE TABLE (workflows|workflow_tasks|workflow_task_dependencies|workflow_approvals|workflow_checkpoints|memory_records)' \
  infrastructure/database/migrations/0007_workflows_memory.sql | wc -l | grep -q '^6$'; then
  ok "migration 0007 defines the six workflow and memory tables"
else
  bad "migration 0007 table definitions incomplete"
fi

for trigger in workflow_approvals_final workflow_checkpoints_no_update; do
  if grep -q "$trigger" infrastructure/database/migrations/0007_workflows_memory.sql; then
    ok "migration trigger present: $trigger"
  else
    bad "migration trigger missing: $trigger"
  fi
done

if grep -rnE '0\.0\.0\.0' apps/api/src/workflows apps/api/src/memory apps/api/src/jobs >/dev/null 2>&1; then
  bad "service binds to 0.0.0.0 in workflow/memory code"
else
  ok "no 0.0.0.0 bind in workflow/memory code"
fi

if grep -q 'FROM workflows' apps/api/src/workflows/engine-store.js \
  && grep -q 'FROM workflow_tasks' apps/api/src/workflows/engine-store.js \
  && grep -q 'FROM memory_records' apps/api/src/memory/store.js; then
  ok "workflow and memory state use persisted SQL stores"
else
  bad "workflow or memory store queries missing"
fi

for perm in "'workflows.read'" "'workflows.manage'" "'memory.read'" "'memory.write'"; do
  if grep -q "$perm" apps/api/src/workspaces/permissions.js; then
    ok "permission defined: $perm"
  else
    bad "permission missing: $perm"
  fi
done

if grep -q 'workflow.tick' apps/api/src/jobs/worker-cli.js \
  && grep -q 'createWorkflowTickHandler' apps/api/src/jobs/worker-cli.js; then
  ok "worker handles workflow.tick"
else
  bad "worker wiring for workflow.tick missing"
fi

if grep -q 'WORKFLOW_RETRY_DELAY_MS' .env.example; then
  ok ".env.example defines WORKFLOW_RETRY_DELAY_MS"
else
  bad ".env.example missing WORKFLOW_RETRY_DELAY_MS"
fi

if grep -rnE '(__proto__|eval\(|new Function\()' apps/api/src/workflows apps/api/src/memory >/dev/null 2>&1; then
  bad "unsafe dynamic code pattern in workflow/memory code"
else
  ok "no unsafe dynamic code pattern in workflow/memory code"
fi

if grep -rnE '(content|objective|decision_note)' apps/api/src/workflows/engine-store.js \
  | grep -q 'metadata:' ; then
  bad "workflow audit metadata may include task or memory content"
else
  ok "engine audit metadata has no content fields"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-workflows: FAILED"
  exit 1
fi
echo "verify-workflows: PASSED"

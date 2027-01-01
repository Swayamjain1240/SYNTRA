#!/usr/bin/env bash
# Static checks for the controlled GENESIS project tool set (P2-02).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  services/genesis-sandbox/Dockerfile \
  services/genesis-sandbox/entry.mjs \
  services/genesis-sandbox/project-ops.js \
  apps/api/src/sandbox/project-sandbox.js \
  apps/api/src/sandbox/index.js \
  apps/api/src/tools/handlers.js \
  apps/api/src/tools/service.js \
  apps/api/test/genesis-sandbox.test.js \
  apps/api/test/project-ops.test.js \
  apps/api/test/project-tools.test.js \
  infrastructure/database/migrations/0019_genesis_project_tools.sql \
  infrastructure/scripts/build-genesis-sandbox.sh \
  infrastructure/scripts/verify-genesis-tools.sh \
  docs/architecture/genesis-tools.md \
  docs/decisions/0040-controlled-genesis-tool-set.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

DOCKERFILE="services/genesis-sandbox/Dockerfile"
if grep -q '^FROM node:22-bookworm' "$DOCKERFILE" \
  && grep -q '^USER 1000:1000' "$DOCKERFILE" \
  && grep -q 'COPY --chown=root:root services/genesis-sandbox/project-ops.js /app/project-ops.js' "$DOCKERFILE" \
  && grep -q 'ENTRYPOINT \["node", "/app/entry.mjs"\]' "$DOCKERFILE" \
  && ! grep -qE 'npm install|apt-get|curl |wget ' "$DOCKERFILE"; then
  ok "GENESIS sandbox image is minimal, non-root and read-only by mount policy"
else
  bad "GENESIS sandbox Dockerfile hardening incomplete"
fi

RUNNER="apps/api/src/sandbox/project-sandbox.js"
for flag in "'-i'," "'--network', 'none'" "'--cap-drop', 'ALL'" "'--security-opt', 'no-new-privileges:true'" "'--read-only'" "'--user', '1000:1000'" "'--cpus'" "'--memory'" "'--memory-swap'" "'--pids-limit'" "'--ulimit'" "'--tmpfs'" "'--mount', \`type=volume,source=\${volume},target=/workspace\`"; do
  if grep -Fq "$flag" "$RUNNER"; then
    ok "runner sets $flag"
  else
    bad "runner missing $flag"
  fi
done

if grep -nE "'--privileged'|--volume|--env-file|--env'|docker\.sock|/var/run" "$RUNNER" | grep -v "forbidden" >/dev/null 2>&1; then
  bad "runner references a privileged, host bind, env or host socket option"
else
  ok "runner has no privileged, host bind, env-file or host socket option"
fi

if grep -q 'setTimeout' "$RUNNER" \
  && grep -q "sandbox_unavailable" "$RUNNER" \
  && grep -q "sandbox_timeout" "$RUNNER" \
  && grep -q "createHash('sha256')" "$RUNNER" \
  && grep -q 'maxStdoutBytes' "$RUNNER" \
  && grep -q 'safeCleanup' "$RUNNER"; then
  ok "runner enforces host timeout, cleanup, output cap and result hash validation"
else
  bad "runner host-side limits or validation missing"
fi

OPS="services/genesis-sandbox/project-ops.js"
for token in "path_outside_project" "command_not_allowlisted" "file_too_large" "PROJECT_OP_LIMITS" "shell: false" "spawnSync" "git.commit" "check.static" "check.dependencies"; do
  if grep -Fq "$token" "$OPS"; then
    ok "project ops contains $token"
  else
    bad "project ops missing $token"
  fi
done
if grep -q 'ALLOWED_COMMANDS' "$OPS" \
  && grep -q "'node', 'npm', 'git'" "$OPS" \
  && grep -q 'isSymbolicLink' "$OPS" \
  && grep -q 'startsWith(absRoot + path.sep)' "$OPS"; then
  ok "project ops enforces command allowlist and workspace path boundary"
else
  bad "project ops path or command boundary incomplete"
fi
if grep -qE "fetch\(|https?://|npm (install|audit|publish)|curl |wget " "$OPS" >/dev/null 2>&1; then
  bad "project ops uses network or package install"
else
  ok "project ops has no network or package install"
fi

HANDLERS="apps/api/src/tools/handlers.js"
for handler in \
  "'genesis.project.file.list'" \
  "'genesis.project.file.read'" \
  "'genesis.project.file.write'" \
  "'genesis.project.terminal.exec'" \
  "'genesis.project.git.status'" \
  "'genesis.project.git.diff'" \
  "'genesis.project.git.commit'" \
  "'genesis.project.check.test'" \
  "'genesis.project.check.static'" \
  "'genesis.project.check.dependencies'"; do
  if grep -Fq "$handler" "$HANDLERS"; then
    ok "project handler present: $handler"
  else
    bad "project handler missing: $handler"
  fi
done
if grep -q 'PROJECT_HANDLER_POLICIES' "$HANDLERS" \
  && grep -q 'requiresApproval: true' "$HANDLERS" \
  && grep -q 'PolicyError' "$HANDLERS"; then
  ok "project handlers declare approval rules and policy errors"
else
  bad "project handler policies incomplete"
fi

SERVICE="apps/api/src/tools/service.js"
for code in invalid_project project_archived path_outside_project command_not_allowlisted sandbox_unavailable approval_required; do
  if grep -q "'$code'" "$SERVICE" "$HANDLERS"; then
    ok "policy code present: $code"
  else
    bad "policy code missing: $code"
  fi
done
if grep -q 'projectId' "$SERVICE" \
  && grep -q "getProject" "$SERVICE" \
  && grep -q "handlerPolicy.requiresApproval" "$SERVICE"; then
  ok "broker enforces project boundary and approval policy"
else
  bad "broker project checks incomplete"
fi

if grep -q 'project_id' apps/api/src/tools/store.js \
  && grep -q 'getProject' apps/api/src/tools/store.js \
  && grep -q 'tool_executions_genesis_project_fk' infrastructure/database/migrations/0019_genesis_project_tools.sql \
  && grep -q 'project_id IS NULL OR division' infrastructure/database/migrations/0019_genesis_project_tools.sql; then
  ok "migration and store record project attribution for tool executions"
else
  bad "project attribution migration or store missing"
fi

if grep -q 'createProjectSandbox' apps/api/src/server.js \
  && grep -q 'createToolHandlers' apps/api/src/server.js \
  && grep -q 'GENESIS_SANDBOX_IMAGE=syntra-genesis-sandbox:local' .env.example \
  && grep -q 'GENESIS_SANDBOX_TIMEOUT_MS=5000' .env.example; then
  ok "server wires the sandbox and env example documents the settings"
else
  bad "server wiring or env example settings missing"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-genesis-tools: FAILED"
  exit 1
fi
echo "verify-genesis-tools: PASSED"

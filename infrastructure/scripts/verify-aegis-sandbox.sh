#!/usr/bin/env bash
# Static checks for SYNTRA AEGIS evidence parser container sandbox runner (AEG-12).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  services/aegis-sandbox/Dockerfile \
  services/aegis-sandbox/entry.mjs \
  apps/api/src/aegis/container-sandbox.js \
  apps/api/test/aegis-container-sandbox.test.js \
  infrastructure/scripts/build-aegis-sandbox.sh \
  infrastructure/scripts/verify-aegis-sandbox.sh \
  docs/architecture/aegis-container-sandbox.md \
  docs/decisions/0037-aegis-container-sandbox-runner.md \
  .dockerignore; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

DOCKERFILE="services/aegis-sandbox/Dockerfile"
if grep -q '^FROM node:22-bookworm' "$DOCKERFILE" \
  && grep -q '^USER 1000:1000' "$DOCKERFILE" \
  && grep -q 'COPY --chown=root:root apps/api/src/aegis/evidence-sandbox.js /app/evidence-sandbox.js' "$DOCKERFILE" \
  && grep -q 'ENTRYPOINT \["node", "/app/entry.mjs"\]' "$DOCKERFILE" \
  && ! grep -qE 'npm install|apt-get|curl |wget ' "$DOCKERFILE"; then
  ok "sandbox image is minimal, read-only by mount policy and runs as non-root 1000"
else
  bad "sandbox Dockerfile hardening incomplete"
fi

RUNNER="apps/api/src/aegis/container-sandbox.js"
for flag in "'-i'," "'--network', 'none'" "'--cap-drop', 'ALL'" "'--security-opt', 'no-new-privileges:true'" "'--read-only'" "'--user', '1000:1000'" "'--cpus'" "'--memory'" "'--memory-swap'" "'--pids-limit'" "'--ulimit'" "'--tmpfs'"; do
  if grep -Fq "$flag" "$RUNNER"; then
    ok "runner sets $flag"
  else
    bad "runner missing $flag"
  fi
done

if grep -nE "'--privileged'|--volume|--mount|--env-file|docker\.sock|/var/run" "$RUNNER" | grep -v "forbidden" >/dev/null 2>&1; then
  bad "runner references a privileged, mount, env or host socket option"
else
  ok "runner has no privileged, volume, env-file or host socket option"
fi

if grep -q 'setTimeout' "$RUNNER" \
  && grep -q "sandbox_unavailable" "$RUNNER" \
  && grep -q "analysis_timeout" "$RUNNER" \
  && grep -q "createHash('sha256')" "$RUNNER" \
  && grep -q 'maxStdoutBytes' "$RUNNER"; then
  ok "runner enforces host timeout, cleanup, output cap and result hash validation"
else
  bad "runner host-side limits or validation missing"
fi

if grep -q 'createContainerEvidenceSandbox' apps/api/src/aegis/service.js \
  && grep -q 'sandboxRunner' apps/api/src/aegis/operations-analysis.js \
  && grep -q 'await analyze(' apps/api/src/aegis/store-analysis.js \
  && grep -q 'AEGIS_SANDBOX_MODE' apps/api/src/server.js; then
  ok "parse route defaults to the container runner with an explicit in-process option"
else
  bad "container runner wiring to parse route missing"
fi

if grep -q 'AEGIS_SANDBOX_MODE=container' .env.example \
  && grep -q 'AEGIS_SANDBOX_IMAGE=syntra-aegis-sandbox:local' .env.example \
  && grep -q 'AEGIS_SANDBOX_TIMEOUT_MS=5000' .env.example; then
  ok "env example documents sandbox mode, image and timeout"
else
  bad "env example sandbox settings missing"
fi

if grep -q 'docker build --pull=false' infrastructure/scripts/build-aegis-sandbox.sh; then
  ok "build script uses the local base image and does not pull"
else
  bad "build script may pull from the network"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-aegis-sandbox: FAILED"
  exit 1
fi
echo "verify-aegis-sandbox: PASSED"

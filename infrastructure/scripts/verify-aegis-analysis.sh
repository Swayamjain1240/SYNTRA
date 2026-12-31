#!/usr/bin/env bash
# Static checks for SYNTRA AEGIS evidence parsing and sandbox baseline (AEG-11).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  apps/api/src/aegis/evidence-sandbox.js \
  apps/api/src/aegis/store-analysis.js \
  apps/api/src/aegis/operations-analysis.js \
  apps/api/test/aegis-evidence-analysis.test.js \
  tests/integration/aegis-analysis.integration.test.js \
  infrastructure/database/migrations/0016_aegis_evidence_analysis.sql \
  docs/architecture/aegis-evidence-analysis.md \
  docs/decisions/0036-aegis-evidence-parsing-sandbox-baseline.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

MIG="infrastructure/database/migrations/0016_aegis_evidence_analysis.sql"
if grep -q '^CREATE TABLE aegis_evidence_analyses' "$MIG" \
  && grep -q 'octet_length(result::text) <= 12288' "$MIG" \
  && grep -q 'FOREIGN KEY (workspace_id, investigation_id, evidence_id)' "$MIG" \
  && grep -q 'guard_aegis_evidence_analyses_update' "$MIG"; then
  ok "migration 0016 has bounded immutable analyses and composite evidence boundary"
else
  bad "migration 0016 definitions incomplete"
fi

if grep -q 'maxInputBytes: 12288' apps/api/src/aegis/evidence-sandbox.js \
  && grep -q 'timeoutMs: 250' apps/api/src/aegis/evidence-sandbox.js \
  && grep -q 'maxOutputBytes: 12288' apps/api/src/aegis/evidence-sandbox.js \
  && grep -q 'analysis_timeout' apps/api/src/aegis/evidence-sandbox.js \
  && grep -q 'unsupported_evidence_format' apps/api/src/aegis/evidence-sandbox.js; then
  ok "sandbox has input, time, output and format bounds"
else
  bad "sandbox bounds or format checks missing"
fi

if grep -rnE "node:fs|node:child_process|node:net|node:http|node:https|node:worker_threads|require\(|eval\(|new Function|process\.env|fetch\(" \
  apps/api/src/aegis/evidence-sandbox.js apps/api/src/aegis/operations-analysis.js apps/api/src/aegis/store-analysis.js >/dev/null 2>&1; then
  bad "analysis code references filesystem, network, process, environment or dynamic code"
else
  ok "analysis code has no filesystem, network, process, environment or dynamic code path"
fi

if grep -q 'evidence_integrity_failed' apps/api/src/aegis/store-analysis.js \
  && grep -q 'authorization_required' apps/api/src/aegis/store-analysis.js \
  && grep -q 'scope_not_defined' apps/api/src/aegis/store-analysis.js \
  && grep -q 'Buffer.from(content)' apps/api/src/aegis/store-analysis.js; then
  ok "analysis re-checks integrity, authorization and scope and uses an evidence copy"
else
  bad "analysis integrity or readiness checks missing"
fi

if grep -q "'/:investigationId/evidence/:evidenceId/parse'" apps/api/src/aegis/routes.js \
  && grep -q "'/:investigationId/evidence/:evidenceId/analyses'" apps/api/src/aegis/routes.js \
  && grep -q 'createAnalysisOperations' apps/api/src/aegis/service.js \
  && grep -q 'createAnalysisOperations' apps/api/src/aegis/service.js; then
  ok "evidence parse and analyses endpoints are wired"
else
  bad "evidence parse or analyses wiring missing"
fi

if grep -q "action: 'evidence.analyze'" apps/api/src/aegis/operations-analysis.js \
  && grep -q 'resultSha256' apps/api/src/aegis/operations-analysis.js \
  && ! grep -q 'content' apps/api/src/aegis/operations-analysis.js; then
  ok "analysis audit stores bounded metadata only"
else
  bad "analysis audit metadata boundary incomplete"
fi

if grep -rnE '0\.0\.0\.0' apps/api/src/aegis >/dev/null 2>&1; then
  bad "AEGIS code binds to 0.0.0.0"
else
  ok "no 0.0.0.0 bind in aegis code"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-aegis-analysis: FAILED"
  exit 1
fi
echo "verify-aegis-analysis: PASSED"

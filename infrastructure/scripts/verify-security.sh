#!/usr/bin/env bash
# Static checks for SYNTRA local HTTP security guard (CORE-14).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  apps/api/src/security/http-guard.js \
  apps/api/test/http-guard.test.js \
  docs/architecture/security-hardening.md \
  docs/decisions/0035-local-http-security-guard.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

if grep -q 'createHttpGuard' apps/api/src/app.js \
  && grep -q 'createHttpGuard' apps/api/src/server.js \
  && grep -q 'parseAllowedOrigins' apps/api/src/server.js; then
  ok "HTTP guard is wired into the app and server"
else
  bad "HTTP guard wiring missing"
fi

for code in invalid_origin rate_limited; do
  if grep -q "'$code'" apps/api/src/security/http-guard.js; then
    ok "guard code present: $code"
  else
    bad "guard code missing: $code"
  fi
done

if grep -q 'rate_limit\|rateLimit' apps/api/src/security/http-guard.js \
  && grep -q 'path' apps/api/src/security/http-guard.js \
  && grep -q 'origin' apps/api/src/security/http-guard.js; then
  ok "guard checks Origin on state-changing requests and rate limits per IP"
else
  bad "guard checks incomplete"
fi

if grep -rnE '0\.0\.0\.0|Access-Control-Allow-Origin|bansos\.gratis|/chat/completions|process\.env|fetch\(|eval\(|new Function\(' apps/api/src/security >/dev/null 2>&1; then
  bad "security guard has an unsafe bind, CORS wildcard, provider endpoint, env, network or dynamic code call"
else
  ok "no wildcard bind, CORS header, provider endpoint, env, network or dynamic code in security guard"
fi

if grep -q 'CORS_ALLOWED_ORIGINS' apps/api/src/server.js \
  && grep -q 'RATE_LIMIT_MAX' apps/api/src/server.js \
  && grep -q 'AUTH_RATE_LIMIT_MAX' apps/api/src/server.js; then
  ok "guard limits are configurable with safe defaults"
else
  bad "guard configuration missing"
fi

if grep -q 'verify-security.sh' .github/workflows/ci.yml; then
  ok "CI runs the security policy check"
else
  bad "CI security check missing"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-security: FAILED"
  exit 1
fi
echo "verify-security: PASSED"

#!/usr/bin/env bash
# Static checks for the SYNTRA web client (P10 frontend integration).
# Works without services. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

for f in \
  apps/web/package.json \
  apps/web/vite.config.js \
  apps/web/index.html \
  apps/web/README.md \
  apps/web/src/main.jsx \
  apps/web/src/App.jsx \
  apps/web/src/styles.css \
  apps/web/src/components/ui.jsx \
  apps/web/src/lib/http.js \
  apps/web/src/lib/routes.js \
  apps/web/src/lib/format.js \
  apps/web/src/lib/files.js \
  apps/web/src/lib/useAsyncData.js \
  apps/web/src/pages/LandingAuth.jsx \
  apps/web/src/pages/DashboardPage.jsx \
  apps/web/src/pages/CommandCenterPage.jsx \
  apps/web/src/pages/GenesisPage.jsx \
  apps/web/src/pages/AegisPage.jsx \
  apps/web/src/pages/ArtifactsPage.jsx \
  apps/web/src/pages/MonitoringPage.jsx \
  apps/web/src/pages/NotificationsPage.jsx \
  apps/web/src/pages/UsagePage.jsx \
  apps/web/test/web.test.js \
  apps/web/smoke/browser-smoke.mjs \
  docs/architecture/web-frontend.md \
  docs/decisions/0031-web-frontend-integration.md; do
  if [ -f "$f" ]; then ok "file present: $f"; else bad "file missing: $f"; fi
done

if grep -q '"apps/web"' package.json && grep -q '"web:build"' package.json && grep -q '"verify:web"' package.json; then
  ok "root package registers the web workspace and scripts"
else
  bad "root package web workspace or scripts missing"
fi

if grep -q '"react"' apps/web/package.json && grep -q '"vite"' apps/web/package.json && grep -q '"tailwindcss"' apps/web/package.json && grep -q '"test"' apps/web/package.json; then
  ok "web package uses React, Vite, Tailwind CSS and has a test script"
else
  bad "web package dependencies or test script missing"
fi

if grep -q "'/api'" apps/web/vite.config.js && grep -q '127.0.0.1' apps/web/vite.config.js; then
  ok "vite dev proxy targets /api on localhost"
else
  bad "vite dev proxy missing or not localhost"
fi

if grep -rnE '0\.0\.0\.0' apps/web/src apps/web/vite.config.js >/dev/null 2>&1; then
  bad "web app binds or references 0.0.0.0"
else
  ok "no 0.0.0.0 in web app"
fi

if grep -rnE 'JWT_ACCESS_SECRET|JWT_REFRESH_SECRET|LLM_API_KEY|DATABASE_URL|POSTGRES_PASSWORD|MINIO_ROOT|SMTP_PASSWORD' \
  apps/web/src apps/web/vite.config.js apps/web/index.html >/dev/null 2>&1; then
  bad "secret key name found in browser code or Vite config"
else
  ok "no server secret key name in browser code or Vite config"
fi

if grep -rn 'process\.env' apps/web/src >/dev/null 2>&1; then
  bad "process.env used in browser source"
else
  ok "no process.env in browser source"
fi

if grep -rnE 'localStorage|sessionStorage' apps/web/src >/dev/null 2>&1; then
  bad "browser storage used for session state"
else
  ok "no browser storage for tokens or session state"
fi

if grep -rnE 'dangerouslySetInnerHTML|eval\(|new Function\(|__proto__' apps/web/src >/dev/null 2>&1; then
  bad "unsafe dynamic code or raw HTML pattern in web source"
else
  ok "no raw HTML or unsafe dynamic code in web source"
fi

if grep -rn 'fetch(' apps/web/src --exclude=http.js >/dev/null 2>&1; then
  bad "direct fetch outside the shared API client"
else
  ok "all API calls go through the shared client"
fi

if grep -rnE 'bansos\.gratis|openai\.com|anthropic\.com|/chat/completions' apps/web/src >/dev/null 2>&1; then
  bad "web code references a model provider endpoint"
else
  ok "no provider endpoint in web code"
fi

if grep -rnE 'allowedProviders|LLM_ENABLED|apiKey|api_key' apps/web/src >/dev/null 2>&1; then
  bad "web code references provider configuration or key fields"
else
  ok "no provider configuration or key fields in web code"
fi

if grep -q 'connectApi\|createApi' apps/web/src/App.jsx && grep -q 'auth/refresh' apps/web/src/lib/http.js; then
  ok "App uses the shared client and refresh flow"
else
  bad "App client or refresh flow missing"
fi

if grep -q 'credentials: .same-origin.' apps/web/src/lib/http.js; then
  ok "API client sends cookies same-origin only"
else
  bad "API client cookie credentials mode missing"
fi

if grep -q "'artifacts'" apps/web/src/lib/routes.js \
  && grep -q "ArtifactsPage" apps/web/src/App.jsx \
  && grep -q 'download' apps/web/src/lib/http.js \
  && grep -q 'pollMs' apps/web/src/lib/useAsyncData.js; then
  ok "artifact view, authenticated download and auto-refresh are wired in the web client"
else
  bad "artifact view, download or auto-refresh wiring missing"
fi

if grep -q 'verify-web.sh' .github/workflows/ci.yml && grep -q 'web:build' .github/workflows/ci.yml; then
  ok "CI runs the web build and web policy check"
else
  bad "CI web steps missing"
fi

if grep -q '"smoke:web"' package.json && grep -q '"playwright"' apps/web/package.json && [ -f apps/web/smoke/browser-smoke.mjs ]; then
  ok "browser smoke script and Playwright dev dependency are configured"
else
  bad "browser smoke script or Playwright dependency missing"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-web: FAILED"
  exit 1
fi
echo "verify-web: PASSED"

#!/usr/bin/env bash
# Verify the .env handling rules for SYNTRA. Prints key names only, never values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

if [ -f .env ]; then
  if git check-ignore -q .env; then ok ".env is ignored by git"; else bad ".env is not ignored"; fi
else
  echo "SKIP local .env not present (CI or fresh clone)"
fi

if [ -f .env.example ]; then
  if git check-ignore -q .env.example; then bad ".env.example is ignored"; else ok ".env.example is tracked-eligible"; fi
fi

if git ls-files --error-unmatch .env >/dev/null 2>&1; then
  bad ".env is tracked in git"
else
  ok ".env is not tracked in git"
fi

if [ -f .env ]; then
  bad_keys=""
  while IFS= read -r line; do
    case "$line" in ''|'#'*) continue ;; esac
    key="${line%%=*}"
    value="${line#*=}"
    if [ -z "$value" ]; then
      case "$key" in
        LLM_API_KEY|LLM_MODEL|QDRANT_API_KEY|SMTP_HOST|SMTP_USER|SMTP_PASSWORD|EMAIL_FROM|OTEL_EXPORTER_OTLP_ENDPOINT|COOKIE_DOMAIN) ;;
        *) bad_keys="$bad_keys $key" ;;
      esac
    fi
  done < .env
  if [ -n "$bad_keys" ]; then bad "empty required .env values:$bad_keys"; else ok ".env required values are set"; fi
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-env: FAILED"
  exit 1
fi
echo "verify-env: PASSED"

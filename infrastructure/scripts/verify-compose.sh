#!/usr/bin/env bash
# Static and parser checks for docker-compose.yml (Phase 1 / CORE-02).
# Works without a running Docker daemon. Never prints secret values.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

COMPOSE="docker-compose.yml"
fail=0
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; fail=1; }

[ -f "$COMPOSE" ] || { echo "FAIL $COMPOSE missing"; exit 1; }

for service in postgres redis qdrant minio minio-init; do
  if grep -qE "^  ${service}:" "$COMPOSE"; then ok "service ${service} defined"; else bad "service ${service} missing"; fi
done

health_checks="$(grep -cE '^    healthcheck:' "$COMPOSE" || true)"
if [ "$health_checks" -ge 4 ]; then ok "healthchecks defined: ${health_checks}"; else bad "expected >= 4 healthchecks, found ${health_checks}"; fi

for volume in postgres_data redis_data qdrant_data minio_data; do
  if grep -qE "^  ${volume}:$" "$COMPOSE"; then ok "named volume ${volume}"; else bad "named volume ${volume} missing"; fi
done

if grep -qE '^      - "[0-9]+:[0-9]+"' "$COMPOSE"; then
  bad "a port is published on all interfaces (must start with 127.0.0.1:)"
else
  ok "all published ports bind to 127.0.0.1"
fi

if grep -qE 'image: .*:latest' "$COMPOSE"; then bad "an image uses the :latest tag"; else ok "no image uses :latest"; fi

digests="$(grep -cE '^    image: .+@sha256:[0-9a-f]{64}$' "$COMPOSE" || true)"
if [ "$digests" -ge 5 ]; then ok "service images pinned by digest: ${digests}"; else bad "expected >= 5 images pinned by digest, found ${digests}"; fi

limits="$(grep -cE '^    mem_limit: ' "$COMPOSE" || true)"
if [ "$limits" -ge 5 ]; then ok "memory limits defined: ${limits}"; else bad "expected >= 5 mem_limit entries, found ${limits}"; fi

cpus="$(grep -cE '^    cpus: ' "$COMPOSE" || true)"
if [ "$cpus" -ge 5 ]; then ok "CPU limits defined: ${cpus}"; else bad "expected >= 5 cpus entries, found ${cpus}"; fi

if grep -q 'maxmemory-policy noeviction' "$COMPOSE"; then ok "redis has a bounded memory policy"; else bad "redis maxmemory policy missing"; fi

if grep -qE '/var/run/docker.sock' "$COMPOSE"; then bad "host Docker socket is mounted"; else ok "no host Docker socket mount"; fi

if grep -qE '^\s+- "\$\{[A-Z_]+:?' "$COMPOSE" && grep -qE '\$\{[A-Z_]+:?' "$COMPOSE"; then
  ok "compose interpolates .env variables"
fi

if [ -f .env ]; then
  if docker compose --env-file .env -f "$COMPOSE" config -q 2>/dev/null; then
    ok "docker compose config valid with local .env"
  else
    bad "docker compose config failed with local .env (message suppressed to avoid secret echo)"
  fi
elif docker compose --env-file .env.example -f "$COMPOSE" config -q >/dev/null 2>&1; then
  ok "docker compose config valid with .env.example"
else
  bad "docker compose config failed (check docker compose availability and .env keys)"
fi

if [ "$fail" -ne 0 ]; then
  echo "verify-compose: FAILED"
  exit 1
fi
echo "verify-compose: PASSED"

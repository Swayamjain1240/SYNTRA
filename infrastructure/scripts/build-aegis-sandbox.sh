#!/usr/bin/env bash
# Build the local AEGIS evidence parser sandbox image (AEG-12).
# Uses the local node:22-bookworm image by default to stay zero-budget/offline.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

IMAGE="${AEGIS_SANDBOX_IMAGE:-syntra-aegis-sandbox:local}"

if ! docker image inspect node:22-bookworm >/dev/null 2>&1; then
  echo "FAIL base image node:22-bookworm is not present locally. Pull it once, then rerun." >&2
  exit 1
fi

docker build --pull=false -t "$IMAGE" -f services/aegis-sandbox/Dockerfile .
docker image inspect "$IMAGE" --format 'OK   image built: {{.RepoTags}} {{.Id}}' >/dev/null
echo "OK   image built: $IMAGE"

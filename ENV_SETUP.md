# SYNTRA local environment setup

## Files
- `.env`: local-only values, including generated development secrets. Do not commit or share it.
- `.env.example`: safe template for another developer. Commit this file, never `.env`.
- `.gitignore`: excludes `.env`, dependencies, local volumes, caches and build output.

## Important connection-string distinction
- `DATABASE_URL`, `REDIS_URL`, `QDRANT_URL`, `MINIO_ENDPOINT` use Docker Compose service hostnames.
- `*_LOCAL` values are for running the API/AI process directly on your host machine.
- Do not use `localhost` from inside a container to reach another Compose service.

## Current intentional defaults
- LLM is disabled (`LLM_ENABLED=false`, `LLM_PROVIDER=none`). The BANSOS endpoint is recorded for later evaluation, but no API key is included.
- SMTP is disabled. Add provider credentials only when implementing email/OTP.
- Qdrant API key is blank for local-only development. Do not expose this setup to an untrusted network.
- Cookie security is set for localhost HTTP development only. Production requires HTTPS and secure cookies.
- MinIO credentials and signing secrets in `.env` are generated local development values, not production credentials.

## Before starting implementation
1. Keep `.env` in the repository root.
2. Confirm `.env` is ignored: `git check-ignore -v .env`.
3. Check that `.env.example` is not ignored: `git check-ignore -v .env.example` should return no ignore rule.
4. Use the correct host or container connection strings for the process location.
5. Never paste `.env` contents into chat, issue trackers, logs, or commits.
6. When adding a new integration, add its variable names and safe placeholders to `.env.example`; add real credentials only to the local `.env`.

## Still to be decided before writing Compose
The exact Compose health checks, persistent volume paths, service versions, and app-specific environment variable loading will be finalized with the infrastructure phase. This bundle intentionally does not invent those implementation details.

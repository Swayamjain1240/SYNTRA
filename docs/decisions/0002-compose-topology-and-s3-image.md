# ADR 0002 — Local Compose Topology and S3-Compatible Image Substitution

| Field | Value |
|---|---|
| Date | 2026-12-23 |
| Status | Accepted for Phase 1 / CORE-02 |
| Related | ADR 0001, `docker-compose.yml`, `infrastructure/docker/README.md` |

## Context

The technical baseline names PostgreSQL, Redis, Qdrant and MinIO as the local data stores. On 2026-12-23 the following was confirmed:

- `minio/minio` and `minio/mc` return HTTP 404 on Docker Hub. MinIO stopped publishing community binaries and archived its repository in 2026.
- `quay.io/minio/minio` requires authentication. `quay.io/minio/aistor/minio` is the commercial AIStor product, not the zero-budget community baseline.
- The `.env` contract uses `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `MINIO_ENDPOINT=http://minio:9000`, `MINIO_CONSOLE_URL=http://localhost:9001`, buckets `syntra-artifacts` and `syntra-uploads`.
- Host port numbers for the data services were not yet named in `.env`.

## Decision

1. **Keep the service name and env contract `minio`.** Use `docker.io/pgsty/silo:RELEASE.2026-12-16T00-00-00Z`, a maintained MinIO-compatible fork (S3 API, `MINIO_*` variables, ports 9000/9001, console, same `/data` layout, bundled `mcli` client).
2. **Pin every image tag:** `postgres:16-alpine`, `redis:7-alpine`, `qdrant/qdrant:v1.21.0`, `docker.io/pgsty/silo:RELEASE.2026-12-16T00-00-00Z`.
3. **Publish host ports on `127.0.0.1` only**, with optional `*_PORT` keys in `.env.example` and defaults in Compose.
4. **Named volumes** only: `postgres_data`, `redis_data`, `qdrant_data`, `minio_data`.
5. **Health checks** for all four services. Qdrant uses `bash /dev/tcp` (no curl in image); Silo uses `silo healthcheck ready`.
6. **Bucket init:** one-shot `minio-init` service runs `mcli mb --ignore-existing` for both buckets after `minio` is healthy.
7. **Fail closed:** Compose requires `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD` through `${VAR:?...}`.
8. **Trade-off:** Silo is a community fork, not the original vendor. It is the closest drop-in among the pullable options. Re-evaluate in the object-storage/artifact subpart if a vendor-supported path is approved.

## Confirmation — 2026-12-23

- The stack ran with Silo `RELEASE.2026-12-16T00-00-00Z` (see `docs/DUCK_REVIEW.md` section 9.6). The health check passed. `mcli mb --ignore-existing` created both buckets. An object put and list worked. A restart kept the bucket and the object.
- Alternatives checked on 2026-12-23: RustFS 1.0.7 (Apache-2.0), SeaweedFS 4.57 (Apache-2.0, S3 on port 8333) and Garage 2.6.0 (AGPL-3.0, no bucket policies). Each needs port or config changes.
- **Decision kept: stay with Silo.** It keeps the `MINIO_*` contract, ports 9000/9001 and the `/data` layout, so no application code changes.
- Re-check this decision only if Silo maintenance stops or the AGPL-3.0 license becomes a problem.

## Consequences

- No code change is needed later: the app still talks S3 to `minio:9000` with the `MINIO_*` keys.
- Data written by the old MinIO image is compatible with Silo.
- `QDRANT_API_KEY` stays empty for local only. Do not expose Qdrant beyond loopback without setting it.
- Dropping the named volumes (`docker compose down -v`) deletes local data.

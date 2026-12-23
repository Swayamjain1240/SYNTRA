# Docker — Local Infrastructure (CORE-02)

`docker-compose.yml` at the repository root starts the four local data services and one bucket-init job. It reads the root `.env`.

## Services

| Service | Image | Host bind (127.0.0.1) | Container port | Named volume |
|---|---|---|---|---|
| `postgres` | `postgres:16-alpine` | `${POSTGRES_PORT:-5432}` | 5432 | `postgres_data` → `/var/lib/postgresql/data` |
| `redis` | `redis:7-alpine` | `${REDIS_PORT:-6379}` | 6379 | `redis_data` → `/data` |
| `qdrant` | `qdrant/qdrant:v1.21.0` | `${QDRANT_HTTP_PORT:-6333}`, `${QDRANT_GRPC_PORT:-6334}` | 6333, 6334 | `qdrant_data` → `/qdrant/storage` |
| `minio` | `docker.io/pgsty/silo:RELEASE.2026-12-16T00-00-00Z` | `${MINIO_PORT:-9000}`, `${MINIO_CONSOLE_PORT:-9001}` | 9000, 9001 | `minio_data` → `/data` |
| `minio-init` | same as `minio` | none | — | one-shot: creates `${MINIO_BUCKET_ARTIFACTS}` and `${MINIO_BUCKET_UPLOADS}` |

## Health checks

- `postgres`: `pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"`.
- `redis`: `REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli ping` must return PONG.
- `qdrant`: `bash -c ':> /dev/tcp/127.0.0.1/6333'`. The image has no curl or wget.
- `minio`: `silo healthcheck ready` (native probe).

## Image note (deviation)

MinIO removed its community Docker images from Docker Hub in September 2026 (`minio/minio` and `minio/mc` return 404; quay.io requires auth). This stack uses **Silo** (`docker.io/pgsty/silo`), a maintained MinIO-compatible fork: same `MINIO_*` variables, same ports 9000/9001, same S3 API, same `/data` layout, and it bundles `mcli`. The Compose service and env key names stay `minio`. See ADR 0002.

## Usage

```bash
docker compose up -d              # start all services and create buckets
docker compose ps                 # check health status
docker compose logs -f postgres   # follow one service
docker compose down               # stop, keep named volumes
docker compose down -v            # stop AND delete local data volumes
```

## Resource limits and image digests (CORE-03 hardening)

| Service | `cpus` | `mem_limit` | Digest pinned |
|---|---|---|---|
| `postgres` | 1.0 | 512m | `postgres:16-alpine@sha256:38fc304a...` |
| `redis` | 0.5 | 384m | `redis:7-alpine@sha256:7f7d30b7...` |
| `qdrant` | 1.0 | 512m | `qdrant/qdrant:v1.21.0@sha256:2cbc4543...` |
| `minio` | 1.0 | 512m | `docker.io/pgsty/silo:RELEASE.2026-12-16T00-00-00Z@sha256:e4c99e23...` |
| `minio-init` | 0.5 | 128m | same Silo digest |

- Redis command adds `--maxmemory 256mb --maxmemory-policy noeviction`. Writes fail when memory is full instead of silently dropping queue or cache data. The container limit leaves headroom above 256 MB.
- Full digests are in `docker-compose.yml`. `verify-compose.sh` checks limits and digests.
- After an image update, pull the new tag, read the new digest and update the file.

## Rules

- Every published port binds to `127.0.0.1`.
- `.env` is read by Compose from the repository root; never commit it.
- Inside containers use service hostnames (`postgres`, `redis`, `qdrant`, `minio`). On the host use `*_LOCAL` values from `.env`.
- Required secrets fail closed: Compose stops if `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `MINIO_ROOT_USER` or `MINIO_ROOT_PASSWORD` is missing.
- `QDRANT_API_KEY` is empty in local `.env`, so Qdrant has no auth. Keep the port on loopback only.
- No host Docker socket mount. `no-new-privileges` is set on every service. Logs rotate at 10 MB × 3 files.

## Check

```bash
bash infrastructure/scripts/verify-compose.sh
```

# Docker (planned)

`docker-compose.yml` is added in CORE-02 after service versions, health checks and volume paths are fixed.

Compose rules already agreed:
- Use service hostnames inside containers (`postgres`, `redis`, `qdrant`, `minio`, `ai-runtime`); never `localhost`.
- Do not pass host Docker socket.
- Non-root containers, bounded resources, no secret mounts into untrusted jobs.

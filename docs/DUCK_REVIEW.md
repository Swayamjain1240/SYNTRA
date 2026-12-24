# SYNTRA — DUCK Review

> **Purpose:** A mandatory engineering checkpoint for reviewing each major SYNTRA phase against the approved requirements, system design, architecture, security controls, and implementation evidence.

DUCK is the project's review rule. It is not an acronym. A phase must not be marked complete merely because its code has been written or a happy-path demo works.

---

## 1. Review Outcomes

Every review must classify findings under these four headings:

| Category | Meaning |
|---|---|
| **ON TRACK** | Requirements are implemented correctly and supported by evidence. |
| **MISSING** | Required components, tests, documentation, or controls are not implemented. |
| **RISKS / DEVIATIONS** | Security weaknesses, architectural problems, unapproved scope changes, or reliability concerns. |
| **NEXT ACTIONS** | Specific corrective work, with paths, owners, and acceptance criteria where possible. |

Each review ends with exactly one decision:

- **CONTINUE** — the phase meets its exit criteria; work may proceed.
- **FIX** — defects or missing requirements must be addressed before proceeding.
- **RE-SCOPE** — a deliberate change to requirements or architecture is proposed and must be documented and approved.

A review may record a decision to CONTINUE with explicitly accepted, non-blocking risks. Critical security, data-integrity, authorization, or unresolved dependency failures must not be waived casually.

## 2. Review Metadata

Copy this section for each major phase review.

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | _[P# and name]_ |
| Review date | _[YYYY-MM-DD]_ |
| Reviewed commit | _[full or short SHA]_ |
| Reviewer | _[name / role]_ |
| Source-of-truth documents | _[document names and versions]_ |
| Review status | _[Draft / Final]_ |

## 3. Required Review

### 3.1 ON TRACK

List only items verified against code, tests, configuration, or other concrete evidence.

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| _[Requirement]_ | _[Evidence]_ | _[Pass / Partial]_ |

### 3.2 MISSING

Record every required item that is absent, incomplete, or not yet verified.

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| _[Item]_ | _[Why it matters]_ | _[Action]_ | _[Yes / No]_ |

### 3.3 RISKS / DEVIATIONS

Include security, privacy, reliability, scalability, maintainability, architecture, dependency, and scope risks.

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| _[Risk]_ | _[Critical / High / Medium / Low]_ | _[Evidence]_ | _[Action]_ |

### 3.4 NEXT ACTIONS

Actions must be specific and verifiable. Avoid vague tasks such as “improve security.”

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| _[P0-P3]_ | _[Action]_ | _[Path]_ | _[Observable result]_ |

## 4. Phase Exit Gate

Before a phase can be marked complete, verify all applicable items:

- [ ] Phase scope matches the approved requirements and architecture.
- [ ] Required functionality is implemented; planned work is not represented as complete.
- [ ] Unit, integration, and relevant end-to-end tests pass.
- [ ] Security and authorization requirements are tested.
- [ ] Error handling, timeouts, retries, and failure paths are reviewed where applicable.
- [ ] Data handling, secrets, logs, and access boundaries are reviewed.
- [ ] API, schema, workflow, and agent contracts are documented and versioned where applicable.
- [ ] No unresolved critical or high-severity issue is being silently carried forward.
- [ ] Documentation and operational instructions are updated.
- [ ] Git diff and repository status have been reviewed.
- [ ] A focused Git commit has been created; push when the project owner is ready.
- [ ] Review findings and the final decision are recorded below.

Not every checkbox applies to every phase. Mark non-applicable items as N/A in the review record and explain why.

## 5. Security Review Lens

Apply the relevant controls to every phase that introduces data access, tools, agents, execution, or external integrations.

- **Identity and access:** authentication, resource-level authorization, workspace isolation, role boundaries, and least privilege.
- **Secrets:** no credentials in source control, frontend bundles, prompts, logs, or untrusted execution environments.
- **Agent/tool safety:** explicit tool allowlists, validated arguments, schema-checked outputs, bounded permissions, and prompt-injection defenses.
- **Execution isolation:** non-root containers, CPU/memory/disk/time limits, restricted network egress, and no host Docker socket exposure.
- **Data protection:** classification, minimization, retention, provenance, and access control for artifacts and investigation evidence.
- **Auditability:** traceable user actions, agent actions, approvals, tool calls, and consequential changes.
- **Human control:** approval gates for production deployment, active security testing, containment, remediation, and other consequential operations.
- **Provider review:** privacy, retention, terms, model availability, rate limits, failure behavior, and data-sharing suitability.

For AEGIS, verify authorization and a clearly defined assessment scope before any active testing. Do not treat public availability of a target as authorization.

## 6. Git Checkpoint

At the end of each major phase:

1. Inspect the working tree with `git status`.
2. Review the exact diff and stage only intended source, tests, and documentation.
3. Confirm that secrets, .env files, raw data/evidence, virtual environments, caches, and generated build artifacts are excluded.
4. Create a focused commit with a meaningful message.
5. Push when ready, then record the resulting commit SHA in the review metadata.

Example safe review commands:

```bash
git status --short
git diff --check
git diff
```

Do not use a broad staging command without first checking the working tree and ignore rules.

## 7. Current Baseline Review — Documentation Bootstrap

**Review date:** 2026-12-22  
**Reviewed commit:** `ca8a3a1d3c9fd044ede62847c22162599013e965`  
**Scope:** Initial GitHub repository documentation only.

### ON TRACK

- [x] Public project README created.
- [x] Three-part product concept documented: GENESIS, AEGIS, and SYNTRA CORE.
- [x] Initial local-first technology direction and experimental provider caveats documented.
- [x] Defensive-use boundaries and human approval expectations documented.
- [x] DUCK review procedure and phase-gate template established.

### MISSING

- [ ] Application source code and executable services.
- [ ] Automated tests and CI workflow.
- [ ] Authentication, authorization, and workspace isolation.
- [ ] Agent registry, runtime, orchestration, and durable task execution.
- [ ] LLM Gateway implementation and provider validation.
- [ ] GENESIS and AEGIS workflows.
- [ ] Security testing, observability, and deployment validation.

### RISKS / DEVIATIONS

- The repository is at a documentation-bootstrap stage; README architecture and roadmap content are design intent, not implementation evidence.
- The proposed technology stack and provider integration still require dependency selection, compatibility checks, and security validation.
- The experimental LLM provider must not receive sensitive information or real AEGIS evidence before a formal provider review.
- No production-readiness, performance, or security-effectiveness claim is currently supported by this documentation-only baseline.

### NEXT ACTIONS

1. Approve and version the requirements, system design, and technical architecture as the project source of truth.
2. Establish the local development environment and secure repository conventions.
3. Implement and test authentication, authorization, and workspace boundaries before exposing agent tools.
4. Build shared CORE services in small, testable increments.
5. Record a new DUCK review at the end of each major phase.

### Final Decision

**CONTINUE** — continue with the next planned foundation phase. This decision applies only to the documentation bootstrap; it does not approve any application feature, provider, security assessment, or production deployment.

---

## 8. Phase 1 / CORE-01 Review — Repository, Docs Baseline and Shared .env Loading

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P1 / CORE-01 — repository, project structure and development environment |
| Review date | 2026-12-23 |
| Reviewed commit | `83c8f6d` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01..04 v1.1 PDFs (`docs/source/`), `FOLDER_STRUCTURE.txt`, `ENV_SETUP.md` |
| Review status | Final |

### 8.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Docs baseline exists | `docs/architecture/overview.md`, `docs/security/SECURITY_BASELINE.md`, `docs/runbooks/local-development.md`, `docs/requirements/README.md`, `docs/decisions/0001-repository-layout-and-environment.md` | Pass |
| Repository skeleton matches `FOLDER_STRUCTURE.txt` | `apps/`, `services/ai-runtime/`, `packages/`, `infrastructure/`, `tests/`, `.github/workflows/` in `83c8f6d` | Pass |
| `.env` stays untracked | `git check-ignore -v .env` → `.gitignore:2:.env`; `verify-env.sh` → `.env is ignored`, `.env is not tracked` | Pass |
| `.env.example` stays committed | `verify-env.sh` → `.env.example is tracked-eligible`; no `CHANGE_ME` in `.env` | Pass |
| Shared Node `.env` loader | `packages/shared-config/src/{parse,root,load,config}.js`; 12 tests pass (`npm test`) | Pass |
| Process environment wins over file | `packages/shared-config/test/load.test.js` | Pass |
| Bad `.env` input fails closed | `test/parse.test.js` rejects line without `=` and bad keys | Pass |
| Non-secret typed config | `readConfig()` returns frozen object; secrets only via `getSecret()`; `config.test.js` | Pass |
| Python runtime reads the same root `.env` | `services/ai-runtime/app/env.py`; 5 Python unit tests pass | Pass |
| API skeleton starts and answers | `curl 127.0.0.1:4000/health` → `{"status":"ok","app":"SYNTRA","env":"local"}`; 66 keys loaded; `/nope` → 404 | Pass |
| API binds to localhost only | `apps/api/src/server.js` — HOST = `127.0.0.1` | Pass |
| No secrets in responses or errors | `apps/api/test/health.test.js`; error messages name keys only | Pass |
| CI workflow present | `.github/workflows/ci.yml` — Node tests, Python tests, `verify-env.sh`, `permissions: contents: read` | Pass |
| Layout and roadmap conflict recorded | ADR 0001 — accepted layout, roadmap labels, 60-commit target | Pass |

### 8.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| `docker-compose.yml` and local services | PostgreSQL, Redis, Qdrant, MinIO not startable yet | Build in CORE-02 after service versions, health checks and volume paths are fixed | No (next subpart) |
| Frontend scaffold (`apps/web`) | React + Vite not created | Planned for roadmap P10; placeholder README only | No |
| FastAPI app for `services/ai-runtime` | Only the `.env` loader exists | Add in CORE-07 with pinned `requirements.txt` | No |
| Requirements text extraction to Markdown | Full traceability from FR/NFR to tests | Add in a later CORE-01 follow-up or P2 | No |
| Full 60-item security constitution | Only the Phase 1 rules are written | Add in P2 / CORE-04 | No |
| Python typed config | Python has only the `.env` loader, no `readConfig` equivalent | Add when the FastAPI app starts (CORE-07) | No |
| Lint/format tooling | No ESLint/Ruff yet | Select in CORE-02 and add to CI | No |

### 8.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Local `.env` contains generated secrets on disk | Medium | `.env` has 7 non-placeholder secret values | Keep ignored and untracked; rotate before any shared or hosted use; never print values |
| Local-only cookie setting | Medium | `.env`: `COOKIE_SECURE=false`, `COOKIE_DOMAIN=` empty | Must switch to HTTPS + secure cookies for any non-local deployment; note in runbook |
| Experimental LLM provider untested | Medium | `LLM_ENABLED=false`, `LLM_PROVIDER=none`, no key | Stays off until CORE-08 provider review; no data may be sent before that |
| Node and Python `.env` parsers can drift | Medium | `packages/shared-config/src/parse.js` vs `services/ai-runtime/app/env.py` | Add shared test vectors for both parsers in CORE-02 |
| CI workflow not yet run on GitHub | Low | Workflow exists only locally; not pushed yet | Push both commits and confirm the workflow run |
| PDF files committed as binaries | Low | `docs/source/*.pdf` (~157 KB) | Accepted; they are the approved source of truth |
| Windows CRLF normalization warnings | Low | `git commit` warnings: LF will be replaced by CRLF | Candidate for `.gitattributes` in CORE-02 |
| No `.env` values in repo, but README lists defaults | Low | `README.md` and docs show flags, not secret values | Keep it that way; DUCK checks on each phase |

### 8.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Push both CORE-01 commits to `origin/main` and confirm CI passes on GitHub | `main` | Push succeeds; Actions run is green |
| P0 | Start CORE-02: Compose topology for PostgreSQL, Redis, Qdrant, MinIO with health checks and named volumes | `docker-compose.yml`, `infrastructure/docker/` | `docker compose config` valid; services reachable on localhost ports from `.env` |
| P1 | Add shared `.env` parser test vectors used by Node and Python | `packages/shared-config/test/`, `services/ai-runtime/tests/` | Same input set passes in both runtimes |
| P1 | Add `.gitattributes` for consistent line endings | `.gitattributes` | No CRLF warnings on commit |
| P2 | Add lint/format tooling to CI | `package.json`, `.github/workflows/ci.yml` | CI runs lint with zero errors |
| P2 | Extract FR/NFR list from PDFs into `docs/requirements/` | `docs/requirements/` | Each requirement has an ID and phase owner |

### 8.5 Final Decision

**CONTINUE** — Phase 1 / CORE-01 meets its scope: docs baseline, folder skeleton, shared `.env` loading with tests, and an API health skeleton. No critical or high-severity issue blocks CORE-02. Cookie security, the disabled LLM provider and local secrets remain tracked risks for later phases.

---

## 9. Phase 1 / CORE-02 Review — Local Compose Topology

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P1 / CORE-02 — infrastructure and environment configuration |
| Review date | 2026-12-23 |
| Reviewed commit | `285614b` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | `docs/source/SYNTRA_04_Technical_Architecture_v1.1.pdf`, `ENV_SETUP.md`, ADR 0001, ADR 0002 |
| Review status | Final (runtime check passed 2026-12-23 — see 9.6) |

### 9.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Compose file with four data services plus bucket init | `docker-compose.yml`: `postgres`, `redis`, `qdrant`, `minio`, `minio-init`; `verify-compose.sh` PASSED | Pass |
| Compose syntax and interpolation valid | `docker compose --env-file .env config -q` → exit 0; `config --services` lists 5 services | Pass |
| Hostnames match `.env` | `DATABASE_URL` host `postgres:5432`, `REDIS_URL` host `redis:6379`, `QDRANT_URL` host `qdrant:6333`, `MINIO_ENDPOINT` host `minio:9000`, console 9001 | Pass |
| Ports come from `.env` | Compose uses `${POSTGRES_PORT:-5432}`, `${REDIS_PORT:-6379}`, `${QDRANT_HTTP_PORT:-6333}`, `${QDRANT_GRPC_PORT:-6334}`, `${MINIO_PORT:-9000}`, `${MINIO_CONSOLE_PORT:-9001}`; keys added to `.env.example` and local `.env` | Pass |
| No public network exposure | All ports bind `127.0.0.1`; `verify-compose.sh` checks this | Pass |
| Named volumes for durable data | `postgres_data`, `redis_data`, `qdrant_data`, `minio_data` | Pass |
| Health checks | 4 health checks: `pg_isready`, `redis-cli ping` with `REDISCLI_AUTH`, Qdrant `bash /dev/tcp`, Silo `silo healthcheck ready` | Pass (runtime, see 9.6) |
| Required secrets fail closed | `docker compose --env-file /dev/null config -q` → exit 1 with key names only | Pass |
| Images pinned (no `:latest`) | `postgres:16-alpine`, `redis:7-alpine`, `qdrant/qdrant:v1.21.0`, `docker.io/pgsty/silo:RELEASE.2026-12-16T00-00-00Z`; tags confirmed on Docker Hub API | Pass |
| Buckets created on start | `minio-init` runs `mcli mb --ignore-existing` for `syntra-artifacts` and `syntra-uploads` after `minio` is healthy | Pass (runtime, see 9.6) |
| `.env` stays untracked | `git status` clean after commit 1; `.env` ignored; `verify-env.sh` PASSED | Pass |
| Existing tests still pass | `npm test` → 12 + 3 pass, 0 fail | Pass |
| Docs and decision record | ADR 0002, `infrastructure/docker/README.md`, `docs/runbooks/local-development.md`, `docs/architecture/overview.md` | Pass |
| CI includes compose check | `.github/workflows/ci.yml` runs `verify-compose.sh`; `npm run verify:compose` added | Pass (pushed, run not yet observed) |
| No host Docker socket | Checked by `verify-compose.sh` | Pass |

### 9.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Resource limits | No CPU/memory limits on services | Add `mem_limit` / `cpus` in a CORE-02 follow-up | No |
| Digest pinning | Tags pinned, digests not pinned | Add image digests once the stack has run once | No |
| Backup and restore runbook | Named volumes have no documented backup test | Add runbook and one restore test | No |
| Redis memory policy | No `maxmemory` / eviction policy set | Set local policy in the follow-up | No |
| CI run confirmation | Workflow not observed on GitHub after this push | Check the Actions tab | No |
| `.gitattributes` | CRLF warnings still appear on each commit | Add in a later housekeeping commit | No |

### 9.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| S3 image is Silo, not MinIO | Medium | `minio/minio` and `minio/mc` return HTTP 404 on Docker Hub; quay.io requires auth; ADR 0002 | Accepted: same `MINIO_*` contract, ports, S3 API and `/data` layout; pinned tag; re-evaluate in the artifacts subpart |
| Host port clash on Windows | Medium | The host has a PostgreSQL 18 service on 5432 and another Docker project on 5433 and 6379. When 6379 was taken, `syntra-redis` started healthy but got no host port, and Docker showed no error for that container | Local `.env` uses `POSTGRES_PORT=5434` and `REDIS_PORT=6380`; the runbook now documents the check |
| `REDIS_PASSWORD` was printed in a tool log during this work | Medium | Local tool output during a grep of `REDIS_URL` | Local-only value; rotate `REDIS_PASSWORD` in `.env` before sharing logs or any non-local use |
| Object-storage credentials appear in container environment | Low | `MC_HOST_syntra` and `MINIO_ROOT_PASSWORD` inside local containers | Local dev only; visible with `docker inspect`; never use these credentials outside loopback |
| Bucket init depends on URL-safe credentials | Low | `MC_HOST_syntra` uses user:password in a URL; current values verified URL-safe | If the password is rotated to include special characters, switch init to `mcli alias set` |
| Qdrant has no API key locally | Low | `QDRANT_API_KEY` is empty | Port stays on 127.0.0.1; set a key before any shared use |
| Qdrant and Silo probes | Low | Upstream commands were confirmed at runtime on 2026-12-23 | Closed — see 9.6 |
| Local secrets and `COOKIE_SECURE=false` | Medium | Carried from CORE-01 | Unchanged; rotate and harden before any shared deployment |

### 9.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start Docker Desktop and run the stack | `docker-compose.yml` | Done 2026-12-23 — see 9.6 |
| P0 | Run one S3 write/read and a Qdrant `/readyz` call | Local runtime | Done 2026-12-23: object put and list worked; authenticated object read is left to CORE-03 — see 9.6 |
| P1 | Add memory/CPU limits to the four services | `docker-compose.yml` | `verify-compose.sh` PASSED; limits visible in `docker compose config` |
| P1 | Rotate `REDIS_PASSWORD` locally and restart | `.env` only | `redis-cli` auth works with new value; `verify-env.sh` PASSED |
| P1 | Pin images by digest after first pull | `docker-compose.yml` | All four images use `@sha256:` digests |
| P2 | Add backup/restore runbook and test | `docs/runbooks/` | One volume backed up and restored |
| P2 | Add `.gitattributes` to stop CRLF warnings | `.gitattributes` | No CRLF warnings on commit |

### 9.5 Final Decision

**CONTINUE** — configuration, security policy and fail-closed checks pass. The runtime check ran on 2026-12-23 and passed (see 9.6). The P0 runtime items are closed. Remaining items are non-blocking follow-ups.

---

### 9.6 Runtime Verification — 2026-12-23

Docker Desktop was off at the first review. It was started on 2026-12-23, and the stack was run with the root `.env`.

| Step | Check | Result |
|---|---|---|
| Daemon | Docker Desktop start | Up in 10 s, engine 29.8.2 |
| First `docker compose up -d` | Start all services | Failed: host port 5432 is in use by the local PostgreSQL 18 service `postgresql-x64-18` |
| Port check | `netstat -ano` | 5433 and 6379 are held by another Compose project (not SYNTRA); it was not touched |
| Local `.env` change | `POSTGRES_PORT=5434`, `REDIS_PORT=6380` | Only the local `.env` changed; `.env.example` keeps the default ports |
| Second `docker compose up -d` | Start all services | Exit 0; 4 services healthy; `minio-init` exit 0 |
| PostgreSQL | `psql` query, restart, host port | Database `syntra`, PostgreSQL 16.16; test row survived restart; 127.0.0.1:5434 open |
| Redis | `redis-cli ping`, restart, no-auth call | `PONG` with password; `NOAUTH` without password (in network and on 127.0.0.1:6380); key survived restart |
| Qdrant | `/readyz`, `/collections`, create collection, restart | 200 and `all shards are ready`; test collection survived restart; gRPC 6334 open |
| Object storage (Silo) | Health, console, anonymous bucket call | `/minio/health/live` 200; console on 9001 returns 200; anonymous `GET /syntra-artifacts/` returns 403 |
| Buckets and objects | `mcli ls`, put and list, restart, rerun `minio-init` | `syntra-artifacts/` and `syntra-uploads/` exist; test object survived restart; second init run exit 0 (idempotent) |
| Exposure | `netstat -ano` for all published ports | All six ports listen on 127.0.0.1 only; no non-loopback entry |
| Volumes | `docker volume ls` | `syntra_postgres_data`, `syntra_redis_data`, `syntra_qdrant_data`, `syntra_minio_data` |

Test data (Redis key, PostgreSQL table, Qdrant collection, test object) was removed after the checks. The stack stays up for CORE-03.

Closed from 9.2 and 9.3: runtime start, health check probes, bucket init, and the Qdrant and Silo probe checks.

Still not proven (non-blocking):

- Default ports 5432 and 6379 from `.env.example` are not tested on this host, because of the clash above.
- Start after a reboot or a Docker Desktop restart is not tested.
- No application is connected to the services yet. No load test, resource limit, or backup/restore test.
- Qdrant has no API key. Loopback is the only control, and auth was not tested.
- Authenticated S3 object read and full S3 client compatibility (SDK, presigned URLs) are left to CORE-03.
- The CI run on GitHub is still not observed.

---

## 10. Phase 1 / CORE-03 Review — Database Architecture and Data Management

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P1 / CORE-03 — database architecture and data management |
| Review date | 2026-12-23 |
| Reviewed commit | `1bbad3f` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_04 v1.1 §3, §5, §6, §9, §11; SYNTRA_01 v1.1; ADR 0001–0003 |
| Review status | Final |

### 10.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Database architecture and data rules documented | `docs/architecture/database.md`, ADR 0003, `infrastructure/database/README.md` | Pass |
| SQL migration runner with checksum and lock | `packages/database/src/migrations.js`; unit tests in `packages/database/test/migrations.test.js` | Pass |
| Foundation schema | `infrastructure/database/migrations/0001_control_plane_foundation.sql`: `workspaces`, `users`, `workspace_members`, `audit_events`; runtime applied | Pass |
| Migration applied at runtime | `npm run db:migrate` → `applied 0001_control_plane_foundation.sql`; `db:status` → `1 applied, 0 pending, 0 drift`; 5 tables in `public` | Pass |
| Migration rerun is idempotent | Second `npm run db:migrate` → `0 applied, 1 already applied` | Pass |
| Checksum drift fails closed | Unit test: applied file with different checksum rejects before `BEGIN` | Pass |
| Audit trail is append-only | Integration test: `UPDATE audit_events` rejects with `append-only`; trigger `audit_events_no_update` present after restore | Pass |
| Audit history protects workspace delete | Integration test: `DELETE FROM workspaces` rejects with error `23503` | Pass |
| Connection pool is bounded | `packages/database/src/pool.js`: `max 10`, 15 s statement timeout, 5 s connect timeout, `application_name` | Pass |
| Connection URL selection and masking | `packages/database/src/url.js`; 5 URL tests; CLI prints `syntra@localhost:5434/syntra` only | Pass |
| Local `.env` URLs match the local ports | `DATABASE_URL_LOCAL` → `localhost:5434`, `REDIS_URL_LOCAL` → `localhost:6380`; CLI connected to 5434 | Pass |
| Unit tests | `npm test`: database 13, shared-config 12, api 3, 0 fail | Pass |
| Live integration test | `npm run test:integration:db`: 1 pass, 0 fail; test rows rolled back; no leftover workspace | Pass |
| Static security and policy check | `npm run verify:database` PASSED; step added to `.github/workflows/ci.yml` | Pass |
| Backup and restore tested | `docs/runbooks/backup-restore.md`: 8720-byte dump; restore into `syntra_restore_test` gave 5 tables, marker rows 0, `schema_migrations` 1, trigger present; scratch DB dropped, marker row deleted | Pass |
| CORE-02 follow-up: CPU and memory limits | `docker-compose.yml`: `cpus` and `mem_limit` on all 5 services; `docker inspect` shows memory and NanoCpus; `verify-compose.sh` PASSED | Pass |
| CORE-02 follow-up: Redis memory policy | `--maxmemory 256mb --maxmemory-policy noeviction`; `CONFIG GET` returns `268435456` and `noeviction` | Pass |
| CORE-02 follow-up: digest pinning | 5 image lines use `@sha256:`; `verify-compose.sh` PASSED | Pass |
| CORE-02 follow-up: rotate `REDIS_PASSWORD` locally | New 40-char alphanumeric value in local `.env` only; after restart: `PONG` with auth, `NOAUTH` without auth | Pass |
| CORE-02 follow-up: `.gitattributes` | Added `* text=auto eol=lf` and binary rules | Pass |
| CORE-02 follow-up: authenticated S3 read and presigned URL | Signed `mcli cat` returned the test body; anonymous GET 403; presigned URL GET 200 with same body; test object removed | Pass |
| Stack healthy after recreate | 4 services healthy on 127.0.0.1 ports (5434, 6380, 6333/6334, 9000/9001); `minio-init` exit 0; Qdrant `/readyz` 200 | Pass |
| CI includes database check | `.github/workflows/ci.yml` | Pass (pushed, run not yet observed) |

### 10.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Least-privilege database role | The local `syntra` user is the container superuser | Add an application role with limited grants before any shared use | No |
| Prisma / typed query layer | PDF 04 §3 names Prisma; deferred by ADR 0003 | Decide when domain queries grow | No |
| Retention periods and purge procedure | SRS says finalize retention before deployment | Needs SRS decision and a reviewed purge path that keeps the audit rules | No |
| Backups for object storage, Qdrant and Redis | Runbook covers PostgreSQL only | Add backup and restore coverage per store | No |
| Restore after `docker compose down -v` | Whole-volume restore not tested | Add a test | No |
| CI run confirmation | Workflow not observed on GitHub after this push | Check the Actions tab | No |
| Requirements text extraction to Markdown | Carried from CORE-01 | Add in a later step | No |
| Lint and format tooling | No ESLint or Ruff yet | Add in a later housekeeping change | No |

### 10.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| ORM deviation: Prisma is not used | Medium | ADR 0003; README technology row updated | Accepted for CORE-03. SQL migrations plus `pg` need no engine download and work with `npm ci --ignore-scripts`. Re-evaluate before the query layer grows |
| `REDIS_PASSWORD` printed again in a local tool log | Medium | Tool output while reading local `.env` URL lines during CORE-03 | Rotated to a new local-only value in `.env` on 2026-12-23; auth verified after restart. Mask `redis://:***@` before printing URL lines |
| Local DB user is a superuser | Medium | Compose `POSTGRES_USER=syntra` | Loopback only for now; least-privilege application role before shared use |
| Backup files are plain SQL and not encrypted | Low | `infrastructure/scripts/db-backup.sh` writes to gitignored `backups/` | Local only; never commit. Test dump was removed |
| Audit rows block workspace and user delete | Low | `ON DELETE RESTRICT` in migration 0001 | Intentional. Retention purge must be designed and reviewed, not ad hoc |
| No backups for Qdrant, object storage or Redis | Medium | Backup runbook scope | Acceptable for local development; add before any real data |
| Test fixtures contain the string `local-secret` | Low | `packages/database/test/*.js` | Placeholder text only, not real credentials |
| Local secrets and `COOKIE_SECURE=false` | Medium | Carried from CORE-01 | Unchanged; rotate and harden before any shared deployment |
| Host port clashes | Medium | Carried from CORE-02 | Local `.env` uses 5434 and 6380; runbook has the fix steps |

### 10.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start CORE-04: authentication, sessions and user management | new migration `0002_...`, `apps/api` | Password hashing (Argon2id or bcrypt), session and refresh rotation, tests; `users` extended in a new migration without editing 0001 |
| P1 | Add a least-privilege application database role | migration, Compose, runbook | App role has limited grants; migration and tests pass with it |
| P1 | Check the GitHub Actions run | `.github/workflows/ci.yml` | Node, Python, verify-env, verify-compose and verify-database steps are green |
| P2 | Add backup coverage for object storage and Qdrant | `docs/runbooks/` | One restore test per store |
| P2 | Decide retention periods and purge procedure | `docs/requirements/`, migration or script | Written retention rule and a reviewed purge that respects the audit trail |
| P3 | Re-evaluate Prisma or another typed query layer | ADR 0003 | Decision recorded before large query growth |

### 10.5 Final Decision

**CONTINUE** — Phase 1 / CORE-03 meets its scope: database architecture is documented, the migration runner and pool are implemented and tested, the foundation schema is applied and verified at runtime, backup and restore is tested, and the CORE-02 follow-ups are closed. No critical or high-severity issue blocks CORE-04. The ORM deviation and the local-only security posture stay tracked.

---

## 11. Phase 1 / CORE-04 Review — Authentication, Sessions and User Management

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P1 / CORE-04 — authentication, sessions and user management |
| Review date | 2026-12-23 |
| Reviewed commit | `fe0fb3b` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-01, NFR-01, NFR-08, §9, §11; SYNTRA_04 v1.1; ADR 0003, ADR 0004 |
| Review status | Final |
| Scope note | FR-01 is partly delivered: register, login/logout and sessions are done. Email verification and recovery need email delivery, which SRS §11 defers. Google OAuth is optional and deferred. |

### 11.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Extend users with a new migration, do not edit 0001 | `infrastructure/database/migrations/0002_auth_sessions.sql` adds `password_hash`, `password_changed_at`, `email_verified_at`, `last_login_at`, `failed_login_count`, `locked_until` and the `sessions` table | Pass |
| Migration applied and idempotent at runtime | `db:status` showed 1 applied / 1 pending; `db:migrate` applied 0002; second run `0 applied, 2 already applied`; final `2 applied, 0 pending, 0 drift` | Pass |
| Password hashing with Argon2id | `apps/api/src/auth/passwords.js`: 19 MiB, 2 passes, 1 lane; hash starts with `$argon2id$`; salt makes each hash unique; live DB `users.password_hash` starts with `$argon2id$` and does not contain the password | Pass |
| Password policy | 12–128 characters, whitespace-only rejected, no forced classes; unit tests and live `400 password_too_short` | Pass |
| Register, login, logout, me, logout-all endpoints | `apps/api/src/auth/routes.js`: `/api/auth/register`, `/login`, `/refresh`, `/logout`, `/me`, `/logout-all` | Pass |
| Short-lived access token | JWT HS256, 15m (`JWT_ACCESS_TTL`), claims `sub`, `typ=access`, `iss`, `aud`; unit test checks expiry at 901 s; access token cannot act as refresh token and the reverse | Pass |
| Refresh rotation | `/refresh` returns a new cookie and a new access token; old session row revoked, new row links `rotated_from_session_id`; live test checks 2 rows and the link | Pass |
| Reuse detection and family revocation | Presenting an old refresh token returns `401 invalid_token`, writes `auth.refresh` denied `token_reuse`, and the new token is also rejected (family revoked) | Pass |
| Refresh token storage | Only SHA-256 hash stored in `sessions.refresh_token_hash`; live test matches hash of cookie value; refresh token never in JSON body | Pass |
| Refresh cookie flags | HttpOnly, `Path=/api/auth`, `SameSite=Lax`, `Max-Age=604800`, no `Secure` locally, no `Domain` for localhost; unit test covers `Secure`, `SameSite=Strict`, custom domain | Pass |
| Login lockout | 4 wrong passwords give `401 invalid_credentials`; 5th gives `429 account_locked` with `Retry-After`; correct password while locked also `429`; `locked_until` set in DB; unlock then correct login works | Pass |
| Disabled account | Correct password on disabled account gives `403 account_disabled`; existing access token gets `401` on `/me` | Pass |
| Unknown email and wrong password look the same | Both return `401 invalid_credentials`; dummy Argon2 verify equalises time; live and unit tests | Pass |
| Logout and logout-all | `/logout` gives `204`, clears cookie (`Expires=Thu, 01 Jan 1970`), old refresh cookie rejected; `/logout-all` revokes all sessions of the user | Pass |
| Audit events without PII or secrets | Live test checks `auth.register:ok`, `auth.login:ok`, `auth.login:denied`, `auth.refresh:denied`, `auth.logout:ok`, `auth.logout_all:ok`; metadata has no email, no password, no token (`eyJ`) | Pass |
| Error handling hides internals | Unit test: unexpected error returns `{ error: 'internal_error' }` and no error text; malformed JSON `400 invalid_json`; oversized body `413 payload_too_large`; `x-powered-by` off | Pass |
| Cookie config parsing | `COOKIE_SAME_SITE` validated (`strict`/`lax`/`none`, default `lax`), `COOKIE_DOMAIN` trimmed; shared-config tests 13 pass | Pass |
| Express app and health routes still work | `npm test` api: 25 pass; `/health`, `/`, 404 JSON, invalid JSON, large body tests pass | Pass |
| Unit tests | `npm test`: database 13, shared-config 13, api 25 → 51 pass, 0 fail | Pass |
| Live auth integration test | `npm run test:integration:auth`: 5 pass, 0 fail on scratch DB created and dropped by the test; main `syntra` DB stays at 0 users, 0 sessions, 0 audit rows | Pass |
| Live DB test still passes after migration 0002 | `npm run test:integration:db`: 1 pass, 0 fail | Pass |
| Runtime server start | `npm run api:start`: `/health` 200; `/api/auth/me` 401; `/api/auth/login` unknown email 401 `invalid_credentials`; `/api/auth/refresh` without cookie 401 `refresh_required`; bad JSON 400; no writes to main DB; process stopped after check | Pass |
| Static checks | `verify:database`, `verify:compose`, `verify:env` PASSED; Python tests 5 OK; `git diff --check` clean | Pass |
| ADR and docs | ADR 0004, `docs/architecture/authentication.md`, updates to database doc, overview, runbook, security baseline, README | Pass |
| Local stack | Docker Desktop was down at the start of the runtime check; started again; 4 services healthy on loopback ports | Pass |

### 11.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Email verification | FR-01. Needs email delivery; `SMTP_ENABLED=false`; SRS §11 defers email services. `users.email_verified_at` exists for this | Add when the email phase and provider are approved | No |
| Password recovery and password change | FR-01. Needs email delivery | Add with the email phase; add a password-change route for logged-in users | No |
| Google OAuth | FR-01 optional; SRS §11 defers it | Add only if approved later | No |
| Full 60-item security constitution | Planned security subpart | Add in the next security subpart | No |
| Per-IP rate limiting on auth routes | Beyond account lockout; needed against distributed guessing and lockout abuse | Add a bounded local limiter (Redis or memory) | No |
| Session cleanup | Expired and revoked `sessions` rows stay forever | Add a cleanup job or script | No |
| Least-privilege database role | Carried from CORE-03 | Add a limited application role | No |
| CORS and CSRF plan | Needed when the web app runs on another origin; no CORS headers exist now and refresh cookie is `SameSite=Lax` | Review with the web frontend subpart | No |
| Argon2 rehash on parameter change | Not implemented | Rehash on successful login when parameters change | No |
| CI run confirmation | Workflow not observed on GitHub after this push; `@node-rs/argon2` native prebuild in CI is unproven | Check the Actions tab | No |
| Login UI | No frontend yet | Add with the frontend | No |

### 11.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| FR-01 is partial: email verification and recovery are not built | Medium | ADR 0004; SRS §11 defers email delivery | Accepted for local CORE-04. Tracked until the email provider phase |
| `COOKIE_SECURE=false` and plain HTTP on localhost | Medium | Local `.env`; live cookie has no `Secure` flag | Loopback only. Set `COOKIE_SECURE=true` with HTTPS before any shared use |
| Access token stays valid after logout until it expires | Low | Stateless JWT design, 15m TTL | Accepted short lifetime. `/me` checks account status on every call |
| Strict reuse detection can log out two tabs that refresh at the same moment | Low | `rotateSession` revokes the family on any reuse | Fail-closed choice. Documented in runbook and ADR 0004 |
| Account lockout can be used to deny login to a known email for 15 minutes | Low | 5 failures give `429 account_locked` | Accepted for local use. Add per-IP rate limiting later |
| Email enumeration: `409 email_taken` on register; lockout reveals an existing account | Low | Register route and login response | Accepted for local use. Generic responses are a follow-up |
| Audit write is best effort (failure does not block login) | Low | `service.js` catches audit errors and logs a fixed message | Availability choice for local development. Revisit for production durability |
| `sessions` table grows without a cleanup job | Low | No cleanup code | Add cleanup with the jobs subpart |
| Native prebuilt `@node-rs/argon2` (70 packages added) | Low | `package-lock.json`; worked on Windows Node 22 | Pin by lockfile. CI download not yet observed |
| No per-IP rate limiting, no CORS policy, no CSRF token | Medium | Express app has none; local only | Do not expose outside localhost. Review with the web frontend |
| Carried open items | Medium | No CI run observed; least-privilege DB role missing; local secrets in `.env`; no backups for Qdrant or object storage | Unchanged from CORE-03 |

### 11.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start CORE-05: workspaces, memberships, roles and authorization | new migration `0003_...`, `apps/api` | Authenticated user can create a workspace, invite/add members, assign roles; every workspace query checks membership; tests for cross-workspace denial |
| P1 | Add per-IP rate limiting on `/api/auth/*` | `apps/api` | Burst above a limit returns `429`; normal login unaffected; unit tests |
| P1 | Check the GitHub Actions run | `.github/workflows/ci.yml` | Node tests (including argon2 install), Python tests and verify scripts are green |
| P1 | Add a least-privilege application database role | migration, Compose, runbook | Migration and tests pass with the limited role |
| P2 | Email verification, recovery and password change | auth routes + email provider | Requires an approved email provider; tokens hashed, single use, expiry, tests |
| P2 | Session cleanup and Argon2 rehash on login | `apps/api/src/auth/` | Old rows removed; rehash never breaks login |
| P2 | CORS and CSRF review | `apps/api`, `apps/web` | Explicit origin allowlist; CSRF approach recorded in an ADR |
| P3 | Add the 60-item security constitution | `docs/security/` | Reviewed checklist with status per item |

### 11.5 Final Decision

**CONTINUE** — Phase 1 / CORE-04 delivers the requested scope: migration 0002 extends `users` and adds `sessions`, passwords use Argon2id, refresh tokens rotate with reuse detection and family revocation, and the routes are tested by unit tests, a live integration test on a scratch database and a live server start check. FR-01 remains partial because email verification and recovery depend on a deferred email provider; this is recorded, not hidden. No critical or high-severity issue blocks CORE-05.

---

## 12. Phase 1 / CORE-05 Review — Workspaces, Memberships and Roles

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P1 / CORE-05 — workspaces, memberships and roles |
| Review date | 2026-12-24 |
| Reviewed commit | `394f09b` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-02, NFR-01, NFR-08, §5, §6, §9; SYNTRA_04 v1.1; ADR 0003, ADR 0004, ADR 0005 |
| Review status | Final |
| Scope note | FR-02 is partly delivered: create/list/read/update workspace, add member, assign role, remove member and leave are done. Email invitations need an email provider (`SMTP_ENABLED=false`; SRS §11 defers email) and are not built. |

### 12.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Migration 0003 builds on existing tables, 0001 is not edited | `infrastructure/database/migrations/0003_workspaces_roles.sql` adds `workspace_members.updated_at` and its trigger, replaces the role check with SRS §5 roles, maps old `member` rows to `developer`, adds the `(workspace_id, role)` index; 0001 and 0002 are unchanged | Pass |
| Migration applied and idempotent at runtime | `db:migrate`: `applied 0003_workspaces_roles.sql`; second run: `0 applied, 3 already applied`; `db:status`: `3 applied, 0 pending, 0 drift` | Pass |
| Role model matches SRS §5 | `apps/api/src/workspaces/permissions.js`: `owner`, `admin`, `developer`, `security_analyst`, `viewer`; old `member` rejected; unit test and live check of `workspace_members_role_check` | Pass |
| Role permission matrix | `workspace.read` and `members.read`: all roles; `workspace.update` and `members.manage`: owner and admin only; owner grants any role; admin grants non-admin roles only; owner manages all; admin manages non-admin only; 4 permission unit tests pass | Pass |
| Bearer auth on every workspace route | `apps/api/src/auth/require-auth.js` shared middleware; routes mounted only with auth and workspace services; unit test: no token `401 unauthorized`; live server: `/api/workspaces` without token `401` | Pass |
| Create workspace | `POST /api/workspaces` inserts workspace and owner membership in one transaction; name 1-120; slug auto from name or explicit lower-case 2-63; duplicate slug `409 slug_taken`; live test checks DB owner row and body has no hash/password | Pass |
| List and read own workspaces only | `listForUser` and `getForUser` join `workspace_members` on `user_id`; live test: new user list is `[]`, member list shows role `developer`; non-member gets `404 workspace_not_found` | Pass |
| Add member (local invite) | `POST /api/workspaces/:id/members` by email of existing account; duplicate `409 already_member`; unknown email `404 user_not_found`; invalid role `400 invalid_role`; owner/admin rules; live test pass | Pass |
| Assign and change roles | `PATCH /api/workspaces/:id/members/:userId`; one transaction with `FOR UPDATE` lock on the workspace row; owner changes roles, admin changes non-admin roles only; invalid target `404 member_not_found`; direct role change persists in DB | Pass |
| Remove member and leave | `DELETE /api/workspaces/:id/members/:userId`; owner/admin for others; any member can remove self to leave; live test: owner removes viewer `204`, removed user gets `404` and is gone from member list | Pass |
| Last owner rule | Demote or remove last owner gives `409 last_owner`; live test: owner self-demote and self-remove `409`; add second owner; second owner leaves `204`; single remaining owner stays; DB owner count 1 | Pass |
| Membership check on every workspace query | Reads join `workspace_members`; `updateName` and `listMembers` require the acting member in the same SQL; mutations check actor membership and role inside the transaction; no workspace query runs without a membership check | Pass |
| Cross-workspace denial tests | Second workspace owned by another user: non-member gets `404 workspace_not_found` on GET workspace, GET members, PATCH workspace, POST member, PATCH member, DELETE member; DB membership count and name unchanged; outsider has 0 memberships; owner list excludes the other workspace | Pass |
| Error handling hides internals | `WorkspaceError` maps stable codes only (`forbidden` 403, `workspace_not_found` 404, `member_not_found` 404, `user_not_found` 404, `last_owner` 409, `invalid_*` 400); unexpected error returns `500 internal_error` with no error text or URL; unit test pass | Pass |
| Audit trail without PII or secrets | Live test checks `workspace.create:ok`, `workspace.update:ok`, `workspace.member_add:ok/denied`, `workspace.member_role_change:ok/denied`, `workspace.member_remove:ok/denied`, `workspace.access:denied`; reasons `not_member`, `insufficient_role`, `last_owner`; division `core`; metadata has no email, password, argon2, bearer or JWT | Pass |
| Unit tests | `npm test`: database 13, shared-config 13, api 32 → 58 pass, 0 fail | Pass |
| Live workspace integration test | `npm run test:integration:workspaces`: 4 pass, 0 fail on scratch DB `syntra_workspaces_test`, created and dropped by the test; main `syntra` DB stays at 0 users, 0 workspaces, 0 members, 0 audit rows | Pass |
| Regression: database and auth integration tests | `npm run test:integration:db`: 1 pass; `npm run test:integration:auth`: 5 pass | Pass |
| Runtime server start | `node apps/api/src/server.js`: `/health` 200; `/api/workspaces` without token 401; main DB counts 0/0/0/0 with 3 migrations; process stopped after check | Pass |
| Static checks | `verify:database`, `verify:compose`, `verify:env` PASSED; Python tests 5 OK; `git diff --check` clean; no `.env` staged; no URL secret in diff | Pass |
| ADR and docs | ADR 0005, `docs/architecture/workspaces.md`, updates to database doc, overview, runbook, security baseline, infrastructure database README, README | Pass |
| Local stack | 4 Compose services healthy on loopback ports | Pass |

### 12.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Email invitations and join-by-link | FR-02 says invite members. Add-by-email works, but no email is sent because `SMTP_ENABLED=false` and SRS §11 defers email delivery. No invitation token table exists | Add an invitation token flow with hashed, single-use, expiring tokens when the email provider is approved | No |
| Workspace delete or archive | Not in CORE-05 scope. `audit_events.workspace_id` uses `ON DELETE RESTRICT`, so delete would fail once audit history exists | Design archive or retention flow with review | No |
| Project and investigation resource-level checks | FR-04 and FR-05 phases | Enforce resource-level authorization when those resources exist | No |
| Email verification, password recovery and password change | Carried from CORE-04; needs email delivery | Add with the email phase | No |
| Per-IP rate limiting | Carried from CORE-04; now also relevant to member add attempts | Add a bounded local limiter | No |
| Session cleanup and Argon2 rehash on login | Carried from CORE-04 | Add cleanup job; rehash when parameters change | No |
| Least-privilege database role | Carried from CORE-03 | Add a limited application role | No |
| CORS and CSRF plan | Carried from CORE-04; needed with the web frontend | Review with the frontend subpart | No |
| Full 60-item security constitution | Planned security subpart | Add in the next security subpart | No |
| CI run confirmation | Workflow not observed on GitHub after this push | Check the Actions tab | No |

### 12.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| FR-02 is partial: no email invitation or join link | Medium | ADR 0005; add-by-email only | Accepted for local CORE-05. Tracked until the email provider phase |
| `404 user_not_found` on add-member reveals if an email has an account | Low | `addMember` lookup by email | Accepted local-only risk, same as CORE-04 enumeration. Generic response is a follow-up |
| No workspace delete or archive route | Low | No workspace delete code; audit FK is `RESTRICT` | Intentional. History stays intact until a reviewed retention or archive flow exists |
| Role permissions are code constants, not database rows | Low | `permissions.js` | Code plus tests. Replace with a policy table only if roles become configurable |
| Last-owner guard is enforced in API transactions, not by a database trigger | Low | `FOR UPDATE` lock on the workspace row in `updateMemberRole` and `removeMember` | Direct SQL by the database owner can bypass it. Accepted while the API is the only writer; add a trigger if direct SQL writes become normal |
| Non-members get `404`, members without a role get `403` | Low | `workspace_not_found` vs `forbidden` | Reduces workspace enumeration; both denials are audited with a reason |
| Carried local security posture and open items | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, local `.env` secrets, no CI run observed, least-privilege DB role missing, backups only for PostgreSQL | Unchanged from CORE-04. Do not expose the API outside localhost |

### 12.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start CORE-06: confirm the next subpart scope from the project plan and PDFs, then implement it | new migration (if needed), `apps/api` | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Email invitation flow for workspaces | migration, `apps/api/src/workspaces/`, email provider | Invitation token stored hashed, single use, expiry, tests; needs approved email provider |
| P1 | Add per-IP rate limiting on `/api/auth/*` and workspace member routes | `apps/api` | Burst above a limit returns `429`; normal use unaffected; unit tests |
| P1 | Check the GitHub Actions run | `.github/workflows/ci.yml` | Node, Python and verify steps are green |
| P1 | Add a least-privilege application database role | migration, Compose, runbook | Migration and tests pass with the limited role |
| P2 | Design workspace archive or delete | migration, `docs/runbooks/` | Audit history stays intact or is handled by a reviewed policy |
| P2 | Add a database guard for the last owner | migration | Direct SQL cannot remove the last owner |
| P2 | Resource-level authorization for projects and investigations | FR-04, FR-05 phases | Cross-workspace and cross-resource denial tests pass |
| P3 | Add the 60-item security constitution | `docs/security/` | Reviewed checklist with status per item |

### 12.5 Final Decision

**CONTINUE** — Phase 1 / CORE-05 delivers the requested scope: migration 0003 extends the existing workspace membership tables without editing 0001, the API enforces membership and role checks on every workspace route, the last owner is protected, cross-workspace denial and audit checks pass, and all unit, integration and static checks are green. Email invitations stay deferred with the email provider phase; this is recorded, not hidden. No critical or high-severity issue blocks CORE-06.

---

## 13. Phase 1 / CORE-06 Review — Agent Registry and Agent Contracts

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P1 / CORE-06 — agent registry and agent contracts |
| Review date | 2026-12-24 |
| Reviewed commit | `e3a11b7` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-06, FR-08, NFR-01, NFR-08; SYNTRA_02 v1.1 §4, §5, §6, P4; SYNTRA_03 v1.1 §8; ADR 0003, ADR 0005, ADR 0006 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan: CORE-06 is Agent Registry and Agent Contracts. FR-06 is delivered for registered agents (capabilities, versions, status, permission profiles). FR-08 contract schemas v1.0 are delivered. Agent execution is CORE-07; roster seeding and the full 18 GENESIS + 15 AEGIS roster stay open. |

### 13.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from project plan and PDFs | Project plan subpart list: CORE-06 = Agent Registry and Agent Contracts. SYNTRA_01 FR-06/FR-08, SYNTRA_02 §6/P4, SYNTRA_03 §8; recorded in ADR 0006 | Pass |
| Migration 0004 adds registry tables without editing old migrations | `infrastructure/database/migrations/0004_agent_registry.sql`: `agents`, `agent_versions`, checks, composite workspace FK, indexes, updated-at and immutable-version triggers; 0001-0003 unchanged | Pass |
| Migration applied and idempotent at runtime | `db:migrate`: `applied 0004_agent_registry.sql`; second run: `0 applied, 4 already applied`; `db:status`: `4 applied, 0 pending, 0 drift` | Pass |
| Agent registry table rules | `agents`: workspace scope, slug unique per workspace, division `genesis`/`aegis`, lifecycle `draft`/`active`/`disabled`/`retired`, `updated_at` trigger; live test checks row counts, owner as version creator and lifecycle update | Pass |
| Version immutability and workspace consistency | Trigger `agent_versions_no_update` rejects UPDATE with `agent_versions rows are immutable`; mismatched workspace/agent insert fails with FK error `23503`; both checked in live test | Pass |
| Versioned contracts package | `@syntra/contracts` 0.1.0 with `schemas/v1/agent-task.schema.json`, `agent-result.schema.json`, `agent-permission-profile.schema.json` (JSON Schema draft 2020-12); dependency-free validator in `src/validate.js`; workspace link added by `npm install` with no external library | Pass |
| Contract validation rules | Strict unknown-field rejection, type/format/enum/length/limit checks, `FAILED` and `TIMED_OUT` require `error`, `toolPermissions.allow` and `deny` must not overlap; errors carry path and rule only; 6 contract unit tests pass | Pass |
| Contract version handling | `CONTRACT_VERSION=1.0`, `SUPPORTED_CONTRACT_VERSIONS=['1.0']`; agent versions default `contractVersion` to `1.0`; `2.0` returns `400 unsupported_contract_version`; unit and live tests | Pass |
| Registry permissions | `agents.read`: all roles; `agents.manage`: owner and admin; permission unit tests updated and pass; live test: developer reads registry and gets `403 forbidden` on create version and status change | Pass |
| Auth and membership on every agent route | Shared `requireAuth`; every query checks workspace membership; no token `401 unauthorized`; non-member `404 workspace_not_found`; agent outside workspace or missing `404 agent_not_found`; route unit test and live test | Pass |
| Register agent endpoint | `POST /api/workspaces/:workspaceId/agents` creates agent and version 1 in one transaction; 201 returns detail, no password/hash; duplicate slug `409 slug_taken`; 11 invalid payload cases return stable 400 codes | Pass |
| List and read endpoints with filters | `GET /` returns summaries with `currentVersion` and no full version list; `GET /:agentId` returns all versions; filters `division` and `lifecycleState` work; invalid filters return 400; live test pass | Pass |
| Add version endpoint | `POST /:agentId/versions` adds immutable semver version; default contract version 1.0; duplicate `409 version_taken`; invalid version/profile/changelog 400; `currentVersion` moves to `1.1.0`; live test pass | Pass |
| Lifecycle status endpoint | `PATCH /:agentId/status` moves draft to active, updates DB, invalid state 400; missing and invalid agent ID 404; live test pass | Pass |
| Cross-workspace denial tests | Six checks across GET/POST/PATCH on another workspace's agent and routes: `404 agent_not_found` or `404 workspace_not_found`; other workspace agent lifecycle and version count unchanged | Pass |
| Audit trail without PII or secrets | Live test checks `agent.register:ok/denied`, `agent.version_add:ok/denied`, `agent.status_change:ok/denied`, `agent.access:denied`; reasons `not_member`, `insufficient_role`, `agent_not_found`, `slug_taken`; division `core`; metadata has no email, password, argon2, bearer or JWT | Pass |
| Error handling hides internals | `AgentError` maps stable codes only; unexpected error returns `500 internal_error` with no error text or URL; route unit test pass; `x-powered-by` off | Pass |
| Unit tests | `npm test`: contracts 6, database 13, shared-config 13, api 35 → 67 pass, 0 fail | Pass |
| Live agent integration test | `npm run test:integration:agents`: 3 pass, 0 fail on scratch DB `syntra_agents_test`, created and dropped by the test; main `syntra` DB stays at 0 users, 0 workspaces, 0 members, 0 agents, 0 versions, 0 audit rows, 4 migrations | Pass |
| Regression: workspace, database and auth integration tests | `test:integration:workspaces`: 4 pass; `test:integration:db`: 1 pass; `test:integration:auth`: 5 pass | Pass |
| Runtime server start | `node apps/api/src/server.js`: `/health` 200; `/api/workspaces/<id>/agents` without token 401 `unauthorized`; main DB unchanged; process stopped after check. Full registry flow was tested on the scratch DB, not through the live server | Pass |
| Static checks | `verify:database`, `verify:compose`, `verify:env` PASSED; Python tests 5 OK; `git diff --check` clean; no `.env` staged; no URL secret in diff | Pass |
| ADR and docs | ADR 0006, `docs/architecture/agent-registry.md`, `docs/architecture/agent-contracts.md`, updates to database doc, overview, runbook, security baseline, infrastructure database README, package README, README | Pass |
| Local stack | 4 Compose services healthy on loopback ports | Pass |

### 13.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Initial roster seeding and full 18 + 15 roster | PDF 02 §5: initial release has a small team per division; full roster is a later expansion. Agents are registered through the API only | Add an idempotent seed script or catalog for the small initial GENESIS/AEGIS team with contract-validated profiles | No |
| Agent runtime and background tasks | CORE-07 scope. No execution, worker, run records or job queue yet | Build runtime and background task infrastructure; enforce contracts there | No |
| Contract enforcement at runtime | FR-08 needs schema validation on inputs and outputs. Validators exist, but no run path calls them yet | CORE-07 runtime calls `validateAgentTask` and `validateAgentResult`; reject invalid payloads | No |
| LLM gateway and providers | CORE-08 scope. `modelPolicy.allowedProviders` is stored only; no provider call or allowlist mapping yet | Build gateway; map allowlists to approved providers | No |
| Tool registry and tool broker | FR-09 later. `toolPermissions` is stored only; no tool execution exists | Enforce tool permissions in the tool broker subpart | No |
| Workflow, task and orchestrator tables | CORE-09 scope. Task contract references `workflowId` but no workflow table exists yet | Add workflow/task schema and orchestrator | No |
| Agent run states | PDF 03 §8 `CREATED`/`ACTIVE` and run records arrive with CORE-07; result contract covers terminal statuses | Add agent run records in CORE-07 | No |
| Agent delete or archive | Not built; immutable versions and audit history need a reviewed flow | Design archive or retention flow | No |
| Carried open items | Email invitations/verification/recovery, per-IP rate limit, session cleanup, least-privilege DB role, CORS/CSRF, 60-item constitution, CI run, Argon2 rehash, login UI | Tracked from earlier reviews | No |

### 13.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Registry is usable only after manual registration; no seeded roster | Medium | No seed code; API registration only | Accepted for CORE-06. Seed the small initial team in CORE-07 or the vertical slice |
| FR-08 contracts are not enforced until the runtime exists | Medium | Validators exist in `@syntra/contracts`; no run path yet | CORE-07 must validate task input and result output before accepting them |
| Validator is a documented JSON Schema subset, not a full engine | Low | `src/validate.js` supports only the keywords used by v1 schemas | Covered by tests and docs. Add keyword support or a reviewed library if schemas grow |
| `modelPolicy.allowedProviders` is a free pattern list until CORE-08 | Low | Registry validates only name pattern; no provider call | CORE-08 must map entries to approved providers only; current local config has `LLM_ENABLED=false`, `LLM_PROVIDER=none` |
| Agents are stored per workspace, so the same role repeats in each workspace | Low | `agents.workspace_id`; composite FK keeps versions in the same workspace | Accepted for tenant isolation. A shared global catalog can replace this later if needed |
| No agent delete or archive route | Low | No delete code; versions immutable | History stays intact. A future archive or retirement state covers lifecycle without deletion |
| Carried local security posture and open items | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, local `.env` secrets, no CI run observed, least-privilege DB role missing, backups only for PostgreSQL | Unchanged from CORE-05. Do not expose the API outside localhost |

### 13.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start CORE-07: confirm agent runtime and background task scope from the plan and PDFs, then implement it | new migration (if needed), `services/ai-runtime`, `apps/api` | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Seed the small initial roster for GENESIS and AEGIS | script or catalog + contracts | Idempotent seed; profiles pass `validatePermissionProfile`; workspace-scoped |
| P1 | Enforce agent task and result contracts in the runtime | `services/ai-runtime`, `@syntra/contracts` | Invalid task rejected before work; invalid result rejected or quarantined; tests |
| P1 | Add per-IP rate limiting on auth, workspace and registry routes | `apps/api` | Burst above limit returns 429; normal use unaffected; unit tests |
| P1 | Check the GitHub Actions run | `.github/workflows/ci.yml` | Node (including contracts and native argon2), Python and verify steps are green |
| P1 | Add a least-privilege application database role | migration, Compose, runbook | Migration and tests pass with the limited role |
| P2 | Tool permission enforcement and provider allowlist mapping | FR-09, CORE-08 | Stored `toolPermissions` and `modelPolicy` gate real calls |
| P2 | Design agent archive or retention flow | migration, `docs/runbooks/` | History stays intact or is handled by a reviewed policy |
| P3 | Add the 60-item security constitution | `docs/security/` | Reviewed checklist with status per item |

### 13.5 Final Decision

**CONTINUE** — Phase 1 / CORE-06 delivers the confirmed scope: migration 0004 adds the workspace-scoped agent registry with immutable versions, the API enforces membership and role checks and exposes register/list/read/version/status actions, `@syntra/contracts` provides versioned v1.0 task, result and permission-profile contracts with tests, and all unit, integration and static checks are green. Runtime execution, roster seeding, the full roster and the LLM gateway belong to later subparts and are recorded as missing, not hidden. No critical or high-severity issue blocks CORE-07.

---

## 14. Review History

Append a new entry for every major phase. Do not overwrite previous reviews.

| Date | Phase | Commit | Decision | Review record |
|---|---|---|---|---|
| 2026-12-22 | Documentation bootstrap | `ca8a3a1` | CONTINUE | Initial review in this file |
| 2026-12-23 | P1 / CORE-01 — repository, docs baseline, shared .env loading | `83c8f6d` | CONTINUE | Section 8 of this file |
| 2026-12-23 | P1 / CORE-02 — local compose topology (postgres, redis, qdrant, object storage) | `285614b` | CONTINUE (runtime check passed) | Section 9 of this file |
| 2026-12-23 | P1 / CORE-03 — database architecture and data management | `1bbad3f` | CONTINUE | Section 10 of this file |
| 2026-12-23 | P1 / CORE-04 — authentication, sessions and user management | `fe0fb3b` | CONTINUE (FR-01 partial: email verification and recovery deferred) | Section 11 of this file |
| 2026-12-24 | P1 / CORE-05 — workspaces, memberships and roles | `394f09b` | CONTINUE (FR-02 partial: email invitations deferred) | Section 12 of this file |
| 2026-12-24 | P1 / CORE-06 — agent registry and agent contracts | `e3a11b7` | CONTINUE (FR-06 registry baseline; runtime and roster seeding deferred) | Section 13 of this file |

---

**Rule:** If implementation evidence is missing, mark the requirement as MISSING or unverified. Never convert an assumption into a pass.

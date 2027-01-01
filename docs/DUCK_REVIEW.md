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

## 14. Phase 1 / CORE-07 Review — Agent Runtime and Background Task Infrastructure

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P1 / CORE-07 — agent runtime and background task infrastructure |
| Review date | 2026-12-24 |
| Reviewed commit | `9de51fb` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-08, FR-12, NFR-02, NFR-06, §10; SYNTRA_02 v1.1 §5, §6, P3, P4; SYNTRA_03 v1.1 §7, §8, §9; SYNTRA_04 v1.1 §8–§12, §15; ADR 0003, ADR 0006, ADR 0007 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan and PDFs: CORE-07 is Agent Runtime and Background Task Infrastructure. FR-08 runtime enforcement, run records, durable jobs, leases, bounded retries, dead-letter, idempotency and contract checks in the Python FastAPI runtime are delivered. LLM Gateway belongs to CORE-08; tools and isolated sandboxes are not built; workflow/task orchestration belongs to CORE-09. |

### 14.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from project plan and PDFs | Project plan subpart list: CORE-07 = Agent Runtime and Background Task Infrastructure. SYNTRA_01 FR-08/FR-12/NFR-02/NFR-06, SYNTRA_03 §8 run states, SYNTRA_04 §11 leases/retries/dead-letter; recorded in ADR 0007 | Pass |
| Migration 0005 adds runtime tables without editing old migrations | `infrastructure/database/migrations/0005_agent_runtime_jobs.sql`: `agent_runs`, `background_jobs`, composite version FK, idempotency indexes, claim/lease indexes, updated-at triggers; 0001–0004 unchanged | Pass |
| Migration applied and idempotent at runtime | `npm run db:migrate`: `applied 0005_agent_runtime_jobs.sql`; second run `0 applied, 5 already applied`; `db:status`: `5 applied, 0 pending, 0 drift` | Pass |
| Run record states match PDF 03 §8 | `agent_runs.status` check: `CREATED`, `ACTIVE`, `SUCCEEDED`, `FAILED`, `TIMED_OUT`, `CANCELLED`; worker sets `ACTIVE` with `started_at`; live test checks `CREATED → ACTIVE → SUCCEEDED`, retry `ACTIVE`, failure `FAILED`, timeout `TIMED_OUT`, cancel `CANCELLED` | Pass |
| FR-08 task contract enforced before work | API `apps/api/src/runs/service.js` calls `validateAgentTask` before writing a run; invalid input returns `400 invalid_agent_task` with no row created; Python runtime `app/runtime.py` calls `validate_agent_task` again before execution | Pass |
| FR-08 result contract enforced before save | Python runtime validates its result (`422 invalid_agent_result` for invalid executor output); API worker validates again and checks `taskId`/`workspaceId`/`agentId`; invalid or mismatched output is dead-lettered and the run is `FAILED` (`invalid_agent_result` / `result_mismatch`), never saved | Pass |
| Contract parity between Node and Python | Python `app/contracts.py` reads the same `packages/contracts/schemas/v1/` files and implements the documented keyword subset; Python tests mirror Node contract cases; both suites pass | Pass |
| Run API and workspace isolation | Routes `/api/workspaces/:workspaceId/agents/:agentId/runs`: `POST /`, `GET /`, `GET /:runId`, `POST /:runId/cancel`; no token `401 unauthorized`; non-member `404 workspace_not_found`; cross-workspace agent `404 agent_not_found`; run outside agent `404 run_not_found`; live test covers all | Pass |
| Run permissions | `agents.run` added for owner, admin, developer and security_analyst; viewer gets `403 forbidden` on create and cancel and can read runs; permission matrix unit test updated and passes | Pass |
| Active agent and task matching | Only `active` agents run (`409 agent_not_active`); `task.workspaceId`/`task.agentId`/`task.division` must match route and agent (`400 task_mismatch`); contract version must match the current agent version; live test checks draft agent, wrong agent id, wrong division | Pass |
| Idempotent run creation | Unique `(workspace_id, idempotency_key)`; same key returns `200` with the existing run; live test sees 1 run and 1 job after replay; key pattern enforced (`400 invalid_idempotency_key`) | Pass |
| Durable background job queue | `background_jobs` table; `apps/api/src/jobs/store.js` claims with `FOR UPDATE SKIP LOCKED`, sets `running`, `attempts + 1`, lease owner and expiry; stuck stale leases are reconciled; live test verifies claim, retry and stale lease recovery | Pass |
| Bounded retries and backoff | Worker `computeDelayMs` doubles delay per attempt, capped at 60 s; `max_attempts` 1–10; live test: retryable `runtime_unavailable` → pending attempt 1 → success attempt 2; timeout retries once then dead-letters at cap 2 | Pass |
| Dead-letter handling | Exhausted attempts, non-retryable errors and unknown job types become `dead_letter`; open runs close as `FAILED` or `TIMED_OUT` with the last safe error code; live test checks `invalid_agent_result` dead-letters on first attempt and timeout ends `TIMED_OUT` | Pass |
| Cancellation | Cancel route returns `200` with `CANCELLED` and `finished_at`; pending/running jobs for the run become `cancelled`; repeated cancel returns `409 run_not_cancellable`; worker does not claim cancelled jobs and discards late results; live test checks | Pass |
| Worker process and queue split | `apps/api/src/jobs/worker-cli.js` (`npm run worker:start`), `WORKER_QUEUES` selects `genesis`/`aegis` pools (default both), safe fixed log lines only; lease default 180 s above runtime timeout 120 s plus HTTP margin; no token or URL logging | Pass |
| Python FastAPI runtime | `services/ai-runtime`: pinned `requirements.txt` (FastAPI 0.142.2, Starlette 1.7.0, Pydantic 2.14.4, Uvicorn 0.54.0, httpx 0.28.1); typed frozen config in `app/config.py`; `AI_RUNTIME_INTERNAL_TOKEN` required through `get_secret`; binds `127.0.0.1`; `app/server.py` refuses to start without the token | Pass |
| Internal runtime endpoint security | `POST /internal/agent-runs/execute` requires `x-internal-token` with constant-time compare; missing or wrong token `401 unauthorized`; body limit 64 KiB `413`; malformed JSON `400 invalid_json`; invalid task `400 invalid_agent_task`; invalid result `422 invalid_agent_result`; unexpected `500 internal_error`; no stack traces or payload echo; token never in responses (unit tests) | Pass |
| Base executor is honest about limits | `BaseExecutor` returns valid `SUCCEEDED` with `modelCalled: false`, `toolCalled: false`; no model, tool, shell or code call; Python timeout returns valid `TIMED_OUT` with `execution_timeout`; executor exception returns valid `FAILED` with `executor_error` and no exception text; 5 runtime tests pass | Pass |
| Audit trail without PII or secrets | Live test checks `agent.run.create:ok/denied`, `agent.run.access:denied`, `agent.run.complete:ok/error`, `agent.run.cancel:ok`; reasons `not_member`, `insufficient_role`, `agent_not_found`, `agent_not_active`, `task_mismatch`, `invalid_idempotency_key`, `run_not_found`, `run_not_cancellable`; division `core`; no email, password, argon2, bearer or JWT in metadata | Pass |
| Errors hide internals | `RunError` maps stable codes only; unexpected run route error returns `500 internal_error` with no error text or URL; runtime client errors carry a code only and never the token; unit tests pass | Pass |
| Unit tests | `npm test`: contracts 6, database 13, shared-config 13, api 52 → 84 pass, 0 fail | Pass |
| Python unit tests | `python -m unittest discover -s services/ai-runtime/tests`: 26 pass, 0 fail (env 5, config 4, contracts 6, runtime 5, app 6) | Pass |
| Live runtime integration test | `npm run test:integration:runtime`: 3 pass, 0 fail on scratch DB `syntra_runtime_test` (created and dropped); covers validation, roles, idempotency, success, retry, timeout, invalid result, cancel, stale lease, audit | Pass |
| Regression integration tests | `test:integration:agents` 3 pass; `test:integration:workspaces` 4 pass; `test:integration:auth` 5 pass; `test:integration:db` 1 pass | Pass |
| Static checks | `verify:env`, `verify:compose`, `verify:database`, `verify:runtime` PASSED; `git diff --check` clean; no `.env` staged; only test placeholder URL strings (`secret-value`, `secret`) appear in the diff, not real credentials | Pass |
| Live API server start | `node apps/api/src/server.js`: `/health` 200; `/api/workspaces/<ws>/agents/<agent>/runs` without token 401 `{"error":"unauthorized"}`; server stopped, next call `000` | Pass |
| Live Python runtime start | `python -m app.server`: `/health` 200 `{"status":"ok","app":"SYNTRA","env":"local"}`; internal execute without token 401; with token 200 `SUCCEEDED` and `modelCalled=false`; stopped, next call `000` | Pass |
| Main database unchanged after tests | Main `syntra` DB: 0 users, 0 workspaces, 0 agents, 0 runs, 0 jobs, 0 audit rows, 5 migrations | Pass |
| ADR and docs | ADR 0007, `docs/architecture/agent-runtime.md`, `docs/architecture/background-jobs.md`, updates to database, overview, workspaces, agent registry, agent contracts, security baseline, runbook, database README, runtime README, README, CI and verify scripts | Pass |
| Local stack | 4 Compose services healthy on loopback ports (PostgreSQL, Redis, Qdrant, Silo) | Pass |

### 14.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| LLM Gateway and provider adapters | CORE-08 scope. FR-08 execution is contract-valid; no model call, token usage, quota or cost exists; `modelPolicy.allowedProviders` is still unused | Build centralized LLM Gateway with provider abstraction, allowlist mapping and usage records; no direct provider call outside it | No |
| Tool registry and tool broker | FR-09. `toolPermissions` are stored but nothing enforces them; the base executor calls no tool | Add tool policy checks, scoped allowlists and tool execution audit in the tool broker subpart | No |
| Isolated sandbox and code execution | PDF 04 §8 requires CPU, memory, disk, process, time and network limits, non-root and no host socket. CORE-07 reads limit config only and executes no untrusted code | Build sandbox manager with enforced limits and network egress policy before any code or evidence execution | No |
| Workflow, task and orchestrator engine | CORE-09 scope. Task and workflow IDs come from the task contract; no workflow/task tables or scheduling exist | Add workflow/task schema, dependencies and orchestrator | No |
| Lease heartbeat | A worker with a job longer than `JOB_LEASE_SECONDS` loses the lease; defaults align (180 s lease vs 120 s timeout) but custom long timeouts need a manual lease raise | Add lease renewal heartbeat and test a long-running job | No |
| Retention cleanup for runs and jobs | Terminal `agent_runs` and `background_jobs` rows grow without cleanup; retention periods are an open SRS decision | Design reviewed retention/purge policy with the SRS decision | No |
| Full live API → worker → real Python runtime flow | Integration test uses an in-process fake runtime; API and Python runtime were each checked live separately. The wire format is covered by client unit tests and the live runtime call, but the three real processes were not run together | Add a scratch-DB end-to-end test or documented local check that starts runtime, API and worker | No |
| Roster seeding and full roster | Carried from CORE-06. Agents are registered through the API only | Add idempotent seed for the small initial GENESIS/AEGIS team | No |
| Carried open items | Email verification/invitations/recovery, per-IP rate limiting, session cleanup, least-privilege DB role, CORS/CSRF, 60-item security constitution, CI run, login UI, backups for Qdrant/object storage | Tracked from earlier reviews | No |

### 14.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Queue uses PostgreSQL polling, not the suggested Redis-backed queue library | Medium | PDF 04 §15 left the queue library open; ADR 0007 chooses PostgreSQL leases with no new dependency; `apps/api/src/jobs/store.js` polls the table | Accepted for local-first CORE-07. Durable, leased, retried and dead-lettered with existing PostgreSQL; Redis stays for cache/realtime. Re-evaluate if queue volume or polling load grows |
| No lease heartbeat; a job can outlive its lease | Medium | Worker claims with expiry; `worker-cli.js` default lease 180 s, runtime timeout 120 s, client timeout 125 s; docs require raising `JOB_LEASE_SECONDS` above custom timeouts | Accepted with aligned defaults and runbook note. Add heartbeat before long custom timeouts; tracked as P1 action |
| Python timeout uses a thread pool and cannot kill a stuck thread | Medium | `app/runtime.py` uses `ThreadPoolExecutor` with `future.result(timeout=...)` | Accepted while the base executor runs no untrusted code. The sandbox phase must enforce hard CPU/memory/time limits. Documented in agent-runtime doc |
| Duplicated contract validator in Python can drift from Node | Low | `services/ai-runtime/app/contracts.py` repeats the subset; both read `packages/contracts/schemas/v1/`; parity tests cover same cases | Schema folder is single source; update both validators and tests on schema change. A full JSON Schema engine is a future option |
| Run responses include the task and result payload to workspace members | Low | `apps/api/src/runs/service.js` returns `task` and `result`; `agents.read` covers all roles | Workspace-scoped and no secrets should be placed in task inputs. Task/result payloads are not copied to audit rows. Documented rule; field-level redaction can be added later |
| Idempotency key is unique per workspace, not per agent | Low | Unique index `agent_runs (workspace_id, idempotency_key)`; replay returns the existing run even if sent to another agent | Client should use workspace-unique keys. Documented in agent-runtime doc; could scope to agent later |
| Cancellation does not abort an in-flight runtime HTTP call | Low | Cancel sets DB state and job cancelled; worker reloads run and discards a late result | Accepted. The result is not saved. In-flight abort is a follow-up |
| An `ACTIVE` run can stay open if no worker runs to reap its stale job | Low | Reap runs inside `worker.runOnce`; no background reaper when all workers are stopped | Acceptable locally; start a worker to reconcile. Add monitoring/alert later |
| Test fixtures contain placeholder URL strings with `secret` / `secret-value` | Low | `run-routes.test.js`, `test_runtime.py`; scan during CORE-07 commit | Placeholder text only, not real credentials; consistent with earlier reviews |
| CI run not observed; new Python dependency install step unproven on GitHub | Low | `.github/workflows/ci.yml` adds `pip install -r services/ai-runtime/requirements.txt` and `verify:runtime`; local tests pass | Check the Actions tab after push |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, local `.env` secrets, least-privilege DB role missing, backups only for PostgreSQL | Unchanged from CORE-06. Do not expose API or runtime outside localhost |

### 14.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start CORE-08: confirm LLM Gateway, provider abstraction and usage management scope from the plan and PDFs, then implement it | `services/ai-runtime`, `apps/api`, new migration (if needed) | Scope confirmed before coding; provider call only through gateway; `LLM_ENABLED=false` by default; 2 commits; tests and DUCK review |
| P1 | Add lease heartbeat or enforce lease > timeout at startup | `apps/api/src/jobs/` | Long job keeps its lease or startup fails on unsafe config; unit test |
| P1 | Add a full scratch-DB end-to-end check with real API, worker and Python runtime | `tests/integration/` | One run goes `CREATED → SUCCEEDED` through real HTTP; scratch DB dropped |
| P1 | Seed the small initial GENESIS and AEGIS roster | script/catalog + contracts | Idempotent seed; profiles pass `validatePermissionProfile`; workspace-scoped |
| P1 | Add per-IP rate limiting on auth, workspace, registry and run routes | `apps/api` | Burst above limit returns 429; normal use unaffected; unit tests |
| P1 | Add a least-privilege application database role | migration, Compose, runbook | Migration and tests pass with the limited role |
| P1 | Check the GitHub Actions run | `.github/workflows/ci.yml` | Node, Python deps install, Python tests and all verify scripts are green |
| P2 | Tool registry and broker with permission and scope checks (FR-09) | `apps/api`, `services/ai-runtime` | No tool call bypasses policy; denied calls audited |
| P2 | Isolated sandbox with enforced CPU, memory, disk, time and egress limits | infrastructure + runtime | Untrusted job cannot exceed limits or reach the network by default |
| P2 | Retention cleanup for terminal runs and jobs | script or migration + runbook | Reviewed policy; audit trail preserved; test |
| P3 | Add the 60-item security constitution | `docs/security/` | Reviewed checklist with status per item |

### 14.5 Final Decision

**CONTINUE** — Phase 1 / CORE-07 delivers the confirmed scope: migration 0005 adds agent run records and a durable leased job queue; the API enforces permissions, active-agent rules, task contracts and idempotency; the Node worker claims jobs with leases, retries with bounded backoff, dead-letters failures and reconciles stale leases; the Python FastAPI runtime uses pinned dependencies, typed config, internal-token auth and contract validation, and returns honest base results with no model or tool call; all 84 Node unit tests, 26 Python unit tests, runtime and regression integrations, static checks and live API/runtime start checks pass. LLM provider calls, tool enforcement, sandbox isolation, workflow orchestration and roster seeding belong to later subparts and are recorded as missing, not hidden. No critical or high-severity issue blocks CORE-08.

---

## 15. Phase 1 / CORE-08 Review — LLM Gateway, Provider Abstraction and Usage Management

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P1 / CORE-08 — LLM Gateway, provider abstraction and usage management |
| Review date | 2026-12-24 |
| Reviewed commit | `f52d385` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-16, NFR-07, NFR-02, §9; SYNTRA_02 v1.1 §9; SYNTRA_03 v1.1 §9; SYNTRA_04 v1.1 §4; ADR 0007, ADR 0008 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan and PDFs: CORE-08 is LLM Gateway, Provider Abstraction and Usage Management. Delivered: gateway in the Python runtime, OpenAI-compatible adapter, allowlist and model selection from `modelPolicy`, redaction, hard token ceilings, timeout, concurrency cap, bounded retry, normalized errors, append-only `llm_usage` ledger, worker quota checks, usage API and `usage.read`. The gateway is disabled by default; no live provider call was made. Tool/sandbox, orchestrator/memory and Command Center belong to later subparts. |

### 15.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from project plan and PDFs | Plan subpart list: CORE-08 = LLM Gateway, Provider Abstraction and Usage Management. FR-16 usage records, NFR-07 cost control, SRS §9 experimental BANSOS.GRATIS rules, PDF 03 §9 request flow, PDF 04 §4 gateway duties; recorded in ADR 0008 | Pass |
| Gateway is the only provider caller | `services/ai-runtime/app/llm/{config,redact,provider,gateway,executor}.py`; API worker calls only the internal runtime endpoint; `verify:llm` confirms provider endpoint strings appear only in `provider.py` | Pass |
| Provider abstraction and error normalization | `OpenAICompatibleProvider` calls `{baseUrl}/chat/completions` with httpx and server-side bearer key; status/timeout/network/invalid-response mapped to safe `provider_*` codes; `test_llm_provider.py` covers success, missing usage, 401/403/429/400/404/5xx, timeout, network, bad JSON/shape and no key leak | Pass |
| Disabled by default and fail-closed config | `.env.example`: `LLM_ENABLED=false`, `LLM_API_KEY=` empty; `read_llm_config` parses only when enabled; invalid provider/URL/model/ranges raise `ConfigError` with key names only; `require_llm_key` via `get_secret` at startup; tests cover disabled default, typed values, rejection cases and key name only | Pass |
| Per-agent provider allowlist enforced | Worker loads `agent_versions.model_policy` and sends `{ task, modelPolicy }` (API runtime client + Python envelope; raw task still accepted); gateway denies empty or non-matching `allowedProviders` with `provider_not_allowed` and status `denied` before any provider call; integration test checks the policy reached the runtime | Pass |
| Model selection and ceilings | `LLM_TASK_CLASS_MODELS` selects model by `modelPolicy.taskClass`, else `LLM_MODEL`; missing model yields `model_not_configured`; prompt over `LLM_MAX_PROMPT_TOKENS` yields `prompt_too_large`; completion cap is `min(maxTokens, LLM_MAX_COMPLETION_TOKENS)`; provider tokens over cap yield `token_limit_exceeded`; Python tests cover each | Pass |
| Redaction and no sensitive data stored | `redact_text` masks bearer, JWT, `sk-`/`AKIA`, URL passwords and `key=value` secrets before provider call; usage dict carries only `redacted` boolean; `llm_usage` stores no prompt/response/key fields; integration test places prompt and key-like fields in metadata and confirms they are absent from row, API and audit metadata | Pass |
| Bounded retry, timeout, concurrency | Retry only for `provider_rate_limited`, `provider_unavailable`, `provider_timeout`, up to `LLM_MAX_RETRIES` with doubling backoff from `LLM_RETRY_BASE_MS`; non-retryable stops immediately; semaphore caps parallel calls at `LLM_MAX_CONCURRENT_REQUESTS`; httpx timeout uses `LLM_TIMEOUT_MS`; `test_llm_gateway.py` covers retry/backoff, exhaustion, no-retry and concurrency cap | Pass |
| Normalized usage metadata | Gateway returns provider, model, taskClass, status, prompt/completion/total tokens, `tokensEstimated`, `latencyMs`, `estimatedCostUsd`, `costEstimated`, attempts, requestId, errorCode, redacted; cost computed from per-1k prices and zero by default; estimated tokens used when provider omits usage; tests cover cost, estimated tokens and attempt count | Pass |
| Failed gateway calls produce valid FAILED results | `run_llm_task` converts `LlmError` to a contract-valid FAILED result with safe code/message and keeps `metadata.llm`; unknown code maps to `provider_error`; no secret text in result; `test_llm_executor.py` and `test_app.py` cover success, denial, unknown error and envelope unknown-key rejection | Pass |
| Append-only usage ledger | Migration `0006_llm_usage.sql`: `llm_usage` with workspace FK cascade, workflow/task/run/agent/correlation ids, provider/model/task class, status `ok`/`failed`/`denied`, tokens, latency, `estimated_cost_usd numeric(12,6)`, attempts 0–10, safe ids, indexes and `llm_usage_no_update` trigger; integration test verifies UPDATE and DELETE raise `llm_usage is append-only` | Pass |
| Migration applied and idempotent | `npm run db:migrate`: `applied 0006_llm_usage.sql`; `db:status`: `6 applied, 0 pending, 0 drift`; second run in integration test applies nothing; migrations 0001–0005 unchanged | Pass |
| Usage recording path is safe | Handler records `result.metadata.llm` after valid contract and id checks, before finish; invalid metadata returns `null` and writes nothing; write failure logs `[runs] usage write failed` with no details and does not change run outcome; unit tests cover valid record, policy pass, write failure and both quota denial scopes | Pass |
| Worker quota enforcement | With `LLM_ENABLED=true`, `checkQuota` checks workspace then workflow daily UTC request counts (`ok` + `failed`); denial is non-retryable and run becomes FAILED with `workspace_quota_exceeded` or `workflow_quota_exceeded`; runtime not called; with gateway disabled quota is skipped; integration test covers workflow denial, workspace denial and zero extra runtime calls | Pass |
| Usage API and permission | `GET /api/workspaces/:workspaceId/usage` returns `{ usage: { summary, quota, byModel, byWorkflow, recent, filters } }`; filters `workflowId`, `provider`, `limit` 1–100; quota `warning` at 80%, `exceeded` at limit, `unlimited` for 0; `usage.read` for all roles; viewer read 200, no token 401, outsider 404, bad filter 400; integration and route unit tests pass | Pass |
| Unit tests | `npm test`: contracts 6, database 13, shared-config 13, api 62 → 94 pass, 0 fail | Pass |
| Python unit tests | `python -m unittest discover -s services/ai-runtime/tests`: 58 pass, 0 fail (env 5, config 4, contracts 6, runtime 5, app 9, llm config 7, provider 6, gateway 11, executor 5) | Pass |
| Live usage integration test | `npm run test:integration:usage`: 2 pass, 0 fail on scratch DB `syntra_usage_test` (created and dropped); covers migration/trigger, usage rows, policy pass, workflow and workspace quota denial, usage API summary/byModel/byWorkflow/recent/filters, role and outsider checks, audit metadata | Pass |
| Regression integration tests | `test:integration:runtime` 3 pass; `agents` 3 pass; `workspaces` 4 pass; `auth` 5 pass; `db` 1 pass; scratch DBs created and dropped | Pass |
| Static checks | `verify:env`, `verify:compose`, `verify:database`, `verify:runtime`, `verify:llm` PASSED; `git diff --check` clean; `.env` not staged; staged file list has 49 intended files and no pycache or real `.env` | Pass |
| Live API server start | `node apps/api/src/server.js`: `/health` 200; usage route without token 401 `{"error":"unauthorized"}`; server stopped, next call `000` | Pass |
| Live Python runtime start | `python -m app.server` with gateway disabled: `/health` 200; execute without token 401; with token and `{ task, modelPolicy }` 200 `SUCCEEDED`, metadata `{ runtime, executor: base, modelCalled: false, toolCalled: false }`; stopped, next call `000`. A missing package export was caught by this check and fixed before the commit | Pass |
| Main database unchanged by tests | Main `syntra` DB: 0 users, 0 workspaces, 0 agents, 0 runs, 0 jobs, 0 usage rows, 0 audit rows, 6 migrations | Pass |
| ADR and docs | ADR 0008, `docs/architecture/llm-gateway.md`, `docs/architecture/usage.md`; updates to agent runtime, agent contracts, database, overview, workspaces, security baseline, runbook, database README, runtime README, README, CI and verify scripts | Pass |

### 15.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Live provider evaluation and prompt/schema tuning | SRS §9 and PDF 04 §4 require provider compatibility, privacy, retention, availability, quotas, structured output and tool calling checks before trust. CORE-08 uses fakes only and leaves `LLM_ENABLED=false` | Run a documented, synthetic-data-only evaluation with an operator-supplied key before enabling locally; record results and limits | No |
| Fallback provider | PDF 04 §4 mentions fallback interfaces; gateway interface allows a second adapter but only one provider is configured | Add a second adapter and explicit fallback policy only after a reviewed provider choice | No |
| Monetary budget ceilings and provider rate-limit headers | Quota is a request-count ceiling per UTC day; no USD budget cap, per-minute limit or provider header parsing | Add cost budget and rate-limit handling when a provider is selected | No |
| Prompt/schema version tags | PDF 04 §4 lists prompt/schema versioning; prompts are code and result schema is contract `1.0`, with no explicit prompt version field | Add prompt version constants and record them in usage metadata | No |
| Alert delivery for quota warning/exceeded | API reports quota `warning` and `exceeded`; no email/webhook notification exists | Add notification channel in the observability subpart | No |
| Retention cleanup for `llm_usage` | Ledger is append-only and grows without a purge path; retention periods are an open SRS decision | Add reviewed retention script/migration with trigger handling | No |
| Tool registry/broker, sandbox, workflow orchestrator and memory | Later CORE subparts (tools/sandbox; CORE-09 orchestrator, workflow engine and memory; CORE-10 Command Center) | Implement in their subparts | No |
| Carried open items | Roster seeding, lease heartbeat, full live API→worker→real runtime flow, per-IP rate limiting, least-privilege DB role, email verification/invitations/recovery, CORS/CSRF, 60-item security constitution, CI run never observed, backups only for PostgreSQL | Tracked from earlier reviews | No |

### 15.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Experimental provider is untrusted and terms/privacy are unverified | High if enabled with real data | `LLM_ENABLED=false` default; ADR 0008 and docs forbid secrets, private code, personal data and real AEGIS evidence; no live call was made | Accepted for local-first baseline. Keep disabled until operator review; use synthetic data only; redaction is best-effort, not permission to send sensitive data |
| Redaction is pattern-based and best-effort | Medium | `redact.py` masks common token/password forms only; prompts are not inspected semantically | Documented as a guard. Do not put secrets or sensitive data in tasks; future tool/policy layer should block sensitive inputs |
| Token and cost figures can be estimates | Medium | Provider may omit usage tokens; gateway estimates at 4 chars/token; default per-1k prices are 0, so `estimatedCostUsd` is 0 until configured | `tokensEstimated` and `costEstimated` flags are stored; operators set prices for real estimates. Budget enforcement is a follow-up |
| Prompt size check uses character estimate, not provider tokenizer | Low | `estimate_tokens` divides characters by 4; provider may count differently near the ceiling | Conservative ceiling default 8000; provider response over completion cap is rejected. A tokenizer adapter can refine later |
| Quota is request count, not spend, and is disabled when gateway is off | Low | Worker checks limits only when `LLM_ENABLED=true`; `0` means unlimited | Accepted; docs state this. Add cost budget and always-on policy when billing exists |
| Request logging could grow unbounded (append-only ledger with no retention) | Low | `llm_usage_no_update` blocks DELETE; retention is an open item | Local-only data growth; add reviewed purge procedure after SRS retention decision |
| `usage.read` is granted to all workspace roles including viewer | Low | Permission matrix update in `permissions.js`; viewers already read workspace, agents and runs | Usage rows hold metadata only, no prompt or secret. Revisit if per-role billing visibility is required |
| No audit event for usage reads | Low | Usage route performs no audit write | Read-only metadata; add access auditing if compliance requires it. Usage writes happen only through run completion |
| Full live API → worker → real Python runtime with gateway enabled not run | Medium | Integration test uses in-process fake runtime; live runtime check used gateway disabled; provider is faked in tests | Wire format and policy envelope are covered by unit/integration tests. Add end-to-end check with a local fake provider before enabling a real provider |
| CI run not observed; `verify:llm` and gateway tests unproven on GitHub | Low | `.github/workflows/ci.yml` adds `verify:llm`; local checks pass | Check Actions after push |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL | Unchanged. Do not expose API or runtime outside localhost |

### 15.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start CORE-09 only on user command: confirm Central Orchestrator, Workflow Engine and Memory scope from the plan and PDFs | plan + PDFs, docs | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Add an end-to-end check with real API, worker, Python runtime and a local fake OpenAI-compatible server | `tests/integration/` or script | One run records usage through real HTTP with gateway enabled; scratch DB dropped; no external network |
| P1 | Add prompt version constants and persist them in usage metadata | `services/ai-runtime/app/llm/`, `apps/api/src/usage/` | Usage row carries prompt version; schema docs updated; tests |
| P1 | Document and run a synthetic-data provider evaluation before enabling `LLM_ENABLED=true` locally | docs/runbook | Privacy, limits, failure modes and cost recorded; key stays in `.env`; decision recorded |
| P1 | Carried: lease heartbeat, roster seeding, per-IP rate limiting, least-privilege DB role, GitHub Actions check | earlier paths | Earlier acceptance criteria still apply |
| P2 | Add cost budget ceilings and provider rate-limit handling | gateway + usage | USD/day and per-minute limits enforced; tests with fake provider |
| P2 | Add retention/purge procedure for `llm_usage`, terminal runs and jobs | script/migration + runbook | Reviewed policy; append-only guarantees respected or explicitly changed; test |
| P2 | Add quota warning/exceeded notifications | observability/notification subpart | Operator receives alert without secrets |
| P3 | Add the 60-item security constitution and remaining carried items | `docs/security/` and earlier paths | Reviewed checklist with status per item |

### 15.5 Final Decision

**CONTINUE** — Phase 1 / CORE-08 delivers the confirmed scope: the Python runtime has a centralized LLM Gateway with a single OpenAI-compatible adapter, disabled by default and fail-closed config; agent `modelPolicy.allowedProviders` is enforced before any provider call; prompt redaction, hard token ceilings, timeout, concurrency cap, bounded retry and normalized safe errors are implemented and tested; migration 0006 adds an append-only usage ledger; the worker records normalized usage and enforces workspace/workflow daily request quotas when enabled; the API exposes a permission-checked usage report with summary, quota state, by-model, by-workflow and recent rows. All 94 Node unit tests, 58 Python unit tests, usage and regression integrations, static checks and live API/runtime start checks pass. No live provider call was made and `LLM_ENABLED` stays `false`. Provider evaluation, fallback, cost budgets, prompt version tags, retention, alerts and tool/sandbox/orchestration work belong to later subparts and are recorded as missing, not hidden. No critical or high-severity issue blocks CORE-09.

---

## 16. Phase 1 / CORE-09 Review — Central Orchestrator, Workflow Engine and Memory

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P1 / CORE-09 — central orchestrator, workflow engine and memory |
| Review date | 2026-12-25 |
| Reviewed commit | `258c81d` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-07, FR-12, FR-15, NFR-02; SYNTRA_03 v1.1 §8; SYNTRA_04 v1.1 §8; PDF 04 orchestration and memory rules; ADR 0003, ADR 0007, ADR 0009 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDFs: CORE-09 is Central Orchestrator, Workflow Engine and Memory. Delivered: deterministic planner with GENESIS/AEGIS templates and custom task DAGs, workflow and task APIs, plan approval gate, durable workflow tick in the Node worker, run reconciliation, bounded task retries, parallel cap, append-only checkpoints, pause/resume/cancel, PostgreSQL scoped memory with keyword search and expiry, and engine memory injection. Semantic vector memory, task-level approvals and the Command Center UI belong to later subparts. |

### 16.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from project plan and PDFs | Plan subpart list: CORE-09 = Central Orchestrator, Workflow Engine and Memory. FR-07 orchestration, FR-12 recovery, FR-15 memory, NFR-02 state persistence, PDF 03 §8 states; recorded in ADR 0009 | Pass |
| Migration 0007 and state model | `infrastructure/database/migrations/0007_workflows_memory.sql`: six tables, workflow/task/approval state checks, unique idempotency, append-only checkpoint trigger `workflow_checkpoints_no_update`, final-decision trigger `workflow_approvals_final`; `npm run db:migrate` applied 0007; `db:status`: `7 applied, 0 pending, 0 drift`; integration test checks tables, idempotent migration and both triggers | Pass |
| Planner decomposition and DAG | `planner.js`: GENESIS (`requirements -> implementation -> verification`) and AEGIS (`scope -> analysis -> report`) templates, custom plans up to 24 tasks, strict key whitelist, duplicate/missing/self dependency rejection, Kahn cycle check (`plan_cycle`), attempt bounds 1–10; `workflow-planner.test.js` covers templates, custom plans and invalid cases | Pass |
| Eligible agent selection | Active agents in the workflow division with matching capability, or validated explicit `agentId`; errors `no_eligible_agent` and `agent_not_eligible`; store re-checks active division agents in transaction; unit and integration tests cover selection and ineligible cases | Pass |
| Workflow permissions and division scope | `permissions.js` adds `workflows.read`, `workflows.manage`, `memory.read`, `memory.write` and `DIVISIONS`, `readDivisionsForRole`, `canReadDivision`, `canManageDivision`; owner/admin both divisions, developer GENESIS, security_analyst AEGIS, viewer read-only; `workspace-permissions.test.js` and integration tests cover create/list/get/manage denials | Pass |
| Workflow lifecycle API | Routes `POST/GET /`, `GET /:id`, `POST /:id/plan`, `/start`, `/approvals/:approvalId/decision`, `/pause`, `/resume`, `/cancel`; strict validation and stable error codes; idempotent create replay returns 200; `workflow-service.test.js` and `workflow-routes.test.js` cover success, errors and hidden 500 details; integration test covers full lifecycle | Pass |
| Plan approval gate | Plan defaults to `requireApproval=true` -> `AWAITING_APPROVAL` + pending approval; approve -> `RUNNING`, root tasks `READY`, tick job; reject -> `CANCELLED` with `approval_rejected` and cancelled tasks; decided approval cannot be changed or deleted (trigger); start only from `PLANNED`; integration tests cover approve, reject and replay denial | Pass |
| Durable workflow engine and worker | `workflow.tick` handler wired in `worker-cli.js`; `engine-store.tickWorkflow` locks workflow and task rows with `FOR UPDATE`, reconciles task runs, promotes tasks only when all dependencies succeeded, dispatches `READY` tasks up to `max_parallel_tasks`, creates `agent_runs` and `agent.run` jobs with idempotency keys `wf:<workflowId>:<taskId>:<attempt>` and `run:<runId>`; integration test proves cap 1 keeps one task running, dependency order `a,b,c`, and 3 completed runs | Pass |
| Contract-validated task inputs and memory injection | `task-builder.js` builds `agent-task` v1.0 with `workflow_objective`, dependency summaries and up to 5 scoped memory records, validates with `@syntra/contracts`; integration test checks inputs include `memory.architecture`, exclude expired memory, include `dependency.requirements` and `dependency.a/b`; unit tests cover validity and caps | Pass |
| Bounded retries and failure handling | Failed or timed-out task run moves task to `RETRY_WAIT` and schedules a delayed tick until `max_attempts`; exhausted task fails workflow, cancels remaining tasks/runs/jobs and appends `workflow_failed` checkpoint; missing run and dispatch failures also fail closed; integration tests cover retry to success (2 attempts), failure after 1 attempt, timeout reconciliation and audit events without content | Pass |
| Pause, resume and cancel | Pause stops dispatch (tick no-op), resume sets `RUNNING` and enqueues tick; cancel blocks terminal states, cancels active runs, pending agent jobs, pending tick jobs, pending approvals and unfinished tasks; integration test checks no runtime calls after pause or cancel and all cancelled rows | Pass |
| Persisted checkpoints | Append-only `workflow_checkpoints` stores planned, approval, pause, resume, progress, verifying, completed, failed and cancelled snapshots with task status and attempts; integration test checks labels and rejects UPDATE/DELETE via trigger | Pass |
| Scoped memory API | `memory_records` with scope `(workspace, division, optional workflow)`, unique key per scope (`memory_key_taken` 409), kinds, content/metadata limits, optional future expiry, expired rows hidden; GET requires `division`, workspace/division role policy, workflow must exist and match division; viewer reads both, writes denied; `memory-service.test.js`, `memory-routes.test.js` and integration tests cover scopes, search, kind, limit, uniqueness, expiry, denials and audit without content | Pass |
| Audit trail | Workflow actions `workflow.create/plan/start/approval/pause/resume/cancel/access` and engine events `task_dispatch/task_complete/task_retry/failed/complete` plus `memory.create/read/access`; metadata stores IDs, task keys, attempts, division, scope, kind, count and error codes only; integration tests confirm objectives, memory content and approval notes are absent | Pass |
| Unit tests | `npm test`: contracts 6, database 13, shared-config 13, api 86 -> 118 pass, 0 fail | Pass |
| Python unit tests | `python -m unittest discover -s services/ai-runtime/tests`: 58 pass, 0 fail (unchanged from CORE-08) | Pass |
| Workflow integration test | `npm run test:integration:workflows`: 6 pass, 0 fail on scratch DB `syntra_workflows_test` (created and dropped) | Pass |
| Regression integration tests | `workflows` 6, `runtime` 3, `agents` 3, `workspaces` 4, `auth` 5, `usage` 2, `db` 1 -> all pass; scratch DBs created and dropped | Pass |
| Static checks | `verify:env`, `verify:compose`, `verify:database`, `verify:runtime`, `verify:llm`, `verify:workflows` PASSED; `git diff --check` clean; 45 staged files include no real `.env`, no pycache and no secret values | Pass |
| Live API server start | `node apps/api/src/server.js`: `/health` 200; workflow route without token 401 `{"error":"unauthorized"}`; memory route without token 401 `{"error":"unauthorized"}`; server stopped, next call `000` | Pass |
| Live Python runtime start | `python -m app.server` with gateway disabled: `/health` 200 `{"status":"ok","app":"SYNTRA","env":"local"}`; stopped after check | Pass |
| Main database unchanged by tests | Main `syntra` DB: 0 users, 0 workspaces, 0 agents, 0 runs, 0 jobs, 0 usage rows, 0 audit rows, 0 workflows, 0 tasks, 0 memory rows, 7 migrations | Pass |
| ADR and docs | ADR 0009, `docs/architecture/orchestrator.md`, `docs/architecture/memory.md`; updates to database, overview, agent runtime, workspaces, security baseline, local development runbook, database README, README, CI and verify scripts | Pass |

### 16.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Semantic/vector memory in Qdrant | FR-15 baseline uses PostgreSQL keyword search only; no embeddings, vector index or metadata-filtered Qdrant retrieval exists | Design embedding pipeline, Qdrant metadata filters for workspace/division/workflow, rebuild path and tests; keep PostgreSQL as source of truth | No |
| Task-level approval gates and Approval Center | Only plan-level approval exists; no task gate or UI to review plans, tasks and approvals | Add task gate rules, API and Command Center approval view in later subparts | No |
| Cross-division workflows | Each workflow belongs to one division; a single objective cannot coordinate GENESIS and AEGIS tasks | Define division handoff and combined objective rules before adding mixed workflows | No |
| Memory and checkpoint retention/purge | Memory rows, checkpoints, workflow rows and audit rows grow without cleanup; retention periods are an open SRS decision | Add reviewed retention script/migration and runbook after SRS decision; respect append-only triggers | No |
| Realtime workflow progress notifications | Status is available only by polling; no Socket.IO or notification channel exists | Add progress/notification delivery in CORE-10 or later | No |
| Full live API -> worker -> real Python runtime workflow run | Workflow integration test uses an in-process fake runtime; API and Python runtime were started live separately for health/auth checks only | Add a scratch-DB end-to-end check that runs real API, worker and Python runtime with no external network | No |
| Carried open items | Tool registry/broker, sandbox, live provider evaluation, fallback, cost budgets, prompt versions, lease heartbeat, roster seeding, per-IP rate limiting, least-privilege DB role, email verification/invitations/recovery, CORS/CSRF, 60-item security constitution, CI run never observed, backups only for PostgreSQL | Tracked from earlier reviews | No |

### 16.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Planner is deterministic templates, not LLM decomposition | Medium | `planner.js` offers two division templates and custom tasks; no model call | Accepted for local-first baseline. Custom plans cover other shapes; LLM-assisted planning can be added behind the gateway later with the same DAG validation |
| Memory is plaintext in PostgreSQL and keyword search only | Medium | `memory_records.content text`, `LIKE` query; no encryption or vector search | Local-only database; docs forbid secrets in memory content. Add encryption/retention policy and semantic retrieval later |
| Viewer can read workflows and memory in both divisions | Low | `workflows.read` and `memory.read` granted to viewer; division read helper includes both for viewer | Matches read-only workspace visibility and existing role model. Revisit if memory needs stricter read roles; writes remain denied |
| Workflow state progression depends on a running worker | Medium | Tasks stay `READY` and tick jobs stay `pending` without worker; engine is not in the API process | Documented in runbook; no in-process fallback. Monitoring/alerts and worker health belong to CORE-10 observability |
| Approval gate is plan-level only | Medium | Only `workflow_approvals` gate `plan` is created; task dispatch has no further human gate | Accepted for CORE-09 baseline. Consequential tool/action gates belong to later approval and tool-broker work |
| Integration tests fake the Python runtime and use zero retry delay | Low | `workflows.integration.test.js` uses in-process fake runtime, `retryDelayMs: 0`, worker backoff 0 | Wire format and contracts covered; live runtime health checked separately. Real-process end-to-end and real delays remain a P1 follow-up |
| Workflow tick locks workflow and task rows for the transaction | Low | `engine-store.js` uses `FOR UPDATE` on workflow and tasks; plan max 24 tasks, parallel cap 20 | Bounded by plan limits. Long transactions are possible with many tasks; monitor if plan size grows |
| Append-only checkpoints and audit rows have no retention | Low | Triggers block UPDATE/DELETE; no purge script | Local data growth only; add reviewed retention procedure after SRS decision |
| CI run not observed; new workflow checks unproven on GitHub | Low | `.github/workflows/ci.yml` adds `verify:workflows`; all local checks pass | Check Actions after push |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL | Unchanged. Do not expose API or runtime outside localhost |

### 16.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start CORE-10 only on user command: confirm Command Center, Observability, Notifications and Core Integration scope from the plan and PDFs | plan + PDFs, docs | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Add real-process end-to-end workflow check (API, worker, Python runtime) on a scratch DB | `tests/integration/` or script | Workflow executes through real HTTP, memory injected, scratch DB dropped, no external network |
| P1 | Add task-level approval gates and Approval Center API/UI | workflow/approval routes, Command Center | Consequential task or action requires a pending approval; decisions are final and audited |
| P1 | Design Qdrant vector memory with strict metadata filters | `apps/api/src/memory/`, docs | Embeddings rebuildable from PostgreSQL; workspace/division/workflow filters mandatory; tests with Qdrant |
| P1 | Add memory/checkpoint retention and purge procedure | script/migration + runbook | Reviewed policy; append-only guarantees respected or changed explicitly; test |
| P1 | Carried: lease heartbeat, roster seeding, live provider evaluation, cost budgets, prompt versions, per-IP rate limiting, least-privilege DB role, CI check | earlier paths | Earlier acceptance criteria still apply |
| P2 | Add workflow progress notifications and observability metrics | CORE-10 observability/notifications | Workflow state changes visible with no secrets; tests |
| P2 | Add cross-division workflow handoff rules | orchestrator/planner | Division boundaries and approval rules defined before implementation |
| P3 | Add the 60-item security constitution and remaining carried items | `docs/security/` and earlier paths | Reviewed checklist with status per item |

### 16.5 Final Decision

**CONTINUE** — Phase 1 / CORE-09 delivers the confirmed scope: migration 0007 adds persisted workflows, tasks, dependency edges, approvals, append-only checkpoints and scoped memory; the deterministic planner validates templates and custom DAGs and selects eligible active division agents; the API exposes role- and division-checked create, plan, approval, start, pause, resume and cancel actions; the Node worker runs transactional `workflow.tick` jobs that reconcile runs, retry tasks within bounds, enforce the parallel cap, dispatch contract-validated agent runs, inject scoped memory and write checkpoints; memory is authorized by workspace, division and workflow scope with expiry, uniqueness and audit rules. All 118 Node unit tests, 58 Python unit tests, 6 workflow integration tests and all regression integrations, static checks and live API/runtime checks pass. Semantic vector memory, task-level approval gates, cross-division workflows and a real-process end-to-end workflow check are recorded as missing, not hidden. No critical or high-severity issue blocks CORE-10.

---

## 17. Phase 1 / CORE-10 Review — Command Center, Observability, Notifications and Core Integration

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P1 / CORE-10 — Command Center, observability, notifications and core integration |
| Review date | 2026-12-25 |
| Reviewed commit | `7f470eb` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-03, FR-13, FR-17, NFR-05, NFR-07, NFR-09; SYNTRA_02 v1.1 §6, §8, P8, P9; SYNTRA_03 v1.1 §3, §6, §12; SYNTRA_04 v1.1 §12; ADR 0003, ADR 0005, ADR 0007, ADR 0009, ADR 0010 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDFs: CORE-10 is Command Center, Observability, Notifications and Core Integration. Delivered: deterministic objective classifier, division-linked plans using CORE-09 workflows, plan and explicit AEGIS handoff approval gates, consolidated results, in-app deduplicated notifications, observability overview, audit query, correlation traces and request counters. Command Center UI, realtime push, email/webhook delivery, automatic artifact transfer, task-level approvals and OpenTelemetry export are not built and are recorded as missing. |

### 17.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from project plan and PDFs | Plan subpart list: CORE-10 = Command Center, Observability, Notifications and Core Integration. FR-03, FR-13, FR-17, NFR-05, NFR-07, PDF 02 §8, PDF 04 §12; recorded in ADR 0010 and `docs/architecture/command-center.md` | Pass |
| Migration 0008 and data model | `infrastructure/database/migrations/0008_command_center_observability.sql`: `command_requests`, `command_workflows`, `command_approvals` with trigger `command_approvals_final`, `notifications` with per-user dedupe index, correlation and audit indexes; 0001–0007 unchanged; `npm run db:status`: `8 applied, 0 pending, 0 drift`; integration test checks tables, idempotent re-apply and final-decision trigger | Pass |
| Deterministic objective classification | `apps/api/src/commands/classifier.js` matches GENESIS/AEGIS word-boundary signals, defaults to `genesis`, returns both divisions on mixed signals, accepts explicit unique known `divisions` override; stores only divisions, source and signal words, not the objective; `commands-classifier.test.js` passes | Pass |
| Reviewable plan before any work | `POST /commands` creates `DRAFT`; `POST /:id/plan` creates one CORE-09 workflow per division (`PLANNED`, template tasks and dependencies) in one locked transaction with shared `correlation_id` and idempotency key `cmd:<id>:<division>`, then sets `AWAITING_APPROVAL`; missing capability returns `409 no_eligible_agent` with no partial plan; integration test checks linked workflows and no runs before approval | Pass |
| Combined GENESIS + AEGIS coordination | `command_workflows` links both division workflows to one command; `status` and `results` aggregate them; integration test runs both divisions through the worker and checks three GENESIS plus three AEGIS calls | Pass |
| Explicit, permission-checked AEGIS handoff | Plan for a command with AEGIS requires `handoff: { target, scope, artifactRefs? }` (strict keys and lengths, `400 invalid_handoff`); AEGIS workflow objective and task inputs are built only from the handoff; integration test checks the handoff text reaches AEGIS calls and the GENESIS objective text does not; GENESIS-only command with handoff is rejected | Pass |
| Approval gates final and atomic | Gates `command_plan` always and `aegis_handoff` when AEGIS is required; approve both starts every linked workflow (`RUNNING`, root tasks `READY`, started checkpoint, one tick job per division); rejection cancels command, planned workflows, unfinished tasks and pending approvals; decided approvals cannot change (trigger); integration test covers both gates, rejection and replay denial; approval list is ordered plan gate first | Pass |
| Command role and division permissions | `permissions.js` adds `commands.read`, `commands.manage`, `observability.read`, `audit.read`, `notifications.read`, `notifications.manage`; owner/admin manage and read both divisions; developer and security_analyst manage/read only their division commands; viewer reads both and manages none; combined command returns `403 forbidden` to developer/security_analyst; unit, route and integration tests cover denials | Pass |
| Consolidated command result | `GET /commands/:id` reconciles terminal linked workflows to `COMPLETED`, `FAILED` or `CANCELLED` once, audits `command.complete`/`command.failed` and sends one deduped notification; `results` lists succeeded task summaries with workflow, division and task key; integration test checks both divisions' summaries | Pass |
| In-app notifications with dedupe | `notifications` module creates per-user rows with dedupe keys; sources wired: workflow plan approval (`workflows/service.js`), command approval and handoff gates, workflow terminal outcomes (`workflow-tick-handler.js`), command terminal state, quota warning/exceeded (`checkQuotaAlerts` from `agent-run-handler.js` on usage record); unit and integration tests check dedupe, recipients, foreign notification `404`, unread count and read/read-all | Pass |
| Notification content is minimal | Titles/bodies fixed text; payloads carry IDs, division, gate, status, counts, day and scope only; integration test checks no objective, handoff target/scope, approval note or secret appears in notifications or audit metadata | Pass |
| Observability overview | `GET /observability/overview` returns workflow, task, run, queue (with stale leases), command, approval, unread notification, usage and recent audit counters filtered by readable divisions; `observability-service.test.js`, routes unit test and integration test pass; summary failures do not fail the overview | Pass |
| Audit query | `GET /observability/audit` validates `action`, `outcome`, `division`, `resourceType`, `limit`; newest first; division-scoped (developer sees GENESIS and core, security_analyst sees AEGIS and core; unreadable division filter returns `403`); integration test checks filters and scope | Pass |
| Correlation trace (NFR-05) | `GET /observability/traces/:correlationId` validates the id and returns readable workflows, tasks, runs, jobs (no payloads) and usage rows; command, both workflows, tasks, runs and jobs share one correlation id; integration test checks both divisions for owner/admin and GENESIS only for developer; `404 trace_not_found` for unknown ids | Pass |
| API request metrics | `observability/metrics.js` middleware counts requests, 5xx errors, error rate, average and maximum latency and uptime; attached in `app.js` and exposed as `overview.api`; documented as process-local and reset on restart | Pass |
| Worker and core integration | Command started workflows enqueue standard `workflow.tick` jobs; existing CORE-09 engine executes tasks; `agent-run-handler` calls `onUsageRecorded` for quota alerts; workers, timers and services are wired in `server.js` and `worker-cli.js`; workflow/engine/agent-handler unit tests updated and pass | Pass |
| Errors hide internals | Command, notification and observability errors map to stable codes only; unexpected route errors return `500 internal_error`; validation rejects malformed ids, keys, filters and unknown body keys; route unit tests pass | Pass |
| Unit tests | `npm test`: contracts 6, database 13, shared-config 13, api 115 (was 86) → 147 pass, 0 fail | Pass |
| Python unit tests | `python -m unittest discover -s services/ai-runtime/tests`: 58 pass, 0 fail (unchanged from CORE-08) | Pass |
| Command Center integration test | `npm run test:integration:command-center`: 3 pass, 0 fail on scratch DB `syntra_command_center_test` (created and dropped); covers migration 0008, classification, plan gates, handoff boundary, rejection, approved worker run, aggregation, trace, audit, inbox and quota alerts | Pass |
| Regression integration tests | `test:integration:workflows` 6 pass, `runtime` 3 pass, `db` 1 pass; scratch DBs created and dropped; other integrations unchanged by this subpart | Pass |
| Static checks | `verify:env`, `verify:compose`, `verify:database`, `verify:runtime`, `verify:llm`, `verify:workflows`, `verify:command-center` PASSED; `git diff --check` clean; feat commit has 51 files, no `.env`, no pycache and no secret values | Pass |
| Live API server start | `node apps/api/src/server.js` on `http://127.0.0.1:4000`: `/health` 200; `/api/workspaces/<ws>/commands`, `/notifications`, `/observability/overview` and `/observability/audit` without token 401; server stopped after check | Pass |
| Main database unchanged by tests | Main `syntra` DB: 0 users, 0 workspaces, 0 agents, 0 runs, 0 jobs, 0 usage rows, 0 audit rows, 0 workflows, 0 tasks, 0 memory rows, 0 commands, 0 notifications, 8 migrations | Pass |
| ADR and docs | ADR 0010, `docs/architecture/command-center.md`, `docs/architecture/observability.md`, `docs/architecture/notifications.md`; updates to overview, database, workspaces, orchestrator, background jobs, security baseline, local development runbook, database README, README, CI and verify scripts | Pass |

### 17.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Command Center and Approval Center UI | FR-03 and PDF 02 P8/P9 describe a web surface to review plans, approvals and division progress. CORE-10 is API only; `apps/web` is planned for roadmap P10 | Build the web app screens on these routes, including plan review, handoff form and inbox | No |
| Realtime progress push | Status and notifications are read by polling; no Socket.IO/WebSocket event is emitted | Add authenticated realtime events for workflow, command and notification changes; keep REST as fallback | No |
| Email, webhook and desktop notification delivery | `SMTP_ENABLED=false`; no provider selected; notifications stay in PostgreSQL | Add a delivery adapter and user preferences after a provider decision; keep in-app as source of truth | No |
| Automatic GENESIS-to-AEGIS artifact transfer and findings return path | Handoff target, scope and `artifactRefs` are declared by the user at plan time; CORE-09 has no artifact service and no return/rework flow; AEGIS findings are not fed back to GENESIS automatically | Add artifact references and a reviewed rework flow before supporting fully automatic combined runs | No |
| LLM-assisted classification and planning | Classifier is deterministic keyword matching with an explicit `divisions` override; plans use division templates | Consider gateway-assisted classification later with the same validation and explicit handoff rules | No |
| Task-level approvals | Only workflow plan, command plan and AEGIS handoff gates exist | Add consequential-action and task gates with the tool broker and Approval Center UI | No |
| External telemetry export and dashboards | API request counters are process-local; OpenTelemetry stays disabled (`OTEL_ENABLED=false`); no log shipping or dashboards | Add opt-in OpenTelemetry/metrics export and an operator dashboard after local-first baseline | No |
| Command cancel route and worker-side reconciliation | Commands are cancelled only by gate rejection; command terminal state is reconciled lazily on `GET /commands/:id`, not by a worker | Add `POST /commands/:id/cancel` and/or a scheduled reconciler if commands must finish without reads | No |
| Retention cleanup for commands, approvals and notifications | Rows grow without automatic cleanup; retention is an open SRS decision | Add reviewed retention script/migration and runbook | No |
| Carried open items | Tool registry/broker, sandbox, live provider evaluation, fallback, cost budgets, prompt versions, lease heartbeat, roster seeding, per-IP rate limiting, least-privilege DB role, email verification/invitations/recovery, CORS/CSRF, 60-item security constitution, CI run never observed, backups only for PostgreSQL, full live API→worker→real runtime flow, Qdrant vector memory, memory/checkpoint retention | Tracked from earlier reviews | No |

### 17.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Combined command is hidden from developer and security_analyst | Low | `commands.read` requires readable divisions; a combined GENESIS + AEGIS command is readable by owner/admin/viewer only; single-division roles read their division workflow directly | Intentional least-privilege choice to avoid exposing the other division's objective. Documented in runbook and ADR 0010; revisit if cross-division summary sharing becomes a requirement |
| Command completion depends on a read | Medium | Status aggregation runs inside `GET /commands/:id` and `GET /commands` list does not reconcile; a command can stay `RUNNING` in the table until the next detail read | Accepted for baseline; no data loss because workflows hold the real state. Add a reconciler or cancel route as follow-up |
| Baseline starts both division workflows together after all gates | Medium | `startCommand` starts GENESIS and AEGIS linked workflows at once; no sequential wait for GENESIS artifacts | Handoff target, scope and artifact refs must be given and approved before AEGIS runs. Sequential artifact flow is recorded as missing and belongs to a reviewed cross-division flow |
| Deterministic classifier can misclassify | Low | `classifier.js` uses word-boundary signal lists and defaults to `genesis` | Plan is always reviewed before approval and `divisions` can be given explicitly; LLM-assisted classification deferred |
| Notifications are plaintext in PostgreSQL and in-app only | Low | `notifications` table stores generic title, body and ID payload; no email/webhook | Payloads carry no objective, handoff or note content. Add delivery and retention after a provider/privacy decision |
| Notifications are not audited and reads are not audited | Low | Notification routes only read/update `read_at`; audit rows cover the actions that create notifications | Generic content only; add access audit if compliance requires it |
| Quota alerts fire only when the worker records usage | Low | `checkQuotaAlerts` called from `onUsageRecorded`; no scheduled alert loop; with `LLM_ENABLED=false` no usage rows exist | Accepted for local-first baseline. Add a scheduled quota check when the gateway is enabled |
| API request counters are process-local | Low | `createRequestMetrics` holds counters in memory; overview returns `api: null` in `createApp` without middleware | Documented in `observability.md`; not durable telemetry. Add OpenTelemetry/metrics export later |
| Audit and trace responses include task titles and workflow titles | Low | Overview recent items, approval items and trace tasks include titles; no objectives, payloads or secrets | Workspace-scoped and division-filtered. Titles are required for operators to identify blockers; forbid sensitive text in titles |
| Integration test fakes the Python runtime and uses three canned AEGIS tasks | Low | `command-center.integration.test.js` uses fake runtime and fake templates matching the current AEGIS template | Wire format and boundaries covered; template change requires test update. Real-process end-to-end remains a carried follow-up |
| Integration test fixes were test-side | Low | Approval order fixed in `commands/store.js` (explicit gate order because gates share one transaction timestamp); test expected a rejected command's approved plan gate to stay `APPROVED`; quota row query ordered explicitly; AEGIS objective assertion aligned to handoff-only build | No product behavior was weakened; assertions match the documented rules |
| CI run not observed; new CORE-10 checks unproven on GitHub | Low | `.github/workflows/ci.yml` adds `verify:command-center` and `verify-database` covers new docs/tests; local checks pass | Check Actions after push |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL | Unchanged. Do not expose API or runtime outside localhost |

### 17.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start the next subpart only on user command: confirm scope from the plan and PDFs | plan + PDFs, docs | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Add Command Center and Approval Center UI screens | `apps/web` (roadmap P10) | Plan review, handoff form, approval decisions and inbox use the CORE-10 routes; role and division rules match the API |
| P1 | Add command cancel route and/or worker-side status reconciler | `apps/api/src/commands/`, worker | Cancel blocks terminal states and cancels linked work; or a scheduled reconciler updates terminal commands without reads; tests |
| P1 | Add real-process end-to-end check (API, worker, Python runtime, command flow) on a scratch DB | `tests/integration/` or script | Combined command runs through real HTTP to completion; scratch DB dropped; no external network |
| P1 | Add task-level approvals and automatic artifact transfer/rework rules | workflow/approval routes, orchestrator, Command Center | Consequential task gates and reviewed handoff return path with tests |
| P1 | Design Qdrant vector memory, retention/purge for workflows, commands, notifications, runs and usage | `apps/api/src/memory/`, scripts/migration + runbook | Reviewed policies; append-only guarantees respected; tests |
| P1 | Carried: lease heartbeat, roster seeding, live provider evaluation, cost budgets, prompt versions, per-IP rate limiting, least-privilege DB role, CI check | earlier paths | Earlier acceptance criteria still apply |
| P2 | Add realtime progress push and email/webhook notification delivery | `apps/api`, notification adapter | Authenticated events and opt-in delivery; no secret or content leakage; tests |
| P2 | Add opt-in OpenTelemetry metrics/traces export and operator dashboard | `apps/api/src/observability/` | Disabled by default; no external telemetry unless configured; tests |
| P3 | Add the 60-item security constitution and remaining carried items | `docs/security/` and earlier paths | Reviewed checklist with status per item |

### 17.5 Final Decision

**CONTINUE** — Phase 1 / CORE-10 delivers the confirmed scope: migration 0008 adds command requests, linked division workflows, final approval gates, deduplicated per-user notifications and correlation/audit indexes; the Command Center classifies objectives, plans one CORE-09 workflow per division atomically, requires an explicit approved handoff with only target, scope and artifact references for AEGIS, starts all linked workflows only when every gate is approved, rejects and cancels atomically, and aggregates terminal state and task summaries; in-app notifications cover approval waits, workflow and command outcomes and quota warning/exceeded with minimal payloads; observability exposes a division-scoped overview, filtered audit reads and correlation traces across workflows, tasks, runs, jobs and usage plus process-local request counters. All 147 Node unit tests, 58 Python unit tests, 3 Command Center integration tests, workflow/runtime/db regressions, all seven verify scripts and live API start/auth checks pass. Command Center UI, realtime push, outbound delivery, automatic artifact transfer, task-level gates, cancel route, OpenTelemetry export and retention are recorded as missing, not hidden. No critical or high-severity issue blocks the next subpart.

---

## 19. Phase 2 / GEN-01 Review — GENESIS Foundation and Project Management

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P2 / GEN-01 — GENESIS foundation and project management |
| Review date | 2026-12-26 |
| Reviewed commit | `ec97efd` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-04, FR-17, NFR-01, NFR-08, §5, §8; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §4 steps 1–2; SYNTRA_04 v1.1 §6; ADR 0003, ADR 0005, ADR 0009, ADR 0011 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDFs: GEN-01 is GENESIS Foundation and Project Management. Delivered: GENESIS project record with objective, stack preferences, constraints and lifecycle `DRAFT -> CONFIGURED -> ACTIVE -> ARCHIVED`; GENESIS-only division permissions; active-name uniqueness; idempotent create; workflow project boundary (`workflows.project_id`, GENESIS-only, ACTIVE project only); content-free audit rows. Requirements analysis, requirements review/approval, approval gates, project files/terminal/Git and UI are not built and are recorded as missing. |

### 19.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from project plan and PDFs | Plan subpart list: GEN-01 = GENESIS Foundation and Project Management. FR-04 (create projects, submit requirements/stack preferences), PDF 03 §4 steps 1–2 (create project and ownership scope; choose stack and constraints, validate input), PDF 04 §6 (Workspace → Project → Workflow), NFR-08 (project boundary); recorded in ADR 0011 and `docs/architecture/genesis-projects.md` | Pass |
| Migration 0009 and data model | `infrastructure/database/migrations/0009_genesis_projects.sql`: `genesis_projects` with status check, JSONB stack/constraints arrays, idempotency key, active-name unique index, `updated_at` trigger; `workflows.project_id` with GENESIS-only check and composite workspace FK (`ON DELETE SET NULL (project_id)`); 0001–0008 unchanged; `npm run db:migrate` applied 0009 once; `npm run db:status`: `9 applied, 0 pending, 0 drift`; integration test checks table, column and idempotent re-apply | Pass |
| Create project and ownership scope | `POST /api/workspaces/:ws/genesis/projects` stores workspace, name, objective, creator, correlation id in `DRAFT`; optional `idempotencyKey` replays with `200`; unit and integration tests pass | Pass |
| Stack preferences and constraints (FR-04) | `PUT /:projectId/configuration` validates `stack` (1–20 items, 1–80 chars) and `constraints` (0–20 items, 1–200 chars), trims and case-insensitively deduplicates, stores JSONB arrays, sets `CONFIGURED` and `configured_at`; reconfigure allowed in `DRAFT`/`CONFIGURED` only; unit and integration tests cover valid and invalid lists | Pass |
| Validate input and lifecycle | Name 1–120 without control characters; objective 1–4000; `PATCH` allowed only in `DRAFT`/`CONFIGURED` (`409 project_not_editable`); activate only from `CONFIGURED` (`409 project_not_activatable`); archive from any non-archived state (`409 project_already_archived` on repeat); archived rows read-only; tests cover every transition and error | Pass |
| Name uniqueness | Partial unique index on `(workspace_id, lower(name)) WHERE status <> 'ARCHIVED'` returns `409 project_name_taken`; integration test checks duplicate name, case-insensitive duplicate and name reuse after archive | Pass |
| GENESIS division permissions | `projects.read` (all roles) and `projects.manage` (non-viewer roles) added, then `canReadDivision`/`canManageDivision('genesis')` apply: owner/admin/developer manage; viewer reads only; security_analyst `403 forbidden` (`division_forbidden` in audit); non-members `404 workspace_not_found`; permissions unit test, service test, route test and integration test cover denials | Pass |
| Workflow project boundary (NFR-08, PDF 04 §6) | `POST /workflows` accepts optional `projectId` for `genesis` only: wrong division or bad id `400 invalid_project`, unknown or other-workspace project `404 project_not_found`, non-ACTIVE project `409 project_not_active`; workflow response exposes `projectId`; database FK and check constraint reject AEGIS or cross-workspace links even by direct SQL (integration test); deleting a project clears links only (integration test) | Pass |
| Project detail shows linked work | `GET /genesis/projects/:projectId` returns the project plus up to 50 linked workflows (id, title, status, correlationId, timestamps), newest first; integration test checks the attached workflow appears | Pass |
| Audit is content-free | `genesis` division audit rows with `resource_type = 'project'`: `project.create/update/configure/activate/archive` ok and denied plus `project.access` denied; metadata holds status, counts, changed field names, correlation id or reason; integration test checks name, objective, stack and constraint text never appear; static check passes | Pass |
| Errors hide internals | `ProjectError` maps to stable codes only; unexpected route errors return `500 internal_error`; route unit test checks a database URL in an error string never leaks; validation rejects malformed ids, names, lists, keys and statuses | Pass |
| Unit tests | `npm test`: contracts 6, database 13, shared-config 13, api 122 (was 115; genesis service 4 + routes 3 added, permissions updated) → 154 pass, 0 fail. One intermittent api failure was seen once during the work; it was not captured and did not recur in four later full local runs | Pass |
| Python unit tests | `python -m unittest discover -s services/ai-runtime/tests`: 58 pass, 0 fail (unchanged; no Python change in GEN-01) | Pass |
| GENESIS integration test | `npm run test:integration:genesis`: 2 pass, 0 fail on scratch DB `syntra_genesis_test` (created and dropped); covers migration 0009, roles, validation, lifecycle, workflow boundary, archive rules, FK/check constraints and audit metadata | Pass |
| Regression integration tests | `test:integration:workflows` 6 pass, `test:integration:command-center` 3 pass on their scratch DBs; other integration tests unchanged by this subpart | Pass |
| Static checks | `verify:env`, `verify:compose`, `verify:database`, `verify:runtime`, `verify:llm`, `verify:workflows`, `verify:command-center`, `verify:genesis` PASSED; `git diff --check` clean; feat commit has 36 files, no `.env`, no pycache and no secret values | Pass |
| Live API server start | `node apps/api/src/server.js` on `http://127.0.0.1:4000`: `/health` 200; `GET /api/workspaces/<ws>/genesis/projects` without token returns `401 {"error":"unauthorized"}`; server stopped after check | Pass |
| Main database unchanged by tests | Main `syntra` DB: 0 users, 0 workspaces, 0 agents, 0 runs, 0 jobs, 0 usage rows, 0 workflows, 0 tasks, 0 memory rows, 0 commands, 0 notifications, 0 projects, 0 audit rows, 9 migrations | Pass |
| Code size | `apps/api/src/genesis/` has 12 files, 786 lines total, largest 157 lines (`store-writes.js`); split into validation, presenters, context, service, operations-core, operations-config, store-reads, store-writes, store-lifecycle, store, routes, index | Pass |
| ADR and docs | ADR 0011, `docs/architecture/genesis-projects.md`; updates to database, workspaces, orchestrator, overview, security baseline, local development runbook, database README, README, CI and verify scripts | Pass |

### 19.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Requirements analysis and review/approval (FR-04 second half) | PDF 03 §4 steps 3–4: agents produce structured requirements, user approves or revises, requirements are versioned. GEN-01 stores the project record and configuration only | Build GEN-02 (Product Manager and Business Analyst agents) and GEN-03 (requirements analysis and approval workflow) on this project record | No |
| Project execution approval gate | FR-10 requires a pause at configured gates. GEN-01 `activate` is a direct role-checked action; no approval record is attached to project activation | Add an approval gate for execution when GEN-03/GEN-05 planning arrives | No |
| Project files, terminal and Git workspace | SRS §8 says GENESIS works in isolated project workspaces with controlled file, terminal and Git tools. No tool broker or sandbox exists | Add the tool registry/broker and sandbox, then scope them with `project_id` | No |
| Project-scoped memory and artifacts | Architecture §6 and NFR-08 mention project scope; `memory_records`, runs and future artifacts have no `project_id` | Extend memory and artifact scoping to project when those subparts arrive | No |
| Project list filtering and pagination | `GET /genesis/projects` supports only `status` and returns up to 100 rows | Add pagination/search if the UI needs it | No |
| Project delete and retention | Archive is the only end state; a direct delete clears workflow links. Audit rows are append-only and no retention runs | Add reviewed retention policy/script after the SRS decision | No |
| GENESIS web UI | `apps/web` is planned for roadmap P10 | Build project create/configure/lifecycle screens on these routes | No |
| Carried open items | Tool registry/broker, sandbox, live provider evaluation, fallback, cost budgets, prompt versions, lease heartbeat, roster seeding, per-IP rate limiting, least-privilege DB role, email verification/invitations/recovery, CORS/CSRF, 60-item security constitution, CI run never observed, backups only for PostgreSQL, full live API→worker→real runtime flow, Qdrant vector memory, memory/checkpoint/notification retention, realtime push, outbound delivery, OpenTelemetry export, automatic GENESIS→AEGIS artifact transfer | Tracked from earlier reviews | No |

### 19.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Requirements submit/review from FR-04 is not in GEN-01 | Medium | FR-04 lists create projects, submit requirements/stack preferences, review requirements and approve execution; GEN-01 delivers create + stack/constraints + project lifecycle, while requirements analysis and approval are planned for GEN-02 and GEN-03 | Scope split recorded in ADR 0011 and this review; project identifier `correlation_id` and `project_id` are ready for those subparts |
| `activate` is a direct action without approval record | Low | `POST /:projectId/activate` checks `projects.manage` and status `CONFIGURED` only | No work is dispatched by activation alone; workflows still keep their own CORE-09 plan approval gate. Add a project gate with GEN-03 if needed |
| Project name uniqueness ignores archived projects | Low | Partial unique index `WHERE status <> 'ARCHIVED'`; archive frees the name | Intentional so history stays readable and names can be reused; archived projects keep their own id |
| Draft/archived projects with no stack exist (`DRAFT` has empty lists; direct SQL insert bypasses API validation) | Low | API configure requires 1–20 stack items; DB allows JSONB arrays of any content; integration test inserts a direct row to check audit metadata | Only the API path accepts user input; DB checks keep types. Tighten DB checks if direct SQL is used for seeding later |
| Workflow project link is nullable and not required for GENESIS workflows | Low | CORE-09 and Command Center tests create GENESIS workflows without `projectId` | Kept optional so CORE behavior and Command Center plans stay unchanged; GEN-03+ can require a project for GENESIS-planned work |
| Unknown body fields are ignored on project routes | Low | Services read only documented fields (same pattern as commands) | Mass assignment is not possible; only documented fields are stored. Strict key rejection can be added uniformly later |
| Project audit rows and lists grow without retention | Low | `audit_events` and `genesis_projects` have no cleanup; list limit 100 | Retention is a carried SRS decision; documented in `database.md` open items |
| Integration test uses direct SQL for a legacy row and FK checks | Low | `genesis.integration.test.js` inserts one direct row and a direct delete to verify DB checks | Test-side only; API behavior was already asserted in earlier steps |
| One intermittent unit test failure not reproduced | Low | During GEN-01 work one `npm test` run reported 1 api failure; output was not captured. Four later full runs (three in a row plus final) passed 154/154 | Watch the next CI/local runs; if it recurs, capture the test name and fix the cause |
| Transient Docker start issue during checks | Low | Docker Desktop pipe was briefly unavailable; restarted, then Compose stack healthy and all DB checks ran | Environment only; no project change |
| CI run not observed; new GEN-01 checks unproven on GitHub | Low | `.github/workflows/ci.yml` adds `verify:genesis`; `verify:database` covers new docs/tests; local checks pass | Check Actions after push |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL | Unchanged. Do not expose API or runtime outside localhost |

### 19.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start the next subpart only on user command: confirm GEN-02 scope from the plan and PDFs (Product Manager and Business Analyst agents) | plan + PDFs, docs | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Add requirements analysis, versioning and review/approval (FR-04 second half) | `apps/api/src/genesis/` (GEN-02, GEN-03), agents | Project links to requirements versions with approval record and tests |
| P1 | Extend project boundary to memory and artifacts | memory module, future artifact service | Rows carry `project_id`; cross-project reads denied; tests |
| P1 | Add approval gate for project execution and planning | GEN-03/GEN-05 paths | Activation/planning waits for an approval record with actor and timestamp |
| P2 | Add project list pagination/search, project delete/retention | `apps/api/src/genesis/`, script/migration | Reviewed rules; append-only audit respected; tests |
| P2 | Build GENESIS project UI screens | `apps/web` (roadmap P10) | Create, configure, activate and archive use the GEN-01 routes with matching roles |
| P2 | Carried: tool broker, sandbox, lease heartbeat, roster seeding, live provider evaluation, cost budgets, prompt versions, per-IP rate limiting, least-privilege DB role, CI check | earlier paths | Earlier acceptance criteria still apply |
| P3 | Add the 60-item security constitution and remaining carried items | `docs/security/` and earlier paths | Reviewed checklist with status per item |

### 19.5 Final Decision

**CONTINUE** — Phase 2 / GEN-01 delivers the confirmed scope: migration 0009 adds `genesis_projects` with a validated lifecycle, JSONB stack and constraints, active-name uniqueness and idempotent create, and adds `workflows.project_id` with a GENESIS-only composite workspace foreign key; the API exposes create, list, read, update, configure, activate and archive under `/api/workspaces/:workspaceId/genesis/projects` with GENESIS division permissions (viewer read-only, security_analyst denied); a GENESIS workflow can attach only to an ACTIVE project in the same workspace, and project detail lists linked workflows; audit rows are content-free. All 154 Node unit tests (122 api), 58 Python unit tests, 2 GENESIS integration tests, 6 workflow and 3 Command Center integration regressions, all eight verify scripts and the live API health/auth check pass. Requirements analysis and approval, execution approval gates, project files/tools, project-scoped memory, pagination/retention and UI are recorded as missing, not hidden. No critical or high-severity issue blocks GEN-02.

---

## 21. Phase 2 / GEN-02 Review — Product Manager and Business Analyst Agents

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P2 / GEN-02 — Product Manager and Business Analyst agents |
| Review date | 2026-12-26 |
| Reviewed commit | `3f202ea` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-04, §5, §8; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §4 steps 3–4; SYNTRA_04 v1.1 §6; ADR 0006, ADR 0008, ADR 0009, ADR 0011, ADR 0012 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDFs: GEN-02 is the GENESIS Product Manager and Business Analyst agents (PDF 03 §4 steps 3–4). Delivered: role output contracts `product-brief` and `requirements-baseline`; deterministic extractive baselines for both roles, and a schema-checked LLM path through the existing gateway when enabled; role routing from GENESIS task metadata; GENESIS roster install endpoint (idempotent by slug, owner/admin only, audited); workflow dispatch passes `agentRole` and `agentSlug`. Requirements review/approval, versioning, artifact persistence and UI are not built and are recorded as missing. |

### 21.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from project plan and PDFs | Plan subpart list: GEN-02 = Product Manager Agent and Business Analyst Agent. PDF 03 §4 step 3 (Product Manager analyzes the idea: product goals, user value, feature priority) and step 4 (Business Analyst produces functional and non-functional requirements, constraints and acceptance criteria); SYNTRA_02 §4 role duties; SYNTRA_01 §8 GENESIS scope; recorded in ADR 0012 and `docs/architecture/genesis-agents.md` | Pass |
| Role output contracts | `packages/contracts/schemas/v1/product-brief.schema.json` pins `role: "product_manager"`, `mode: deterministic|llm`, 20-item lists, feature priority `must|should|could`; `requirements-baseline.schema.json` pins `role: "business_analyst"`, `FR-xx` / `NFR-xx` id patterns, priority enum, 1–5 acceptance criteria, 8 NFR categories; both reject unknown fields; exported in JS (`SCHEMAS`, `validateProductBrief`, `validateRequirementsBaseline`) and Python (`SCHEMA_FILES`, `validate_product_brief`, `validate_requirements_baseline`); `listContracts()` returns 5 schemas; contract tests in both languages pass | Pass |
| Product Manager deterministic baseline | `run_role_task(task, "product_manager")` builds goals from idea sentences, features from `requirements.features` with `must:`/`should:`/`could:` prefixes or default `must`/`should`/`could` order, target users, success metrics, assumptions and missing-decision questions; feature value text says the item is a candidate that needs review; result metadata `executor: role-baseline`, `role: product_manager`, `roleSchema: product-brief`, `mode: deterministic`, `modelCalled: false`, `toolCalled: false`, `structuredOutput`; Python unit tests pass | Pass |
| Business Analyst deterministic baseline | `run_role_task(task, "business_analyst")` builds `FR-01..` with priority and two generic acceptance criteria (behavior demonstrated; invalid input gets a clear error), `NFR-01..` with category prefix or keyword classification (`security`, `performance`, `reliability`, `maintainability`, `usability`, `portability`, `compliance`, `other`), constraints (task constraints included), assumptions and unresolved questions; same result metadata shape with `roleSchema: requirements-baseline`; Python unit tests pass | Pass |
| Input extraction and safety | `app/agents/inputs.py` reads only named inputs (`requirements.idea`, `project.objective`, `workflow_objective`, `project.stack`, `project.constraints`, `requirements.features`, `requirements.functional`, `requirements.non_functional`, `requirements.target_users`, `requirements.success_metrics`, `requirements.assumptions`, `requirements.open_questions`), JSON arrays or line/`;` lists, with fixed item and length caps; task objective is the fallback; project text is treated as data in deterministic and LLM prompts | Pass |
| LLM path through the gateway only | With a gateway, `run_role_task` sends the role prompt, task class, allowed providers and max tokens to `gateway.generate`; runtime sets `contractVersion`, `role`, `mode: "llm"`, then validates with the role schema; markdown-fenced JSON accepted; invalid JSON or schema mismatch gives `FAILED` `invalid_role_output` with outputs empty and no model text echoed; `LlmError` keeps its safe code and `llm` usage block; no provider endpoint appears in `app/agents/` (static check); Python tests cover success, fenced JSON, protocol-field override, invalid outputs, timeout and plain errors | Pass |
| Role routing and CORE compatibility | `app/agents/roles.py` normalizes `metadata.agentRole` (case, spaces, hyphens) for `division: "genesis"` only; `run_default_task` routes role tasks to the role executor, other tasks with a gateway to `run_llm_task`, and other tasks without a gateway to the CORE base executor; Python tests confirm non-role tasks keep the old result (no `role` metadata, output name `response` for gateway, base executor otherwise); app-level tests confirm deterministic role results and unchanged envelope handling | Pass |
| Role dispatch from the orchestrator | `task-builder.js` adds `metadata.agentRole` and `metadata.agentSlug` only when the agent record has non-blank values; `engine-store.js` selects `a.slug, a.role` and passes the agent; unit tests cover with-agent, blank-role and no-agent cases; workflows regression (6 pass), agents (3 pass) and command-center (3 pass) unchanged | Pass |
| GENESIS roster install | `POST /api/workspaces/:workspaceId/genesis/roster/install`: fixed definitions for `product-manager` (Product Manager, `product.analysis`) and `business-analyst` (Business Analyst, `requirements.analysis`), version `1.0.0`, contract `1.0`, model policy `planning` / `[]` / 4000, tool permissions allow `artifacts.read` and deny `shell.exec`, `filesystem.write`, `network.request`; body `{}` or role subset; other input `400 invalid_roles` before any write; idempotent by slug via `getAgentBySlug` and `registerAgent` with `slug_taken` re-read; `201` on create, `200` when all exist; agents stay `draft`; unit tests cover both, repeat, subset, race, invalid input and store failure | Pass |
| Roster permissions and audit | `requireRoster` needs membership, `agents.manage`, `projects.manage` and GENESIS management: owner/admin succeed; developer, viewer and security_analyst get `403 forbidden`; non-members and bad workspace ids `404 workspace_not_found`; audit action `genesis.roster_install`, `resource_type: "roster"`, division `genesis`, metadata `roles`, `created`, `existing` slugs only; denied rows recorded with `resourceType: "roster"`; route tests cover auth, 404 without service, create/existing status and error mapping; service tests cover all roles; integration test checks database rows and audit metadata | Pass |
| End-to-end role workflow | `tests/integration/genesis-agents.integration.test.js`: registers workspace members, installs roster, activates both agents, creates GENESIS workflow, plans `product.analysis` and `requirements.analysis` tasks with dependency, starts it, drains the worker with a fake runtime; task dispatch selects the correct agents, runtime tasks carry `agentRole` `Product Manager` / `Business Analyst` and `agentSlug`, second task has `dependency.product` input, stored `agent_runs.task` carries the role metadata, workflow completes | Pass |
| No new migration | GEN-02 reuses `agents`, `agent_versions` and `audit_events`; `npm run db:status`: `9 applied, 0 pending, 0 drift`; integration test runs migrations on scratch DB `syntra_gen02_test` (created and dropped) | Pass |
| Unit tests | `npm test`: contracts 7, database 13, shared-config 13, api 134 → 167 pass, 0 fail (was 154). Python: `python -m unittest discover -s services/ai-runtime/tests`: 72 pass, 0 fail (was 58) | Pass |
| Integration tests | `npm run test:integration:genesis-agents`: 2 pass, 0 fail on scratch DB `syntra_gen02_test`; regression on scratch DBs: `test:integration:genesis` 2 pass, `test:integration:workflows` 6 pass, `test:integration:agents` 3 pass, `test:integration:command-center` 3 pass | Pass |
| Static checks | `verify:env`, `verify:compose`, `verify:database`, `verify:runtime`, `verify:llm`, `verify:workflows`, `verify:command-center`, `verify:genesis`, `verify:genesis-agents` PASSED; `git diff --check` clean; feat commit has 43 files, no `.env`, no pycache and no secret values | Pass |
| Live runtime check | `python -m app.server` on port 8123 (override only for the check) with the root `.env`: PM task (`agentRole: "Product Manager"`) returned `SUCCEEDED` `product_manager` `deterministic` with features `Product list:must`, `Order tracking:should`; BA task returned `SUCCEEDED` `business_analyst` `deterministic` with `FR-01`/`FR-02` and `NFR-01 security`/`NFR-02 performance`; non-role task returned the CORE base executor result with `modelCalled: false`; token read from `.env` and never printed; runtime stopped after the check | Pass |
| Code size | New runtime package `app/agents/` has 6 files (718 lines), largest `executor.py` 225 lines; `roster.js` 43 lines, `operations-roster.js` 116 lines; `genesis/` remains 14 files | Pass (one file slightly over the 200-line guideline) |
| ADR and docs | ADR 0012, `docs/architecture/genesis-agents.md`; updates to agent contracts, genesis projects, orchestrator, overview, security baseline, local development runbook, README, CI and verify scripts; `verify:database` doc list updated | Pass |

### 21.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Requirements review and approval (FR-04 review/approve) | PDF 03 §4 review step and FR-04: the user reviews the brief and baseline, and approves or revises them. GEN-02 produces the structured outputs only | Build GEN-03: review/approval gate, versioned requirements record and revision trail | No |
| Persisting role outputs to the project | Role outputs live in the run result (`metadata.structuredOutput`) and `agent_runs.task`/`result`; projects do not store the brief, baseline or their versions | Add artifact/requirements storage with `project_id` in GEN-03 or the artifact subpart | No |
| Project-bound role tasks | GENESIS workflows can run the role agents without a `projectId` and the role tasks do not read stored project configuration directly; role inputs arrive only from workflow objective, dependency summaries and memory | Accept named project inputs (`project.stack`, `project.constraints`) from the project record when the orchestrator links them | No |
| Live LLM evaluation of role prompts | `LLM_ENABLED=false` by default; the LLM path is covered with a fake gateway only. Real provider behavior, JSON reliability and token size are not measured | Evaluate with an allowed provider in a sandbox; record results and limits before relying on it | No |
| Roster seeding beyond two roles and template guard | The roster endpoint installs only the two GEN-02 roles. Idempotency is by slug; if a user-created agent already uses `product-manager` with a different role or capability, it is reported as existing and not checked or changed | Add definition-compatibility checks and more role definitions in later subparts | No |
| Role assignment UI and dynamic role routing | Roles are matched by exact role title (`Product Manager`, `Business Analyst`); there is no mapping table from capabilities to role executors and no UI | Add a capability-to-role map and UI in later subparts / P10 | No |
| Carried open items | Tool registry/broker, sandbox, live provider evaluation, fallback, cost budgets, prompt versions, lease heartbeat, per-IP rate limiting, least-privilege DB role, email verification/invitations/recovery, CORS/CSRF, 60-item security constitution, CI run never observed, backups only for PostgreSQL, Qdrant vector memory, retention, realtime push, outbound delivery, OpenTelemetry export, automatic GENESIS→AEGIS artifact transfer | Tracked from earlier reviews | No |

### 21.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Deterministic baselines are extractive and shallow | Medium | `product_manager.py` and `business_analyst.py` split idea sentences, map prefixes to priority and add generic acceptance criteria and questions; they do not assess feasibility, value, risk or quality | Outputs mark themselves `mode: deterministic`; feature value text and acceptance criteria say review is needed; GEN-03 review/approval is required before these outputs are treated as approved requirements |
| Role routing accepts any GENESIS agent with a matching role title | Low | `normalize_role` matches `metadata.agentRole`; a custom agent created through the CORE registry with role `Product Manager` also gets the role executor | Behavior is bounded: no tools, no shell, model policy still from the agent version, output validated by the role contract. The roster endpoint is the supported path; mapping by capability can replace title matching later |
| LLM role path is unverified with a live provider | Medium | Only fake-gateway tests exist; `LLM_ENABLED=false` in the local environment | Documented in ADR 0012 and this review; failure path returns safe `invalid_role_output` / gateway codes without echoing model text. Evaluate live before enabling in a real workflow |
| Roster idempotency does not check definition compatibility | Low | `getAgentBySlug` returns any existing row with that slug and it is reported as `existing` unchanged | Existing rows are never modified, so no privilege is added. A user-created conflicting slug stays as created; a compatibility check is a listed next action |
| Role outputs are not persisted on the project | Low | Outputs exist in run results only; there is no requirements table or artifact write | GEN-03 scope; no data loss beyond normal run retention because run rows keep the task/result |
| Untrusted project text is copied into role outputs | Low | Baselines copy idea/feature sentences into goals, titles and summaries | Stored as data, not executed; clients must render as text; LLM path separates data from instructions and redacts prompt text through the gateway |
| `executor.py` is 225 lines | Low | Above the 200-line guideline by 25 lines; role routing, baseline and LLM handling stay in one module | Acceptable for this subpart; split the LLM branch into its own module when it grows |
| Roster install is owner/admin only, not developer | Low | `requireRoster` needs `agents.manage`, which is owner/admin in the permission matrix | Matches agent registry rules (developer can run agents but not register them); documented in the runbook |
| CI run not observed; new GEN-02 checks unproven on GitHub | Low | `.github/workflows/ci.yml` adds `verify-genesis-agents.sh`; `verify-database` lists the new docs/tests; local checks pass | Check Actions after push |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL | Unchanged. Do not expose API or runtime outside localhost |

### 21.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start the next subpart only on user command: confirm GEN-03 scope from the plan and PDFs | plan + PDFs, docs | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Requirements review/approval and versioned requirements record (FR-04 second half) | `apps/api/src/genesis/` (GEN-03), migration | Brief/baseline stored with project link, version, review decision and actor; cross-project reads denied; tests |
| P1 | Feed stored project objective, stack and constraints into role task inputs | orchestrator task builder, genesis project read path | Role tasks receive named `project.*`/`requirements.idea` inputs from the linked project; tests |
| P2 | Evaluate the role LLM path with an allowed provider | `services/ai-runtime/app/agents/`, runbook | JSON validity rate, token size, timeout behavior and failures recorded; `LLM_ENABLED=false` remains the default |
| P2 | Roster definition compatibility check and capability-based role mapping | `apps/api/src/genesis/operations-roster.js`, `app/agents/roles.py` | Conflicting slugs are reported safely; role selection does not depend on free-text title |
| P2 | Build GENESIS role and requirement UI screens | `apps/web` (roadmap P10) | Install roster, activate agents, run role workflow and show brief/baseline with review state |
| P2 | Carried: tool broker, sandbox, lease heartbeat, live provider evaluation, cost budgets, prompt versions, per-IP rate limiting, least-privilege DB role, CI check | earlier paths | Earlier acceptance criteria still apply |
| P3 | Add the 60-item security constitution and remaining carried items | `docs/security/` and earlier paths | Reviewed checklist with status per item |

### 21.5 Final Decision

**CONTINUE** — Phase 2 / GEN-02 delivers the confirmed scope: two role output contracts (`product-brief`, `requirements-baseline`) validated in JS and Python; deterministic extractive baselines for the Product Manager and Business Analyst with `mode: deterministic`, missing decisions as open/unresolved questions and no model call; an LLM path only through the existing gateway with schema validation and safe `invalid_role_output` failures; GENESIS-only role routing from task metadata; workflow dispatch passing `agentRole` and `agentSlug`; and an idempotent, owner/admin-only, audited GENESIS roster install endpoint that registers the two role agents in `draft`. All 167 Node unit tests (134 api, 7 contracts), 72 Python unit tests, 2 new GENESIS agents integration tests, 14 regression integration tests (genesis 2, workflows 6, agents 3, command-center 3), all nine verify scripts and a live Python runtime check of both role tasks pass. Requirements review/approval, output persistence, project-bound inputs, live provider evaluation, roster compatibility checks and UI are recorded as missing, not hidden. No critical or high-severity issue blocks GEN-03.

---

## 23. Phase 2 / GEN-03 Review — Requirements Analysis and Approval Workflow

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P2 / GEN-03 — GENESIS requirements analysis, approval and versioning |
| Review date | 2026-12-26 |
| Reviewed commit | `0eb4d77` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-04, FR-10, FR-17, NFR-01, NFR-08, §8; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §4 step 4; SYNTRA_04 v1.1 §6; ADR 0003, ADR 0005, ADR 0009, ADR 0011, ADR 0012, ADR 0013 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDFs: GEN-03 is Requirements Analysis and Approval Workflow. PDF 03 §4 step 4 says "Review: approve or revise requirements. Persist approval and version the requirements." Delivered: migration 0010 `genesis_requirements`; deterministic analysis from the project record or from GEN-02 role outputs checked against the role contracts; draft editing; submit; approve/reject with actor and timestamp; revise into a new draft; supersede on new approval; read current approved version; database guards; permissions and audit. Execution gating on approved requirements, automatic capture of role run outputs, artifacts, notifications and UI are not built and are recorded as missing. |

### 23.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from project plan and PDFs | Plan subpart list: GEN-03 = Requirements Analysis and Approval Workflow. PDF 03 §4 step 4 (approve or revise; persist approval and version the requirements), FR-04 (review requirements and approve execution), FR-10 (record decision, actor and timestamp), FR-17 audit, NFR-08 project boundary; recorded in ADR 0013 and `docs/architecture/genesis-requirements.md` | Pass |
| Migration 0010 and data model | `infrastructure/database/migrations/0010_genesis_requirements.sql`: `genesis_requirements` with status/analysis checks, `derived_from_version < version`, status-timestamp checks, review columns, unique `(workspace_id, project_id, version)`, partial unique `genesis_requirements_one_approved`, composite FK `(workspace_id, project_id)` to `genesis_projects (workspace_id, id)` cascade, `updated_at` trigger and `genesis_requirements_guard`; 0001–0009 unchanged; `npm run db:migrate` applied 0010 once; `npm run db:status`: `10 applied, 0 pending, 0 drift`; integration test checks table, triggers, indexes and idempotent re-apply | Pass |
| Analyze requirements (PDF 03 §4 step 4, first half) | `POST .../requirements/analyze` creates the next `DRAFT` version. Empty body: deterministic baseline from project objective sentences (`FR-01..`, priority `must`/`should`/`could`, two generic acceptance criteria), project constraints, stack assumption and unresolved questions for missing decisions. Body `productBrief`/`requirementsBaseline`: validated with `validateProductBrief`/`validateRequirementsBaseline` (GEN-02 contracts), stored with `analysisMode` `llm` or `deterministic`; other keys `400 invalid_requirements`; unit and integration tests cover both paths and invalid payloads | Pass |
| Persist approval and version the requirements | Each row carries `version`, `status`, `derivedFromVersion`, `submittedAt`, `reviewedByUserId`, `reviewedAt`, `reviewNote`; version numbers increment with a project row lock; `GET /requirements/approved` returns the single approved version or `null`; unit and integration tests check versions 1–4, supersede of version 2 and filter by status | Pass |
| Approve or revise requirements | `submit` moves `DRAFT -> IN_REVIEW`; `review` with `{ decision: "approved" | "rejected", note? }` moves `IN_REVIEW -> APPROVED | REJECTED`, stores actor, timestamp and trimmed note (≤ 1000, no control characters), or returns `400 invalid_review_decision`; approving supersedes the previous `APPROVED` version in the same transaction; `revise` copies an `APPROVED` or `REJECTED` version into the next `DRAFT` with `derivedFromVersion`; invalid state moves return `409 requirement_not_editable`, `requirement_not_submittable`, `requirement_not_reviewable`, `requirement_not_revisable`; unit and integration tests cover each transition | Pass |
| Draft edits | `PATCH /requirements/:requirementId` accepts only the six content fields on a `DRAFT` row; merged content must pass the requirements-baseline contract; `productBrief` stays fixed; `400 invalid_requirements` on empty body, unknown key, bad ids, bad enum or over-limit values; tests confirm the stored row is unchanged after rejected edits | Pass |
| Project boundary (NFR-08) | Every requirement query filters by `workspace_id` and `project_id`; composite FK prevents cross-workspace project links (integration test direct SQL expects `23503`); a project id from another workspace returns `404 project_not_found`; an outsider token returns `404 workspace_not_found`; archived projects stay readable with `409 project_archived` on writes | Pass |
| GENESIS permissions | Reads: `projects.read` + readable GENESIS (owner/admin/developer/viewer); writes, including review: `projects.manage` + GENESIS management (owner/admin/developer); viewer write `403 forbidden`; security_analyst `403 forbidden`; developer review allowed and recorded as reviewer; unit, route and integration tests cover roles and denied audits | Pass |
| Database guards | Trigger `genesis_requirements_guard` rejects content change after draft, rejected/superseded status change, identity change and DRAFT→APPROVED; unique indexes reject a duplicate version and a second `APPROVED` row; integration test proves each case with direct SQL inside rolled-back savepoints | Pass |
| Audit is content-free | Division `genesis`, `resource_type = "requirements"`; actions `requirements.analyze`, `update`, `submit`, `revise`, `review`, `access`; metadata holds ids, version, status, counts, changed fields, decision, superseded versions or denial reason; integration test checks markers from summary, requirement title, objective, review note and constraints never appear in audit metadata | Pass |
| Unit tests | `npm test`: contracts 7, database 13, shared-config 13, api 142 → 175 pass, 0 fail (was 167; requirements service 4 + routes 3 added) | Pass |
| Python unit tests | `python -m unittest discover -s services/ai-runtime/tests`: 72 pass, 0 fail (unchanged; no Python change in GEN-03) | Pass |
| Integration tests | `npm run test:integration:genesis-requirements`: 2 pass, 0 fail on scratch DB `syntra_gen03_test` (created and dropped); regressions on scratch DBs: `test:integration:genesis` 2 pass, `test:integration:genesis-agents` 2 pass, `test:integration:workflows` 6 pass, `test:integration:agents` 3 pass, `test:integration:command-center` 3 pass on rerun (see risk table for one intermittent teardown failure) | Pass |
| Static checks | `verify:env`, `verify:compose`, `verify:database`, `verify:runtime`, `verify:llm`, `verify:workflows`, `verify:command-center`, `verify:genesis`, `verify:genesis-agents`, `verify:genesis-requirements` PASSED; `git diff --check` clean; feat commit has 32 files, no `.env`, no pycache and no secret values | Pass |
| Live API server check | `node apps/api/src/server.js` on port 4123 (override only for the check): `/health` 200; unauthenticated `GET .../requirements`, `GET .../requirements/approved` and `POST .../requirements/analyze` return `401 {"error":"unauthorized"}`; server stopped after the check | Pass |
| Main database state after checks | Main `syntra` DB: 0 users, 0 workspaces, 0 projects, 0 requirements, 0 audit rows; 10 migrations applied. Integration tests used scratch DBs only | Pass |
| Code size | New GEN-03 files: `requirements-validation.js` 168, `requirements-access.js` 39, `requirements-routes.js` 136, `operations-requirements.js` 144, `operations-requirement-flow.js` 104, `store-requirements.js` 134, `store-requirement-flow.js` 166, `store-requirement-review.js` 74 lines; all under 200; `apps/api/src/genesis/` has 22 files | Pass |
| ADR and docs | ADR 0013, `docs/architecture/genesis-requirements.md`; updates to database, genesis projects, genesis agents, overview, security baseline, local development runbook, database README, README, CI, package scripts and verify scripts; `verify:database` doc list updated | Pass |

### 23.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Execution gating on approved requirements | FR-04 includes "approve execution"; workflows and later design/planning tasks can still be created without an approved requirements version. GEN-03 stores the approved version only | Require an approved version at the project planning or design gate in GEN-04+ with its own approval record | No |
| Automatic capture of GEN-02 run outputs | Analyze accepts role outputs only in the request body (`productBrief`, `requirementsBaseline`); the caller copies them from run results. No automatic link from a workflow run or `agent_runs` row to a requirement version | Add a server-side path that reads a finished role run and stores its `structuredOutput` with provenance (run id, workflow id, model policy) | No |
| Product brief revisions | `productBrief` is fixed when the version is analyzed; draft edits change only the six baseline content fields | Analyze a new version with a new brief, or allow brief edits in a later subpart | No |
| Requirement artifacts | Approved requirements live in PostgreSQL only; there is no object-store artifact or download | Add artifact storage when the artifact subpart lands | No |
| Notifications on submit and review decisions | No in-app notification is created for `IN_REVIEW` or for approve/reject | Add notification kinds when review workflow UX is built | No |
| List pagination, retention and delete | `GET /requirements` returns up to 100 versions, newest first; no retention cleanup or delete route | Add pagination and retention with the SRS retention decision | No |
| Separation of duties on review | A user with `projects.manage` (including a developer) can submit and then approve the same version; FR-10 requires recording decision, actor and timestamp, not a second actor | Add a configurable rule to block self-approval if the SRS requires it | No |
| Requirements UI and design consumers | `apps/web` is roadmap P10; design agents (GEN-04) do not read the approved version yet | Build UI and GEN-04 input loading in later subparts | No |
| Carried open items | Tool registry/broker, sandbox, live provider evaluation, fallback, cost budgets, prompt versions, lease heartbeat, per-IP rate limiting, least-privilege DB role, email verification/invitations/recovery, CORS/CSRF, 60-item security constitution, CI run never observed, backups only for PostgreSQL, Qdrant vector memory, retention, realtime push, outbound delivery, OpenTelemetry export, automatic GENESIS→AEGIS artifact transfer | Tracked from earlier reviews | No |

### 23.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Deterministic analysis is extractive and shallow | Medium | `requirements-validation.js` splits objective sentences into `FR-xx`, copies constraints and stack assumption, and adds generic acceptance criteria and questions; it does not judge feasibility, value or quality | Output is a `DRAFT` that needs a human decision; review records actor and timestamp; role outputs can be used when GEN-02 ran with an LLM or deterministic baseline |
| Same actor can submit and approve a requirement version | Medium | Review requires `projects.manage` only; no check compares reviewer with creator or submitter. A single-owner workspace must be able to complete the flow | Recorded as a missing control; the audit row keeps actor and decision. A configurable separation-of-duties rule is a next action |
| `analysisMode: llm` is trusted from a caller-supplied baseline | Low | Analyze validates the baseline object shape and accepts its `mode`; the API does not verify that an LLM produced it | Content is still attributed to the submitting actor and versioned; the approved status comes from a human review decision. Run provenance can be added with automatic run capture |
| Approving is allowed while the project is `DRAFT` or `CONFIGURED` | Low | Write rules block only `ARCHIVED` projects; a project can hold approved requirements before it is `ACTIVE` | Requirements are not consumed by execution yet; enforcement of when approval is required belongs to the execution gate |
| One intermittent Command Center test failure | Low | First regression run of `test:integration:command-center` failed at file level after 3/3 tests passed: the `before` hook produced "terminating connection due to administrator command" when the scratch DB was dropped; rerun passed 3/3. Test code is untouched by GEN-03 | Existing test teardown race with pending worker activity; watch CI/local runs and capture it if it repeats. Fix by draining or closing worker timers before `DROP DATABASE` in that test |
| Requirement history and audit grow without retention | Low | No cleanup for `genesis_requirements` or its audit rows; list limit 100 | Retention is a carried SRS decision; documented in `database.md` open items |
| `productBrief` cannot be corrected in a draft | Low | Analyze stores the brief and `PATCH` rejects the field | Create a new analyzed version; documented in the API rules |
| CI run not observed; new GEN-03 checks unproven on GitHub | Low | `.github/workflows/ci.yml` adds `verify-genesis-requirements.sh`; `verify:database` lists the new docs/tests; local checks pass | Check Actions after push |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL | Unchanged. Do not expose API or runtime outside localhost |

### 23.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start the next subpart only on user command: confirm GEN-04 scope from the plan and PDFs (System Architect and Database Architect agents) | plan + PDFs, docs | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Gate design/planning on an approved requirements version and record execution approval (FR-04, FR-10) | GEN-04+ services, workflow project link | Design/execution paths require the project's `APPROVED` requirement version; approval record holds decision, actor and time; tests |
| P1 | Capture GEN-02 role run outputs into requirement analysis automatically | `operations-requirements.js`, runs store, workflow link | An accepted role run can create a draft version with run, workflow and mode provenance; tests |
| P1 | Decide and add separation of duties for requirement review | `operations-requirement-flow.js`, ADR | Reviewed rule documented; optional self-approval block tested if adopted |
| P2 | Add notifications for `IN_REVIEW` and review decisions; retention and pagination | notifications module, genesis store | Recipients by role; retention/pagination covered by tests and docs |
| P2 | Split verification timing out of the `before` hook path in Command Center integration test | `tests/integration/command-center.integration.test.js` | No pending DB activity after `after()`; repeated runs stay green |
| P2 | Build GENESIS requirements UI and artifact persistence | `apps/web` (P10), future artifact service | Show versions, diffs, review decisions and approved download using GEN-03 routes |
| P2 | Carried: tool broker, sandbox, lease heartbeat, live provider evaluation, cost budgets, prompt versions, per-IP rate limiting, least-privilege DB role, CI check | earlier paths | Earlier acceptance criteria still apply |
| P3 | Add the 60-item security constitution and remaining carried items | `docs/security/` and earlier paths | Reviewed checklist with status per item |

### 23.5 Final Decision

**CONTINUE** — Phase 2 / GEN-03 delivers the confirmed scope: migration 0010 adds `genesis_requirements` with project-scoped composite foreign key, status/analysis checks, review columns, one-approved unique index and an immutability/transition guard trigger; the API exposes analyze (deterministic from the project record or contract-checked GEN-02 role outputs), draft edit, submit, approve/reject with actor and timestamp, revise into a new draft, supersede on new approval, read current approved version and version list under `/api/workspaces/:workspaceId/genesis/projects/:projectId/requirements` with GENESIS permissions and content-free audit. All 175 Node unit tests (142 api), 72 Python unit tests, 2 new requirements integration tests, 16 regression integration tests (genesis 2, genesis-agents 2, workflows 6, agents 3, command-center 3), all ten verify scripts, the live API auth check and the main-DB state check pass. Execution gating, automatic run-output capture, artifacts, notifications, retention, self-approval separation and UI are recorded as missing, not hidden. No critical or high-severity issue blocks GEN-04.

---

## 25. Phase 2 / GEN-04 Review — System Architect and Database Architect Agents and Design Proposals

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P2 / GEN-04 — GENESIS System Architect and Database Architect agents and design proposals |
| Review date | 2026-12-26 |
| Reviewed commit | `f2743bc` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-04, FR-10, FR-17, NFR-01, NFR-08, §8; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §4 step 5; SYNTRA_04 v1.1 §6; ADR 0003, ADR 0005, ADR 0009, ADR 0011, ADR 0012, ADR 0013, ADR 0014 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDFs: GEN-04 is System Architect and Database Architect Agents. PDF 03 §4 step 5 says "Design: Review architecture and data model. Architect agents produce proposals and dependencies." The SRS §8 says "Generate architecture and database proposals for user review." GEN-04 delivers the two role agents and persisted per-project design proposals with review, because no later subpart covers design review. Delivered: two role contracts (`architecture-proposal`, `database-proposal`); deterministic and LLM architect role paths; roster expanded to four roles; migration 0011 `genesis_designs`; design create (approved-requirement gate, deterministic baseline or contract-checked role output), submit, review (approve/reject), supersede, read, approved list; database guards; permissions and content-free audit. Draft edit/revise for designs, automatic role run capture, notifications, artifacts, design execution gating and UI are not built and are recorded as missing. |

### 25.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from project plan and PDFs | Plan subpart list: GEN-04 = System Architect and Database Architect Agents. PDF 03 §4 step 5 (architect proposals and dependencies), SRS §8 (architecture and database proposals for user review), FR-04 (review and approve), FR-10 (decision, actor, timestamp), FR-17 (audit), NFR-08 (project boundary); recorded in ADR 0014 and `docs/architecture/genesis-designs.md` | Pass |
| Role contracts | `packages/contracts/schemas/v1/architecture-proposal.schema.json` and `database-proposal.schema.json`: strict schemas with role constants (`system_architect`, `database_architect`), bounded components/decisions/dependencies and entities/relationships/integrity rules/query patterns, cardinality enum `one_to_one`/`one_to_many`/`many_to_many`, unknown fields rejected; registered in JS (`SCHEMAS`, `validateArchitectureProposal`, `validateDatabaseProposal`, `listContracts()` 7) and Python (`SCHEMA_FILES`, `validate_architecture_proposal`, `validate_database_proposal`); contracts tests 8 pass, Python contract tests pass | Pass |
| System Architect and Database Architect role agents | `services/ai-runtime/app/agents/{system_architect,database_architect}.py`; roles `system_architect` (capability `architecture.design`, output `architecture_proposal`) and `database_architect` (capability `database.design`, output `database_proposal`) in `roles.py`; `inputs.py` reads `design.entities/relationships/queries` and requirement/project inputs; `executor.py` routes role tasks to deterministic baselines (`mode: deterministic`, `modelCalled: false`, `toolCalled: false`, `metadata.structuredOutput`) or to the gateway with schema check and safe `invalid_role_output` failure; Python tests 78 pass (was 72) | Pass |
| Architect role dependencies and proposals | Architecture baseline: `Application` plus one component per stack item, `Application -> component` dependencies, two candidate decisions, assumptions and unresolved questions; database baseline: parsed entities/fields, relationships with cardinality, query patterns, two fixed integrity rules, engine detected in stack and questions for missing decisions; unit tests cover parsing and fallbacks | Pass |
| Roster install includes both architects | `apps/api/src/genesis/roster.js` adds `system-architect` (`architecture.design`) and `database-architect` (`database.design`); default `{}` install returns four agents, subset install still works, idempotent by slug, existing rows unchanged; GEN-02 roster unit/route tests and `test:integration:genesis-agents` updated and pass | Pass |
| Design proposals link to approved requirements | `POST .../designs` reads the current `APPROVED` requirements version through `getApprovedRequirement` (store query filtered by workspace, project and `status = 'APPROVED'`); no approved version gives `409 requirement_not_approved`; the row stores `requirement_id` and `requirement_version` with composite FK `(workspace_id, project_id, requirement_id)`; unit and integration tests cover the gate | Pass |
| Architecture and data model proposals with review | `POST .../designs` creates the next `DRAFT` version per project and kind from a deterministic baseline or a contract-checked `architectureProposal`/`databaseProposal`; `submit` moves `DRAFT -> IN_REVIEW`; `review` with `{ decision: "approved" | "rejected", note? }` moves `IN_REVIEW -> APPROVED | REJECTED` with actor, timestamp and note rules; approving supersedes the previous `APPROVED` version of the same kind in one transaction; one `APPROVED` version per kind; `GET /approved` and list with `?kind=&status=`; integration test checks versions 1–4, reject, supersede and the independent database kind | Pass |
| Input validation and error codes | `designs-validation.js` accepts only `kind` plus the matching proposal key; wrong key, unknown key or invalid object gives `400 invalid_design_proposal`; wrong kind/status `400 invalid_kind`/`invalid_status`; wrong decision/note `400 invalid_review_decision`; cross-workspace or wrong ids `404 project_not_found`/`design_not_found`; state errors `409 design_not_submittable`, `design_not_reviewable`, `design_version_conflict`, `requirement_not_approved`, `project_archived`; unit, route and integration tests cover them | Pass |
| Project boundary (NFR-08) | Every design query filters by `workspace_id` and `project_id`; composite FKs prevent cross-workspace project and requirement links (integration direct SQL expects `23503`); another workspace's project gives `404 project_not_found`; outsider gives `404 workspace_not_found`; archived projects stay readable with `409 project_archived` on writes | Pass |
| GENESIS permissions | Reads: `projects.read` + readable GENESIS (owner/admin/developer/viewer); create, submit, review: `projects.manage` + GENESIS management (owner/admin/developer); viewer write `403 forbidden`; security_analyst `403 forbidden`; denied audits recorded with reason; unit, route and integration tests cover roles | Pass |
| Migration 0011 and database guards | `0011_genesis_designs.sql`: `genesis_requirements` unique `(workspace_id, project_id, id)`; `genesis_designs` with composite FKs cascade, kind and analysis checks, proposal role/mode checks against kind and mode, status-timestamp checks, version unique per project+kind, partial unique `genesis_designs_one_approved` per project+kind, `updated_at` trigger and `genesis_designs_guard` (identity immutable, content immutable after draft, only `DRAFT -> IN_REVIEW` and `IN_REVIEW -> APPROVED | REJECTED`, final decision); `npm run db:migrate` applied 0011 once; `db:status`: `11 applied, 0 pending, 0 drift`; integration test checks table, indexes, triggers and re-apply | Pass |
| Audit is content-free | Division `genesis`, `resource_type = "designs"`; actions `designs.create`, `designs.submit`, `designs.review`, `designs.access`; metadata holds ids, requirement version, kind, version, status, analysis mode, counts, decision, superseded versions or denial reason; integration test checks markers from summary, proposal text and review note never appear in audit metadata | Pass |
| Unit tests | `npm test`: contracts 8, database 13, shared-config 13, api 149 → 183 pass, 0 fail (was 175; contracts 1, api 7 added) | Pass |
| Python unit tests | `python -m unittest discover -s services/ai-runtime/tests`: 78 pass, 0 fail (was 72; contract and architect role tests added) | Pass |
| Integration tests | `npm run test:integration:genesis-designs`: 2 pass, 0 fail on scratch DB `syntra_gen04_test`; regressions on scratch DBs: `genesis-agents` 2, `genesis-requirements` 2, `genesis` 2, `agents` 3, `command-center` 3 pass; `workflows` 6 pass on rerun (one intermittent teardown failure on the first run, see risk table) | Pass |
| Static checks | `verify:env`, `verify:database`, `verify:runtime`, `verify:llm`, `verify:workflows`, `verify:command-center`, `verify:genesis`, `verify:genesis-agents`, `verify:genesis-requirements`, `verify:genesis-designs` PASSED; `git diff --check` and `git diff --cached --check` clean; feat commit has 51 files, no `.env`, no pycache and no secret values | Pass |
| Live API server check | `API_PORT=4123 node apps/api/src/server.js` (override only for the check): `/health` 200; unauthenticated `GET .../genesis/projects/:projectId/designs` returns `401`; server stopped after the check | Pass |
| Main database state after checks | Main `syntra` DB: 0 users, 0 workspaces, 0 projects, 0 requirements, 0 designs, 0 audit rows; 11 migrations applied. Integration tests used scratch DBs only | Pass |
| Code size | New GEN-04 JS files: `designs-access.js` 26, `designs-baseline.js` 180, `designs-routes.js` 109, `designs-validation.js` 53, `operations-design-flow.js` 73, `operations-designs.js` 115, `store-design-flow.js` 109, `store-designs.js` 116 lines; `system_architect.py` 108 lines. Deviation: `database_architect.py` is 203 lines (3 over the 200-line guideline); test files and the integration test are larger as in earlier subparts | Pass with note |
| ADR and docs | ADR 0014, `docs/architecture/genesis-designs.md`; updates to genesis agents, genesis requirements, genesis projects, overview, agent contracts, database architecture, database README, security baseline, local development runbook, README, CI, package scripts and verify scripts; `verify:database` doc/test list updated | Pass |

### 25.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Design draft edit and revise route | Designs can only be created as a new version; a rejected or approved design cannot be revised in place | Add a `revise` route or draft edit like GEN-03 if the workflow needs it | No |
| Design execution gating | Approved designs are not consumed by task planning or execution; workflows still run without them | Gate planning/execution on approved design versions in GEN-05+ with its own approval record | No |
| Automatic capture of architect run outputs | Create accepts role outputs only in the request body (`architectureProposal`, `databaseProposal`); the caller copies them from run results | Add a server-side path from a finished role run to a design version with run and workflow provenance | No |
| Design artifacts | Designs live in PostgreSQL only; there is no object-store artifact or download | Add artifact storage when the artifact subpart lands | No |
| Notifications on design submit and review | No in-app notification is created for `IN_REVIEW` or approve/reject | Add notification kinds with the review workflow UX | No |
| List pagination, retention and delete | `GET /designs` returns up to 100 versions, newest first; no retention cleanup or delete route | Add pagination and retention with the SRS retention decision | No |
| Separation of duties on design review | The same actor with `projects.manage` can create, submit and approve a design version | Add a configurable self-approval block if the SRS requires it | No |
| Design UI and planning consumers | `apps/web` is roadmap P10; planning agents (GEN-10) do not read approved designs yet | Build UI and planning input loading in later subparts | No |
| Carried open items | Tool registry/broker, sandbox, live provider evaluation, fallback, cost budgets, prompt versions, lease heartbeat, per-IP rate limiting, least-privilege DB role, email verification/invitations/recovery, CORS/CSRF, 60-item security constitution, CI run never observed, backups only for PostgreSQL, Qdrant vector memory, retention, realtime push, outbound delivery, OpenTelemetry export, automatic GENESIS→AEGIS artifact transfer | Tracked from earlier reviews | No |

### 25.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Deterministic design baselines are extractive and shallow | Medium | `designs-baseline.js` and the Python architects mirror the stack/requirements into components, dependencies and rules; the database baseline lists no entities unless the caller supplies them and adds open questions | Output is a `DRAFT` that needs a human decision; review records actor and timestamp; architect role outputs can be used instead |
| `analysisMode: llm` is trusted from a caller-supplied proposal or role output | Low | Create accepts the proposal `mode` and stores it; the API does not verify that an LLM produced the object | Content is attributed to the submitting actor and versioned; approval comes from a human review decision. Provenance can be added with automatic run capture |
| Same actor can create and approve a design version | Medium | Review needs `projects.manage` only; no check compares reviewer with creator or submitter, like GEN-03 | Recorded as a missing control; audit keeps actor and decision. A configurable separation-of-duties rule is a next action |
| Designs can be created while the project is `DRAFT` or `CONFIGURED` | Low | Write rules block only `ARCHIVED` projects; the approved-requirement gate is the only precondition | Designs are not consumed by execution yet; enforcement of when design approval is required belongs to the execution gate |
| `database_architect.py` is 203 lines | Low | Line count above the 200-line guideline | Split the parser helper into a small module in a later touch of this file |
| One intermittent workflow integration test failure | Low | First regression run of `test:integration:workflows` passed 6/6 tests but failed at file level: the `before` hook produced `terminating connection due to administrator command` when the scratch DB was dropped; rerun passed 6/6. Same teardown race seen in earlier subparts; test code is untouched by GEN-04 | Watch CI/local runs; fix by draining or closing worker timers before `DROP DATABASE` in that test |
| Design history and audit grow without retention | Low | No cleanup for `genesis_designs` or its audit rows; list limit 100 | Retention is a carried SRS decision; documented in `database.md` open items |
| CI run not observed; new GEN-04 checks unproven on GitHub | Low | `.github/workflows/ci.yml` adds the `verify-genesis-designs.sh` step; `verify:database` lists the new docs/tests; local checks pass | Check Actions after push |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL | Unchanged. Do not expose API or runtime outside localhost |

### 25.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start the next subpart only on user command: confirm GEN-05 scope from the plan and PDFs | plan + PDFs, docs | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Gate design/planning and execution on approved design versions (FR-04, FR-10) | GEN-05+ services, workflow project link | Design/planning paths require the project's `APPROVED` architecture and database versions; approval record holds decision, actor and time; tests |
| P1 | Add design draft edit/revise and automatic architect run capture | `operations-designs.js`, runs store, workflow link | An accepted architect run can create a version with run, workflow and mode provenance; rejected/approved versions can be revised into a new draft; tests |
| P1 | Decide and add separation of duties for design review | `operations-design-flow.js`, ADR | Reviewed rule documented; optional self-approval block tested if adopted |
| P2 | Add notifications for design `IN_REVIEW` and review decisions; retention and pagination | notifications module, genesis store | Recipients by role; retention/pagination covered by tests and docs |
| P2 | Split the database architect parser helper to keep files under 200 lines | `services/ai-runtime/app/agents/database_architect.py` | Parser helper moved to a small module; Python tests stay green |
| P2 | Build GENESIS design UI and artifact persistence | `apps/web` (P10), future artifact service | Show design versions, proposals, review decisions and approved download using GEN-04 routes |
| P2 | Carried: tool broker, sandbox, lease heartbeat, live provider evaluation, cost budgets, prompt versions, per-IP rate limiting, least-privilege DB role, CI check | earlier paths | Earlier acceptance criteria still apply |
| P3 | Add the 60-item security constitution and remaining carried items | `docs/security/` and earlier paths | Reviewed checklist with status per item |

### 25.5 Final Decision

**CONTINUE** — Phase 2 / GEN-04 delivers the confirmed scope: two architect role contracts (`architecture-proposal`, `database-proposal`) validated in JS and Python; System Architect and Database Architect deterministic baselines and schema-checked LLM path; GENESIS roster expanded to four role agents; migration 0011 adding `genesis_designs` with project and requirement composite foreign keys, kind/role/mode checks, one-approved unique index per kind and an immutability/transition guard trigger; the API exposes design create (approved-requirement gate, deterministic baseline or contract-checked role output), submit, approve/reject with actor and timestamp, supersede per kind, read and approved list under `/api/workspaces/:workspaceId/genesis/projects/:projectId/designs` with GENESIS permissions and content-free audit. All 183 Node unit tests (149 api), 78 Python unit tests, 2 new design integration tests, 20 regression integration tests (genesis-agents 2, genesis-requirements 2, genesis 2, workflows 6 on rerun, agents 3, command-center 3), all ten verify scripts, the live API auth check and the main-DB state check pass. Draft revise, automatic run capture, artifacts, notifications, retention, self-approval separation, design execution gating and UI are recorded as missing, not hidden. No critical or high-severity issue blocks GEN-05.

---

## 26. Phase 2 / GEN-05 Review — GENESIS Frontend Engineer Agent

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P2 / GEN-05 — GENESIS Frontend Engineer agent |
| Review date | 2026-12-27 |
| Reviewed commit | `d7913bb` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-04, FR-08, FR-17, NFR-01, NFR-08, §8; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §4 steps 6–7; SYNTRA_04 v1.1 §6; ADR 0006, ADR 0009, ADR 0012, ADR 0014, ADR 0015 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDFs: GEN-05 is the Frontend Engineering Agent. PDF 02 §4 gives the Frontend Engineer "UI implementation and client integration". PDF 03 §4 steps 6–7 plan the task graph and dispatch tasks to engineering agents; SRS FR-08 requires structured outputs. Delivered: the `frontend-implementation` contract, the `frontend_engineer` role with a deterministic baseline and schema-checked LLM path, approved-design summary inputs, roster expanded to five roles, and a safe relative path rule in JS and Python. Real file writes, persisted implementation versions, approved-design gating, artifacts and UI are not built and are recorded as missing. |

### 26.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from project plan and PDFs | Plan subpart list: GEN-05 = Frontend Engineering Agent. PDF 02 §4 (Frontend Engineer: UI implementation and client integration), PDF 03 §4 steps 6–7 (task graph and dispatch), SRS FR-04 (project flow), FR-08 (structured outputs), FR-17 (audit), NFR-08 (project boundary); recorded in ADR 0015 and `docs/architecture/genesis-frontend.md` | Pass |
| Role contract | `packages/contracts/schemas/v1/frontend-implementation.schema.json`: strict schema with role constant `frontend_engineer`, bounded `framework` (1–120), 1–20 `routes` (`path` starts with `/`, `name`, `purpose`), 1–20 `components` (`name`, `responsibility`, `file`), 0–40 `files`, 0–30 `apiCalls` (`GET`/`POST`/`PUT`/`PATCH`/`DELETE`, `path` starts with `/`), and 0–20 `tests`/`assumptions`/`unresolvedQuestions`; unknown fields rejected; registered in JS (`SCHEMAS`, `validateFrontendImplementation`, `listContracts()` 8) and Python (`SCHEMA_FILES`, `validate_frontend_implementation`); contracts tests 9 pass, Python contract tests pass | Pass |
| Frontend Engineer role agent | `services/ai-runtime/app/agents/frontend_engineer.py` (baseline and prompt) and `frontend_spec.py` (parsing helpers); roles `frontend_engineer` (title `Frontend Engineer`, capability `frontend.implementation`, output `frontend_implementation`, schema `frontend-implementation`) in `roles.py`; `executor.py` routes role tasks to the deterministic baseline (`mode: deterministic`, `modelCalled: false`, `toolCalled: false`, `metadata.structuredOutput`) or to the gateway with schema check and safe `invalid_role_output` failure; Python tests 83 pass (was 78) | Pass |
| Deterministic frontend baseline | Framework from explicit `frontend.framework` or the first frontend stack keyword (else `Not decided`); routes parsed from `/path: purpose` lines (else a single `/` home route); components parsed from `Name: responsibility` lines (else `App` plus one `<Name>Page` component per non-home route); file blueprint (`index.html`, `src/main.<ext>`, component files; `<ext>` `jsx` for React/Next.js/Vite/Svelte else `js`); API calls parsed only from explicit lines; generic render/error tests when none are given; assumptions and unresolved questions list every missing input; unit tests cover parsing, fallbacks and determinism | Pass |
| Approved design inputs | `inputs.py` now reads `design.architecture`/`design.summary` and `design.database`/`design.database_summary` into the role context and prompt; `frontend_engineer.py` reads `design.routes`, `design.components` and `design.api_calls` as frontend plan inputs; tests cover `design.architecture` and `design.database` in the frontend task | Pass |
| Safe relative file paths | Schema pattern restricts file paths to letters, digits, `.`, `_`, `/` and `-` with an alphanumeric first character; JS `validateFrontendImplementation` and Python `validate_frontend_implementation` reject any `..` path segment in `components[].file` and `files[].path` with rule `safe_path`; baseline also skips unsafe `frontend.files` lines; contracts tests in JS and Python cover traversal rejection; LLM output with `src/../secret.txt` returns `FAILED` `invalid_role_output` without echoing the path | Pass |
| Roster install includes the Frontend Engineer | `apps/api/src/genesis/roster.js` adds `frontend-engineer` (`frontend.implementation`, output schema `frontend-implementation`); default `{}` install returns five agents, subset install still works, idempotent by slug, existing rows unchanged, new agents start in `draft`, tool permissions stay `allow: ["artifacts.read"]` and deny shell, file write and network; GEN-02 roster unit/route tests, `genesis-agents` and `genesis-designs` integration tests updated and pass | Pass |
| Workflow dispatch and role metadata | `tests/integration/genesis-agents.integration.test.js` adds a `frontend` task with capability `frontend.implementation` that depends on `requirements`, resolves to the installed `frontend-engineer` agent, and reaches the runtime with `metadata.agentRole = "Frontend Engineer"`, `metadata.agentSlug = "frontend-engineer"` and `dependency.requirements` input; stored run task keeps the same metadata | Pass |
| Contract limits and error handling | Task class, allowed providers and max tokens come from the task model policy when present, else `planning`, `[]` and the gateway default; runtime sets `contractVersion`, `role` and `mode: "llm"` itself; non-JSON or invalid objects become `FAILED` `invalid_role_output` with outputs cleared and no model text in the result or error; gateway errors keep their safe code and `llm` usage; tests cover success, invalid schema and traversal | Pass |
| Unit tests | `npm test`: contracts 9, database 13, shared-config 13, api 149 → 184 pass, 0 fail (was 183; contracts 1 added) | Pass |
| Python unit tests | `python -m unittest discover -s services/ai-runtime/tests`: 83 pass, 0 fail (was 78; contract and frontend role tests added) | Pass |
| Integration tests | `npm run test:integration:genesis-agents`: 2 pass, 0 fail on scratch DB `syntra_gen02_test` (updated for five roster roles and the frontend task); regressions: `genesis-designs` 2 (updated for five roster roles), `genesis-requirements` 2, `genesis` 2, `workflows` 6, `agents` 3, `command-center` 3 pass on scratch DBs | Pass |
| Static checks | `verify:env`, `verify:database`, `verify:runtime`, `verify:llm`, `verify:workflows`, `verify:command-center`, `verify:genesis`, `verify:genesis-agents`, `verify:genesis-requirements`, `verify:genesis-designs`, `verify:genesis-frontend` PASSED; `git diff --check` and `git diff --cached --check` clean; feat commit `d7913bb` has 28 files, no `.env`, no pycache and no secret values | Pass |
| Live API server check | `API_PORT=4123 node apps/api/src/server.js` (override only for the check): `/health` 200; unauthenticated `POST /api/workspaces/:workspaceId/genesis/roster/install` returns `401`; server stopped after the check | Pass |
| Main database state after checks | Main `syntra` DB: 0 users, 0 workspaces, 0 projects, 0 requirements, 0 designs, 0 audit rows; 11 migrations applied. GEN-05 adds no migration; integration tests used scratch DBs only | Pass |
| Code size | New GEN-05 files: `frontend_engineer.py` 130 lines, `frontend_spec.py` 163 lines, schema 111 lines. Updated files: `roles.py` 147, `executor.py` 261 and `inputs.py` 240 lines; the last two grew above the 200-line guideline, as did `database_architect.py` (203) in GEN-04 | Pass with note |
| ADR and docs | ADR 0015, `docs/architecture/genesis-frontend.md`; updates to genesis agents, genesis designs, genesis projects, overview, agent contracts, security baseline, local development runbook, README, CI, package scripts and verify scripts | Pass |

### 26.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Real frontend file generation and isolated execution | The role returns a file blueprint; it writes no files and runs no build or tool (PDF 03 §4 step 7, FR-09) | Add the tool broker and sandbox, then let the frontend role write files inside an isolated workspace | No |
| Persisted frontend implementation versions and review | Output stays in the role run result (`metadata.structuredOutput`); there is no per-project version table, submit or review route | Add a versioned implementation record or artifact capture with review, as GEN-03/GEN-04 did for requirements and designs | No |
| Approved-design gate on planning and execution | Approved designs are read only when passed as task inputs (`design.architecture`, `design.database`); workflows still run without them (FR-04, FR-10) | Require the project's `APPROVED` architecture and database versions on the planning/execution path with its own approval record | No |
| Automatic capture of role run outputs | Process tables or artifacts are not created from a finished frontend role run; the caller reads the run result | Add a server-side path from a finished role run to a stored implementation version or artifact with run and workflow provenance | No |
| Frontend code, styling and accessibility output | The baseline lists routes, components, files and tests but produces no component code or CSS (FR-14) | Extend the contract and agent once file write and the artifact store exist | No |
| Notifications, retention and pagination | No notification on role output or review; run results follow existing run retention/open items | Add notification kinds and retention with the SRS decision | No |
| Frontend UI for SYNTRA | `apps/web` is roadmap P10 | Build UI in the web subpart | No |
| Carried open items | Tool registry/broker, sandbox, live provider evaluation, fallback, cost budgets, prompt versions, lease heartbeat, per-IP rate limiting, least-privilege DB role, email verification/invitations/recovery, CORS/CSRF, 60-item security constitution, CI run never observed, backups only for PostgreSQL, Qdrant vector memory, retention, realtime push, outbound delivery, OpenTelemetry export, design/requirements execution gating, automatic GENESIS→AEGIS artifact transfer | Tracked from earlier reviews | No |

### 26.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Frontend baseline is shallow and extractive | Medium | Routes, components and files come from explicit inputs or a small default shell; missing inputs become open questions rather than invented pages | Output is marked `mode: deterministic`; it is a blueprint that needs human review, and an LLM or explicit inputs can replace it |
| The role produces a plan, not runnable UI code | Medium | `frontend-implementation` holds paths, responsibilities and API calls only, and the file list is not executed | Documented in ADR 0015, the role prompt, baseline assumption line and MISSING table; real code belongs to the sandbox/tool broker phase |
| Framework detection is heuristic | Low | The first stack item containing a frontend keyword (`react`, `vite`, `tailwind`, `html`, `css`, etc.) becomes `framework`; `Vite` can win over `React` when listed first | Explicit `frontend.framework` overrides detection; the value is a label for review, not an executed build setting |
| No approved-design gate yet | Medium | Workflows can select the frontend agent and run without approved requirements or designs; design summaries are only inputs when the caller supplies them | Tracked as a P1 next action; outputs are non-writing blueprints, so the risk of action without approval is limited |
| `executor.py` 261 and `inputs.py` 240 lines | Low | Both grew above the 200-line guideline while adding the fifth role and design inputs | Split role dispatch and input extraction in a later touch; Python tests stay green |
| LLM path trusts the gateway for model provenance | Low | `mode: "llm"` is set by the runtime from the gateway path, not from model text; `analysis` is not stored in a table | Runtime sets protocol fields itself and validates the full contract; no model text reaches errors |
| CI run not observed; new GEN-05 check unproven on GitHub | Low | `.github/workflows/ci.yml` adds the `verify-genesis-frontend.sh` step; all local checks pass | Check Actions after push |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL | Unchanged. Do not expose API or runtime outside localhost |

### 26.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start the next subpart only on user command: confirm GEN-06 scope from the plan and PDFs | plan + PDFs, docs | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Gate planning and execution on approved design versions (FR-04, FR-10) | workflow plan/start paths, design stores | Planning/start require the project's `APPROVED` architecture and database versions; approval record holds decision, actor and time; tests |
| P1 | Add the tool broker and sandbox so engineering agents can write files in an isolated workspace | CORE-07 runtime, future tool broker/sandbox | Tools check identity, scope, policy and limits; frontend role writes only inside the workspace; tests |
| P1 | Persist frontend implementation versions with review, or capture run outputs into artifacts | `apps/api/src/genesis`, artifact service | Create/list/read/review flow with contract-checked input and content-free audit, or artifact capture with run provenance; tests |
| P2 | Extend the frontend contract and baseline for code and style output once file write exists | `frontend_engineer.py`, schema, docs | Contract and baseline produce a reviewed code file set; tests; no secrets in generated files |
| P2 | Add notifications for role outputs and reviews; retention and pagination | notifications module, genesis store | Recipients by role; retention/pagination covered by tests and docs |
| P2 | Split `executor.py` role dispatch and `inputs.py` extraction below 200 lines | `services/ai-runtime/app/agents/` | Helper modules extracted; Python tests stay green |
| P2 | Carried: lease heartbeat, live provider evaluation, cost budgets, prompt versions, per-IP rate limiting, least-privilege DB role, CI check | earlier paths | Earlier acceptance criteria still apply |
| P3 | Add the 60-item security constitution and remaining carried items | `docs/security/` and earlier paths | Reviewed checklist with status per item |

### 26.5 Final Decision

**CONTINUE** — Phase 2 / GEN-05 delivers the confirmed scope: the `frontend-implementation` role contract validated in JS and Python with safe relative path checks (`safe_path` rejects `..` segments); the `frontend_engineer` role agent with an extractive deterministic baseline (framework, routes, components, files, API calls, tests, assumptions, unresolved questions), a schema-checked LLM path through the existing gateway, and safe `invalid_role_output` failure; role inputs that read approved architecture and database design summaries; the GENESIS roster expanded to five role agents with idempotent install and least-privilege tools; workflow dispatch of a `frontend.implementation` task with role metadata. All 184 Node unit tests (149 api, 9 contracts), 83 Python unit tests, the updated `genesis-agents` and `genesis-designs` integration tests, 20 integration tests in total (genesis-agents 2, genesis-designs 2, genesis-requirements 2, genesis 2, workflows 6, agents 3, command-center 3), all eleven verify scripts, the live API auth check and the main-DB state check pass. Real file generation/execution, persisted frontend implementation versions and review, the approved-design gate, automatic run-output capture, artifacts, notifications, retention and UI are recorded as missing, not hidden. No critical or high-severity issue blocks GEN-06.

---

## 27. Phase 2 / GEN-06 Review — GENESIS Backend Engineer Agent

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P2 / GEN-06 — GENESIS Backend Engineer agent |
| Review date | 2026-12-27 |
| Reviewed commit | `cca627c` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-04, FR-08, FR-17, NFR-01, NFR-08, §8; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §4 steps 6–7; SYNTRA_04 v1.1 §6; ADR 0006, ADR 0009, ADR 0012, ADR 0014, ADR 0015, ADR 0016 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDFs: GEN-06 is the Backend Engineering Agent. PDF 02 §4 gives the Backend Engineer "APIs, domain logic and service integration". PDF 03 §4 steps 6–7 plan the task graph and dispatch tasks to engineering agents; SRS FR-08 requires structured outputs. Delivered: the `backend-implementation` contract, the `backend_engineer` role with a deterministic baseline and schema-checked LLM path, approved-design and entity inputs, roster expanded to six roles, and safe relative path rules in JS and Python. Real file writes, persisted implementation versions, approved-design gating, artifacts and UI are not built and are recorded as missing. |

### 27.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from project plan and PDFs | Plan subpart list: GEN-06 = Backend Engineering Agent. PDF 02 §4 (Backend Engineer: APIs, domain logic and service integration), PDF 03 §4 steps 6–7 (task graph and dispatch), SRS FR-04 (project flow), FR-08 (structured outputs), FR-17 (audit), NFR-08 (project boundary); recorded in ADR 0016 and `docs/architecture/genesis-backend.md` | Pass |
| Role contract | `packages/contracts/schemas/v1/backend-implementation.schema.json`: strict schema with role constant `backend_engineer`, `runtime` (1–120), 0–30 `endpoints` (`method` enum, `path` starts with `/`, `purpose`), 1–20 `modules` (`name`, `responsibility`, `path`), 0–40 `files`, 0–20 `integrations` and 0–20 `tests`/`assumptions`/`unresolvedQuestions`; unknown fields rejected; registered in JS (`SCHEMAS`, `validateBackendImplementation`, `listContracts()` 9) and Python (`SCHEMA_FILES`, `validate_backend_implementation`); contracts tests 10 pass, Python contract tests pass | Pass |
| Backend Engineer role agent | `services/ai-runtime/app/agents/backend_engineer.py` (baseline and prompt) and `backend_spec.py` (parsing helpers); roles `backend_engineer` (title `Backend Engineer`, capability `backend.implementation`, output `backend_implementation`, schema `backend-implementation`) in `roles.py`; `executor.py` routes role tasks to the deterministic baseline (`mode: deterministic`, `modelCalled: false`, `toolCalled: false`, `metadata.structuredOutput`) or to the gateway with schema check and safe `invalid_role_output` failure; Python tests 88 pass (was 83) | Pass |
| Deterministic backend baseline | Runtime from explicit `backend.runtime` or the first backend stack keyword (else `Not decided`) with extension mapping (`py`, `java`, `go`, `rb`, `php`, `cs`, `rs`, else `js`); endpoints parsed from `METHOD /path: purpose` lines only; modules parsed from `Name: responsibility` lines, else one module per approved data entity, else a `Service` placeholder; file blueprint (`src/server.<ext>`, module files); integrations and tests from inputs with a controlled dependency-failure test fallback; assumptions and unresolved questions list every missing input; unit tests cover parsing, fallbacks and determinism | Pass |
| Approved design and entity inputs | `inputs.py` reads `design.architecture`/`design.summary`, `design.database`/`design.database_summary` and `design.entities`; `backend_engineer.py` reads `design.entities`, `design.endpoints`, `design.modules` and `design.integrations` as backend plan inputs; tests cover `design.architecture`, `design.database` and `design.entities` in the backend task | Pass |
| Safe relative file and module paths | Schema pattern restricts module and file paths to letters, digits, `.`, `_`, `/` and `-` with an alphanumeric first character; JS `validateBackendImplementation` and Python `validate_backend_implementation` reject any `..` path segment in `modules[].path` and `files[].path` with rule `safe_path`; baseline also skips unsafe `backend.files` lines; contracts tests in JS and Python cover traversal rejection; LLM output with `src/../product.js` returns `FAILED` `invalid_role_output` without echoing the path | Pass |
| Roster install includes the Backend Engineer | `apps/api/src/genesis/roster.js` adds `backend-engineer` (`backend.implementation`, output schema `backend-implementation`); default `{}` install returns six agents, subset install still works, idempotent by slug, existing rows unchanged, new agents start in `draft`, tool permissions stay `allow: ["artifacts.read"]` and deny shell, file write and network; GEN-02 roster unit/route tests, `genesis-agents` and `genesis-designs` integration tests updated and pass | Pass |
| Workflow dispatch and role metadata | `tests/integration/genesis-agents.integration.test.js` adds a `backend` task with capability `backend.implementation` that depends on `requirements`, resolves to the installed `backend-engineer` agent, and reaches the runtime with `metadata.agentRole = "Backend Engineer"`, `metadata.agentSlug = "backend-engineer"` and `dependency.requirements` input; stored run task keeps the same metadata | Pass |
| Contract limits and error handling | Task class, allowed providers and max tokens come from the task model policy when present, else `planning`, `[]` and the gateway default; runtime sets `contractVersion`, `role` and `mode: "llm"` itself; non-JSON or invalid objects become `FAILED` `invalid_role_output` with outputs cleared and no model text in the result or error; gateway errors keep their safe code and `llm` usage; tests cover success, invalid schema and traversal | Pass |
| Unit tests | `npm test`: contracts 10, database 13, shared-config 13, api 149 → 185 pass, 0 fail (was 184; contracts 1 added) | Pass |
| Python unit tests | `python -m unittest discover -s services/ai-runtime/tests`: 88 pass, 0 fail (was 83; contract and backend role tests added) | Pass |
| Integration tests | `npm run test:integration:genesis-agents`: 2 pass, 0 fail on scratch DB `syntra_gen02_test` (updated for six roster roles and the backend task); regressions: `genesis-designs` 2 (updated for six roster roles), `genesis-requirements` 2, `genesis` 2, `workflows` 6, `agents` 3, `command-center` 3 pass on scratch DBs | Pass |
| Static checks | `verify:env`, `verify:database`, `verify:runtime`, `verify:llm`, `verify:workflows`, `verify:command-center`, `verify:genesis`, `verify:genesis-agents`, `verify:genesis-requirements`, `verify:genesis-designs`, `verify:genesis-frontend`, `verify:genesis-backend` PASSED; `git diff --check` and `git diff --cached --check` clean; feat commit `cca627c` has 27 files, no `.env`, no pycache and no secret values | Pass |
| Live API server check | `API_PORT=4123 node apps/api/src/server.js` (override only for the check): `/health` 200; unauthenticated `POST /api/workspaces/:workspaceId/genesis/roster/install` returns `401`; server stopped after the check | Pass |
| Main database state after checks | Main `syntra` DB: 0 users, 0 workspaces, 0 projects, 0 requirements, 0 designs, 0 audit rows; 11 migrations applied. GEN-06 adds no migration; integration tests used scratch DBs only | Pass |
| Code size | New GEN-06 files: `backend_engineer.py` 120 lines, `backend_spec.py` 168 lines, schema 101 lines. Updated files: `roles.py` 171 lines; `executor.py` 272 and `inputs.py` 240 lines remain above the 200-line guideline, as does `database_architect.py` (203) | Pass with note |
| ADR and docs | ADR 0016, `docs/architecture/genesis-backend.md`; updates to genesis agents, genesis designs, genesis projects, overview, agent contracts, security baseline, local development runbook, README, CI, package scripts and verify scripts | Pass |

### 27.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Real backend file generation and isolated execution | The role returns a file and module blueprint; it writes no files and runs no build, server or test (PDF 03 §4 step 7, FR-09) | Add the tool broker and sandbox, then let the backend role write files and run tests inside an isolated workspace | No |
| Persisted backend implementation versions and review | Output stays in the role run result (`metadata.structuredOutput`); there is no per-project version table, submit or review route | Add a versioned implementation record or artifact capture with review, as GEN-03/GEN-04 did for requirements and designs | No |
| Approved-design gate on planning and execution | Approved designs are read only when passed as task inputs (`design.architecture`, `design.database`, `design.entities`); workflows still run without them (FR-04, FR-10) | Require the project's `APPROVED` architecture and database versions on the planning/execution path with its own approval record | No |
| Automatic capture of role run outputs | Process tables or artifacts are not created from a finished backend role run; the caller reads the run result | Add a server-side path from a finished role run to a stored implementation version or artifact with run and workflow provenance | No |
| Backend code, database migration and test output | The baseline lists endpoints, modules, files and test intents but produces no handler code, migration or test file (FR-14) | Extend the contract and agent once file write, the sandbox and the artifact store exist | No |
| Notifications, retention and pagination | No notification on role output or review; run results follow existing run retention/open items | Add notification kinds and retention with the SRS decision | No |
| Frontend UI for SYNTRA | `apps/web` is roadmap P10 | Build UI in the web subpart | No |
| Carried open items | Tool registry/broker, sandbox, live provider evaluation, fallback, cost budgets, prompt versions, lease heartbeat, per-IP rate limiting, least-privilege DB role, email verification/invitations/recovery, CORS/CSRF, 60-item security constitution, CI run never observed, backups only for PostgreSQL, Qdrant vector memory, retention, realtime push, outbound delivery, OpenTelemetry export, design/requirements execution gating, automatic GENESIS→AEGIS artifact transfer | Tracked from earlier reviews | No |

### 27.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Backend baseline is shallow and extractive | Medium | Endpoints and integrations come only from explicit inputs; modules come from explicit input, entity names or a `Service` placeholder; missing inputs become open questions | Output is marked `mode: deterministic`; it is a blueprint that needs human review, and an LLM or explicit inputs can replace it |
| The role produces a plan, not runnable backend code | Medium | `backend-implementation` holds endpoints, module paths, file paths and test intents only; nothing is executed | Documented in ADR 0016, the role prompt, baseline assumption line and MISSING table; real code belongs to the sandbox/tool broker phase |
| Entity-derived modules are candidate names | Low | `design.entities` lines like `Product: id:uuid` become module `Product` at `src/modules/product.js` with a fixed responsibility text | Marked candidate in the baseline; an explicit `backend.modules` input overrides it and a reviewer confirms boundaries |
| No approved-design gate yet | Medium | Workflows can select the backend agent and run without approved requirements or designs; design summaries are only inputs when the caller supplies them | Tracked as a P1 next action; outputs are non-writing blueprints, so the risk of action without approval is limited |
| `executor.py` 272 and `inputs.py` 240 lines | Low | Both remain above the 200-line guideline while adding the sixth role | Split role dispatch and input extraction in a later touch; Python tests stay green |
| LLM path trusts the gateway for model provenance | Low | `mode: "llm"` is set by the runtime from the gateway path, not from model text; nothing is stored in a table | Runtime sets protocol fields itself and validates the full contract; no model text reaches errors |
| CI run not observed; new GEN-06 check unproven on GitHub | Low | `.github/workflows/ci.yml` adds the `verify-genesis-backend.sh` step; all local checks pass | Check Actions after push |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL | Unchanged. Do not expose API or runtime outside localhost |

### 27.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start the next subpart only on user command: confirm GEN-07 scope from the plan and PDFs | plan + PDFs, docs | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Gate planning and execution on approved design versions (FR-04, FR-10) | workflow plan/start paths, design stores | Planning/start require the project's `APPROVED` architecture and database versions; approval record holds decision, actor and time; tests |
| P1 | Add the tool broker and sandbox so engineering agents can write files and run tests in an isolated workspace | CORE-07 runtime, future tool broker/sandbox | Tools check identity, scope, policy and limits; roles write only inside the workspace; tests |
| P1 | Persist backend and frontend implementation versions with review, or capture run outputs into artifacts | `apps/api/src/genesis`, artifact service | Create/list/read/review flow with contract-checked input and content-free audit, or artifact capture with run provenance; tests |
| P2 | Extend the backend contract and baseline for handler code, migrations and test files once file write exists | `backend_engineer.py`, schema, docs | Contract and baseline produce a reviewed code file set; tests; no secrets in generated files |
| P2 | Add notifications for role outputs and reviews; retention and pagination | notifications module, genesis store | Recipients by role; retention/pagination covered by tests and docs |
| P2 | Split `executor.py` role dispatch and `inputs.py` extraction below 200 lines | `services/ai-runtime/app/agents/` | Helper modules extracted; Python tests stay green |
| P2 | Carried: lease heartbeat, live provider evaluation, cost budgets, prompt versions, per-IP rate limiting, least-privilege DB role, CI check | earlier paths | Earlier acceptance criteria still apply |
| P3 | Add the 60-item security constitution and remaining carried items | `docs/security/` and earlier paths | Reviewed checklist with status per item |

### 27.5 Final Decision

**CONTINUE** — Phase 2 / GEN-06 delivers the confirmed scope: the `backend-implementation` role contract validated in JS and Python with safe relative path checks (`safe_path` rejects `..` segments in module and file paths); the `backend_engineer` role agent with an extractive deterministic baseline (runtime, endpoints, modules, files, integrations, tests, assumptions, unresolved questions), a schema-checked LLM path through the existing gateway, and safe `invalid_role_output` failure; role inputs that read approved architecture and database design summaries and entity names; the GENESIS roster expanded to six role agents with idempotent install and least-privilege tools; workflow dispatch of a `backend.implementation` task with role metadata. All 185 Node unit tests (149 api, 10 contracts), 88 Python unit tests, the updated `genesis-agents` and `genesis-designs` integration tests, 20 integration tests in total (genesis-agents 2, genesis-designs 2, genesis-requirements 2, genesis 2, workflows 6, agents 3, command-center 3), all twelve verify scripts, the live API auth check and the main-DB state check pass. Real file generation/execution, persisted backend implementation versions and review, the approved-design gate, automatic run-output capture, artifacts, notifications, retention and UI are recorded as missing, not hidden. No critical or high-severity issue blocks GEN-07.

---

## 28. Phase 2 / GEN-07 Review — GENESIS AI Engineer and Data Engineer Agents

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P2 / GEN-07 — GENESIS AI Engineer and Data Engineer agents |
| Review date | 2026-12-27 |
| Reviewed commit | `9e6aaca` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-04, FR-08, FR-17, NFR-01, NFR-08, §8; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §4 steps 6–7; SYNTRA_04 v1.1 §6; ADR 0006, ADR 0008, ADR 0009, ADR 0012, ADR 0014, ADR 0015, ADR 0016, ADR 0017 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan and PDFs: GEN-07 is the AI Engineer and Data Engineer Agents. PDF 02 §4 gives the AI Engineer "model and AI feature integration" and the Data Engineer "data ingestion and processing pipelines". PDF 03 §4 steps 6–7 plan the task graph and dispatch tasks to engineering agents; SRS FR-08 requires structured outputs. Delivered: `ai-integration` and `data-pipeline` contracts, `ai_engineer` and `data_engineer` roles with deterministic baselines and schema-checked LLM paths, design-summary inputs, roster expanded to eight roles, and safe relative path rules for file paths in JS and Python. Real file writes, persisted implementation versions, approved-design gating, artifacts and UI are not built and are recorded as missing. |

### 28.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from plan and PDFs | Plan subpart list: GEN-07 = AI Engineer and Data Engineer Agents. PDF 02 §4 (AI Engineer: model and AI feature integration; Data Engineer: data ingestion and processing pipelines), PDF 03 §4 steps 6–7 (task graph and dispatch), SRS FR-04 (project flow), FR-08 (structured outputs), FR-17 (audit), NFR-08 (project boundary); recorded in ADR 0017 and `docs/architecture/genesis-ai-data.md` | Pass |
| AI integration contract | `packages/contracts/schemas/v1/ai-integration.schema.json`: strict schema with role constant `ai_engineer`, `modelAccess` (1–120), 0–20 `features` and 0–20 `workflows` (`name` 1–80, `purpose` 1–300), 0–20 `guardrails` strings, 0–40 `files`, 0–20 `tests`/`assumptions`/`unresolvedQuestions`; unknown fields rejected; registered in JS (`SCHEMAS`, `validateAiIntegration`, `listContracts()` 11) and Python (`SCHEMA_FILES`, `validate_ai_integration`); contracts tests 12 pass | Pass |
| Data pipeline contract | `packages/contracts/schemas/v1/data-pipeline.schema.json`: strict schema with role constant `data_engineer`, `schedule` (1–120), 0–20 `sources` and 0–20 `destinations` (`name`, `type`, `purpose`), 0–30 `transformations` (`name`, `purpose`), 0–40 `files`, 0–20 `tests`/`assumptions`/`unresolvedQuestions`; unknown fields rejected; registered in JS (`validateDataPipeline`) and Python (`validate_data_pipeline`); contracts tests 12 pass | Pass |
| AI Engineer role agent | `services/ai-runtime/app/agents/ai_engineer.py` (baseline and prompt) and `ai_spec.py` (parsing helpers); role `ai_engineer` (title `AI Engineer`, capability `ai.integration`, output `ai_integration`, schema `ai-integration`) in `roles.py`; `executor.py` routes role tasks to the deterministic baseline (`mode: deterministic`, `modelCalled: false`, `toolCalled: false`, `metadata.structuredOutput`) or to the gateway with schema check and safe `invalid_role_output` failure; human summary lists features, workflows and guardrails | Pass |
| Data Engineer role agent | `services/ai-runtime/app/agents/data_engineer.py` (baseline and prompt) and `data_spec.py` (parsing helpers); role `data_engineer` (title `Data Engineer`, capability `data.pipeline`, output `data_pipeline`, schema `data-pipeline`) in `roles.py`; `executor.py` routes tasks the same way; human summary lists sources, transformations and destinations | Pass |
| Deterministic AI baseline | `modelAccess` from explicit `ai.model_access` else `SYNTRA LLM Gateway`; features and workflows parsed from `Name: purpose` lines only, with no invented items; four fixed candidate guardrails (LLM Gateway, contract check, no secrets/personal data, timeouts/token ceilings/retries); file blueprint `src/ai/gateway-client.<ext>` plus one `src/ai/features/<slug>.<ext>` per feature; explicit tests else up to three feature tests plus `The gateway failure path returns a safe error.`; assumptions and unresolved questions list every missing input; unit tests cover parsing, fallbacks and determinism | Pass |
| Deterministic data baseline | `schedule` from explicit `data.schedule` else `Not decided`; sources and destinations parsed from `Name: type: purpose` lines, with `Name: purpose` leaving type `Not decided`; transformations parsed from `Name: purpose` lines only; file blueprint `src/data/pipeline.<ext>` plus one `src/data/sources/<slug>.<ext>` per source; explicit tests else up to three transformation tests plus `Invalid input data is rejected with a clear error.`; assumptions and unresolved questions list every missing input; unit tests cover parsing, fallbacks and determinism | Pass |
| Requirements and design inputs | `inputs.py` and both baselines read requirements, project stack, constraints and approved design summaries (`design.architecture`/`design.summary`, `design.database`/`design.database_summary`); tests cover `design.architecture` and requirements open questions in both roles; data inputs also accept `design.sources`, `design.transformations` and `design.destinations` | Pass |
| Safe relative file paths | Schema pattern restricts file paths to letters, digits, `.`, `_`, `/` and `-` with an alphanumeric first character; JS validators and Python validators reject any `..` segment in `files[].path` with rule `safe_path`; baselines skip unsafe `ai.files`/`data.files` lines; contracts tests in JS and Python cover traversal rejection; LLM output with `src/../secret.js` returns `FAILED` `invalid_role_output` without echoing the path | Pass |
| Roster install includes both roles | `apps/api/src/genesis/roster.js` adds `ai-engineer` (`ai.integration`, output `ai-integration`) and `data-engineer` (`data.pipeline`, output `data-pipeline`); default `{}` install returns eight agents, subset install still works, idempotent by slug, existing rows unchanged, new agents start in `draft`, tool permissions stay `allow: ["artifacts.read"]` and deny shell, file write and network; roster unit tests and GEN-02/GEN-04 integration tests updated and pass | Pass |
| Workflow dispatch and role metadata | `tests/integration/genesis-agents.integration.test.js` adds `ai` (`ai.integration`) and `data` (`data.pipeline`) tasks that depend on `requirements`, resolve to the installed `ai-engineer` and `data-engineer` agents, and reach the runtime with `metadata.agentRole` `AI Engineer`/`Data Engineer`, `metadata.agentSlug` and `dependency.requirements`; stored run tasks keep the same metadata | Pass |
| Contract limits and error handling | Task class, allowed providers and max tokens come from the task model policy when present, else `planning`, `[]` and the gateway default; runtime sets `contractVersion`, `role` and `mode: "llm"` itself; non-JSON or invalid objects become `FAILED` `invalid_role_output` with outputs cleared and no model text in the result or error; gateway errors keep their safe code and `llm` usage; tests cover success, invalid schema and traversal | Pass |
| Unit tests | `npm test`: contracts 12, database 13, shared-config 13, api 149 → 187 pass, 0 fail (was 185; contracts 2 added) | Pass |
| Python unit tests | `python -m unittest discover -s services/ai-runtime/tests`: 98 pass, 0 fail (was 88; contract and AI/data role tests added) | Pass |
| Integration tests | `npm run test:integration:genesis-agents`: 2 pass, 0 fail on scratch DB `syntra_gen02_test` (updated for eight roster roles and six workflow tasks); regressions: `genesis-designs` 2 (updated for eight roster roles), `genesis-requirements` 2, `genesis` 2, `workflows` 6, `agents` 3, `command-center` 3 pass on scratch DBs | Pass |
| Static checks | `verify:env`, `verify:database`, `verify:runtime`, `verify:llm`, `verify:workflows`, `verify:command-center`, `verify:genesis`, `verify:genesis-agents`, `verify:genesis-requirements`, `verify:genesis-designs`, `verify:genesis-frontend`, `verify:genesis-backend`, `verify:genesis-ai-data` PASSED; `git diff --check` and `git diff --cached --check` clean; feat commit `9e6aaca` has 30 files, no `.env`, no pycache and no secret values | Pass |
| Live API server check | `API_PORT=4124 node apps/api/src/server.js` (override only for the check): `/health` 200; unauthenticated `POST /api/workspaces/:workspaceId/genesis/roster/install` returns `401`; server stopped after the check | Pass |
| Main database state after checks | Main `syntra` DB: 0 users, 0 workspaces, 0 projects, 0 requirements, 0 designs, 0 audit rows; 11 migrations applied. GEN-07 adds no migration; integration tests used scratch DBs only | Pass |
| Code size | New GEN-07 files: `ai_engineer.py` 106 lines, `ai_spec.py` 92, `data_engineer.py` 109, `data_spec.py` 114, schemas 93 and 103. Updated files above the 200-line guideline: `roles.py` 220, `contracts.py` 205, `executor.py` 303, `inputs.py` 240, `database_architect.py` 203 | Pass with note |
| ADR and docs | ADR 0017, `docs/architecture/genesis-ai-data.md`; updates to genesis agents, genesis designs, genesis projects, overview, agent contracts, security baseline, local development runbook, README, CI, package scripts and verify scripts | Pass |

### 28.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Real AI feature and pipeline code generation plus isolated execution | Both roles return a blueprint; they write no files and run no build, server or test (PDF 03 §4 step 7, FR-09) | Add the tool broker and sandbox, then let the roles write files and run tests inside an isolated workspace | No |
| Persisted AI/data implementation versions and review | Output stays in the role run result (`metadata.structuredOutput`); there is no per-project version table, submit or review route | Add a versioned implementation record or artifact capture with review, as GEN-03/GEN-04 did for requirements and designs | No |
| Approved-design gate on planning and execution | Approved designs are read only when passed as task inputs; workflows still run without them (FR-04, FR-10) | Require the project's `APPROVED` architecture and database versions on the planning/execution path with its own approval record | No |
| Model selection and cost plan per AI feature | `ai-integration` records features without a model or task class; the baseline asks a reviewer to choose them | Extend the contract with model and task-class fields once provider policy is settled (ADR 0008) | No |
| Automatic capture of role run outputs | Process tables or artifacts are not created from a finished role run; the caller reads the run result | Add a server-side path from a finished role run to a stored implementation version or artifact with run and workflow provenance | No |
| Pipeline execution, scheduling and data connectors | The data plan lists sources, transformations, destinations and a schedule only; no connector runs, job scheduler or data store integration exists | Build connectors and scheduling after the tool broker, sandbox and approved-design gate | No |
| Notifications, retention and pagination | No notification on role output or review; run results follow existing run retention/open items | Add notification kinds and retention with the SRS decision | No |
| Frontend UI for SYNTRA | `apps/web` is roadmap P10 | Build UI in the web subpart | No |
| Carried open items | Tool registry/broker, sandbox, live provider evaluation, fallback, cost budgets, prompt versions, lease heartbeat, per-IP rate limiting, least-privilege DB role, email verification/invitations/recovery, CORS/CSRF, 60-item security constitution, CI run never observed, backups only for PostgreSQL, Qdrant vector memory, retention, realtime push, outbound delivery, OpenTelemetry export, design/requirements execution gating, automatic GENESIS→AEGIS artifact transfer | Tracked from earlier reviews | No |

### 28.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Baselines are shallow and extractive | Medium | Features, workflows, sources, transformations and destinations come only from explicit inputs; missing inputs become empty lists, default placeholders and open questions | Output is marked `mode: deterministic`; it is a blueprint that needs human review; an LLM or explicit inputs can replace it |
| The roles produce a plan, not runnable code | Medium | `ai-integration` and `data-pipeline` hold structured plans and file paths only; nothing is executed | Documented in ADR 0017, role prompts, baseline assumption lines and MISSING table |
| AI plan default claims gateway-only model access | Low | The baseline writes `modelAccess: SYNTRA LLM Gateway` and four guardrails even when no model provider is configured; an explicit `ai.model_access` value is copied and flagged for review | Marked as candidate guardrails and assumptions; the runtime has no provider key and no direct provider call path (ADR 0008) |
| No approved-design gate yet | Medium | Workflows can select the AI and data agents and run without approved requirements or designs; design summaries are only inputs when the caller supplies them | Tracked as a P1 next action; outputs are non-writing blueprints, so the risk of action without approval is limited |
| `roles.py` 220, `contracts.py` 205, `executor.py` 303 lines | Low | These files remain above the 200-line guideline while adding the seventh and eighth roles | Split role definitions, validator registry and dispatch in a later touch; Python tests stay green |
| LLM path trusts the gateway for model provenance | Low | `mode: "llm"` is set by the runtime from the gateway path, not from model text; nothing is stored in a table | Runtime sets protocol fields itself and validates the full contract; no model text reaches errors |
| CI run not observed; new GEN-07 check unproven on GitHub | Low | `.github/workflows/ci.yml` adds the `verify-genesis-ai-data.sh` step; all local checks pass | Check Actions after push |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL | Unchanged. Do not expose API or runtime outside localhost |

### 28.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start the next subpart only on user command: confirm GEN-08 scope from the plan and PDFs | plan + PDFs, docs | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Gate planning and execution on approved design versions (FR-04, FR-10) | workflow plan/start paths, design stores | Planning/start require the project's `APPROVED` architecture and database versions; approval record holds decision, actor and time; tests |
| P1 | Add the tool broker and sandbox so engineering agents can write files and run tests in an isolated workspace | CORE-07 runtime, future tool broker/sandbox | Tools check identity, scope, policy and limits; roles write only inside the workspace; tests |
| P1 | Persist AI, data, frontend and backend implementation versions with review, or capture run outputs into artifacts | `apps/api/src/genesis`, artifact service | Create/list/read/review flow with contract-checked input and content-free audit, or artifact capture with run provenance; tests |
| P2 | Add model and task-class fields to the AI contract once provider policy is settled | `ai-integration` schema, `ai_engineer.py`, docs | Contract and baseline record model and task class per feature with tests |
| P2 | Add notifications for role outputs and reviews; retention and pagination | notifications module, genesis store | Recipients by role; retention/pagination covered by tests and docs |
| P2 | Split `roles.py`, `contracts.py` and `executor.py` below 200 lines | `services/ai-runtime/app/` | Helper modules extracted; Python tests stay green |
| P2 | Carried: lease heartbeat, live provider evaluation, cost budgets, prompt versions, per-IP rate limiting, least-privilege DB role, CI check | earlier paths | Earlier acceptance criteria still apply |
| P3 | Add the 60-item security constitution and remaining carried items | `docs/security/` and earlier paths | Reviewed checklist with status per item |

### 28.5 Final Decision

**CONTINUE** — Phase 2 / GEN-07 delivers the confirmed scope: the `ai-integration` and `data-pipeline` role contracts validated in JS and Python with safe relative file path checks (`safe_path` rejects `..` segments); the `ai_engineer` and `data_engineer` role agents with extractive deterministic baselines (model access, features, workflows, guardrails, files, tests, assumptions, unresolved questions; schedule, sources, transformations, destinations, files, tests, assumptions, unresolved questions), schema-checked LLM paths through the existing gateway, and safe `invalid_role_output` failure; role inputs that read requirements, project stack and approved design summaries; the GENESIS roster expanded to eight role agents with idempotent install and least-privilege tools; workflow dispatch of `ai.integration` and `data.pipeline` tasks with role metadata. All 187 Node unit tests (149 api, 12 contracts), 98 Python unit tests, the updated `genesis-agents` and `genesis-designs` integration tests, 20 integration tests in total (genesis-agents 2, genesis-designs 2, genesis-requirements 2, genesis 2, workflows 6, agents 3, command-center 3), all thirteen verify scripts, the live API auth check and the main-DB state check pass. Real file generation/execution, persisted AI and data implementation versions and review, the approved-design gate, model selection fields, automatic run-output capture, artifacts, notifications, retention and UI are recorded as missing, not hidden. No critical or high-severity issue blocks GEN-08.

---

## 29. Phase 2 / GEN-08 Review — GENESIS DevOps, Cloud and Security Engineer Agents

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | P2 / GEN-08 — GENESIS DevOps, Cloud and Security engineer agents |
| Review date | 2026-12-27 |
| Reviewed commit | `d6fa470` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-04, FR-08, FR-09, FR-17, NFR-01, NFR-08, §8; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §4 steps 6–7; SYNTRA_04 v1.1 §6, §9, §10; ADR 0006, ADR 0008, ADR 0009, ADR 0012, ADR 0014, ADR 0015, ADR 0016, ADR 0017, ADR 0018 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan and PDFs: GEN-08 is the DevOps, Cloud and Security Engineering Agents. PDF 02 §4 gives the DevOps Engineer "CI/CD, build and runtime automation", the Cloud Engineer "Future cloud architecture and deployment", and the Security Engineer "Application security review". PDF 03 §4 steps 6–7 plan the task graph and dispatch tasks to engineering agents; PDF 04 §6 names GitHub Actions for CI/CD, §9 lists security rules and §10 keeps deployment local-first; SRS FR-08 requires structured outputs and FR-09 requires tool control before each tool call. Delivered: `devops-automation`, `cloud-deployment` and `security-review` contracts, `devops_engineer`, `cloud_engineer` and `security_engineer` roles with deterministic baselines and schema-checked LLM paths, design-summary inputs, roster expanded to eleven roles, and safe relative path rules for file paths in JS and Python. Real CI, cloud or security execution, persisted implementation versions, cloud provisioning, security scanning, approved-design gating, artifacts and UI are not built and are recorded as missing. |

### 29.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from plan and PDFs | Plan subpart list: GEN-08 = DevOps, Cloud and Security Engineering Agents. PDF 02 §4 (DevOps Engineer: CI/CD, build and runtime automation; Cloud Engineer: future cloud architecture and deployment; Security Engineer: application security review), PDF 03 §4 steps 6–7 (task graph and dispatch), PDF 04 §6/§9/§10 (GitHub Actions, security rules, local-first deployment), SRS FR-04, FR-08, FR-09, FR-17, NFR-01, NFR-08; recorded in ADR 0018 and `docs/architecture/genesis-devops-cloud-security.md` | Pass |
| DevOps automation contract | `packages/contracts/schemas/v1/devops-automation.schema.json` (94 lines): strict schema with role constant `devops_engineer`, `ciSystem` (1–120), 0–20 `pipelines` (`name`, `trigger`, `purpose`), 0–20 `environments` (`name`, `purpose`), 0–20 `checks`, 0–40 `files`, 0–20 `tests`/`assumptions`/`unresolvedQuestions`; unknown fields rejected; registered in JS (`SCHEMAS`, `validateDevopsAutomation`, `listContracts()` 14) and Python (`SCHEMA_FILES`, `validate_devops_automation`); contracts tests 15 pass | Pass |
| Cloud deployment contract | `packages/contracts/schemas/v1/cloud-deployment.schema.json` (102 lines): strict schema with role constant `cloud_engineer`, `provider` (1–120), 0–20 `components` (`name`, `type`, `purpose`), 0–20 `environments` (`name`, `purpose`), 0–20 `deploymentSteps` (`name`, `purpose`), 0–40 `files`, 0–20 `tests`/`assumptions`/`unresolvedQuestions`; unknown fields rejected; registered in JS (`validateCloudDeployment`) and Python (`validate_cloud_deployment`); contracts tests 15 pass | Pass |
| Security review contract | `packages/contracts/schemas/v1/security-review.schema.json` (80 lines): strict schema with role constant `security_engineer`, `reviewScope` (1–160), 0–20 `findings` (`title` 1–120, `severity` in `high`/`medium`/`low`/`unrated`, `recommendation` 1–300), 0–20 `controls`, 0–40 `files`, 0–20 `tests`/`assumptions`/`unresolvedQuestions`; unknown fields rejected; registered in JS (`validateSecurityReview`) and Python (`validate_security_review`); contracts tests 15 pass | Pass |
| DevOps Engineer role agent | `services/ai-runtime/app/agents/devops_engineer.py` (114 lines); role `devops_engineer` (title `DevOps Engineer`, capability `devops.automation`, output `devops_automation`, schema `devops-automation`) in `roles.py`; `executor.py` routes role tasks to the deterministic baseline (`mode: deterministic`, `modelCalled: false`, `toolCalled: false`, `metadata.structuredOutput`) or to the gateway with schema check and safe `invalid_role_output` failure; human summary lists pipelines, environments and checks | Pass |
| Cloud Engineer role agent | `services/ai-runtime/app/agents/cloud_engineer.py` (117 lines); role `cloud_engineer` (title `Cloud Engineer`, capability `cloud.deployment`, output `cloud_deployment`, schema `cloud-deployment`) in `roles.py`; `executor.py` routes tasks the same way; human summary lists components, environments and deployment steps | Pass |
| Security Engineer role agent | `services/ai-runtime/app/agents/security_engineer.py` (105 lines); role `security_engineer` (title `Security Engineer`, capability `security.review`, output `security_review`, schema `security-review`) in `roles.py`; `executor.py` routes tasks the same way; human summary lists findings, controls and tests | Pass |
| Deterministic DevOps baseline | `ciSystem` from explicit `devops.ci_system` else `GitHub Actions` (PDF 04 §6); pipelines parsed from `Name: trigger: purpose` lines, with `Name: purpose` leaving trigger `Not decided`; environments parsed from `Name: purpose`; checks explicit only; no pipeline, environment or check is invented; file blueprint `ci/pipeline.<ext>` plus one `ci/pipelines/<slug>.<ext>` per pipeline; explicit tests else up to three pipeline tests plus `A failed build blocks the release.`; assumptions and unresolved questions list every missing input and the production human-approval question; unit tests cover parsing, defaults, determinism and unsafe files | Pass |
| Deterministic cloud baseline | `provider` from explicit `cloud.provider` else `Not decided` with the local-first assumption from PDF 04 §10; components parsed from `Name: type: purpose` with `Name: purpose` leaving type `Not decided`; environments and deployment steps parsed from `Name: purpose`; no component, environment or step is invented; file blueprint `infra/deployment.<ext>` plus one `infra/components/<slug>.<ext>` per component; explicit tests else up to three component tests plus `Deployment stops when a required secret is missing.`; assumptions and unresolved questions list every missing input and the production human-approval question; unit tests cover parsing, defaults, determinism and unsafe files | Pass |
| Deterministic security baseline | `reviewScope` from explicit `security.scope` else `Application security review`; findings parsed from `Title: severity: recommendation` lines only, with unknown severity mapped to `unrated`; no finding is invented; explicit controls else five fixed candidate controls from SRS §8; file blueprint `src/security/policy.<ext>` and `security/review-checklist.md`; explicit tests else up to three finding tests plus `Protected routes reject requests without a valid token.`; assumptions and unresolved questions list every missing input and the remediation human-approval question; unit tests cover parsing, defaults, determinism and unsafe files | Pass |
| Shared parsing helpers and inputs | `services/ai-runtime/app/agents/delivery_spec.py` (149 lines) holds safe path checks, file extension mapping, typed and named line parsers, file parsing, blueprint building and finding parsing; all three baselines read requirements, project stack, constraints and approved design summaries (`design.architecture`/`design.summary`, `design.database`/`design.database_summary`); tests cover `design.architecture` and requirements open questions in all three roles | Pass |
| Safe relative file paths | Schema pattern restricts file paths to letters, digits, `.`, `_`, `/` and `-` with an alphanumeric first character; JS validators and Python validators reject any `..` segment in `files[].path` with rule `safe_path`; baselines skip unsafe `devops.files`/`cloud.files`/`security.files` lines; contracts tests in JS and Python cover traversal rejection; LLM output with a traversal path returns `FAILED` `invalid_role_output` without echoing the path | Pass |
| Roster install includes all three roles | `apps/api/src/genesis/roster.js` (101 lines after a `defineRole` helper refactor; identity and permissions unchanged) adds `devops-engineer` (`devops.automation`, output `devops-automation`), `cloud-engineer` (`cloud.deployment`, output `cloud-deployment`) and `security-engineer` (`security.review`, output `security-review`); default `{}` install returns eleven agents, subset install still works, idempotent by slug, existing rows unchanged, new agents start in `draft`, tool permissions stay `allow: ["artifacts.read"]` and deny shell, file write and network; roster unit tests and GEN-02/GEN-04 integration tests updated and pass | Pass |
| Workflow dispatch and role metadata | `tests/integration/genesis-agents.integration.test.js` adds `devops` (`devops.automation`), `cloud` (`cloud.deployment`) and `security` (`security.review`) tasks that depend on `requirements`, resolve to the installed `devops-engineer`, `cloud-engineer` and `security-engineer` agents, and reach the runtime with `metadata.agentRole` `DevOps Engineer`/`Cloud Engineer`/`Security Engineer`, `metadata.agentSlug` and `dependency.requirements`; stored run tasks keep the same metadata | Pass |
| Contract limits and error handling | Task class, allowed providers and max tokens come from the task model policy when present, else `planning`, `[]` and the gateway default; runtime sets `contractVersion`, `role` and `mode: "llm"` itself; non-JSON or invalid objects become `FAILED` `invalid_role_output` with outputs cleared and no model text in the result or error; gateway errors keep their safe code and `llm` usage; tests cover success, invalid schema and traversal for all three roles | Pass |
| Unit tests | `npm test`: contracts 15, database 13, shared-config 13, api 149 → 190 pass, 0 fail (was 187; contracts 3 added) | Pass |
| Python unit tests | `python -m unittest discover -s services/ai-runtime/tests`: 113 pass, 0 fail (was 98; 3 contract tests, routing assertions and three new role test classes added) | Pass |
| Integration tests | `npm run test:integration:genesis-agents`: 2 pass, 0 fail on scratch DB `syntra_gen02_test` (updated for eleven roster roles and nine workflow tasks); regressions: `genesis-designs` 2 (updated for eleven roster roles), `genesis-requirements` 2, `genesis` 2, `workflows` 6, `agents` 3, `command-center` 3 pass on scratch DBs | Pass |
| Static checks | `verify:env`, `verify:compose`, `verify:database`, `verify:runtime`, `verify:llm`, `verify:workflows`, `verify:command-center`, `verify:genesis`, `verify:genesis-agents`, `verify:genesis-requirements`, `verify:genesis-designs`, `verify:genesis-frontend`, `verify:genesis-backend`, `verify:genesis-ai-data`, `verify:genesis-devops-cloud-security` PASSED; `git diff --check` and `git diff --cached --check` clean; feat commit `d6fa470` has 32 files, no `.env`, no pycache and no secret values | Pass |
| Live API server check | `API_PORT=4124 node apps/api/src/server.js` (override only for the check): `/health` 200; unauthenticated `POST /api/workspaces/:workspaceId/genesis/roster/install` returns `401`; server stopped after the check | Pass |
| Main database state after checks | Main `syntra` DB: 0 users, 0 workspaces, 0 projects, 0 requirements, 0 designs, 0 audit rows; 11 migrations applied. GEN-08 adds no migration; integration tests used scratch DBs only | Pass |
| Code size | New GEN-08 files: `delivery_spec.py` 149 lines, `devops_engineer.py` 114, `cloud_engineer.py` 117, `security_engineer.py` 105, schemas 94, 102 and 80. Updated files above the 200-line guideline: `roles.py` 292, `executor.py` 339, `inputs.py` 240, `contracts.py` 232, `database_architect.py` 203; `roster.js` reduced from 153 to 101 lines | Pass with note |
| ADR and docs | ADR 0018, `docs/architecture/genesis-devops-cloud-security.md`; updates to genesis agents, genesis designs, genesis projects, overview, agent contracts, security baseline, local development runbook, contracts README, README, CI, package scripts and verify scripts | Pass |

### 29.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Real CI files, infrastructure code and security code generation plus isolated execution | All three roles return a blueprint; they write no files and run no build, deploy or test (PDF 03 §4 step 7, FR-09) | Add the tool broker and sandbox, then let the roles write files and run checks inside an isolated workspace | No |
| Persisted DevOps, cloud and security implementation versions and review | Output stays in the role run result (`metadata.structuredOutput`); there is no per-project version table, submit or review route | Add a versioned implementation record or artifact capture with review, as GEN-03/GEN-04 did for requirements and designs | No |
| Approved-design gate on planning and execution | Approved designs are read only when passed as task inputs; workflows still run without them (FR-04, FR-10) | Require the project's `APPROVED` architecture and database versions on the planning/execution path with its own approval record | No |
| Cloud provisioning and security scanning | Cloud plans list components and steps only; security plans list input findings and candidate controls only; no cloud API, scanner or pentest runs | Add provider adapters and scan tools behind the tool broker with explicit approval and local-first defaults | No |
| Automatic capture of role run outputs | Process tables or artifacts are not created from a finished role run; the caller reads the run result | Add a server-side path from a finished role run to a stored implementation version or artifact with run and workflow provenance | No |
| Notifications, retention and pagination | No notification on role output or review; run results follow existing run retention/open items | Add notification kinds and retention with the SRS decision | No |
| Frontend UI for SYNTRA | `apps/web` is roadmap P10 | Build UI in the web subpart | No |
| Carried open items | Tool registry/broker, sandbox, live provider evaluation, fallback, cost budgets, prompt versions, lease heartbeat, per-IP rate limiting, least-privilege DB role, email verification/invitations/recovery, CORS/CSRF, 60-item security constitution, CI run never observed, backups only for PostgreSQL, Qdrant vector memory, retention, realtime push, outbound delivery, OpenTelemetry export, design/requirements execution gating, automatic GENESIS→AEGIS artifact transfer | Tracked from earlier reviews | No |

### 29.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Baselines are shallow and extractive | Medium | Pipelines, environments, checks, components, deployment steps, findings and controls come only from explicit inputs or fixed candidate controls; missing inputs become empty lists, default placeholders and open questions | Output is marked `mode: deterministic`; it is a blueprint that needs human review; an LLM or explicit inputs can replace it |
| The roles produce plans, not runnable automation | Medium | `devops-automation`, `cloud-deployment` and `security-review` hold structured plans and file paths only; nothing is executed | Documented in ADR 0018, role prompts, baseline assumption lines and MISSING table |
| CI default names GitHub Actions without a CI configuration | Low | The DevOps baseline writes `ciSystem: GitHub Actions` (PDF 04 §6) and a `ci/pipeline.<ext>` blueprint even when no CI file exists; `devops.ci_system` overrides it and the value is an assumption | Marked as a candidate in assumptions and questions; no CI vendor call or file write exists |
| Security controls and findings are unverified | Medium | The default five controls are candidate checks from SRS §8; findings come only from input with copied or `unrated` severity; no scan validates them | Stated in assumptions and unresolved questions; a reviewer must confirm findings, severity and controls |
| Cloud plan defaults to local-first with no provider | Low | `provider` defaults to `Not decided` and the assumption says deployment stays local-first; an explicit provider is copied and flagged for budget and policy review | Matches PDF 04 §10; no cloud credential, endpoint or resource is generated |
| No approved-design gate yet | Medium | Workflows can select the DevOps, cloud and security agents and run without approved requirements or designs; design summaries are only inputs when the caller supplies them | Tracked as a P1 next action; outputs are non-writing blueprints, so the risk of action without approval is limited |
| `roles.py` 292, `executor.py` 339, `inputs.py` 240, `contracts.py` 232 lines | Low | These files remain above the 200-line guideline while adding the ninth to eleventh roles | Split role definitions, validator registry and dispatch in a later touch; Python tests stay green |
| LLM path trusts the gateway for model provenance | Low | `mode: "llm"` is set by the runtime from the gateway path, not from model text; nothing is stored in a table | Runtime sets protocol fields itself and validates the full contract; no model text reaches errors |
| CI run not observed; new GEN-08 check unproven on GitHub | Low | `.github/workflows/ci.yml` adds the `verify-genesis-devops-cloud-security.sh` step; all local checks pass | Check Actions after push |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL | Unchanged. Do not expose API or runtime outside localhost |

### 29.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start the next subpart only on user command: confirm GEN-09 scope from the plan and PDFs (QA, Performance, Code Review and Documentation Agents) | plan + PDFs, docs | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Gate planning and execution on approved design versions (FR-04, FR-10) | workflow plan/start paths, design stores | Planning/start require the project's `APPROVED` architecture and database versions; approval record holds decision, actor and time; tests |
| P1 | Add the tool broker and sandbox so engineering agents can write files and run builds and tests in an isolated workspace | CORE-07 runtime, future tool broker/sandbox | Tools check identity, scope, policy and limits; roles write only inside the workspace; tests |
| P1 | Persist engineering implementation versions with review, or capture run outputs into artifacts | `apps/api/src/genesis`, artifact service | Create/list/read/review flow with contract-checked input and content-free audit, or artifact capture with run provenance; tests |
| P2 | Add cloud provider adapters and security scanning behind the tool broker once provider policy is settled | future tool broker, cloud/security roles | Provider calls and scans need explicit approval; secrets stay server-side; tests |
| P2 | Add notifications for role outputs and reviews; retention and pagination | notifications module, genesis store | Recipients by role; retention/pagination covered by tests and docs |
| P2 | Split `roles.py`, `contracts.py`, `executor.py` and `inputs.py` below 200 lines | `services/ai-runtime/app/` | Helper modules extracted; Python tests stay green |
| P2 | Carried: lease heartbeat, live provider evaluation, cost budgets, prompt versions, per-IP rate limiting, least-privilege DB role, CI check | earlier paths | Earlier acceptance criteria still apply |
| P3 | Add the 60-item security constitution and remaining carried items | `docs/security/` and earlier paths | Reviewed checklist with status per item |

### 29.5 Final Decision

**CONTINUE** — Phase 2 / GEN-08 delivers the confirmed scope: the `devops-automation`, `cloud-deployment` and `security-review` role contracts validated in JS and Python with safe relative file path checks (`safe_path` rejects `..` segments); the `devops_engineer`, `cloud_engineer` and `security_engineer` role agents with extractive deterministic baselines (CI system, pipelines, environments, checks; provider, components, environments, deployment steps; review scope, findings, controls; files, tests, assumptions, unresolved questions), shared parsing helpers, schema-checked LLM paths through the existing gateway, and safe `invalid_role_output` failure; role inputs that read requirements, project stack and approved design summaries; the GENESIS roster expanded to eleven role agents with idempotent install and least-privilege tools; workflow dispatch of `devops.automation`, `cloud.deployment` and `security.review` tasks with role metadata. All 190 Node unit tests (149 api, 15 contracts, 13 database, 13 shared-config), 113 Python unit tests, the updated `genesis-agents` and `genesis-designs` integration tests, 20 integration tests in total (genesis-agents 2, genesis-designs 2, genesis-requirements 2, genesis 2, workflows 6, agents 3, command-center 3), all fifteen verify scripts, the live API auth check and the main-DB state check pass. Real CI/cloud/security execution, persisted engineering implementation versions and review, the approved-design gate, cloud provisioning, security scanning, automatic run-output capture, artifacts, notifications, retention and UI are recorded as missing, not hidden. No critical or high-severity issue blocks GEN-09.

---

## 30. Phase 2 / GEN-09 Review — GENESIS QA, Performance, Code Review and Documentation Engineer Agents

| Field | Value |
|---|---|
| Phase / milestone | P2 / GEN-09 — GENESIS QA, Performance, Code Review and Documentation engineer agents |
| Decision | CONTINUE |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-04, FR-08, FR-09, FR-11, FR-17, NFR-04, NFR-06, §8; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §4 steps 8–9; ADR 0006, ADR 0008, ADR 0009, ADR 0012, ADR 0014, ADR 0015, ADR 0016, ADR 0017, ADR 0018, ADR 0019 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan and PDFs: GEN-09 is the QA, Performance, Code Review and Documentation Engineering Agents. PDF 02 §4 gives the QA Engineer "Functional and integration testing", the Performance Engineer "Load, latency and resource optimization", the Code Reviewer "Maintainability and correctness review", and the Documentation Engineer "Technical and user documentation". PDF 03 §4 steps 8–9 validate tests, security and quality results and publish docs and test results; SRS §8 assigns QA work and API documentation, NFR-04 covers maintainability with documentation and automated tests, NFR-06 covers performance, and FR-08/FR-09 require structured outputs and tool control before each tool call. Delivered: `qa-test-plan`, `performance-plan`, `code-review` and `documentation-plan` contracts, `qa_engineer`, `performance_engineer`, `code_reviewer` and `documentation_engineer` roles with deterministic baselines and schema-checked LLM paths, design-summary inputs, roster expanded to fifteen roles, and safe relative path rules for file paths in JS and Python. Real test, load, analysis or publishing execution, persisted versions, the approved-design gate, artifacts and UI are not built and are recorded as missing. |

### 30.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from plan and PDFs | Plan subpart list: GEN-09 = QA, Performance, Code Review and Documentation Agents. PDF 02 §4 (QA: functional and integration testing; Performance: load, latency and resource optimization; Code Reviewer: maintainability and correctness review; Documentation: technical and user documentation), PDF 03 §4 steps 8–9 (validation and delivery), SRS FR-04, FR-08, FR-09, FR-11, FR-17, NFR-04, NFR-06, §8; recorded in ADR 0019 and `docs/architecture/genesis-quality-docs.md` | Pass |
| QA test plan contract | `packages/contracts/schemas/v1/qa-test-plan.schema.json` (80 lines): strict schema with role constant `qa_engineer`, `testScope` (1–160), 0–20 `testCases` (`name`, `type`, `purpose`), 0–20 `checks`, 0–40 `files`, 0–20 `tests`/`assumptions`/`unresolvedQuestions`; unknown fields rejected; registered in JS (`SCHEMAS`, `validateQaTestPlan`, `listContracts()` 18) and Python (`SCHEMA_FILES`, `validate_qa_test_plan`) | Pass |
| Performance plan contract | `packages/contracts/schemas/v1/performance-plan.schema.json` (88 lines): strict schema with role constant `performance_engineer`, `workload` (1–160), 0–20 `targets` (`name`, `metric`, `target` 1–120), 0–20 `scenarios` (`name`, `purpose`), 0–40 `files`, 0–20 `tests`/`assumptions`/`unresolvedQuestions`; unknown fields rejected; registered in JS (`validatePerformancePlan`) and Python (`validate_performance_plan`) | Pass |
| Code review contract | `packages/contracts/schemas/v1/code-review.schema.json` (80 lines): strict schema with role constant `code_reviewer`, `reviewScope` (1–160), 0–20 `checklist`, 0–20 `findings` (`title` 1–120, `severity` in `high`/`medium`/`low`/`unrated`, `recommendation` 1–300), 0–40 `files`, 0–20 `tests`/`assumptions`/`unresolvedQuestions`; unknown fields rejected; registered in JS (`validateCodeReview`) and Python (`validate_code_review`) | Pass |
| Documentation plan contract | `packages/contracts/schemas/v1/documentation-plan.schema.json` (74 lines): strict schema with role constant `documentation_engineer`, `docScope` (1–160), 0–20 `documents` (`name`, `audience`, `purpose`), 0–40 `files`, 0–20 `tests`/`assumptions`/`unresolvedQuestions`; unknown fields rejected; registered in JS (`validateDocumentationPlan`) and Python (`validate_documentation_plan`) | Pass |
| QA Engineer role agent | `services/ai-runtime/app/agents/qa_engineer.py` (95 lines); role `qa_engineer` (title `QA Engineer`, capability `qa.testing`, output `qa_test_plan`, schema `qa-test-plan`) in `roles.py`; `executor.py` routes role tasks to the deterministic baseline (`mode: deterministic`, `modelCalled: false`, `toolCalled: false`, `metadata.structuredOutput`) or to the gateway with schema check and safe `invalid_role_output` failure; human summary lists test cases, checks and tests | Pass |
| Performance Engineer role agent | `services/ai-runtime/app/agents/performance_engineer.py` (100 lines); role `performance_engineer` (title `Performance Engineer`, capability `performance.optimization`, output `performance_plan`, schema `performance-plan`) in `roles.py`; `executor.py` routes tasks the same way; human summary lists targets, scenarios and tests | Pass |
| Code Reviewer role agent | `services/ai-runtime/app/agents/code_reviewer.py` (104 lines); role `code_reviewer` (title `Code Reviewer`, capability `code.review`, output `code_review`, schema `code-review`) in `roles.py`; `executor.py` routes tasks the same way; human summary lists findings, checklist items and tests | Pass |
| Documentation Engineer role agent | `services/ai-runtime/app/agents/documentation_engineer.py` (99 lines); role `documentation_engineer` (title `Documentation Engineer`, capability `documentation.authoring`, output `documentation_plan`, schema `documentation-plan`) in `roles.py`; `executor.py` routes tasks the same way; human summary lists documents, files and checks | Pass |
| Deterministic QA baseline | `testScope` from explicit `qa.scope`/`qa.test_scope` else `Functional and integration testing`; test cases parsed from `Name: type: purpose` lines only, with `Name: purpose` leaving type `Not decided`; checks explicit only; no test case or check is invented; file blueprint `tests/qa-plan.md` plus one `tests/cases/<slug>.js` per case; explicit tests else up to three case tests plus `A failed test blocks delivery.`; assumptions and unresolved questions list every missing input and the release human-approval question; unit tests cover parsing, defaults, determinism and unsafe files | Pass |
| Deterministic performance baseline | `workload` from explicit `performance.workload` else `Load, latency and resource baseline`; targets parsed from `Name: metric: target` with `Name: target` leaving metric `Not decided`; scenarios parsed from `Name: purpose`; no target, scenario or measured number is invented; file blueprint `perf/load-test.<ext>` plus one `perf/scenarios/<slug>.<ext>` per scenario; explicit tests else up to three scenario tests plus `Performance results stay within the agreed targets.`; assumptions and unresolved questions list every missing input and the release human-approval question; unit tests cover parsing, defaults, determinism and unsafe files | Pass |
| Deterministic code review baseline | `reviewScope` from explicit `code_review.scope` else `Maintainability and correctness review`; findings parsed from `Title: severity: recommendation` lines only, with unknown severity mapped to `unrated`; no defect is invented; explicit checklist else five fixed candidate checks from NFR-04; file blueprint `docs/code-review-checklist.md` and `src/review/checks.<ext>`; explicit tests else up to three finding tests plus `Changed code passes the existing test suite.`; assumptions and unresolved questions list every missing input and the rework human-approval question; unit tests cover parsing, defaults, determinism and unsafe files | Pass |
| Deterministic documentation baseline | `docScope` from explicit `documentation.scope` else `Technical and user documentation`; documents parsed from `Name: audience: purpose` lines only, with `Name: purpose` leaving audience `Not decided`; no document is invented; file blueprint `docs/README.md`, `docs/user-guide.md` and one `docs/<slug>.md` per document; explicit tests else one check per document plus `Every documented link resolves.` (and the setup-guide check when no document is given); assumptions and unresolved questions list every missing input and the publishing human-approval question; unit tests cover parsing, defaults, determinism and unsafe files | Pass |
| Approved design, requirements and stack inputs | All four baselines read requirements, project stack, constraints and approved design summaries (`design.architecture`/`design.summary`, `design.database`/`design.database_summary`); tests cover `design.architecture` and requirements open questions in all four roles; reuses the GEN-08 `delivery_spec.py` parsing helpers (`parse_typed_pairs`, `parse_named_pairs`, `parse_files`, `make_files`, `parse_findings`, `safe_path`) | Pass |
| Safe relative file paths | Schema pattern restricts file paths to letters, digits, `.`, `_`, `/` and `-` with an alphanumeric first character; JS and Python validators reject any `..` segment in `files[].path` with rule `safe_path`; baselines skip unsafe `qa.files`/`performance.files`/`code_review.files`/`documentation.files` lines; contracts tests in JS and Python cover traversal rejection; LLM output with a traversal path returns `FAILED` `invalid_role_output` without echoing the path | Pass |
| Roster install includes all four roles | `apps/api/src/genesis/roster.js` (126 lines) adds `qa-engineer` (`qa.testing`, output `qa-test-plan`), `performance-engineer` (`performance.optimization`, output `performance-plan`), `code-reviewer` (`code.review`, output `code-review`) and `documentation-engineer` (`documentation.authoring`, output `documentation-plan`); default `{}` install returns fifteen agents, subset install still works, idempotent by slug, existing rows unchanged, new agents start in `draft`, tool permissions stay `allow: ["artifacts.read"]` and deny shell, file write and network; roster unit tests and GEN-02/GEN-04 integration tests updated and pass | Pass |
| Workflow dispatch and role metadata | `tests/integration/genesis-agents.integration.test.js` adds `qa` (`qa.testing`), `performance` (`performance.optimization`), `code_review` (`code.review`) and `documentation` (`documentation.authoring`) tasks that depend on `requirements`, resolve to the installed `qa-engineer`, `performance-engineer`, `code-reviewer` and `documentation-engineer` agents, and reach the runtime with `metadata.agentRole` `QA Engineer`/`Performance Engineer`/`Code Reviewer`/`Documentation Engineer`, `metadata.agentSlug` and `dependency.requirements`; stored run tasks keep the same metadata | Pass |
| Contract limits and error handling | Task class, allowed providers and max tokens come from the task model policy when present, else `planning`, `[]` and the gateway default; runtime sets `contractVersion`, `role` and `mode: "llm"` itself; non-JSON or invalid objects become `FAILED` `invalid_role_output` with outputs cleared and no model text in the result or error; gateway errors keep their safe code and `llm` usage; tests cover success, invalid schema and traversal for all four roles | Pass |
| Unit tests | `npm test`: contracts 19, database 13, shared-config 13, api 149 → 194 pass, 0 fail (was 190; contracts 4 added) | Pass |
| Python unit tests | `python -m unittest discover -s services/ai-runtime/tests`: 133 pass, 0 fail (was 113; 4 contract tests, routing assertions and four new role test classes with 16 tests added) | Pass |
| Integration tests | `npm run test:integration:genesis-agents`: 2 pass, 0 fail on scratch DB `syntra_gen02_test` (updated for fifteen roster roles and thirteen workflow tasks); regressions: `genesis-designs` 2 (updated for fifteen roster roles), `genesis-requirements` 2, `genesis` 2, `workflows` 6, `agents` 3, `command-center` 3 pass on scratch DBs; 20 integration tests in total | Pass |
| Static checks | `verify:env`, `verify:compose`, `verify:database`, `verify:runtime`, `verify:llm`, `verify:workflows`, `verify:command-center`, `verify:genesis`, `verify:genesis-agents`, `verify:genesis-requirements`, `verify:genesis-designs`, `verify:genesis-frontend`, `verify:genesis-backend`, `verify:genesis-ai-data`, `verify:genesis-devops-cloud-security`, `verify:genesis-quality-docs` PASSED; `git diff --check` and `git diff --cached --check` clean; feat commit `ef0cb71` has 34 files, no `.env`, no pycache and no secret values | Pass |
| Live API server check | `API_PORT=4124 node apps/api/src/server.js` (override only for the check): `/health` 200; unauthenticated `POST /api/workspaces/:workspaceId/genesis/roster/install` returns `401`; server stopped after the check | Pass |
| Main database state after checks | Main `syntra` DB: 0 users, 0 workspaces, 0 projects, 0 requirements, 0 designs, 0 audit rows; 11 migrations applied. GEN-09 adds no migration; integration tests used scratch DBs only | Pass |
| Code size | New GEN-09 files: `qa_engineer.py` 95 lines, `performance_engineer.py` 100, `code_reviewer.py` 104, `documentation_engineer.py` 99; schemas 80, 88, 80 and 74. Updated files above the 200-line guideline: `roles.py` 383, `executor.py` 387, `inputs.py` 240, `contracts.py` 268; `roster.js` 126 | Pass with note |
| ADR and docs | ADR 0019, `docs/architecture/genesis-quality-docs.md`; updates to genesis agents, genesis designs, genesis projects, overview, agent contracts, security baseline, local development runbook, contracts README, README, CI, package scripts and verify scripts | Pass |

### 30.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Real test, load, review and documentation files plus isolated execution | All four roles return a blueprint; they write no files and run no test, load tool, static analysis or document publish (PDF 03 §4 steps 8–9, FR-09, FR-11) | Add the tool broker and sandbox, then let the roles write files and run checks inside an isolated workspace | No |
| Persisted QA, performance, review and documentation versions | Output stays in the role run result (`metadata.structuredOutput`); there is no per-project version table, submit or review route | Add a versioned record or artifact capture with review, as GEN-03/GEN-04 did for requirements and designs | No |
| Approved-design gate on planning and execution | Approved designs are read only when passed as task inputs; workflows still run without them (FR-04, FR-10) | Require the project's `APPROVED` architecture and database versions on the planning/execution path with its own approval record | No |
| Test coverage, load measurement and static analysis | QA plans list candidate test cases, performance plans report no measured numbers, and code review plans list input findings and candidate checklist items only; no tool runs | Add sandboxed test, load and analysis tools behind the tool broker with explicit approval | No |
| Document publishing | Documentation plans list candidate documents and file paths only; no file is written or published | Add the artifact store and file tools, then publish reviewed documents | No |
| Automatic capture of role run outputs | Process tables or artifacts are not created from a finished role run; the caller reads the run result | Add a server-side path from a finished role run to a stored version or artifact with run and workflow provenance | No |
| Notifications, retention and pagination | No notification on role output or review; run results follow existing run retention/open items | Add notification kinds and retention with the SRS decision | No |
| Frontend UI for SYNTRA | `apps/web` is roadmap P10 | Build UI in the web subpart | No |
| Carried open items | Tool registry/broker, sandbox, live provider evaluation, fallback, cost budgets, prompt versions, lease heartbeat, per-IP rate limiting, least-privilege DB role, email verification/invitations/recovery, CORS/CSRF, 60-item security constitution, CI run never observed, backups only for PostgreSQL, Qdrant vector memory, retention, realtime push, outbound delivery, OpenTelemetry export, design/requirements execution gating, automatic GENESIS→AEGIS artifact transfer | Tracked from earlier reviews | No |

### 30.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Baselines are shallow and extractive | Medium | Test cases, checks, targets, scenarios, findings, checklist items and documents come only from explicit inputs or fixed candidate checklist items; missing inputs become empty lists, default placeholders and open questions | Output is marked `mode: deterministic`; it is a blueprint that needs human review; an LLM or explicit inputs can replace it |
| The roles produce plans, not runnable tests or documents | Medium | `qa-test-plan`, `performance-plan`, `code-review` and `documentation-plan` hold structured plans and file paths only; nothing is executed | Documented in ADR 0019, role prompts, baseline assumption lines and MISSING table |
| No measured performance numbers | Medium | The performance baseline never invents latency, throughput or resource figures; targets are copied from input or `Not decided` | Stated in assumptions and unresolved questions; a reviewer must supply targets and later measure results |
| Code review checklist and findings are unverified | Medium | The default five checklist items are candidate checks from NFR-04; findings come only from input with copied or `unrated` severity; no static analysis validates them | Stated in assumptions and unresolved questions; a reviewer must confirm findings, severity and checklist |
| No approved-design gate yet | Medium | Workflows can select the four GEN-09 agents and run without approved requirements or designs; design summaries are only inputs when the caller supplies them | Tracked as a P1 next action; outputs are non-writing blueprints, so the risk of action without approval is limited |
| `roles.py` 383, `executor.py` 387, `inputs.py` 240, `contracts.py` 268 lines | Low | These files remain above the 200-line guideline while adding the twelfth to fifteenth roles | Split role definitions, validator registry and dispatch in a later touch; Python tests stay green |
| LLM path trusts the gateway for model provenance | Low | `mode: "llm"` is set by the runtime from the gateway path, not from model text; nothing is stored in a table | Runtime sets protocol fields itself and validates the full contract; no model text reaches errors |
| CI run not observed; new GEN-09 check unproven on GitHub | Low | `.github/workflows/ci.yml` adds the `verify-genesis-quality-docs.sh` step; all local checks pass | Check Actions after push |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL | Unchanged. Do not expose API or runtime outside localhost |

### 30.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start the next subpart only on user command: confirm GEN-10 scope from the plan and PDFs (GENESIS planning gate, Release Manager and end-to-end integration) | plan + PDFs, docs | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Gate planning and execution on approved design versions (FR-04, FR-10) | workflow plan/start paths, design stores | Planning/start require the project's `APPROVED` architecture and database versions; approval record holds decision, actor and time; tests |
| P1 | Add the tool broker and sandbox so engineering, QA, performance and review agents can write files and run builds, tests and checks in an isolated workspace | CORE-07 runtime, future tool broker/sandbox | Tools check identity, scope, policy and limits; roles write only inside the workspace; tests |
| P1 | Persist engineering, QA, review and documentation versions with review, or capture run outputs into artifacts | `apps/api/src/genesis`, artifact service | Create/list/read/review flow with contract-checked input and content-free audit, or artifact capture with run provenance; tests |
| P2 | Add test, load and static-analysis tools behind the tool broker once provider policy is settled | future sandbox and tool broker | Tool runs need explicit approval; secrets stay server-side; results are stored with provenance; tests |
| P2 | Add notifications for role outputs and reviews; retention and pagination | notifications module, genesis store | Recipients by role; retention/pagination covered by tests and docs |
| P2 | Split `roles.py`, `contracts.py`, `executor.py` and `inputs.py` below 200 lines | `services/ai-runtime/app/` | Helper modules extracted; Python tests stay green |
| P2 | Carried: lease heartbeat, live provider evaluation, cost budgets, prompt versions, per-IP rate limiting, least-privilege DB role, CI check | earlier paths | Earlier acceptance criteria still apply |
| P3 | Add the 60-item security constitution and remaining carried items | `docs/security/` and earlier paths | Reviewed checklist with status per item |

### 30.5 Final Decision

**CONTINUE** — Phase 2 / GEN-09 delivers the confirmed scope: the `qa-test-plan`, `performance-plan`, `code-review` and `documentation-plan` role contracts validated in JS and Python with safe relative file path checks (`safe_path` rejects `..` segments); the `qa_engineer`, `performance_engineer`, `code_reviewer` and `documentation_engineer` role agents with extractive deterministic baselines (test scope, test cases, checks; workload, targets, scenarios; review scope, checklist, findings; documentation scope, documents; files, tests, assumptions, unresolved questions), schema-checked LLM paths through the existing gateway, and safe `invalid_role_output` failure; role inputs that read requirements, project stack and approved design summaries; the GENESIS roster expanded to fifteen role agents with idempotent install and least-privilege tools; workflow dispatch of `qa.testing`, `performance.optimization`, `code.review` and `documentation.authoring` tasks with role metadata. All 194 Node unit tests (149 api, 19 contracts, 13 database, 13 shared-config), 133 Python unit tests, the updated `genesis-agents` and `genesis-designs` integration tests, 20 integration tests in total (genesis-agents 2, genesis-designs 2, genesis-requirements 2, genesis 2, workflows 6, agents 3, command-center 3), all sixteen verify scripts, the live API auth check and the main-DB state check pass. Real test/load/analysis/publishing execution, persisted QA/review/documentation versions and review, the approved-design gate, automatic run-output capture, artifacts, notifications, retention and UI are recorded as missing, not hidden. No critical or high-severity issue blocks GEN-10.

---

## 31. Phase 2 / GEN-10 Review — GENESIS Planning Gate, Coordination, Project and Release Roles

| Field | Value |
|---|---|
| Phase / milestone | P2 / GEN-10 — GENESIS planning gate, CEO / Organizational Coordinator, Project Manager and Release Manager roles, and GENESIS end-to-end integration |
| Decision | CONTINUE |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-04, FR-08, FR-10, FR-11, FR-17, NFR-08, §8; SYNTRA_02 v1.1 §4 (eighteen GENESIS roles); SYNTRA_03 v1.1 §4 steps 3–9; ADR 0006, ADR 0009, ADR 0012, ADR 0013, ADR 0014, ADR 0019, ADR 0020 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDF 02 §4: GEN-10 closes the GENESIS division baseline with the three missing roles (CEO / Organizational Coordinator: high-level prioritization and escalation, not a substitute for deterministic orchestration; Project Manager: plans, dependencies, progress and coordination; Release Manager: release readiness and versioning), the approved-requirements and approved-design planning gate deferred from GEN-03/GEN-04/GEN-05/GEN-09, and end-to-end integration of the eighteen-role roster, gate and approved context in project workflows. Delivered: `coordination-brief`, `project-plan` and `release-plan` contracts, three role agents with deterministic baselines and schema-checked LLM paths, roster expanded to eighteen roles, planning gate at plan/start/approved plan decision, approved context loaded at dispatch, tests, verify script, ADR 0020 and docs. Real scheduling, routing changes, release/tag/deploy execution, persisted releases, tool execution, artifacts and UI are not built and are recorded as missing. |

### 31.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from plan and PDF 02 §4 | Full GENESIS roster now has all eighteen PDF 02 §4 roles; deferred GEN-10 planning gate and approved context items closed; recorded in ADR 0020 and `docs/architecture/genesis-planning-release.md` | Pass |
| Coordination brief contract | `packages/contracts/schemas/v1/coordination-brief.schema.json`: strict schema, role constant `ceo_coordinator`, `focus` (1–160), 0–20 `priorities` (`name`, `priority` in `must`/`should`/`could`, `rationale`), 0–20 `escalations` (`title`, `severity` in `high`/`medium`/`low`/`unrated`, `recommendation`), 0–20 `decisions`/`assumptions`/`unresolvedQuestions`; unknown fields rejected; registered in JS (`validateCoordinationBrief`, `listContracts()` 21) and Python (`validate_coordination_brief`) | Pass |
| Project plan contract | `packages/contracts/schemas/v1/project-plan.schema.json`: strict schema, role constant `project_manager`, `planScope` (1–160), 0–20 `milestones` (`name`, `purpose`), 0–30 `dependencies` (`from`, `to`, `description`), 0–20 `risks` (`title`, `severity`, `recommendation`), 0–20 `assumptions`/`unresolvedQuestions`; unknown fields rejected; registered in JS (`validateProjectPlan`) and Python (`validate_project_plan`) | Pass |
| Release plan contract | `packages/contracts/schemas/v1/release-plan.schema.json`: strict schema, role constant `release_manager`, `releaseScope` (1–160), `version` (1–80), 0–20 `readinessChecks`, 0–20 `steps` (`name`, `purpose`), 0–20 `blockers` (`title`, `severity`, `recommendation`), 0–20 `assumptions`/`unresolvedQuestions`; unknown fields rejected; registered in JS (`validateReleasePlan`) and Python (`validate_release_plan`); no file path fields in these three contracts | Pass |
| Three role agents and routing | `ceo_coordinator.py` (136 lines), `project_manager.py` (131), `release_manager.py` (111); catalog entries in `roles.py` with schemas `coordination-brief`, `project-plan`, `release-plan`; `CEO / Organizational Coordinator`, `ceo-coordinator`, `ceo` and variants normalize to `ceo_coordinator`; `Project Manager` and `Release Manager` normalize to their keys; GENESIS-only routing preserved; deterministic baselines mark `mode: deterministic`, `modelCalled: false`, `toolCalled: false`; LLM path goes only through the gateway and invalid output becomes `FAILED` `invalid_role_output` | Pass |
| Roster expanded to eighteen roles | `apps/api/src/genesis/roster.js` (144 lines) adds `ceo-coordinator` (`coordination.escalation`, `coordination-brief`), `project-manager` (`project.planning`, `project-plan`) and `release-manager` (`release.management`, `release-plan`); default `{}` install returns eighteen agents; subset, idempotency, `draft` start state, least-privilege tool permissions and content-free audit metadata unchanged | Pass |
| Planning gate for project-linked GENESIS workflows | `apps/api/src/workflows/genesis-gate.js` (62 lines) evaluates active project, approved requirement and approved architecture and database designs; `store.getGenesisGate` reads existing rows; `service.js` enforces the gate on `plan`, `start` and approved plan decision; failures return `409 requirement_not_approved`, `409 design_not_approved`, `409 project_not_active` or `404 project_not_found` and write a denied audit row with a safe reason. Non-project GENESIS workflows keep CORE-09 behavior | Pass |
| Gate traceability | Successful `workflow.plan` audit metadata adds `genesisGate: { requirementVersion, architectureVersion, databaseVersion }`; approved requirement and design rows keep reviewer and review time; no project text in audit metadata; no new migration | Pass |
| Approved context in task inputs | `engine-store.js` loads approved requirement and designs inside the dispatch transaction; `task-builder.js` (164 lines) adds bounded inputs `project.objective`, `project.stack`, `project.constraints`, `requirements.summary`, `requirements.functional`, `requirements.non_functional`, `requirements.constraints`, `requirements.assumptions`, `requirements.open_questions`, `design.architecture`, `design.database`, `design.entities`, `design.relationships`, `design.queries`, each clipped to 1000 chars and inside the 50-input limit | Pass |
| Integration gate and context test | `tests/integration/genesis-agents.integration.test.js`: third test creates a configured active project and workflow, confirms `409 requirement_not_approved`, then `409 design_not_approved` after requirement approval, then `409 design_not_approved` after architecture approval, passes after database approval, starts and runs three tasks; each task receives approved requirement/design/project inputs; plan audit holds gate versions; second workflow is blocked at start with `409 project_not_active` after archive and writes a denied audit row | Pass |
| Workflow and roster regression | `tests/integration/workflows.integration.test.js` 6 pass, including gate-bypassed non-project workflows and approval/start paths; `genesis-designs` 2 pass with eighteen-role roster; `genesis-agents` roster test covers eighteen roles and sixteen-task workflow dispatch (all eighteen roles send role metadata); `genesis` 2 pass | Pass |
| Unit tests | `npm test`: contracts 23, database 13, shared-config 13, api 152 → 201 pass, 0 fail (was 194; contracts +4, api +3 from new contract and gate/task-builder tests; roster updated) | Pass |
| Python unit tests | `python -m unittest discover -s services/ai-runtime/tests`: 139 pass, 0 fail (was 133; new `test_planning_release_roles.py` adds six tests for routing, three baselines, LLM path and validators) | Pass |
| Integration tests (all) | All 12 integration test files pass: 36 pass, 0 fail on scratch DBs (agents 3, auth 5, command-center 3, database 1, genesis-agents 3, genesis-designs 2, genesis-requirements 2, genesis 2, runtime 3, usage 2, workflows 6, workspaces 4) | Pass |
| Static checks | All 17 `verify-*.sh` scripts PASSED, including new `verify-genesis-planning-release.sh` (141 lines) and new CI step; `git diff --check` and `git diff --cached --check` clean; working tree clean after commits | Pass |
| Live API server check | `API_PORT=4124 node apps/api/src/server.js`: `/health` 200 `{"status":"ok","app":"SYNTRA","env":"local"}`; unauthenticated `POST /api/workspaces/:workspaceId/genesis/roster/install` returns 401 `{"error":"unauthorized"}`; server stopped after the check | Pass |
| Main database state after checks | Main `syntra` DB: 11 migrations, 24 tables, 0 rows in users, workspaces, genesis_projects, genesis_requirements, genesis_designs, workflows and audit_events. GEN-10 adds no migration; integration tests used scratch DBs only | Pass |
| Code size | New `ceo_coordinator.py` 136, `project_manager.py` 131, `release_manager.py` 111, `genesis-gate.js` 62, `task-builder.js` 164, `roster.js` 144; updated over the 200-line guideline: `roles.py` 460, `executor.py` 423, `contracts.py` 283, `workflows/service.js` 485, `workflows/store.js` 671, `workflows/engine-store.js` 440 | Pass with note |
| ADR, docs and commit hygiene | ADR 0020, new `docs/architecture/genesis-planning-release.md`; updates to README, overview, agent contracts, genesis agents/designs/projects/quality docs, security baseline, local development runbook, CI and package scripts; feat commit `80abad0` has 38 files, no `.env`, no pycache and no secret values | Pass |

### 31.2 MISSING

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Real workflow scheduling, routing changes, release, tag and deployment execution | CEO, Project Manager and Release Manager outputs are reviewed blueprints; the CEO does not change orchestration, the project plan does not reschedule workflows, and no release, tag or deployment happens (PDF 02 §4, PDF 03 §4) | Add the tool broker and release executor with explicit approval before real delivery actions | No |
| Persisted coordination, project, release and review records | Outputs stay in the role run result (`metadata.structuredOutput`); there is no per-project plan or release version table, submit or review route | Add versioned records with review and run provenance, as GEN-03/GEN-04 did for requirements and designs | No |
| Real delivery files, builds, tests and artifacts | Roles return blueprints and file paths only; no artifact store, sandbox or file tool exists (FR-09, FR-11) | Add the artifact store, tool broker and sandbox | No |
| Automatic capture of role run outputs | Finished role runs are not turned into stored process records or artifacts; the caller reads the run result | Add a server-side capture path from a finished role run with workflow provenance | No |
| Notifications, retention and pagination for role outputs and reviews | No notification on plan, gate denial or role output; run results follow existing retention/open items | Add notification kinds and retention with the SRS decision | No |
| GENESIS web UI | `apps/web` is roadmap P10 | Build the UI in the web subpart | No |
| AEGIS division baseline | AEGIS role agents, workflows and gates are the next division; only the AEGIS boundary and existing workflow baseline exist | Confirm AEGIS scope from plan and PDFs, then implement with tests and DUCK review | No |
| Carried open items | Tool registry/broker, sandbox, live provider evaluation, fallback, cost budgets, prompt versions, lease heartbeat, per-IP rate limiting, least-privilege DB role, email verification/invitations/recovery, CORS/CSRF, 60-item security constitution, CI run never observed, backups only for PostgreSQL, Qdrant vector memory, retention, realtime push, outbound delivery, OpenTelemetry export, automatic GENESIS→AEGIS artifact transfer | Tracked from earlier reviews | No |

### 31.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| New role baselines are shallow and extractive | Medium | Priorities, escalations, decisions, milestones, dependencies, risks, release checks, steps and blockers come only from explicit inputs or fixed candidate release checks; missing inputs become empty lists, default `Not decided`, candidate questions and assumptions | Output is marked `mode: deterministic` and states it is a blueprint; an LLM or explicit inputs can replace it; human review is required |
| Release plan could be mistaken for release authority | Medium | `release-plan` has version, readiness checks, steps and blockers only; no release, tag or deployment is performed | ADR 0020, baseline assumption, unresolved question and docs state no release occurs; release execution stays missing until governed by approvals |
| Gate is enforced on plan, start and approved plan decision, not re-checked at dispatch | Medium | Dispatch reads only `APPROVED` requirement and design rows inside the transaction, but the gate is not re-evaluated there | Planning gate runs before any task row is created and before start/approval; approved rows only change through supersession to another approved row or project archive; if the project is archived after start, running tasks keep context. Re-check at dispatch if later work allows un-approval | No |
| `project.planning` now selects the Project Manager roster agent by default | Low | The roster adds `project_manager` with capability `project.planning`; existing custom agents keep their capabilities and order | Documented in ADR 0020 and genesis agents docs; non-project workflows in tests use custom agents and pass |
| Gate on project workflows depends on existing unique-approved constraints and project status | Low | Gate queries `genesis_projects`, `genesis_requirements` and `genesis_designs` by workspace and project id; requirement and design approval rules already enforce one approved row per project/kind | Covered by integration test with approve, archive and denied start; DB guards remain the source of truth |
| Files above the 200-line guideline grew further | Low | `roles.py` 460, `executor.py` 423, `contracts.py` 283, `workflows/service.js` 485, `store.js` 671, `engine-store.js` 440 | Split role catalog/dispatch, workflow service and stores in a later touch; unit, integration and verify checks stay green |
| LLM path trusts the gateway for model provenance | Low | Protocol fields `role`, `mode` and `contractVersion` are set by the runtime, not copied from model text; nothing is persisted in a table | Runtime sets protocol fields itself and validates the full contract; model text is never copied into errors |
| CI run not observed; new GEN-10 check unproven on GitHub | Low | `.github/workflows/ci.yml` adds `verify-genesis-planning-release.sh`; all 17 verify scripts pass locally | Check Actions after push |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL | Unchanged. Do not expose API or runtime outside localhost |

### 31.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start the next subpart only on user command: confirm AEGIS scope from the plan and PDFs; GENESIS baseline is complete at GEN-10 | plan + PDFs, docs | Scope confirmed before coding; 2 commits; tests and DUCK review |
| P1 | Add the tool broker, sandbox and artifact store so GENESIS roles can write files, run builds/tests and store artifacts inside an isolated workspace | CORE-07 runtime, future tool broker/sandbox, artifact service | Tools check identity, scope, policy and limits; roles write only inside the workspace; tests |
| P1 | Persist coordination, project, release and role-output versions with review, or capture run outputs into artifacts | `apps/api/src/genesis`, artifact service | Create/list/read/review flow with contract-checked input and content-free audit, or artifact capture with run provenance; tests |
| P1 | Add a governed release executor with explicit human approval if release actions are added later | future release module and approval gates | Approval record holds decision, actor and time; no tag or deploy without approval; tests |
| P2 | Split `roles.py`, `executor.py`, `contracts.py`, `workflows/service.js`, `workflows/store.js` and `workflows/engine-store.js` below 200 lines | `services/ai-runtime/app/`, `apps/api/src/workflows/` | Helper modules extracted; all tests stay green |
| P2 | Add notifications for gate denials and role outputs; retention and pagination | notifications module, genesis store | Recipients by role; retention/pagination covered by tests and docs |
| P2 | Carried: lease heartbeat, live provider evaluation, cost budgets, prompt versions, per-IP rate limiting, least-privilege DB role, CI check | earlier paths | Earlier acceptance criteria still apply |
| P3 | Add the 60-item security constitution and remaining carried items | `docs/security/` and earlier paths | Reviewed checklist with status per item |

### 31.5 Final Decision

**CONTINUE** — Phase 2 / GEN-10 closes the GENESIS division baseline: the `coordination-brief`, `project-plan` and `release-plan` contracts validated in JS and Python; the `ceo_coordinator`, `project_manager` and `release_manager` role agents with extractive deterministic baselines, schema-checked LLM paths through the gateway and safe `invalid_role_output` failure; the GENESIS roster expanded to eighteen role agents with idempotent install and least-privilege tools; the planning gate on project-linked GENESIS workflows at plan, start and approved plan decision with `409 requirement_not_approved`, `409 design_not_approved`, `409 project_not_active` or `404 project_not_found` denials, denied audit rows and `genesisGate` version metadata; approved requirement and design context loaded into bounded `project.*`, `requirements.*` and `design.*` task inputs at dispatch; non-project and AEGIS behavior preserved. All 201 Node unit tests (152 api, 23 contracts, 13 database, 13 shared-config), 139 Python unit tests, all 12 integration test files (36 tests, including the new gate/context test and sixteen-role-task dispatch), all 17 verify scripts, the live API auth check and the main-DB state check pass. Real routing changes, scheduling, release/tag/deploy execution, persisted release records, tool execution, artifacts, notifications and UI are recorded as missing, not hidden. No critical or high-severity issue blocks AEGIS. GENESIS baseline is complete.

---

## 32. Phase 3 / AEG-01 Review — AEGIS Foundation and Investigation Management

| Field | Value |
|---|---|
| Phase / milestone | P3 / AEG-01 — AEGIS foundation, investigation record, lifecycle and workflow link |
| Decision | CONTINUE |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-05 (foundation part), FR-17, NFR-01, NFR-08, §5, §8; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §5 steps 1–2; SYNTRA_04 v1.1 §6; ADR 0005, ADR 0011, ADR 0021 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan ("AEG-01: AEGIS Foundation and Investigation Management") and the PDFs: workspace-scoped investigation record with owner, incident type, `DRAFT -> CONFIGURED -> ACTIVE -> ARCHIVED` lifecycle, archive and active-investigation workflow link. Delivered: migration 0012 (`aegis_investigations`, `workflows.investigation_id`), AEGIS investigation module and routes, permissions, content-free audit, tests, verify script, ADR 0021 and docs. Authorization, scope, exclusions, assets, time range and evidence ingestion are not built; they belong to AEG-02. AEGIS role agents belong to AEG-03 to AEG-09; analysis orchestration and reporting belong to AEG-10 and later artifact work. |

### 32.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from plan and PDFs | Plan names AEG-01 "AEGIS Foundation and Investigation Management"; PDF 03 §5 steps 1–2 cover create case, name, incident type, owner and status; FR-05 splits foundation from authorization, scope and evidence; recorded in ADR 0021 and `docs/architecture/aegis-investigations.md` | Pass |
| Investigation record and owner | Migration 0012 creates `aegis_investigations` with workspace FK cascade, name 1–120, objective 1–4000, optional incident type from the fixed list, status check, correlation id, optional unique idempotency key per workspace, creator as owner, timestamps; `POST /aegis/investigations` returns `createdByUserId` and `201`; replay returns `200` with the same row | Pass |
| Incident type and lifecycle | `PATCH /:investigationId` edits name/objective in `DRAFT`/`CONFIGURED` only; `PUT /:investigationId/configuration` requires `incidentType` in `incident`, `forensic`, `threat_intel`, `vulnerability`, `identity`, `malware`, `compliance`, `other` and moves to `CONFIGURED`; `activate` needs `CONFIGURED`; `archive` works from any non-archived state and is final; active name unique per workspace on `lower(name)`; archived name reuse works | Pass |
| Roles and division boundary | New `investigations.read` (all roles) and `investigations.manage` (non-viewer) in `apps/api/src/workspaces/permissions.js`; owner/admin/security_analyst manage AEGIS; viewer reads; developer (GENESIS-only) gets `403 forbidden` with `division_forbidden` audit reason; non-members and unknown workspaces get `404 workspace_not_found` | Pass |
| AEGIS workflow boundary | Migration 0012 adds `workflows.investigation_id` with composite FK to `aegis_investigations (workspace_id, id)`, `ON DELETE SET NULL (investigation_id)`, check `investigation_id IS NULL OR division = 'aegis'`, partial index; `POST /workflows` accepts `investigationId` for AEGIS only (`400 invalid_investigation` for other divisions or bad UUID), requires same-workspace `ACTIVE` investigation (`404 investigation_not_found`, `409 investigation_not_active`); deleting an investigation clears the link; detail lists linked workflows; workflow response and create audit include `investigationId` | Pass |
| Audit content rule | Investigation audit rows use division `aegis`, resource type `investigation`, and store status, correlation id, changed field names or a denial reason only; integration test checks name, objective, incident type and update text are absent; workflow audit metadata stores the investigation id and not the objective | Pass |
| No false AEG-02 or role claims | AEG-01 schema and code have no authorization flag, scope field, asset, time range, exclusion, evidence table, AEGIS roster, contract or runtime role; verify script checks AEGIS code does not claim scope, authorization or evidence | Pass |
| Regression and checks | `npm test` 208 pass / 0 fail (api 159, contracts 23, database 13, shared-config 13); Python 139 pass / 0 fail (unchanged runtime); integration: new `aegis` 2 tests pass, `workflows` 6, `genesis` 2, `command-center` 3 (13 tests across 4 files); all 18 verify scripts pass locally; `git diff --check` clean | Pass |
| Documentation | New `docs/architecture/aegis-investigations.md` and ADR 0021; README, architecture overview, database, command-center, security baseline and local-development runbook updated | Pass |

### 32.2 MISSING / DEFERRED

| Item | Why it is not in AEG-01 | Next step | Blocking? |
|---|---|---|---|
| Authorization, scope, exclusions, assets and time range | Plan assigns these to AEG-02; AEG-01 has no fields for them | Add AEG-02 scope and authorization records with validation and audit | No for AEG-01; required before any analysis |
| Evidence ingestion, hashing and provenance | AEG-02 | Add evidence upload/store, hash, metadata and provenance; never treat an `ACTIVE` investigation as authorized for analysis before then | No for AEG-01; required before analysis |
| Analysis gate that blocks work without authorization/data checks | AEG-02 and later | Add a gate before AEGIS analysis dispatch | No for AEG-01; AEGIS analysis does not exist yet |
| AEGIS 15 role agents, contracts and roster | AEG-03 to AEG-09 follow the GENESIS role sequence | Add role contracts, deterministic baselines, LLM path and roster install | No |
| AEGIS orchestration, reporting and Command Center investigation linking | AEG-10; Command Center handoff workflows currently start without an investigation | Link handoff workflows to an investigation and add findings/reporting flow | No |
| Evidence/artifact storage, investigation UI, notifications, retention and pagination | Artifact service, web UI and later subparts | Add governed artifact storage and UI; retention decision is still open | No |
| Migration 0012 on the local main database | This subpart ran migrations only in scratch test databases; the main local database still has 11 migrations | Run `npm run db:migrate` to apply 0012 when ready | No |
| CI run observation | Local checks pass; GitHub Actions run was not observed | Check Actions after push | No |

### 32.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| `ACTIVE` investigation may be mistaken for authorization to analyze | High if analysis is added without a gate | AEG-01 deliberately has no authorization or scope data; security baseline says do not use an `ACTIVE` investigation for analysis; no AEGIS analysis role or dispatch exists yet | AEG-02 must add authorization and data checks and block analysis until they pass; keep the warning in docs until then |
| Command Center handoff workflows do not link an investigation | Medium | `command-store` creates AEGIS workflows without `investigationId`; AEG-01 only accepts the field on direct workflow creation | Direct API users can link; Command Center linking is recorded for AEG-10; no data leak because the handoff boundary is unchanged |
| Investigation link is checked at workflow creation only | Low | `workflows/store.js` checks `aegis_investigations.status = 'ACTIVE'` inside create transaction; archive after creation does not clear or stop linked work | Same pattern as the GENESIS project boundary; record in docs. Re-check at dispatch if later work allows archive to stop running work |
| Direct SQL can bypass lifecycle service checks | Low | Migration 0012 enforces enum and reference checks but has no lifecycle trigger like GEN-04; the app uses row locks and status checks | Application paths enforce transitions; add a DB guard in a later hardening subpart if direct SQL writes become a concern |
| No investigation content guard beyond audit | Low | Investigation name/objective/incident type are user data; audit metadata stores only status and changed field names; list/read are division-scoped | Integration test checks audit content; do not add logging of objectives or incident type in later work |
| CI unproven and main DB not migrated | Low | `.github/workflows/ci.yml` adds the AEG-01 verify step; main DB state was not changed during this subpart | Check Actions after push; run `npm run db:migrate` locally when ready |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL, no evidence sandbox | Unchanged. Do not expose API outside localhost; AEG-02 must not accept real evidence before storage and isolation controls exist |

### 32.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start AEG-02 only on user command: authorization, scope, exclusions, assets, time range and evidence ingestion | new migration 0013 and `apps/api/src/aegis/` scope/evidence modules | Authorization and scope are required before analysis; evidence has hash/provenance; validation, tests, 2 commits and DUCK review |
| P1 | Add a gate that blocks AEGIS analysis dispatch until authorization and data checks pass | future AEGIS workflow gate and runtime dispatch | Denials use stable codes and safe audit rows; tests cover approved and denied paths |
| P1 | Apply migration 0012 to the local main database after review | `npm run db:migrate`, `npm run db:status` | 12 migrations applied; `aegis_investigations` and `workflows.investigation_id` exist |
| P2 | Add AEGIS role contracts and agents (Threat Intelligence and OSINT first) | `packages/contracts`, `services/ai-runtime/app/agents`, `apps/api/src/aegis/roster.js` | 15 PDF 02 §4 AEGIS roles delivered over AEG-03 to AEG-09 with tests |
| P2 | Review the AEGIS workflow link for Command Center in AEG-10 | `apps/api/src/commands`, AEGIS workflow orchestration | Handoff workflows can attach an authorized investigation without leaking GENESIS data |
| P3 | Carried: tool broker, sandbox, artifact store, notifications, retention, CI check and local security posture | earlier paths | Earlier acceptance criteria still apply |

### 32.5 Final Decision

**CONTINUE** — Phase 3 / AEG-01 delivers the confirmed scope: the `aegis_investigations` table in migration 0012 with workspace scope, name, objective, optional incident type, owner and `DRAFT -> CONFIGURED -> ACTIVE -> ARCHIVED` lifecycle; seven `/api/workspaces/:workspaceId/aegis/investigations` routes with strict validation, idempotency replay, name uniqueness and content-free audit; `investigations.read` and `investigations.manage` with the AEGIS division policy; the `workflows.investigation_id` boundary with a composite workspace foreign key, AEGIS-only check and active-investigation requirement; and tests and docs. All 208 Node unit tests, 139 Python tests (unchanged runtime), the new AEGIS integration tests (2), the affected workflow (6), GENESIS (2) and Command Center (3) integration tests, and all 18 verify scripts pass locally. Authorization, scope, evidence ingestion, analysis gates, AEGIS role agents, orchestration, artifacts, UI and retention are recorded as missing, not hidden. Migration 0012 is not yet applied to the main local database, and CI was not observed. No critical issue blocks AEG-02.

---

## 33. Phase 3 / AEG-02 Review — AEGIS Authorization, Scope and Evidence Ingestion

| Field | Value |
|---|---|
| Phase / milestone | P3 / AEG-02 — AEGIS scope, authorization, evidence ingestion and workflow gate |
| Decision | CONTINUE |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-05, FR-09, FR-11, FR-14, FR-17, NFR-01, NFR-08, §8, §10, §14; SYNTRA_02 v1.1 §4, §9; SYNTRA_03 v1.1 §5 steps 2–4; SYNTRA_04 v1.1 §6–§8; ADR 0005, ADR 0021, ADR 0022 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan ("AEG-02: Authorization, Scope and Evidence Ingestion") and the PDFs: defined scope with assets, time range and exclusions; explicit, revocable human authorization; bounded evidence upload with provenance, timestamp and hash; and an analysis gate that blocks investigation-linked AEGIS workflows until authorization and data checks pass. Delivered: migration 0013, scope/authorization/evidence routes and service, immutable `aegis_evidence`, readiness detail, workflow gate on plan/start/approved decision, tests, verify script, ADR 0022 and docs. Parsing, malware triage, sandbox, evidence download, AEGIS role agents and reporting are not built and are recorded as missing. |

### 33.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope from plan and PDFs | Plan names AEG-02; PDF 03 §5 steps 2–4 require assets, time range, authorization, exclusions, scope validation and evidence storage with provenance/hash; FR-05/FR-09/FR-11 and PDF 01 §8/§14 require checks before analysis; recorded in ADR 0022 and `docs/architecture/aegis-scope-evidence.md` | Pass |
| Scope definition and lock | Migration 0013 adds `scope_assets`, `scope_exclusions`, `scope_time_from`, `scope_time_to`, `scope_defined_at`, `scope_defined_by_user_id` with consistency and `from < to` checks; `PUT /:investigationId/scope` validates 1–20 assets, required time range, 0–20 exclusions; allowed in `DRAFT`/`CONFIGURED`; `ACTIVE` returns `409 scope_locked`; archived returns `409 investigation_archived`; scope change clears authorization in the same transaction | Pass |
| Explicit authorization and revocation | `POST /:investigationId/authorization` requires `confirmed: true`, `authority` 1–200, optional `reference` 1–200 and a defined scope (`409 scope_not_defined`); records actor and time; repeat grant returns `409 authorization_already_granted`; `DELETE` revokes and returns `409 authorization_not_granted` when none exists; archived investigations are read-only | Pass |
| Bounded evidence ingestion | `POST /:investigationId/evidence` validates filename (no path/`..`/leading dot), kind (`log`, `telemetry`, `file`, `context`, `other`), source, ISO collection time and strict base64 content decoded to 1–12,288 bytes; computes SHA-256, checks optional expected hash (`400 evidence_hash_mismatch`), stores immutable `bytea` with size/provenance in `aegis_evidence`; duplicate hash per investigation returns `409 evidence_duplicate`; max 100 items returns `409 evidence_limit_reached`; DB trigger rejects UPDATE | Pass |
| Evidence scope and authorization checks | Evidence needs `ACTIVE` investigation, defined scope and current authorization (`409 investigation_not_active`, `409 scope_not_defined`, `409 authorization_required`); source must match a scope asset case-insensitively (`400 evidence_source_outside_scope`); collection time must be inside the scope time range (`400 evidence_time_outside_scope`) | Pass |
| Evidence reads and content rule | List and detail routes return metadata only; presenter has no content field; no download route; viewer reads metadata; developer gets `403 forbidden`; integration test checks content base64 is absent from investigation detail and audits | Pass |
| Readiness and workflow gate | `evaluateAegisReadiness` returns `{ ready, checks, blockers }` in order investigation, active, scope, authorization, evidence; detail includes readiness; `workflows/service.js` enforces the same gate at plan, start and approved plan decision for investigation-linked AEGIS workflows (`409 scope_not_defined`, `409 authorization_required`, `409 evidence_required`); successful plan audit stores `aegisGate: { investigationId, evidenceCount }`; workflows without `investigationId` keep behavior | Pass |
| Audit content rule | Scope audit stores status, counts and `authorizationCleared`; authorization audit stores status and granted flag; evidence audit stores investigation id, kind, size and SHA-256; integration test checks assets, time range, exclusions, authority, reference, filename, source and content are absent | Pass |
| Tests and checks | `npm test` 214 pass / 0 fail (api 165, contracts 23, database 13, shared-config 13); Python 139 pass / 0 fail (runtime unchanged); integration: `aegis` 3 (new scope/evidence/gate test), `workflows` 6, `genesis` 2, `command-center` 3 = 14 tests across 4 files; all 19 verify scripts pass locally; `git diff --check` clean | Pass |
| Documentation | New `docs/architecture/aegis-scope-evidence.md` and ADR 0022; README, overview, database, AEGIS investigations, command-center, security baseline and runbook updated | Pass |

### 33.2 MISSING / DEFERRED

| Item | Why it is not in AEG-02 | Next step | Blocking? |
|---|---|---|---|
| AEGIS 15 role agents and contracts | AEG-03 to AEG-09 follow the plan sequence | Add role contracts, deterministic baselines, LLM path and AEGIS roster install | No |
| Evidence parsing, correlation, malware triage and detonation | AEG-03 to AEG-09 and sandbox work | Add controlled parsing/triage only inside an isolated sandbox; evidence is untrusted | No |
| Task-level dispatch gate | AEG-02 gates investigation-linked workflows at plan/start/approval, but task dispatch still has no AEGIS gate | Add a dispatch-time check that reads current scope/authorization/evidence and passes only bounded metadata to roles; never send raw evidence to the experimental provider | No for AEG-02; required before AEGIS execution |
| Evidence download and MinIO artifact storage | AEG-02 stores at most 12 KiB in PostgreSQL `bytea`; no artifact service or download route | Add governed artifact storage, download permission and retention; remove small DB cap when artifact store exists | No for AEG-02 |
| Command Center investigation linking and gate coverage | Handoff workflows have no `investigationId`, so the AEGIS gate does not apply | Link them in AEG-10 and enforce the same checks | No |
| Authorization proof beyond manager attestation | `authority` and `reference` are manager-entered text; no legal review, external ticket verification, dual approval or step-up auth | Treat authorization as an explicit human attestation; add stronger verification/dual approval for consequential actions in later approval work | No; documented risk |
| Scope enforcement beyond evidence metadata | Assets and exclusions are free-text strings; source match is string-based; no network/subnet parsing or live target verification | Later vulnerability/network agents must enforce structured targets and tool policy; do not treat scope text as network enforcement | No |
| Scope change after `ACTIVE` | Scope is locked after `ACTIVE`; changing scope requires a new investigation until an unlock workflow exists | Add a governed re-scope flow with re-authorization if needed | No; documented limitation |
| Evidence retention, notifications, UI and CI observation | Retention decision is open; actions are audit-only; GitHub Actions not observed | Add retention policy, in-app notifications and UI later; check Actions after push | No |
| Migration 0013 on local main database | Migrations ran in scratch test databases only; main local DB has 12 migrations | Run `npm run db:migrate` when ready | No |

### 33.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Authorization is self-attested by a workspace manager | Medium | `confirmed: true`, `authority` and optional `reference` are entered by owner/admin/security_analyst; no external verification | Explicit confirmation, actor/time record, revocable grant and audit; docs state it is not legal verification; stronger proof is open |
| Evidence bytes are stored in PostgreSQL, not isolated object storage | Medium | `aegis_evidence.content bytea` with 12 KiB cap and 100-item limit; no parser, scan or sandbox executes it | Bytes are never returned by API or sent to a model; immutable rows; keep real evidence out until MinIO/artifact and sandbox controls exist |
| Workflow gate is not a dispatch-time gate | Medium | Gate runs on plan/start/approved decision; AEGIS role agents do not exist yet; a running workflow whose authorization is revoked later keeps running | Documented; revoke blocks new plan/start/approval. Add dispatch-time check with AEG-03/task execution work |
| Command Center handoff workflows bypass the investigation gate | Medium | Handoff-created AEGIS workflows have no `investigation_id`; AEG-01 boundary unchanged | They still need handoff approval and have no investigation scope; link and gate them in AEG-10. Do not describe them as investigation-authorized |
| Scope is locked after ACTIVE and assets are free text | Low | `setScopeTx` returns `scope_locked` for `ACTIVE`; assets validated as strings only | Scope gets re-created with a new investigation if it must change; structured targets are later network/vulnerability work |
| Evidence duplicate check uses exact SHA-256 | Low | Unique `(workspace_id, investigation_id, sha256)`; same content with different filename/source is rejected | Intentional dedupe; use a new investigation or future metadata update flow if needed |
| Evidence limit is 12 KiB per item and 100 items; content endpoint relies on global 32 KiB JSON body limit | Low | Base64 max 16,384 characters; route uses existing `express.json({ limit: '32kb' })`; larger files get `413 payload_too_large` | Bounded baseline; larger evidence needs artifact upload with its own limits and streaming |
| Audit includes evidence SHA-256 and size | Low | `evidence.ingest` metadata has `{ investigationId, kind, sizeBytes, sha256 }` | Integrity metadata is not content; if hash sensitivity changes, store hash only on the evidence row and remove from audit |
| CI unproven and local main DB not migrated | Low | `.github/workflows/ci.yml` adds the AEG-02 verify step; main DB was not changed | Check Actions after push; run `npm run db:migrate` locally when ready |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only for PostgreSQL, no sandbox | Unchanged. Do not expose API outside localhost; do not ingest real evidence before artifact and sandbox controls exist |

### 33.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start AEG-03 only on user command: AEGIS Threat Intelligence and OSINT role agents and contracts | new contract schemas, `services/ai-runtime/app/agents`, AEGIS roster | Role contracts validated in JS and Python; deterministic baseline and schema-checked LLM path; no raw evidence to provider; 2 commits and DUCK review |
| P1 | Add a dispatch-time AEGIS gate and bounded metadata-only evidence inputs for role tasks | `apps/api/src/workflows/engine-store.js`, AEGIS task builder | Dispatch re-checks ACTIVE, scope, authorization and evidence; denies with safe reason; raw evidence content never enters task inputs |
| P1 | Apply migration 0013 to the local main database after review | `npm run db:migrate`, `npm run db:status` | 13 migrations applied; `aegis_evidence` and scope/authorization columns exist |
| P1 | Add governed artifact storage and download for evidence, or move evidence bytes to MinIO | future artifact module, `aegis_evidence` | Download needs permission checks and audit; content is not logged or sent to provider; limits and retention defined |
| P2 | Link Command Center handoff workflows to an investigation and cover them with the gate | `apps/api/src/commands`, AEG-10 | Handoff workflows use an authorized investigation or explicit AEG-10 gate; tests |
| P2 | Add AEGIS role agents (AEG-03 to AEG-09), evidence parsing/triage in a sandbox, reporting and UI later | contracts, runtime, future sandbox/artifact/UI paths | Individual subparts pass tests and DUCK reviews |
| P3 | Add notifications, retention, CI verification and a governed re-scope flow | later subparts and earlier paths | Earlier acceptance criteria still apply |

### 33.5 Final Decision

**CONTINUE** — Phase 3 / AEG-02 delivers the confirmed scope: migration 0013 with scope, exclusions, time range and authorization columns on `aegis_investigations` and the immutable bounded `aegis_evidence` table; `PUT /:investigationId/scope`, `POST`/`DELETE /:investigationId/authorization`, `POST/GET /:investigationId/evidence` and `GET /:investigationId/evidence/:evidenceId`; confirmation-based authorization that is cleared by a scope change and can be revoked; evidence validation for size, filename, kind, source-in-scope, collection time, SHA-256 and duplicates; metadata-only evidence reads; readiness detail; and the AEGIS gate on plan, start and approved plan decision of investigation-linked workflows with `scope_not_defined`, `authorization_required` and `evidence_required` denials and `aegisGate` plan audit metadata. All 214 Node unit tests, 139 Python tests (unchanged runtime), the AEGIS integration tests (3), workflow (6), GENESIS (2) and Command Center (3) integration tests, and all 19 verify scripts pass locally. Parsing, malware triage, sandbox isolation, evidence download, MinIO artifact storage, AEGIS role agents, dispatch-time gating, Command Center investigation linking, UI, retention and CI observation are recorded as missing, not hidden. Migration 0013 is not yet applied to the main local database. No critical issue blocks AEG-03.

---

## 34. Phase 3 / AEG-03 Review — AEGIS Threat Intelligence and OSINT Role Agents

| Field | Value |
|---|---|
| Phase / milestone | P3 / AEG-03 — AEGIS Threat Intelligence Agent and OSINT Agent roles, contracts and roster install |
| Decision | CONTINUE |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-05, FR-08, FR-09, FR-17, NFR-01, NFR-08, §8, §9, §14; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §5 step 5; SYNTRA_04 v1.1 §7–§9; ADR 0006, ADR 0008, ADR 0021, ADR 0022, ADR 0023 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan sequence ("AEG-03": first AEGIS role agents after AEG-02) and the PDFs: PDF 02 §4 names the Threat Intelligence Agent ("Enriches findings with threat intelligence") and the OSINT Agent ("Collects and assesses permitted public-source information"); PDF 01 §8/§14 requires facts versus hypotheses, confidence and limitations and forbids real AEGIS evidence to the experimental provider; PDF 03 §5 step 5 covers approved enrichment in controlled environments; PDF 04 §7–§9 requires provider review, untrusted evidence treatment and AEGIS isolation. Delivered: two role contracts, deterministic extractive baselines, schema-checked LLM paths through the gateway, division-aware routing, allowlisted AEGIS context that ignores `evidence.*`, idempotent two-role AEGIS roster install, tests, verify script, ADR 0023 and docs. External providers, internet collection, evidence parsing, sandbox/tools, investigation orchestration and the remaining 13 AEGIS roles are not built and are recorded as missing. |

### 34.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope from plan and PDFs | Plan sequence and PDF 02 §4 name the first two AEGIS roles; PDF 01/03/04 rules recorded in ADR 0023 and `docs/architecture/aegis-agents.md` | Pass |
| Two role contracts registered in JS and Python | `threat-intel-brief` pins role `threat_intelligence_agent` and `osint-assessment` pins role `osint_agent`; new schemas in `packages/contracts/schemas/v1/`, validators in `packages/contracts/src/index.js` and `services/ai-runtime/app/contracts.py`; all objects reject unknown fields; `listContracts()` has 23 schemas; JS contract tests 25 pass; Python contract tests pass | Pass |
| Division-aware runtime routing | `roles.py` routes `threat_intelligence_agent` and `osint_agent` only when `division: "aegis"`; GENESIS titles fail on AEGIS tasks and AEGIS titles fail on GENESIS tasks; tests in `test_aegis_roles.py` pass | Pass |
| Threat Intelligence deterministic baseline | Extractive from allowlisted inputs; indicator type parsing; all indicators/enrichments confidence `unconfirmed`; source from `threat_intel.source` or `Task input (not verified)`; limitations state no external provider was queried and attribution is unverified; missing inputs add questions; output validates against `threat-intel-brief` | Pass |
| OSINT deterministic baseline | Candidate sources with type hint and reliability `unknown`; claims marked `observed`, `inferred` or `hypothesis` with confidence `unconfirmed`; limitations state no collection and no permission/terms/reliability check; missing inputs add questions; output validates against `osint-assessment` | Pass |
| Evidence content boundary | `aegis_task_context` reads only allowlisted investigation metadata and role analysis inputs; `evidence.*` and unknown inputs ignored; workflow task builder adds no evidence content; unit Python test passes `evidence.content` / `evidence.raw` secrets and checks prompt lacks them; live integration test checks raw and base64 evidence absent from all dispatched task inputs; AEGIS role code imports no network library or provider endpoint and roster denies `network.request` | Pass |
| LLM path safe and provider-empty | Prompt separates untrusted investigation data; runtime sets protocol fields and validates model JSON; invalid output returns `invalid_role_output` without echoing model text; gateway errors keep safe code; roster model policy `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }` denies all providers until policy change; Python role tests cover valid and invalid LLM output | Pass |
| AEGIS roster install | `POST /api/workspaces/:workspaceId/aegis/roster/install` registers both roles in `draft`, division `aegis`, version `1.0.0`, contract `1.0`; idempotent by slug (`201` then `200 created: []`); subset accepted; invalid roles `400 invalid_roles`; owner/admin allowed, viewer/developer/security_analyst `403`, outsider `404`; agents and versions stored in existing tables (no migration); audit `aegis.roster_install` stores roles and created/existing slugs only; API unit/route tests pass | Pass |
| Workflow dispatch role metadata | Live integration test creates an authorized, scoped, `ACTIVE` investigation with evidence, installs and activates both roles, plans an investigation-linked AEGIS workflow with `threat.intelligence` and `osint.assessment` tasks, starts and drains the worker; both tasks complete with expected `agentRole`/`agentSlug` and no evidence bytes | Pass |
| Tests and checks | `npm test` 226 pass / 0 fail (contracts 25, database 13, shared-config 13, api 175); Python 148 pass / 0 fail; integration `aegis-agents` 2 pass (new) and `aegis` 3 pass (regression observed); all 20 verify scripts pass locally; `git diff --check` clean | Pass |
| Documentation | New `docs/architecture/aegis-agents.md` and ADR 0023; README, overview, agent contracts, AEGIS investigations, AEGIS scope/evidence, security baseline and runbook updated; CI adds verify step | Pass |

### 34.2 MISSING / DEFERRED

| Item | Why it is not in AEG-03 | Next step | Blocking? |
|---|---|---|---|
| Remaining 13 AEGIS role agents | Plan sequence delivers the 15 PDF 02 §4 AEGIS roles over AEG-03 to AEG-09 | Add remaining roles in AEG-04 to AEG-09 with the same contract/baseline/LLM/roster pattern | No |
| External threat-intelligence and OSINT providers or internet collection | PDF 04 §7 requires provider review; zero-budget/local-first baseline has no paid API and no tool broker; AEG-03 only uses supplied context | Add reviewed, optional provider adapters behind the gateway/tool policy later; keep OSINT passive and permission-bound | No; documented |
| Evidence parsing, correlation, malware triage and sandbox | Later AEGIS subparts; evidence is untrusted and no sandbox exists | Add controlled evidence parsing/triage inside an isolated sandbox in later subparts | No for AEG-03; required before real execution |
| Automatic AEGIS investigation context in workflow tasks | Task builder sends only `workflow_objective`, dependencies and memory to tasks; it does not yet load bounded investigation metadata into task inputs, so workflow tasks do not get investigation name/scope fields automatically | Load bounded investigation metadata (name, incident type, objective, scope text, no evidence bytes) for AEGIS workflow tasks in a later subpart | No; documented gap |
| Task-level dispatch gate | AEG-02 gate runs on workflow plan/start/approved decision; task dispatch still has no check | Add dispatch-time AEGIS gate that re-checks active/scope/authorization/evidence and never sends raw evidence | No for AEG-03; required before AEGIS execution |
| Findings persistence, evidence references, confidence review, reports | No findings/evidence-link model or report generator yet | Add in later AEGIS subparts; keep outputs as advisory role results until then | No |
| Real provider evaluation and hard AEGIS provider block | Roster policy denies providers by default, but an admin can add a provider and enable the gateway; `evidence.*` is ignored but a caller could paste evidence into other text inputs | Add a hard AEGIS provider guard/redaction or reviewed opt-in before any real provider use; keep `LLM_ENABLED=false` | No for baseline; risk documented |
| Command Center investigation linking and gate coverage | Handoff workflows still have no `investigationId` | Link and gate them in AEG-10 | No |
| UI, notifications, retention and CI observation | Later UI work; retention decision open; GitHub Actions not observed | Add UI/notifications/retention later; check Actions after push | No |
| Migration on local main database | AEG-03 adds no migration; main local DB remains at migration 0012 from AEG-02 (0013 not applied) | Run `npm run db:migrate` when ready to apply 0013 | No |

### 34.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Admin could enable a provider for AEGIS roles | Medium | Roster default `allowedProviders: []`; admin can add a version with a provider, and the LLM prompt sends allowlisted inputs; evidence content is not loaded from `aegis_evidence`, but objective/other inputs are sent | Provider stays disabled by default; docs and SECURITY_BASELINE forbid real AEGIS evidence with the experimental provider; add a hard AEGIS provider guard before live provider evaluation |
| Deterministic outputs are unverified and extractive | Medium | Indicators/claims/enrichments are `unconfirmed`; source/reliability are unverified; no external lookup exists | Outputs state limitations and need human review; no claim of verification; later provider/sandbox work must keep confidence evidence-based |
| Keyword hints can misclassify indicator/source types | Low | Simple prefix/hint parsing in baseline; unknown values map to `other`/`public_web` | Confidence stays `unconfirmed`; reviewer must confirm; no enforcement decision uses these hints |
| AEGIS workflow tasks lack investigation metadata inputs | Medium | Task builder only adds `workflow_objective`, dependencies and memory; integration test asserts role metadata and no evidence content, not loaded investigation context | AEGIS roles still receive objective and dependencies; add bounded investigation metadata loader in a later subpart; do not describe workflow tasks as fully context-loaded |
| Workflow can finish/keep running after revocation; task dispatch not gated | Medium | AEG-02 gate applies at plan/start/approved decision only; AEG-03 adds no dispatch gate or orchestration | Documented; add dispatch-time check with later execution work; current role runs never load evidence content |
| Roster install excludes `security_analyst` | Low | Requires `agents.manage` and `investigations.manage` plus AEGIS access; security_analyst lacks `agents.manage`; owner/admin only, matching GENESIS | Intentional consistency with agent registry management; owner/admin can install, security_analyst manages investigations; docs state it |
| Existing agents are not upgraded on repeat install | Low | Idempotent by slug; repeat returns existing slugs and does not change agents | Intentional; use agent version API if policy or contract changes are needed |
| Run records store task/result content | Low | Existing CORE runtime stores task and result JSON for every run; AEGIS role tasks contain only bounded inputs and no evidence bytes in tested paths | Do not put raw evidence in task inputs/objective; later findings persistence needs access controls |
| CI unproven and local main DB not at 0013 | Low | CI adds `verify-aegis-agents.sh`; no migration in AEG-03; 0013 pending on main DB | Check Actions after push; run `npm run db:migrate` when ready |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only PostgreSQL, no sandbox | Unchanged. Do not expose API outside localhost; do not ingest real evidence before artifact and sandbox controls exist |

### 34.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start AEG-04 only on user command: next AEGIS role agents per PDF 02 §4 sequence | contracts, `services/ai-runtime/app/agents`, `apps/api/src/aegis/roster.js` | Next roles validated in JS and Python; deterministic baseline and schema-checked LLM path; roster expands; evidence content excluded; 2 commits and DUCK review |
| P1 | Load bounded investigation metadata into AEGIS workflow task inputs | `apps/api/src/workflows/task-builder.js` or AEGIS context loader | AEGIS workflow tasks get investigation name/objective/incident type/scope text only; no evidence bytes or SHA-256 unless explicitly approved metadata; tests prove raw evidence absent |
| P1 | Add dispatch-time AEGIS gate and a hard guard against AEGIS provider calls until reviewed | `apps/api/src/workflows/engine-store.js`, LLM gateway policy | Dispatch checks active/scope/authorization/evidence; AEGIS tasks cannot call a provider while policy is unapproved or if inputs look like evidence; safe audit reasons |
| P2 | Continue remaining AEGIS roles AEG-04 to AEG-09 and add findings persistence/review with evidence references | contracts, runtime, later migration/API | Each subpart passes tests and DUCK review; evidence references respect investigation access; no raw evidence in provider prompts |
| P2 | Add controlled evidence parsing/triage only inside an isolated sandbox | future sandbox/artifact module | Untrusted evidence stays isolated; limits, logs, provenance and audit defined; no silent active actions |
| P2 | Link Command Center handoff workflows to an investigation and cover them with the gate | commands module, AEG-10 | Handoff workflow uses an authorized investigation or explicit AEG-10 gate; tests |
| P3 | Add UI, notifications, retention, CI observation and apply migration 0013 to main local DB | later paths | Earlier acceptance criteria still apply |

### 34.5 Final Decision

**CONTINUE** — Phase 3 / AEG-03 delivers the confirmed first two AEGIS roles: `threat-intel-brief` and `osint-assessment` contracts in JS and Python; division-aware runtime routing; deterministic extractive baselines that mark indicators, claims and enrichments `unconfirmed` and state limitations; schema-checked LLM paths through the gateway with an empty provider policy; allowlisted AEGIS context that ignores `evidence.*` and never reads evidence bytes; an idempotent two-role AEGIS roster install with owner/admin permissions and safe audit; and live workflow dispatch of both roles with role metadata and no evidence content. All 226 Node unit tests, 148 Python tests, the new AEGIS-agents integration test (2), the AEGIS integration regression (3), and all 20 verify scripts pass locally. Remaining AEGIS roles, external providers/collection, evidence parsing/sandbox/tools, automatic investigation context loading, dispatch-time gate, findings persistence/review, Command Center linking, UI, retention and CI observation are recorded as missing or unverified. AEG-03 adds no migration; migration 0013 still needs `npm run db:migrate` on the main local database. No critical issue blocks AEG-04.

---

## 35. Phase 3 / AEG-04 Review — AEGIS Network Monitoring and Log Analysis Role Agents

| Field | Value |
|---|---|
| Phase / milestone | P3 / AEG-04 — AEGIS Network Monitoring Agent and Log Analysis Agent roles, contracts and four-role roster |
| Decision | CONTINUE |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-05, FR-08, FR-09, FR-17, NFR-01, NFR-08, §8, §9, §14; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §5 step 5; SYNTRA_04 v1.1 §7–§9; ADR 0006, ADR 0008, ADR 0021, ADR 0022, ADR 0023, ADR 0024 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan sequence ("AEG-04: Network Monitoring and Log Analysis Agents" after AEG-03) and the PDFs: PDF 02 §4 names the Network Monitoring Agent ("Analyzes authorized network telemetry.") and the Log Analysis Agent ("Parses and correlates system/application logs."); PDF 03 §5 step 5 covers approved parsing, correlation and enrichment in controlled environments; PDF 01 §8/§14 requires facts versus hypotheses, confidence and limitations, defined authorization/scope before analysis, untrusted evidence treatment and forbids real AEGIS evidence to the experimental provider; PDF 04 §7–§9 requires isolated AEGIS workers/tools and reviewed providers. Delivered: two role contracts, deterministic extractive baselines, schema-checked LLM paths through the gateway, division-aware routing, allowlisted AEGIS context that ignores `evidence.*`, idempotent four-role AEGIS roster install, tests, verify script, ADR 0024 and docs. Live capture, log file parsing, evidence parsing, sandbox/tools, investigation orchestration and the remaining 11 AEGIS roles are not built and are recorded as missing. |

### 35.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope from plan and PDFs | Plan sequence and PDF 02 §4 name these two AEGIS roles; PDF 01/03/04 rules recorded in ADR 0024 and `docs/architecture/aegis-monitoring-log-agents.md` | Pass |
| Two role contracts registered in JS and Python | `network-monitoring-report` pins role `network_monitoring_agent` and `log-analysis-report` pins role `log_analysis_agent`; new schemas in `packages/contracts/schemas/v1/`, validators in `packages/contracts/src/index.js` and `services/ai-runtime/app/contracts.py`; all objects reject unknown fields; `listContracts()` has 25 schemas; contracts workspace tests 27 pass | Pass |
| Division-aware runtime routing | `roles.py` routes all four AEGIS roles (`threat_intelligence_agent`, `osint_agent`, `network_monitoring_agent`, `log_analysis_agent`) only when `division: "aegis"`; AEGIS titles fail on GENESIS tasks and GENESIS titles fail on AEGIS tasks; tests in `test_aegis_roles.py` pass | Pass |
| Network Monitoring deterministic baseline | Extractive from allowlisted inputs; protocol prefix or keyword hints; all telemetry items and findings `unconfirmed`; observations use observed/inferred/hypothesis labels; source from `network.source` or `Task input (not verified)`; limitations state no live capture, collection or traffic parsing and no verification; missing inputs add questions; output validates against `network-monitoring-report` | Pass |
| Log Analysis deterministic baseline | Extractive from allowlisted inputs; level prefix or keyword hints (`warn` maps to `warning`); all events and findings `unconfirmed`; correlations use observed/inferred/hypothesis labels; limitations state no log files or raw evidence were opened, parsed or correlated and log metadata was not verified; missing inputs add questions; output validates against `log-analysis-report` | Pass |
| Evidence content boundary | `aegis_task_context` reads only allowlisted investigation metadata and role analysis inputs; `evidence.*` and unknown inputs ignored; workflow task builder adds no evidence content; Python tests pass `evidence.content` / `evidence.raw` secrets and check prompts lack them; live integration test checks raw and base64 evidence absent from all four dispatched task inputs; AEGIS role code imports no network library or provider endpoint and roster denies `network.request` | Pass |
| LLM path safe and provider-empty | Prompt separates untrusted investigation data; runtime sets protocol fields and validates model JSON; invalid output returns `invalid_role_output` without echoing model text; roster model policy `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }` denies all providers until policy change; Python tests cover valid and invalid LLM output for both new roles | Pass |
| AEGIS roster expanded to four roles | Same `POST /api/workspaces/:workspaceId/aegis/roster/install` registers four roles in `draft`, division `aegis`, version `1.0.0`, contract `1.0`; idempotent by slug (`201` then `200 created: []`); existing AEG-03 agents reported as existing and not changed; invalid roles `400 invalid_roles`; owner/admin allowed, viewer/developer/security_analyst `403`, outsider `404`; existing tables only (no migration); audit `aegis.roster_install` stores roles and created/existing slugs only; API unit/route tests pass | Pass |
| Workflow dispatch role metadata for all four roles | Live integration test creates an authorized, scoped, `ACTIVE` investigation with evidence, installs and activates four roles, plans an investigation-linked AEGIS workflow with `threat.intelligence`, `osint.assessment`, `network.monitoring` and `log.analysis` tasks, starts and drains the worker; all tasks complete with expected `agentRole`/`agentSlug` and no evidence bytes | Pass |
| Tests and checks | `npm test` 228 pass / 0 fail (contracts 27, database 13, shared-config 13, api 175); Python 155 pass / 0 fail; integration `aegis-agents` 2 pass (new four-role run) and `aegis` 3 pass (regression observed); all 20 verify scripts pass locally; `git diff --check` clean. Docker Desktop was started locally for the integration tests. | Pass |
| Documentation | New `docs/architecture/aegis-monitoring-log-agents.md` and ADR 0024; README, overview, agent contracts, AEGIS investigations, AEGIS scope/evidence, security baseline, AEGIS agents doc and runbook updated; CI step updated | Pass |

### 35.2 MISSING / DEFERRED

| Item | Why it is not in AEG-04 | Next step | Blocking? |
|---|---|---|---|
| Remaining 11 AEGIS role agents | Plan sequence delivers the 15 PDF 02 §4 AEGIS roles over AEG-03 to AEG-09 | Add remaining roles in AEG-05 to AEG-09 with the same contract/baseline/LLM/roster pattern | No |
| Live network capture, packet analysis and telemetry collection | No capture agent, sensor or network permission exists; role uses supplied inputs only | Add reviewed, authorized telemetry integration later with scope and retention rules | No; documented |
| Log file read, parser and real log correlation | PDF 03 §5 step 5 requires controlled environments; no sandbox, parser or artifact download exists | Add controlled log parsing in an isolated sandbox in a later subpart | No for AEG-04; required before real logs |
| Evidence parsing, malware triage and sandbox tools | Later AEGIS subparts; evidence is untrusted and no sandbox exists | Add evidence parsing/triage inside an isolated sandbox in later subparts | No for AEG-04; required before real execution |
| Automatic AEGIS investigation context in workflow tasks | Task builder sends only `workflow_objective`, dependencies and memory to tasks; bounded investigation metadata is not loaded automatically into task inputs | Load bounded investigation metadata (name, incident type, objective, scope text, no evidence bytes) for AEGIS workflow tasks in a later subpart | No; documented gap |
| Task-level dispatch gate | AEG-02 gate runs on workflow plan/start/approved decision; task dispatch still has no check | Add dispatch-time AEGIS gate that re-checks active/scope/authorization/evidence and never sends raw evidence | No for AEG-04; required before AEGIS execution |
| Findings persistence, evidence references, confidence review, reports | No findings/evidence-link model or report generator yet | Add in later AEGIS subparts; keep outputs as advisory role results until then | No |
| Real provider evaluation and hard AEGIS provider block | Roster policy denies providers by default, but an admin can add a provider and enable the gateway; `evidence.*` is ignored but a caller could paste evidence into other text inputs | Add a hard AEGIS provider guard/redaction or reviewed opt-in before any real provider use; keep `LLM_ENABLED=false` | No for baseline; risk documented |
| Command Center investigation linking and gate coverage | Handoff workflows still have no `investigationId` | Link and gate them in AEG-10 | No |
| UI, notifications, retention and CI observation | Later UI work; retention decision open; GitHub Actions not observed | Add UI/notifications/retention later; check Actions after push | No |
| Migration on local main database | AEG-04 adds no migration; main local DB remains at migration 0012 from AEG-02 (0013 not applied) | Run `npm run db:migrate` when ready to apply 0013 | No |

### 35.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / decision |
|---|---|---|---|
| Admin could enable a provider for AEGIS roles | Medium | Roster default `allowedProviders: []`; admin can add a version with a provider, and the LLM prompt sends allowlisted inputs; evidence content is not loaded from `aegis_evidence`, but objective/other inputs are sent | Provider stays disabled by default; docs and SECURITY_BASELINE forbid real AEGIS evidence with the experimental provider; add a hard AEGIS provider guard before live provider evaluation |
| Network and log outputs are unverified and extractive | Medium | All telemetry items, events and findings are `unconfirmed`; protocol/level hints and sources are unverified; no capture, parser or external lookup exists | Outputs state limitations and need human review; no claim of verification; later parsing/capture work must keep confidence evidence-based |
| Keyword hints can misclassify protocol or level | Low | Simple prefix/hint parsing in baselines; unknown values map to `other` or `unknown`; `warn` maps to `warning` | Confidence stays `unconfirmed`; reviewer must confirm; no enforcement decision uses these hints |
| AEGIS workflow tasks lack investigation metadata inputs | Medium | Task builder only adds `workflow_objective`, dependencies and memory; integration test asserts role metadata and no evidence content, not loaded investigation context | Roles still receive objective and dependencies; add bounded investigation metadata loader in a later subpart; do not describe workflow tasks as fully context-loaded |
| Workflow can finish/keep running after revocation; task dispatch not gated | Medium | AEG-02 gate applies at plan/start/approved decision only; AEG-04 adds no dispatch gate or orchestration | Documented; add dispatch-time check with later execution work; current role runs never load evidence content |
| Roster install excludes `security_analyst` | Low | Requires `agents.manage` and `investigations.manage` plus AEGIS access; security_analyst lacks `agents.manage`; owner/admin only, matching GENESIS | Intentional consistency with agent registry management; owner/admin can install, security_analyst manages investigations; docs state it |
| Existing agents are not upgraded on repeat install | Low | Idempotent by slug; repeat returns existing slugs and does not change agents; a workspace with two AEG-03 agents gets two new AEG-04 agents | Intentional; use agent version API if policy or contract changes are needed |
| Run records store task/result content | Low | Existing CORE runtime stores task and result JSON for every run; tested AEGIS role tasks contain only bounded inputs and no evidence bytes | Do not put raw evidence in task inputs/objective; later findings persistence needs access controls |
| CI unproven and local main DB not at 0013 | Low | CI step updated for AEG-04; no migration in AEG-04; 0013 pending on main DB | Check Actions after push; run `npm run db:migrate` when ready |
| Compose `up -d --wait` reported exit 1 after start | Low | One `docker compose up -d --wait` call returned 1 after reporting `minio-init exited (0)`; PostgreSQL was reachable and both integration test files passed immediately after | Integration checks passed; investigate Compose health reporting in a later infrastructure check if it repeats |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only PostgreSQL, no sandbox | Unchanged. Do not expose API outside localhost; do not ingest real evidence before artifact and sandbox controls exist |

### 35.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start AEG-05 only on user command: next AEGIS role agents per PDF 02 §4 sequence (Anomaly Detection and Vulnerability Analysis) | contracts, `services/ai-runtime/app/agents`, `apps/api/src/aegis/roster.js` | Next roles validated in JS and Python; deterministic baseline and schema-checked LLM path; roster expands to six roles; evidence content excluded; 2 commits and DUCK review |
| P1 | Load bounded investigation metadata into AEGIS workflow task inputs | `apps/api/src/workflows/task-builder.js` or AEGIS context loader | AEGIS workflow tasks get investigation name/objective/incident type/scope text only; no evidence bytes; tests prove raw evidence absent |
| P1 | Add dispatch-time AEGIS gate and a hard guard against AEGIS provider calls until reviewed | `apps/api/src/workflows/engine-store.js`, LLM gateway policy | Dispatch checks active/scope/authorization/evidence; AEGIS tasks cannot call a provider while policy is unapproved or if inputs look like evidence; safe audit reasons |
| P2 | Continue remaining AEGIS roles AEG-05 to AEG-09 and add findings persistence/review with evidence references | contracts, runtime, later migration/API | Each subpart passes tests and DUCK review; evidence references respect investigation access; no raw evidence in provider prompts |
| P2 | Add controlled evidence parsing, log parsing and telemetry analysis only inside an isolated sandbox | future sandbox/artifact module | Untrusted evidence stays isolated; limits, logs, provenance and audit defined; no silent active actions or live capture |
| P2 | Link Command Center handoff workflows to an investigation and cover them with the gate | commands module, AEG-10 | Handoff workflow uses an authorized investigation or explicit AEG-10 gate; tests |
| P3 | Add UI, notifications, retention, CI observation and apply migration 0013 to main local DB | later paths | Earlier acceptance criteria still apply |

### 35.5 Final Decision

**CONTINUE** — Phase 3 / AEG-04 delivers the confirmed next two AEGIS roles: `network-monitoring-report` and `log-analysis-report` contracts in JS and Python; division-aware runtime routing for four AEGIS roles; deterministic extractive baselines that mark telemetry, events and findings `unconfirmed` and state limitations; schema-checked LLM paths through the gateway with an empty provider policy; allowlisted AEGIS context that ignores `evidence.*` and never reads evidence bytes; an idempotent four-role AEGIS roster install that preserves existing AEG-03 agents; and live workflow dispatch of all four roles with role metadata and no evidence content. All 228 Node unit tests, 155 Python tests, the new AEGIS-agents integration run (2 tests across four roles), the AEGIS integration regression (3), and all 20 verify scripts pass locally. Remaining AEGIS roles, live network capture, log file parsing, evidence parsing/sandbox/tools, automatic investigation context loading, dispatch-time gate, findings persistence/review, Command Center linking, UI, retention and CI observation are recorded as missing or unverified. AEG-04 adds no migration; migration 0013 still needs `npm run db:migrate` on the main local database. No critical issue blocks AEG-05.

---

## 36. Phase 3 / AEG-05 Review — AEGIS Anomaly Detection and Vulnerability Analysis Role Agents

| Field | Value |
|---|---|
| Phase / milestone | P3 / AEG-05 — AEGIS Anomaly Detection Agent and Vulnerability Analysis Agent roles, contracts and six-role roster |
| Decision | CONTINUE |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-05, FR-08, FR-09, FR-10, FR-17, NFR-01, NFR-08, §8, §9, §14; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §5 step 5; SYNTRA_04 v1.1 §7–§9; ADR 0006, ADR 0008, ADR 0021, ADR 0022, ADR 0023, ADR 0024, ADR 0025 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan sequence ("AEG-05: Anomaly Detection and Vulnerability Analysis Agents" after AEG-04) and the PDFs: PDF 02 §4 names the Anomaly Detection Agent ("Identifies unusual patterns for investigation.") and the Vulnerability Analysis Agent ("Assesses authorized assets and known weaknesses."); PDF 01 §8/§14 requires authorization/scope before analysis, facts versus hypotheses, confidence, limitations and explicit human authorization for active testing; PDF 03 §5 step 5 covers approved parsing/correlation/enrichment; PDF 04 §7–§9 requires optional provider review, untrusted evidence treatment, no real AEGIS evidence to the experimental provider and AEGIS isolation. Delivered: two role contracts, deterministic extractive baselines, schema-checked LLM paths through the gateway, division-aware routing, allowlisted AEGIS context that ignores `evidence.*`, idempotent six-role AEGIS roster install, tests, verify script, ADR 0025 and docs. Statistical detection/live monitoring, vulnerability scanning/active testing/asset discovery, external vulnerability providers, evidence parsing, sandbox/tools, investigation orchestration and the remaining 9 roles are not in AEG-05. |

### 36.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope from plan and PDFs | Plan sequence and PDF 02 §4 name these two AEGIS roles; PDF 01/03/04 rules recorded in ADR 0025 and `docs/architecture/aegis-detection-vulnerability-agents.md` | Pass |
| Two role contracts registered in JS and Python | `anomaly-detection-report` pins role `anomaly_detection_agent` and `vulnerability-analysis-report` pins role `vulnerability_analysis_agent`; new schemas in `packages/contracts/schemas/v1/`, validators in `packages/contracts/src/index.js` and `services/ai-runtime/app/contracts.py`; all objects reject unknown fields; `listContracts()` has 27 schemas; contracts workspace tests 29 pass | Pass |
| Division-aware runtime routing | `roles.py` routes all six AEGIS roles (`threat_intelligence_agent`, `osint_agent`, `network_monitoring_agent`, `log_analysis_agent`, `anomaly_detection_agent`, `vulnerability_analysis_agent`) only when `division: "aegis"`; AEGIS titles fail on GENESIS tasks and GENESIS titles fail on AEGIS tasks; `AEGIS_ROLE_KEYS` has six entries; tests in `test_aegis_roles.py` pass | Pass |
| Anomaly Detection deterministic baseline | Extractive from allowlisted inputs; observation pattern prefix (`spike`, `drop`, `outlier`, `sequence`, `repeated_event`, `other`) or keyword hint else `other`; all anomalies and findings `unconfirmed`; findings marked observed/inferred/hypothesis; source from `anomaly.source` or `Task input (not verified)`; limitations state no statistical baseline, behavioral learning, threshold monitoring or live detection and no verification; missing inputs add questions; output validates against `anomaly-detection-report` | Pass |
| Vulnerability Analysis deterministic baseline | Extractive from allowlisted inputs; explicit severity prefix (`critical`, `high`, `medium`, `low`, `unrated`) else `unrated` with no severity guessing; assets bounded 1–160; all weaknesses and findings `unconfirmed`; findings marked observed/inferred/hypothesis; source from `vulnerability.source` / `vuln.source` or `Task input (not verified)`; limitations state no vulnerability scan, active testing, asset discovery or external provider and no verification; missing inputs add questions; output validates against `vulnerability-analysis-report` | Pass |
| Evidence content boundary | `aegis_task_context` reads only allowlisted investigation metadata and role analysis inputs (`anomaly.*`, `vulnerability.*`, `vuln.*` aliases); `evidence.*` and unknown inputs ignored; workflow task builder adds no evidence content; Python tests pass `evidence.content` / `evidence.raw` secrets and check prompts lack them; live integration test checks raw and base64 evidence absent from all six dispatched task inputs; AEGIS role code imports no network library or provider endpoint and roster denies `network.request` | Pass |
| LLM path safe and provider-empty | Prompt separates untrusted investigation data; runtime sets protocol fields and validates model JSON; invalid output returns `invalid_role_output` without echoing model text; gateway errors keep safe code; roster model policy `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }` denies all providers until policy change; Python tests cover valid and invalid LLM output for both new roles | Pass |
| AEGIS roster expanded to six roles | Same `POST /api/workspaces/:workspaceId/aegis/roster/install` registers six roles in `draft`, division `aegis`, version `1.0.0`, contract `1.0`; idempotent by slug (`201` then `200 created: []`); existing earlier agents reported as existing and not changed; invalid roles (including duplicate new role) `400 invalid_roles`; owner/admin allowed, viewer/developer/security_analyst `403`, outsider `404`; existing tables only (no migration); audit `aegis.roster_install` stores roles and created/existing slugs only; API unit/route tests pass (9 tests) | Pass |
| Workflow dispatch role metadata for all six roles | Live integration test creates an authorized, scoped, `ACTIVE` investigation with evidence, installs and activates six roles, plans an investigation-linked AEGIS workflow with `threat.intelligence`, `osint.assessment`, `network.monitoring`, `log.analysis`, `anomaly.detection` and `vulnerability.analysis` tasks, starts and drains the worker; all tasks complete with expected `agentRole`/`agentSlug` and no evidence bytes | Pass |
| Tests and checks | `npm test` 230 pass / 0 fail (contracts 29, database 13, shared-config 13, api 175); Python 162 pass / 0 fail; integration `aegis-agents` 2 pass (new six-role run) and `aegis` 3 pass (regression observed); all 20 verify scripts pass locally; `git diff --check` clean; feat commit `e85e18d` | Pass |
| Documentation | New `docs/architecture/aegis-detection-vulnerability-agents.md` and ADR 0025; README, overview, agent contracts, AEGIS investigations, AEGIS scope/evidence, security baseline, AEGIS agents doc, AEGIS monitoring/log doc and runbook updated; CI step updated | Pass |

### 36.2 MISSING / DEFERRED

| Item | Why it is not in AEG-05 | Next step | Blocking? |
|---|---|---|---|
| Remaining 9 AEGIS role agents | Plan sequence delivers the 15 PDF 02 §4 AEGIS roles over AEG-03 to AEG-09 | Add remaining roles in AEG-06 to AEG-09 with the same contract/baseline/LLM/roster pattern | No |
| Statistical anomaly detection, behavioral learning, thresholds and live monitoring | No telemetry pipeline, statistical engine or live sensor exists; role uses supplied inputs only | Add reviewed, authorized detection integration later with scope, retention and false-positive handling | No; documented |
| Vulnerability scanning, active testing and asset discovery | PDF 01 §14 requires explicit human authorization for active testing; no scanner, network permission or asset inventory integration exists; roster denies `network.request` | Add only after explicit human authorization and reviewed provider/tool controls; keep passive analysis separate | No for baseline; required before active work |
| External vulnerability or reputation providers | PDF 04 §7 requires provider review; zero-budget/local-first baseline has no provider integration; roster `allowedProviders` is empty | Add reviewed, optional provider adapters behind gateway/tool policy later; do not send real AEGIS evidence | No; documented |
| Evidence parsing, malware triage and sandbox tools | Later AEGIS subparts; evidence is untrusted and no sandbox exists | Add evidence parsing/triage inside an isolated sandbox in later subparts | No for AEG-05; required before real execution |
| Automatic AEGIS investigation context in workflow tasks | Task builder sends only `workflow_objective`, dependencies and memory to tasks; bounded investigation metadata is not loaded automatically into task inputs | Load bounded investigation metadata (name, incident type, objective, scope text, no evidence bytes) for AEGIS workflow tasks in a later subpart | No; documented gap |
| Task-level dispatch gate | AEG-02 gate runs on workflow plan/start/approved decision; task dispatch still has no check | Add dispatch-time AEGIS gate that re-checks active/scope/authorization/evidence and never sends raw evidence | No for AEG-05; required before AEGIS execution |
| Findings persistence, evidence references, confidence review, reports | No findings/evidence-link model or report generator yet | Add in later AEGIS subparts; keep outputs as advisory role results until then | No |
| Real provider evaluation and hard AEGIS provider block | Roster policy denies providers by default, but an admin can add a provider and enable the gateway; `evidence.*` is ignored but a caller could paste evidence into other text inputs | Add a hard AEGIS provider guard/redaction or reviewed opt-in before any real provider use; keep `LLM_ENABLED=false` | No for baseline; risk documented |
| Command Center investigation linking and gate coverage | Handoff workflows still have no `investigationId` | Link and gate them in AEG-10 | No |
| UI, notifications, retention and CI observation | Later UI work; retention decision open; GitHub Actions not observed | Add UI/notifications/retention later; check Actions after push | No |
| Migration on local main database | AEG-05 adds no migration; main local DB remains at migration 0012 from AEG-02 with migration 0013 pending | Run `npm run db:migrate` when ready | No for AEG-05 |

### 36.3 RISKS

| Risk | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Role output could be mistaken for real detection or assessment | Medium | Baselines are extractive and mark anomalies, weaknesses and findings `unconfirmed`; limitations state no statistical baseline, live detection, scan, active testing, asset discovery or provider; docs repeat this | Advisory wording and limitations are enforced in schema/tests; UI and findings review remain later; verify script checks baseline markers |
| Severity guessing or false confidence for weaknesses | Low | Only explicit `severity:` prefix sets severity; plain insight gets `unrated`; all weaknesses `unconfirmed` | Documented and tested in Python; no automatic severity inference |
| Evidence content could reach a provider through non-`evidence.*` inputs | Medium | Workflow task builder adds no evidence content; `aegis_task_context` ignores `evidence.*` and unknown inputs; tests check prompts and live task inputs lack raw/base64 evidence | Do not paste real evidence into objective or allowed text inputs; add hard provider guard/redaction later; keep `LLM_ENABLED=false` |
| AEGIS workflow tasks lack investigation metadata inputs | Medium | Task builder only adds `workflow_objective`, dependencies and memory; integration test asserts role metadata and no evidence content, not loaded investigation context | Roles still receive objective and dependencies; add bounded investigation metadata loader in a later subpart; do not describe workflow tasks as fully context-loaded |
| Workflow can finish/keep running after revocation; task dispatch not gated | Medium | AEG-02 gate applies at plan/start/approved decision only; AEG-05 adds no dispatch gate or orchestration | Documented; add dispatch-time check with later execution work; current role runs never load evidence content |
| Roster install excludes `security_analyst` | Low | Requires `agents.manage` and `investigations.manage` plus AEGIS access; security_analyst lacks `agents.manage`; owner/admin only, matching GENESIS | Intentional consistency with agent registry management; owner/admin can install, security_analyst manages investigations; docs state it |
| Existing agents are not upgraded on repeat install | Low | Idempotent by slug; repeat returns existing slugs and does not change agents; a workspace with four AEG-03/AEG-04 agents gets two new AEG-05 agents | Intentional; use agent version API if policy or contract changes are needed |
| Run records store task/result content | Low | Existing CORE runtime stores task and result JSON for every run; tested AEGIS role tasks contain only bounded inputs and no evidence bytes | Do not put raw evidence in task inputs/objective; later findings persistence needs access controls |
| CI unproven and local main DB not at 0013 | Low | CI step updated for AEG-05; no migration in AEG-05; 0013 pending on main DB | Check Actions after push; run `npm run db:migrate` when ready |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only PostgreSQL, no sandbox | Unchanged. Do not expose API outside localhost; do not ingest real evidence before artifact and sandbox controls exist |

### 36.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start AEG-06 only on user command: next AEGIS role agents per PDF 02 §4 sequence | contracts, `services/ai-runtime/app/agents`, `apps/api/src/aegis/roster.js` | Next roles validated in JS and Python; deterministic baseline and schema-checked LLM path; roster expands to seven roles; evidence content excluded; 2 commits and DUCK review |
| P1 | Load bounded investigation metadata into AEGIS workflow task inputs | `apps/api/src/workflows/task-builder.js` or AEGIS context loader | AEGIS workflow tasks get investigation name/objective/incident type/scope text only; no evidence bytes; tests prove raw evidence absent |
| P1 | Add dispatch-time AEGIS gate and a hard guard against AEGIS provider calls until reviewed | `apps/api/src/workflows/engine-store.js`, LLM gateway policy | Dispatch checks active/scope/authorization/evidence; AEGIS tasks cannot call a provider while policy is unapproved or if inputs look like evidence; safe audit reasons |
| P2 | Continue remaining AEGIS roles AEG-06 to AEG-09 and add findings persistence/review with evidence references | contracts, runtime, later migration/API | Each subpart passes tests and DUCK review; evidence references respect investigation access; no raw evidence in provider prompts |
| P2 | Add controlled evidence parsing, log parsing and telemetry analysis only inside an isolated sandbox | future sandbox/artifact module | Untrusted evidence stays isolated; limits, logs, provenance and audit defined; no silent active actions or live capture |
| P2 | Link Command Center handoff workflows to an investigation and cover them with the gate | commands module, AEG-10 | Handoff workflow uses an authorized investigation or explicit AEG-10 gate; tests |
| P3 | Add UI, notifications, retention, CI observation and apply migration 0013 to main local DB | later paths | Earlier acceptance criteria still apply |

---

**Decision: CONTINUE.** AEG-05 delivers the Anomaly Detection Agent and Vulnerability Analysis Agent with two strict contracts, deterministic extractive baselines, schema-checked LLM paths, division-aware routing for six AEGIS roles, an allowlisted AEGIS context that ignores `evidence.*` and never reads evidence bytes, and an idempotent six-role AEGIS roster install with owner/admin permissions and safe audit. All 230 Node unit tests, 162 Python tests, the AEGIS-agents integration test (2), the AEGIS integration regression (3), and all 20 verify scripts pass locally. Remaining AEGIS roles, statistical/live detection, scanning/active testing/asset discovery, external providers, evidence parsing/sandbox/tools, automatic investigation context loading, dispatch-time gate, findings persistence/review, Command Center linking, UI, retention and CI observation are deferred and documented. No fabricated benchmarks or provider calls were made.

---

## 37. Phase 3 / AEG-06 Review — AEGIS Incident Investigation and Digital Forensics Role Agents

| Field | Value |
|---|---|
| Phase / milestone | P3 / AEG-06 — AEGIS Incident Investigator and Digital Forensics Agent roles, contracts and eight-role roster |
| Decision | CONTINUE |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-05, FR-08, FR-09, FR-11, FR-17, NFR-01, NFR-08, §8, §9, §14; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §5 steps 4–6; SYNTRA_04 v1.1 §8–§9; ADR 0006, ADR 0008, ADR 0021, ADR 0022, ADR 0023, ADR 0024, ADR 0025, ADR 0026 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan sequence ("AEG-06: Incident Investigation and Digital Forensics Agents" after AEG-05) and the PDFs: PDF 02 §4 names the Incident Investigator ("Coordinates incident hypotheses and findings.") and the Digital Forensics Agent ("Analyzes evidence in controlled environments."); PDF 03 §5 steps 4–6 covers evidence upload/provenance and controlled analysis; PDF 01 §8/§14 requires authorization/scope before analysis, provenance, facts versus hypotheses, confidence, limitations and explicit human authorization for active actions; PDF 04 §8–§9 requires isolated controlled analysis environments, untrusted uploads, preserved originals with copies, no silent active scanning/containment/remediation, AEGIS isolation and no real AEGIS evidence to the experimental provider. Delivered: two role contracts, deterministic extractive baselines, schema-checked LLM paths through the gateway, division-aware routing, allowlisted AEGIS context that ignores `evidence.*`, idempotent eight-role AEGIS roster install, tests, verify script, ADR 0026 and docs. Evidence parsing, timeline reconstruction, forensic acquisition, sandbox/tools, active actions, investigation orchestration and the remaining 7 roles are not in AEG-06. |

### 37.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope from plan and PDFs | Plan sequence and PDF 02 §4 name these two AEGIS roles; PDF 01/03/04 rules recorded in ADR 0026 and `docs/architecture/aegis-incident-forensics-agents.md` | Pass |
| Two role contracts registered in JS and Python | `incident-investigation-report` pins role `incident_investigator` and `digital-forensics-report` pins role `digital_forensics_agent`; new schemas in `packages/contracts/schemas/v1/`, validators in `packages/contracts/src/index.js` and `services/ai-runtime/app/contracts.py`; all objects reject unknown fields; `listContracts()` has 29 schemas; contracts workspace tests 31 pass | Pass |
| Division-aware runtime routing | `roles.py` routes all eight AEGIS roles (`threat_intelligence_agent`, `osint_agent`, `network_monitoring_agent`, `log_analysis_agent`, `anomaly_detection_agent`, `vulnerability_analysis_agent`, `incident_investigator`, `digital_forensics_agent`) only when `division: "aegis"`; AEGIS titles fail on GENESIS tasks and GENESIS titles fail on AEGIS tasks; `AEGIS_ROLE_KEYS` has eight entries; tests in `test_aegis_roles.py` pass | Pass |
| Incident Investigator deterministic baseline | Extractive from allowlisted inputs; hypotheses marked `unconfirmed`; findings marked observed/inferred/hypothesis and `unconfirmed`; source from `incident.source` or `Task input (not verified)`; limitations state no incident coordination, timeline reconstruction, evidence correlation or evidence parsing and no verification; missing inputs add questions; output validates against `incident-investigation-report` | Pass |
| Digital Forensics deterministic baseline | Extractive from allowlisted inputs; explicit artifact type prefix (`file`, `memory`, `disk`, `log`, `network`, `other`) else `other` with no type guessing; all artifacts and findings `unconfirmed`; findings marked observed/inferred/hypothesis; source from `forensics.source` or `Task input (not verified)`; limitations state no forensic acquisition, evidence content parsing, sandbox execution or controlled-environment analysis and no verification; missing inputs add questions; output validates against `digital-forensics-report` | Pass |
| Evidence content boundary | `aegis_task_context` reads only allowlisted investigation metadata and role analysis inputs (`incident.*`, `forensics.*`); `evidence.*` and unknown inputs ignored; workflow task builder adds no evidence content; Python tests pass `evidence.content` / `evidence.raw` secrets and check prompts lack them; live integration test checks raw and base64 evidence absent from all eight dispatched task inputs; AEGIS role code imports no network library or provider endpoint and roster denies `network.request` | Pass |
| LLM path safe and provider-empty | Prompt separates untrusted investigation data; runtime sets protocol fields and validates model JSON; invalid output returns `invalid_role_output` without echoing model text; gateway errors keep safe code; roster model policy `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }` denies all providers until policy change; Python tests cover valid and invalid LLM output for both new roles | Pass |
| AEGIS roster expanded to eight roles | Same `POST /api/workspaces/:workspaceId/aegis/roster/install` registers eight roles in `draft`, division `aegis`, version `1.0.0`, contract `1.0`; idempotent by slug (`201` then `200 created: []`); existing earlier agents reported as existing and not changed; invalid roles (including duplicate new role) `400 invalid_roles`; owner/admin allowed, viewer/developer/security_analyst `403`, outsider `404`; existing tables only (no migration); audit `aegis.roster_install` stores roles and created/existing slugs only; API unit/route tests pass (9 tests) | Pass |
| Workflow dispatch role metadata for all eight roles | Live integration test creates an authorized, scoped, `ACTIVE` investigation with evidence, installs and activates eight roles, plans an investigation-linked AEGIS workflow with `threat.intelligence`, `osint.assessment`, `network.monitoring`, `log.analysis`, `anomaly.detection`, `vulnerability.analysis`, `incident.investigation` and `digital.forensics` tasks, starts and drains the worker; all tasks complete with expected `agentRole`/`agentSlug` and no evidence bytes | Pass |
| Tests and checks | `npm test` 230 pass / 0 fail (contracts 31, database 13, shared-config 13, api 175); Python 169 pass / 0 fail; integration `aegis-agents` 2 pass (new eight-role run) and `aegis` 3 pass (regression observed); all 20 verify scripts pass locally; `git diff --check` clean; feat commit `30ac158` | Pass |
| Documentation | New `docs/architecture/aegis-incident-forensics-agents.md` and ADR 0026; README, overview, agent contracts, AEGIS investigations, AEGIS scope/evidence, security baseline, AEGIS agents doc, earlier AEGIS role docs and runbook updated; CI step updated | Pass |

### 37.2 MISSING / DEFERRED

| Item | Why it is not in AEG-06 | Next step | Blocking? |
|---|---|---|---|
| Remaining 7 AEGIS role agents | Plan sequence delivers the 15 PDF 02 §4 AEGIS roles over AEG-03 to AEG-09 | Add remaining roles (Security Director, Identity Security, Malware Analysis, Risk Assessment, Compliance, Evidence Verification, Security Reporting) in AEG-07 to AEG-09 with the same contract/baseline/LLM/roster pattern | No |
| Evidence content parsing, timeline reconstruction and correlation | PDF 03 §5 step 5 requires controlled environments; no sandbox, parser or artifact download exists; AEG-06 only reads supplied notes | Add controlled evidence parsing/correlation inside an isolated sandbox in a later subpart; keep raw evidence out of role prompts | No for baseline; required before real evidence analysis |
| Forensic acquisition and controlled-environment analysis | No acquisition tool, sandbox, copy workflow or artifact service exists; PDF 04 §8 requires isolated analysis environments, preserved originals and copies | Add reviewed sandbox and artifact copy workflow later; never execute untrusted evidence in this baseline | No for AEG-06 |
| Active scanning, containment and remediation | PDF 01 §14 and PDF 04 §8 require explicit human authorization and forbid silent active actions; roster denies `network.request` | Add only after explicit human authorization and reviewed approval/tool controls | No for baseline |
| Tool execution and sandbox isolation | Roster deny rules exist, but no tool broker or sandbox exists | Add controlled tool execution with policy checks and AEGIS isolation later | No |
| Automatic AEGIS investigation context in workflow tasks | Task builder sends only `workflow_objective`, dependencies and memory to tasks; bounded investigation metadata is not loaded automatically into task inputs | Load bounded investigation metadata (name, incident type, objective, scope text, no evidence bytes) for AEGIS workflow tasks in a later subpart | No; documented gap |
| Task-level dispatch gate | AEG-02 gate runs on workflow plan/start/approved decision; task dispatch still has no check | Add dispatch-time AEGIS gate that re-checks active/scope/authorization/evidence and never sends raw evidence | No for AEG-06; required before AEGIS execution |
| Findings and hypothesis persistence, evidence references, confidence review, reports | No findings/evidence-link model or report generator yet | Add in later AEGIS subparts; keep outputs advisory until then | No |
| Real provider evaluation and hard AEGIS provider block | Roster policy denies providers by default, but an admin can add a provider and enable the gateway; `evidence.*` is ignored but a caller could paste evidence into other text inputs | Add a hard AEGIS provider guard/redaction or reviewed opt-in before any real provider use; keep `LLM_ENABLED=false` | No for baseline; risk documented |
| Command Center investigation linking and gate coverage | Handoff workflows still have no `investigationId` | Link and gate them in AEG-10 | No |
| UI, notifications, retention and CI observation | Later UI work; retention decision open; GitHub Actions not observed | Add UI/notifications/retention later; check Actions after push | No |
| Migration on local main database | AEG-06 adds no migration; main local DB remains at migration 0012 from AEG-02 with migration 0013 pending | Run `npm run db:migrate` when ready | No for AEG-06 |

### 37.3 RISKS

| Risk | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Role output could be mistaken for real forensic analysis or confirmed incident findings | Medium | Baselines are extractive and mark hypotheses, artifacts, findings and confidence `unconfirmed`; limitations state no parsing, coordination, acquisition, sandbox or controlled-environment analysis; docs repeat this | Advisory wording and limitations are enforced in schema/tests; UI and findings review remain later; verify script checks baseline markers |
| Evidence content could reach a provider through non-`evidence.*` inputs | Medium | Workflow task builder adds no evidence content; `aegis_task_context` ignores `evidence.*` and unknown inputs; tests check prompts and live task inputs lack raw/base64 evidence | Do not paste real evidence into objective or allowed text inputs; add hard provider guard/redaction later; keep `LLM_ENABLED=false` |
| Real evidence handling before sandbox and artifact controls | Medium | PDF 04 §8 requires isolated controlled analysis and preserved originals/copies; no sandbox, acquisition or copy workflow exists | Do not ingest or analyze real evidence yet; keep to supplied notes and synthetic tests; add sandbox and controlled copy workflow later |
| AEGIS workflow tasks lack investigation metadata inputs | Medium | Task builder only adds `workflow_objective`, dependencies and memory; integration test asserts role metadata and no evidence content, not loaded investigation context | Roles still receive objective and dependencies; add bounded investigation metadata loader in a later subpart; do not describe workflow tasks as fully context-loaded |
| Workflow can finish/keep running after revocation; task dispatch not gated | Medium | AEG-02 gate applies at plan/start/approved decision only; AEG-06 adds no dispatch gate or orchestration | Documented; add dispatch-time check with later execution work; current role runs never load evidence content |
| Roster install excludes `security_analyst` | Low | Requires `agents.manage` and `investigations.manage` plus AEGIS access; security_analyst lacks `agents.manage`; owner/admin only, matching GENESIS | Intentional consistency with agent registry management; owner/admin can install, security_analyst manages investigations; docs state it |
| Existing agents are not upgraded on repeat install | Low | Idempotent by slug; repeat returns existing slugs and does not change agents; a workspace with six AEG-03 to AEG-05 agents gets two new AEG-06 agents | Intentional; use agent version API if policy or contract changes are needed |
| Run records store task/result content | Low | Existing CORE runtime stores task and result JSON for every run; tested AEGIS role tasks contain only bounded inputs and no evidence bytes | Do not put raw evidence in task inputs/objective; later findings persistence needs access controls |
| CI unproven and local main DB not at 0013 | Low | CI step updated for AEG-06; no migration in AEG-06; 0013 pending on main DB | Check Actions after push; run `npm run db:migrate` when ready |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only PostgreSQL, no sandbox | Unchanged. Do not expose API outside localhost; do not ingest real evidence before artifact and sandbox controls exist |

### 37.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start AEG-07 only on user command: next AEGIS role agents per PDF 02 §4 sequence | contracts, `services/ai-runtime/app/agents`, `apps/api/src/aegis/roster.js` | Next roles validated in JS and Python; deterministic baseline and schema-checked LLM path; roster expands to ten roles; evidence content excluded; 2 commits and DUCK review |
| P1 | Load bounded investigation metadata into AEGIS workflow task inputs | `apps/api/src/workflows/task-builder.js` or AEGIS context loader | AEGIS workflow tasks get investigation name/objective/incident type/scope text only; no evidence bytes; tests prove raw evidence absent |
| P1 | Add dispatch-time AEGIS gate and a hard guard against AEGIS provider calls until reviewed | `apps/api/src/workflows/engine-store.js`, LLM gateway policy | Dispatch checks active/scope/authorization/evidence; AEGIS tasks cannot call a provider while policy is unapproved or if inputs look like evidence; safe audit reasons |
| P2 | Continue remaining AEGIS roles AEG-07 to AEG-09 and add findings/hypothesis persistence and review with evidence references | contracts, runtime, later migration/API | Each subpart passes tests and DUCK review; evidence references respect investigation access; no raw evidence in provider prompts |
| P2 | Add controlled evidence parsing, forensic copy workflow and timeline reconstruction only inside an isolated sandbox | future sandbox/artifact module | Untrusted evidence stays isolated; limits, logs, provenance and audit defined; no silent active actions or live capture |
| P2 | Link Command Center handoff workflows to an investigation and cover them with the gate | commands module, AEG-10 | Handoff workflow uses an authorized investigation or explicit AEG-10 gate; tests |
| P3 | Add UI, notifications, retention, CI observation and apply migration 0013 to main local DB | later paths | Earlier acceptance criteria still apply |

---

**Decision: CONTINUE.** AEG-06 delivers the Incident Investigator and Digital Forensics Agent with two strict contracts, deterministic extractive baselines, schema-checked LLM paths, division-aware routing for eight AEGIS roles, an allowlisted AEGIS context that ignores `evidence.*` and never reads evidence bytes, and an idempotent eight-role AEGIS roster install with owner/admin permissions and safe audit. All 230 Node unit tests, 169 Python tests, the AEGIS-agents integration test (2), the AEGIS integration regression (3), and all 20 verify scripts pass locally. Remaining AEGIS roles, evidence parsing, timeline reconstruction, forensic acquisition, controlled sandbox analysis, active actions, external providers, automatic investigation context loading, dispatch-time gate, findings persistence, Command Center linking, UI, retention and CI observation are deferred and documented. No fabricated benchmarks or provider calls were made.

---

## 38. Phase 3 / AEG-07 Review — AEGIS Identity Security and Malware Analysis Role Agents

| Field | Value |
|---|---|
| Phase / milestone | P3 / AEG-07 — AEGIS Identity Security Agent and Malware Analysis Agent roles, contracts and ten-role roster |
| Decision | CONTINUE |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-05, FR-08, FR-09, FR-11, FR-17, NFR-01, NFR-08, §8, §9, §14; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §5 steps 4–6; SYNTRA_04 v1.1 §8–§9; ADR 0006, ADR 0008, ADR 0021, ADR 0022, ADR 0023, ADR 0024, ADR 0025, ADR 0026, ADR 0027 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan sequence ("AEG-07: Identity Security and Malware Analysis Agents" after AEG-06) and the PDFs: PDF 02 §4 names the Identity Security Agent ("Reviews identity and access events.") and the Malware Analysis Agent ("Performs safe, isolated malware triage."); PDF 03 §5 steps 4–6 covers evidence upload/provenance and controlled analysis; PDF 01 §8/§14 requires authorization/scope before analysis, provenance, facts versus hypotheses, confidence, limitations and explicit human authorization for active actions; PDF 04 §8–§9 requires isolated analysis environments for file/malware triage, untrusted uploads, preserved originals with copies, no silent active scanning/containment/remediation, AEGIS isolation and no real AEGIS evidence to the experimental provider. Delivered: two role contracts, deterministic extractive baselines, schema-checked LLM paths through the gateway, division-aware routing, allowlisted AEGIS context that ignores `evidence.*`, idempotent ten-role AEGIS roster install, tests, verify script, ADR 0027 and docs. Identity provider queries, access-log parsing, live monitoring, malware execution/detonation, static/dynamic analysis, sandbox/tools, active actions, investigation orchestration and the remaining 5 roles are not in AEG-07. |

### 38.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope from plan and PDFs | Plan sequence and PDF 02 §4 name these two AEGIS roles; PDF 01/03/04 rules recorded in ADR 0027 and `docs/architecture/aegis-identity-malware-agents.md` | Pass |
| Two role contracts registered in JS and Python | `identity-security-report` pins role `identity_security_agent` and `malware-analysis-report` pins role `malware_analysis_agent`; new schemas in `packages/contracts/schemas/v1/`, validators in `packages/contracts/src/index.js` and `services/ai-runtime/app/contracts.py`; all objects reject unknown fields; `listContracts()` has 31 schemas; contracts workspace tests 33 pass | Pass |
| Division-aware runtime routing | `roles.py` routes all ten AEGIS roles (`threat_intelligence_agent`, `osint_agent`, `network_monitoring_agent`, `log_analysis_agent`, `anomaly_detection_agent`, `vulnerability_analysis_agent`, `incident_investigator`, `digital_forensics_agent`, `identity_security_agent`, `malware_analysis_agent`) only when `division: "aegis"`; AEGIS titles fail on GENESIS tasks and GENESIS titles fail on AEGIS tasks; `AEGIS_ROLE_KEYS` has ten entries; tests in `test_aegis_roles.py` pass | Pass |
| Identity Security deterministic baseline | Extractive from allowlisted inputs; explicit event outcome prefix (`success`, `failure`, `denied`, `unknown`) else `unknown` with no outcome guessing; all access events and findings `unconfirmed`; findings marked observed/inferred/hypothesis; source from `identity.source` or `Task input (not verified)`; limitations state no identity provider query, access-log parsing, authentication trace or live monitoring and no verification; missing inputs add questions; output validates against `identity-security-report` | Pass |
| Malware Analysis deterministic baseline | Extractive from allowlisted inputs; explicit sample kind prefix (`file`, `hash`, `memory`, `network`, `other`) else `other` with no kind guessing; all samples and findings `unconfirmed`; findings marked observed/inferred/hypothesis; source from `malware.source` or `Task input (not verified)`; limitations state no malware execution, static/dynamic analysis, sandbox detonation, evidence content parsing or external malware service and no verification, and that real triage needs a dedicated isolated analysis environment; missing inputs add questions; output validates against `malware-analysis-report` | Pass |
| Evidence content boundary | `aegis_task_context` reads only allowlisted investigation metadata and role analysis inputs (`identity.*`, `malware.*`); `evidence.*` and unknown inputs ignored; workflow task builder adds no evidence content; Python tests pass `evidence.content` / `evidence.raw` secrets and check prompts lack them; live integration test checks raw and base64 evidence absent from all ten dispatched task inputs; AEGIS role code imports no network library or provider endpoint and roster denies `network.request` | Pass |
| LLM path safe and provider-empty | Prompt separates untrusted investigation data; runtime sets protocol fields and validates model JSON; invalid output returns `invalid_role_output` without echoing model text; gateway errors keep safe code; roster model policy `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }` denies all providers until policy change; Python tests cover valid and invalid LLM output for both new roles | Pass |
| AEGIS roster expanded to ten roles | Same `POST /api/workspaces/:workspaceId/aegis/roster/install` registers ten roles in `draft`, division `aegis`, version `1.0.0`, contract `1.0`; idempotent by slug (`201` then `200 created: []`); existing earlier agents reported as existing and not changed; invalid roles (including duplicate new role) `400 invalid_roles`; owner/admin allowed, viewer/developer/security_analyst `403`, outsider `404`; existing tables only (no migration); audit `aegis.roster_install` stores roles and created/existing slugs only; API unit/route tests pass (9 tests) | Pass |
| Workflow dispatch role metadata for all ten roles | Live integration test creates an authorized, scoped, `ACTIVE` investigation with evidence, installs and activates ten roles, plans an investigation-linked AEGIS workflow with `threat.intelligence`, `osint.assessment`, `network.monitoring`, `log.analysis`, `anomaly.detection`, `vulnerability.analysis`, `incident.investigation`, `digital.forensics`, `identity.security` and `malware.analysis` tasks, starts and drains the worker; all tasks complete with expected `agentRole`/`agentSlug` and no evidence bytes | Pass |
| Tests and checks | `npm test` 230 pass / 0 fail (contracts 33, database 13, shared-config 13, api 175); Python 176 pass / 0 fail; integration `aegis-agents` 2 pass (new ten-role run) and `aegis` 3 pass (regression observed); all 20 verify scripts pass locally; `git diff --check` clean; feat commit `a3ba338` | Pass |
| Documentation | New `docs/architecture/aegis-identity-malware-agents.md` and ADR 0027; README, overview, agent contracts, AEGIS investigations, AEGIS scope/evidence, security baseline, AEGIS agents doc, earlier AEGIS role docs and runbook updated; CI step updated | Pass |

### 38.2 MISSING / DEFERRED

| Item | Why it is not in AEG-07 | Next step | Blocking? |
|---|---|---|---|
| Remaining 5 AEGIS role agents | Plan sequence delivers the 15 PDF 02 §4 AEGIS roles over AEG-03 to AEG-09 | Add remaining roles (Security Director, Risk Assessment, Compliance, Evidence Verification, Security Reporting) in AEG-08 to AEG-09 with the same contract/baseline/LLM/roster pattern | No |
| Identity provider integration, access-log parsing and authentication trace monitoring | No identity provider adapter, parser or live sensor exists; role uses supplied notes only | Add reviewed, authorized identity data integration later with scope and retention rules | No for baseline; required before real identity analysis |
| Malware execution, detonation, static/dynamic analysis and isolated sandbox | PDF 04 §8 requires dedicated isolated analysis environments and preserved originals/copies; no sandbox, tool broker or artifact copy workflow exists | Add controlled malware triage only inside isolated analysis environments later; never execute untrusted samples in this baseline | No for AEG-07; required before real triage |
| External malware analysis or reputation services | PDF 04 §7 requires provider review; zero-budget/local-first baseline has no provider integration; roster `allowedProviders` is empty | Add reviewed, optional provider adapters behind gateway/tool policy later; do not send real AEGIS evidence | No; documented |
| Evidence content parsing, timeline reconstruction and correlation | PDF 03 §5 step 5 requires controlled environments; no sandbox, parser or artifact download exists | Add controlled evidence parsing/correlation inside an isolated sandbox in a later subpart | No for baseline; required before real evidence analysis |
| Active scanning, containment and remediation | PDF 01 §14 and PDF 04 §8 require explicit human authorization and forbid silent active actions; roster denies `network.request` | Add only after explicit human authorization and reviewed approval/tool controls | No for baseline |
| Automatic AEGIS investigation context in workflow tasks | Task builder sends only `workflow_objective`, dependencies and memory to tasks; bounded investigation metadata is not loaded automatically into task inputs | Load bounded investigation metadata (name, incident type, objective, scope text, no evidence bytes) for AEGIS workflow tasks in a later subpart | No; documented gap |
| Task-level dispatch gate | AEG-02 gate runs on workflow plan/start/approved decision; task dispatch still has no check | Add dispatch-time AEGIS gate that re-checks active/scope/authorization/evidence and never sends raw evidence | No for AEG-07; required before AEGIS execution |
| Findings/event/sample persistence, evidence references, confidence review, reports | No findings/evidence-link model or report generator yet | Add in later AEGIS subparts; keep outputs advisory until then | No |
| Real provider evaluation and hard AEGIS provider block | Roster policy denies providers by default, but an admin can add a provider and enable the gateway; `evidence.*` is ignored but a caller could paste evidence into other text inputs | Add a hard AEGIS provider guard/redaction or reviewed opt-in before any real provider use; keep `LLM_ENABLED=false` | No for baseline; risk documented |
| Command Center investigation linking and gate coverage | Handoff workflows still have no `investigationId` | Link and gate them in AEG-10 | No |
| UI, notifications, retention and CI observation | Later UI work; retention decision open; GitHub Actions not observed | Add UI/notifications/retention later; check Actions after push | No |
| Migration on local main database | AEG-07 adds no migration; main local DB remains at migration 0012 from AEG-02 with migration 0013 pending | Run `npm run db:migrate` when ready | No for AEG-07 |

### 38.3 RISKS

| Risk | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Role output could be mistaken for real identity analysis or malware triage | Medium | Baselines are extractive and mark access events, samples, findings and confidence `unconfirmed`; limitations state no identity provider query, access-log parsing, live monitoring, malware execution, detonation, sandbox analysis or external malware service; docs repeat this | Advisory wording and limitations are enforced in schema/tests; UI and findings review remain later; verify script checks baseline markers |
| Outcome or sample kind guessed from text | Low | Outcomes and kinds are set only by explicit prefix; plain lines get `unknown` or `other`; all items `unconfirmed` | Documented and tested in Python |
| Evidence content could reach a provider through non-`evidence.*` inputs | Medium | Workflow task builder adds no evidence content; `aegis_task_context` ignores `evidence.*` and unknown inputs; tests check prompts and live task inputs lack raw/base64 evidence | Do not paste real evidence into objective or allowed text inputs; add hard provider guard/redaction later; keep `LLM_ENABLED=false` |
| Real malware or evidence handling before sandbox and artifact controls | Medium | PDF 04 §8 requires isolated controlled analysis, preserved originals and copies; no sandbox, acquisition or copy workflow exists | Do not ingest or execute real evidence or samples yet; keep to supplied notes and synthetic tests; add sandbox and controlled copy workflow later |
| AEGIS workflow tasks lack investigation metadata inputs | Medium | Task builder only adds `workflow_objective`, dependencies and memory; integration test asserts role metadata and no evidence content, not loaded investigation context | Roles still receive objective and dependencies; add bounded investigation metadata loader in a later subpart; do not describe workflow tasks as fully context-loaded |
| Workflow can finish/keep running after revocation; task dispatch not gated | Medium | AEG-02 gate applies at plan/start/approved decision only; AEG-07 adds no dispatch gate or orchestration | Documented; add dispatch-time check with later execution work; current role runs never load evidence content |
| Roster install excludes `security_analyst` | Low | Requires `agents.manage` and `investigations.manage` plus AEGIS access; security_analyst lacks `agents.manage`; owner/admin only, matching GENESIS | Intentional consistency with agent registry management; owner/admin can install, security_analyst manages investigations; docs state it |
| Existing agents are not upgraded on repeat install | Low | Idempotent by slug; repeat returns existing slugs and does not change agents; a workspace with eight AEG-03 to AEG-06 agents gets two new AEG-07 agents | Intentional; use agent version API if policy or contract changes are needed |
| Run records store task/result content | Low | Existing CORE runtime stores task and result JSON for every run; tested AEGIS role tasks contain only bounded inputs and no evidence bytes | Do not put raw evidence in task inputs/objective; later findings persistence needs access controls |
| CI unproven and local main DB not at 0013 | Low | CI step updated for AEG-07; no migration in AEG-07; 0013 pending on main DB | Check Actions after push; run `npm run db:migrate` when ready |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only PostgreSQL, no sandbox | Unchanged. Do not expose API outside localhost; do not ingest real evidence before artifact and sandbox controls exist |

### 38.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start AEG-08 only on user command: next AEGIS role agents per PDF 02 §4 sequence (Risk Assessment and Compliance; Security Director still planned) | contracts, `services/ai-runtime/app/agents`, `apps/api/src/aegis/roster.js` | Next roles validated in JS and Python; deterministic baseline and schema-checked LLM path; roster expands to twelve roles; evidence content excluded; 2 commits and DUCK review |
| P1 | Load bounded investigation metadata into AEGIS workflow task inputs | `apps/api/src/workflows/task-builder.js` or AEGIS context loader | AEGIS workflow tasks get investigation name/objective/incident type/scope text only; no evidence bytes; tests prove raw evidence absent |
| P1 | Add dispatch-time AEGIS gate and a hard guard against AEGIS provider calls until reviewed | `apps/api/src/workflows/engine-store.js`, LLM gateway policy | Dispatch checks active/scope/authorization/evidence; AEGIS tasks cannot call a provider while policy is unapproved or if inputs look like evidence; safe audit reasons |
| P2 | Continue remaining AEGIS roles AEG-08 to AEG-09 and add findings persistence and review with evidence references | contracts, runtime, later migration/API | Each subpart passes tests and DUCK review; evidence references respect investigation access; no raw evidence in provider prompts |
| P2 | Add controlled evidence parsing, forensic copy workflow, identity data integration and isolated malware sandbox | future sandbox/artifact module | Untrusted evidence stays isolated; limits, logs, provenance and audit defined; no silent active actions or live capture |
| P2 | Link Command Center handoff workflows to an investigation and cover them with the gate | commands module, AEG-10 | Handoff workflow uses an authorized investigation or explicit AEG-10 gate; tests |
| P3 | Add UI, notifications, retention, CI observation and apply migration 0013 to main local DB | later paths | Earlier acceptance criteria still apply |

---

**Decision: CONTINUE.** AEG-07 delivers the Identity Security Agent and Malware Analysis Agent with two strict contracts, deterministic extractive baselines, schema-checked LLM paths, division-aware routing for ten AEGIS roles, an allowlisted AEGIS context that ignores `evidence.*` and never reads evidence bytes, and an idempotent ten-role AEGIS roster install with owner/admin permissions and safe audit. All 230 Node unit tests, 176 Python tests, the AEGIS-agents integration test (2), the AEGIS integration regression (3), and all 20 verify scripts pass locally. Remaining AEGIS roles, identity provider integration, access-log parsing, malware execution/detonation, isolated sandbox analysis, active actions, external providers, automatic investigation context loading, dispatch-time gate, findings persistence, Command Center linking, UI, retention and CI observation are deferred and documented. No fabricated benchmarks or provider calls were made.

---

## 39. Phase 3 / AEG-08 Review — AEGIS Risk Assessment and Compliance Role Agents

| Field | Value |
|---|---|
| Phase / milestone | P3 / AEG-08 — AEGIS Risk Assessment Agent and Compliance Agent roles, contracts and twelve-role roster |
| Decision | CONTINUE |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-05, FR-08, FR-09, FR-11, FR-17, NFR-01, NFR-08, §8, §9, §14; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §5 steps 4–6; SYNTRA_04 v1.1 §8–§9; ADR 0006, ADR 0008, ADR 0021, ADR 0022, ADR 0023, ADR 0024, ADR 0025, ADR 0026, ADR 0027, ADR 0028 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan sequence (AEG-08 after AEG-07 as the next AEGIS role step) and the PDFs: PDF 02 §4 names the Risk Assessment Agent ("Assesses likelihood, impact and priority.") and the Compliance Agent ("Maps evidence to selected control requirements."); PDF 03 §5 steps 4–6 covers evidence upload/provenance, controlled analysis and review before risk and remediation reporting; PDF 01 §8/§14 requires authorization/scope before analysis, provenance, facts versus hypotheses, confidence, limitations and explicit human authorization for active actions; PDF 04 §8–§9 requires isolated analysis environments, preserved originals with copies, no silent active scanning/containment/remediation and no real AEGIS evidence to the experimental provider. Delivered: two role contracts, deterministic extractive baselines, schema-checked LLM paths through the gateway, division-aware routing, allowlisted AEGIS context that ignores `evidence.*`, idempotent twelve-role AEGIS roster install, tests, verify script, ADR 0028 and docs. Quantitative risk scoring/ranking, evidence-to-control mapping, control framework assessment, compliance audit, evidence parsing, sandbox/tools, active actions, investigation orchestration and the remaining 3 roles are not in AEG-08. |

### 39.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope from plan and PDFs | Plan sequence and PDF 02 §4 name these two AEGIS roles; PDF 01/03/04 rules recorded in ADR 0028 and `docs/architecture/aegis-risk-compliance-agents.md` | Pass |
| Two role contracts registered in JS and Python | `risk-assessment-report` pins role `risk_assessment_agent` and `compliance-report` pins role `compliance_agent`; new schemas in `packages/contracts/schemas/v1/`, validators in `packages/contracts/src/index.js` and `services/ai-runtime/app/contracts.py`; all objects reject unknown fields; `listContracts()` has 33 schemas; contracts workspace tests 35 pass | Pass |
| Division-aware runtime routing | `roles.py` routes all twelve AEGIS roles (the ten AEG-03 to AEG-07 roles plus `risk_assessment_agent` and `compliance_agent`) only when `division: "aegis"`; AEGIS titles fail on GENESIS tasks and GENESIS titles fail on AEGIS tasks; `AEGIS_ROLE_KEYS` has twelve entries; tests in `test_aegis_roles.py` pass | Pass |
| Risk Assessment deterministic baseline | Extractive from allowlisted inputs; explicit risk priority prefix (`critical`, `high`, `medium`, `low`, `unrated`) else `unrated`; likelihood and impact always `unknown`; all risks and findings `unconfirmed`; findings marked observed/inferred/hypothesis; source from `risk.source` or `Task input (not verified)`; limitations state no quantitative risk scoring, likelihood/impact estimation or risk ranking model and no verification; missing inputs add questions; output validates against `risk-assessment-report` | Pass |
| Compliance deterministic baseline | Extractive from allowlisted inputs; explicit control status prefix (`met`, `partial`, `not_met`, `unknown`) else `unknown`; all controls and findings `unconfirmed`; findings marked observed/inferred/hypothesis; source from `compliance.source` or `Task input (not verified)`; limitations state no control framework assessment, evidence mapping, evidence content parsing or compliance audit and no verification; missing inputs add questions; output validates against `compliance-report` | Pass |
| Evidence content boundary | `aegis_task_context` reads only allowlisted investigation metadata and role analysis inputs (`risk.*`, `compliance.*`); `evidence.*` and unknown inputs ignored; workflow task builder adds no evidence content; Python tests pass `evidence.content` / `evidence.raw` secrets and check prompts lack them; live integration test checks raw and base64 evidence absent from all twelve dispatched task inputs; AEGIS role code imports no network library or provider endpoint and roster denies `network.request` | Pass |
| LLM path safe and provider-empty | Prompt separates untrusted investigation data; runtime sets protocol fields and validates model JSON; invalid output returns `invalid_role_output` without echoing model text; gateway errors keep safe code; roster model policy `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }` denies all providers until policy change; Python tests cover valid and invalid LLM output for both new roles | Pass |
| AEGIS roster expanded to twelve roles | Same `POST /api/workspaces/:workspaceId/aegis/roster/install` registers twelve roles in `draft`, division `aegis`, version `1.0.0`, contract `1.0`; idempotent by slug (`201` then `200 created: []`); existing earlier agents reported as existing and not changed; invalid roles (including duplicate new role) `400 invalid_roles`; owner/admin allowed, viewer/developer/security_analyst `403`, outsider `404`; existing tables only (no migration); audit `aegis.roster_install` stores roles and created/existing slugs only; API unit/route tests pass (9 tests) | Pass |
| Workflow dispatch role metadata for all twelve roles | Live integration test creates an authorized, scoped, `ACTIVE` investigation with evidence, installs and activates twelve roles, plans an investigation-linked AEGIS workflow with all twelve capability tasks, starts and drains the worker; all tasks complete with expected `agentRole`/`agentSlug` and no evidence bytes | Pass |
| Tests and checks | `npm test` 236 pass / 0 fail (contracts 35, database 13, shared-config 13, api 175); Python 183 pass / 0 fail; integration `aegis-agents` 2 pass (new twelve-role run) and `aegis` 3 pass (regression observed); all 20 verify scripts pass locally; `git diff --check` clean; feat commit `79f0b47` | Pass |
| Documentation | New `docs/architecture/aegis-risk-compliance-agents.md` and ADR 0028; README, overview, agent contracts, AEGIS investigations, AEGIS scope/evidence, security baseline, AEGIS agents doc, earlier AEGIS role docs, runbook and CI step updated | Pass |

### 39.2 MISSING / DEFERRED

| Item | Why it is not in AEG-08 | Next step | Blocking? |
|---|---|---|---|
| Remaining 3 AEGIS role agents | Plan sequence delivers the 15 PDF 02 §4 AEGIS roles over AEG-03 to AEG-09 | Add Security Director, Evidence Verification and Security Reporting in AEG-09 with the same contract/baseline/LLM/roster pattern | No |
| Quantitative risk scoring, likelihood/impact estimation and risk ranking | No scoring model exists; role uses supplied risk notes and marks likelihood/impact `unknown` and confidence `unconfirmed` | Add a reviewed, documented risk method later with explicit inputs and human review; do not present baseline output as a score | No for baseline; required before real risk assessment |
| Evidence-to-control mapping, control framework catalog and compliance audit | No evidence parsing, evidence content field, control framework or audit logic exists; role maps supplied control notes only | Add controlled evidence references and mapping only after sandbox/artifact controls and human review; never send evidence content to a provider | No for baseline; required before real compliance mapping |
| Evidence content parsing, timeline reconstruction and correlation | PDF 03 §5 step 5 requires controlled environments; no sandbox, parser or artifact download exists | Add controlled evidence parsing/correlation inside an isolated sandbox in a later subpart | No for baseline |
| Active scanning, containment and remediation | PDF 01 §14 and PDF 04 §8 require explicit human authorization and forbid silent active actions; roster denies `network.request` | Add only after explicit human authorization and reviewed approval/tool controls | No for baseline |
| Identity provider integration, access-log parsing and malware execution/sandbox | AEG-07 roles remain extractive baselines; no sensor, sandbox or isolated analysis environment exists | Add controlled identity data integration and isolated malware analysis environment later; keep originals and analyze copies | No for baseline |
| External providers or compliance/risk services | PDF 04 §7 requires provider review; zero-budget/local-first baseline has no provider integration; roster `allowedProviders` is empty | Add reviewed, optional provider adapters behind gateway/tool policy later; do not send real AEGIS evidence | No; documented |
| Automatic AEGIS investigation context in workflow tasks | Task builder sends only `workflow_objective`, dependencies and memory to tasks; bounded investigation metadata is not loaded automatically into task inputs | Load bounded investigation metadata (name, incident type, objective, scope text, no evidence bytes) for AEGIS workflow tasks in a later subpart | No; documented gap |
| Task-level dispatch gate | AEG-02 gate runs on workflow plan/start/approved decision; task dispatch still has no check | Add dispatch-time AEGIS gate that re-checks active/scope/authorization/evidence and never sends raw evidence | No for AEG-08; required before AEGIS execution |
| Findings/risk/control persistence, evidence references, confidence review, reports | No findings/evidence-link model or report generator yet | Add in later AEGIS subparts; keep outputs advisory until then | No |
| Real provider evaluation and hard AEGIS provider block | Roster policy denies providers by default, but an admin can add a provider and enable the gateway; `evidence.*` is ignored but a caller could paste evidence into other text inputs | Add a hard AEGIS provider guard/redaction or reviewed opt-in before any real provider use; keep `LLM_ENABLED=false` | No for baseline; risk documented |
| Command Center investigation linking and gate coverage | Handoff workflows still have no `investigationId` | Link and gate them in AEG-10 | No |
| UI, notifications, retention and CI observation | Later UI work; retention decision open; GitHub Actions not observed | Add UI/notifications/retention later; check Actions after push | No |
| Migration on local main database | AEG-08 adds no migration; main local DB remains at migration 0012 from AEG-02 with migration 0013 pending | Run `npm run db:migrate` when ready | No for AEG-08 |

### 39.3 RISKS

| Risk | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Role output could be mistaken for real risk scoring or compliance mapping | Medium | Baselines are extractive and mark risks, controls, findings and confidence `unconfirmed`; likelihood/impact `unknown`; limitations state no quantitative scoring, risk ranking, evidence mapping, control framework assessment or compliance audit; docs repeat this | Advisory wording and limitations are enforced in schema/tests; UI and findings review remain later; verify script checks baseline markers |
| Priority or control status guessed from text | Low | Priority and status are set only by explicit prefix; plain lines get `unrated` or `unknown`; all items `unconfirmed` | Documented and tested in Python |
| Evidence content could reach a provider through non-`evidence.*` inputs | Medium | Workflow task builder adds no evidence content; `aegis_task_context` ignores `evidence.*` and unknown inputs; tests check prompts and live task inputs lack raw/base64 evidence | Do not paste real evidence into objective or allowed text inputs; add hard provider guard/redaction later; keep `LLM_ENABLED=false` |
| AEGIS workflow tasks lack investigation metadata inputs | Medium | Task builder only adds `workflow_objective`, dependencies and memory; integration test asserts role metadata and no evidence content, not loaded investigation context | Roles still receive objective and dependencies; add bounded investigation metadata loader in a later subpart; do not describe workflow tasks as fully context-loaded |
| Workflow can finish/keep running after revocation; task dispatch not gated | Medium | AEG-02 gate applies at plan/start/approved decision only; AEG-08 adds no dispatch gate or orchestration | Documented; add dispatch-time check with later execution work; current role runs never load evidence content |
| Roster install excludes `security_analyst` | Low | Requires `agents.manage` and `investigations.manage` plus AEGIS access; security_analyst lacks `agents.manage`; owner/admin only, matching GENESIS | Intentional consistency with agent registry management; owner/admin can install, security_analyst manages investigations; docs state it |
| Existing agents are not upgraded on repeat install | Low | Idempotent by slug; repeat returns existing slugs and does not change agents; a workspace with ten AEG-03 to AEG-07 agents gets two new AEG-08 agents | Intentional; use agent version API if policy or contract changes are needed |
| Run records store task/result content | Low | Existing CORE runtime stores task and result JSON for every run; tested AEGIS role tasks contain only bounded inputs and no evidence bytes | Do not put raw evidence in task inputs/objective; later findings persistence needs access controls |
| CI unproven and local main DB not at 0013 | Low | CI step updated for AEG-08; no migration in AEG-08; 0013 pending on main DB | Check Actions after push; run `npm run db:migrate` when ready |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only PostgreSQL, no sandbox | Unchanged. Do not expose API outside localhost; do not ingest real evidence before artifact and sandbox controls exist |

### 39.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start AEG-09 only on user command: final AEGIS role agents per PDF 02 §4 (Security Director, Evidence Verification and Security Reporting) | contracts, `services/ai-runtime/app/agents`, `apps/api/src/aegis/roster.js` | Remaining roles validated in JS and Python; deterministic baseline and schema-checked LLM path; roster expands to fifteen roles; evidence content excluded; 2 commits and DUCK review |
| P1 | Load bounded investigation metadata into AEGIS workflow task inputs | `apps/api/src/workflows/task-builder.js` or AEGIS context loader | AEGIS workflow tasks get investigation name/objective/incident type/scope text only; no evidence bytes; tests prove raw evidence absent |
| P1 | Add dispatch-time AEGIS gate and a hard guard against AEGIS provider calls until reviewed | `apps/api/src/workflows/engine-store.js`, LLM gateway policy | Dispatch checks active/scope/authorization/evidence; AEGIS tasks cannot call a provider while policy is unapproved or if inputs look like evidence; safe audit reasons |
| P2 | Continue final AEGIS roles AEG-09 and add findings persistence and review with evidence references | contracts, runtime, later migration/API | Each subpart passes tests and DUCK review; evidence references respect investigation access; no raw evidence in provider prompts |
| P2 | Add controlled evidence parsing, forensic copy workflow, identity data integration, isolated malware sandbox and evidence-to-control mapping | future sandbox/artifact module | Untrusted evidence stays isolated; limits, logs, provenance and audit defined; no silent active actions or live capture; mapping stays human-reviewed |
| P2 | Link Command Center handoff workflows to an investigation and cover them with the gate | commands module, AEG-10 | Handoff workflow uses an authorized investigation or explicit AEG-10 gate; tests |
| P3 | Add UI, notifications, retention, CI observation and apply migration 0013 to main local DB | later paths | Earlier acceptance criteria still apply |

---

**Decision: CONTINUE.** AEG-08 delivers the Risk Assessment Agent and Compliance Agent with two strict contracts, deterministic extractive baselines, schema-checked LLM paths, division-aware routing for twelve AEGIS roles, an allowlisted AEGIS context that ignores `evidence.*` and never reads evidence bytes, and an idempotent twelve-role AEGIS roster install with owner/admin permissions and safe audit. All 236 Node unit tests, 183 Python tests, the AEGIS-agents integration test (2), the AEGIS integration regression (3), and all 20 verify scripts pass locally. Remaining AEGIS roles, quantitative risk scoring, evidence-to-control mapping, compliance audit, identity provider integration, access-log parsing, malware execution/sandbox analysis, active actions, external providers, automatic investigation context loading, dispatch-time gate, findings persistence, Command Center linking, UI, retention and CI observation are deferred and documented. No fabricated benchmarks or provider calls were made.

---

## 40. Phase 3 / AEG-09 Review — AEGIS Security Director, Evidence Verification and Security Reporting Role Agents

| Field | Value |
|---|---|
| Phase / milestone | P3 / AEG-09 — AEGIS Security Director, Evidence Verification Agent and Security Reporting Agent roles, contracts and fifteen-role roster |
| Decision | CONTINUE |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-05, FR-08, FR-09, FR-11, FR-17, NFR-01, NFR-08, §8, §9, §14; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §5 steps 4–6; SYNTRA_04 v1.1 §8–§9; ADR 0006, ADR 0008, ADR 0021, ADR 0022, ADR 0023, ADR 0024, ADR 0025, ADR 0026, ADR 0027, ADR 0028, ADR 0029 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan sequence (AEG-09 as the final AEGIS role-agent step) and the PDFs: PDF 02 §4 names the Security Director ("Coordinates investigation strategy and escalation."), the Evidence Verification Agent ("Checks provenance, consistency and support.") and the Security Reporting Agent ("Produces findings and remediation reports.") and lists 15 AEGIS roles for AEG-03 to AEG-09; PDF 03 §5 steps 4–6 covers evidence upload/provenance, controlled analysis and review before risk and remediation reporting; PDF 01 §8/§14 requires authorization/scope before analysis, provenance, facts versus hypotheses, confidence, limitations and explicit human authorization for active actions; PDF 04 §8–§9 requires isolated analysis environments, preserved originals with copies, no silent active scanning/containment/remediation and no real AEGIS evidence to the experimental provider. Delivered: three role contracts, deterministic extractive baselines, schema-checked LLM paths through the gateway, division-aware routing, allowlisted AEGIS context that ignores `evidence.*`, idempotent fifteen-role AEGIS roster install, tests, verify script, ADR 0029 and docs. Task assignment, escalation routing, evidence hashing/verification, report aggregation/publishing, evidence parsing, sandbox/tools, active actions and investigation orchestration are not in AEG-09. |

### 40.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope from plan and PDFs | Plan sequence and PDF 02 §4 name these three final AEGIS roles; PDF 01/03/04 rules recorded in ADR 0029 and `docs/architecture/aegis-director-verification-reporting-agents.md` | Pass |
| Three role contracts registered in JS and Python | `security-director-brief` pins role `security_director`, `evidence-verification-report` pins role `evidence_verification_agent`, `security-report` pins role `security_reporting_agent`; new schemas in `packages/contracts/schemas/v1/`, validators in `packages/contracts/src/index.js` and `services/ai-runtime/app/contracts.py`; all objects reject unknown fields; `listContracts()` has 36 schemas; contracts workspace tests 38 pass | Pass |
| Division-aware runtime routing | `roles.py` routes all fifteen AEGIS roles (the twelve AEG-03 to AEG-08 roles plus `security_director`, `evidence_verification_agent` and `security_reporting_agent`) only when `division: "aegis"`; AEGIS titles fail on GENESIS tasks and GENESIS titles fail on AEGIS tasks; `AEGIS_ROLE_KEYS` has fifteen entries; tests in `test_aegis_roles.py` pass | Pass |
| Security Director deterministic baseline | Extractive from allowlisted inputs; explicit directive priority prefix (`critical`, `high`, `medium`, `low`, `unrated`) else `unrated`; explicit escalation severity prefix else `unrated`; all directives, escalations and findings `unconfirmed`; findings marked observed/inferred/hypothesis; source from `director.source` or `Task input (not verified)`; limitations state no strategy execution, task assignment, escalation routing or orchestration and no verification; missing inputs add questions; output validates against `security-director-brief` | Pass |
| Evidence Verification deterministic baseline | Extractive from allowlisted inputs; explicit aspect prefix (`provenance`, `consistency`, `support`) else `unknown`; status always `unknown`; all checks and findings `unconfirmed`; findings marked observed/inferred/hypothesis; source from `verification.source` or `Task input (not verified)`; limitations state no provenance check, consistency check, support verification or evidence content parsing and no verification; missing inputs add questions; output validates against `evidence-verification-report` | Pass |
| Security Reporting deterministic baseline | Extractive from allowlisted inputs; findings marked observed/inferred/hypothesis; remediations use explicit priority prefix (`critical`, `high`, `medium`, `low`, `unrated`) else `unrated`; all findings and remediations `unconfirmed`; source from `reporting.source` or `Task input (not verified)`; limitations state no findings aggregation, remediation planning, report publishing or distribution and no verification; missing inputs add questions; output validates against `security-report` | Pass |
| Evidence content boundary | `aegis_task_context` reads only allowlisted investigation metadata and role analysis inputs (`director.*`, `verification.*`, `reporting.*`); `evidence.*` and unknown inputs ignored; workflow task builder adds no evidence content; Python tests pass `evidence.content` secrets and check prompts lack them; live integration test checks raw and base64 evidence absent from all fifteen dispatched task inputs; AEGIS role code imports no network library or provider endpoint and roster denies `network.request` | Pass |
| LLM path safe and provider-empty | Prompt separates untrusted investigation data; runtime sets protocol fields and validates model JSON; invalid output returns `invalid_role_output` without echoing model text; gateway errors keep safe code; roster model policy `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }` denies all providers until policy change; Python tests cover valid and invalid LLM output for all three new roles | Pass |
| AEGIS roster expanded to full fifteen roles | Same `POST /api/workspaces/:workspaceId/aegis/roster/install` registers fifteen roles in `draft`, division `aegis`, version `1.0.0`, contract `1.0`; idempotent by slug (`201` then `200 created: []`); existing earlier agents reported as existing and not changed; invalid roles (including duplicate new role) `400 invalid_roles`; owner/admin allowed, viewer/developer/security_analyst `403`, outsider `404`; existing tables only (no migration); audit `aegis.roster_install` stores roles and created/existing slugs only; API unit/route tests pass (9 tests) | Pass |
| Workflow dispatch role metadata for all fifteen roles | Live integration test creates an authorized, scoped, `ACTIVE` investigation with evidence, installs and activates fifteen roles, plans an investigation-linked AEGIS workflow with all fifteen capability tasks, starts and drains the worker; all tasks complete with expected `agentRole`/`agentSlug` and no evidence bytes | Pass |
| Tests and checks | `npm test` 239 pass / 0 fail (contracts 38, database 13, shared-config 13, api 175); Python 193 pass / 0 fail; integration `aegis-agents` 2 pass (new fifteen-role run) and `aegis` 3 pass (regression observed); all 20 verify scripts pass locally; `git diff --check` clean; feat commit `3dff6a3` | Pass |
| Documentation | New `docs/architecture/aegis-director-verification-reporting-agents.md` and ADR 0029; README, overview, agent contracts, AEGIS investigations, AEGIS scope/evidence, security baseline, AEGIS agents doc, earlier AEGIS role docs, runbook and CI step updated | Pass |

### 40.2 MISSING / DEFERRED

| Item | Why it is not in AEG-09 | Next step | Blocking? |
|---|---|---|---|
| Investigation orchestration and aggregate reporting | PDF 02 §4 defines the role agents; AEG-10 is the orchestration/reporting step in the plan | Add deterministic investigation orchestration and aggregate reporting in AEG-10; role agents stay advisory until then | No for role baseline; required before end-to-end AEGIS operation |
| Task assignment, escalation routing and escalation workflow | Security Director output is an advisory list from supplied notes; no scheduler or escalation channel exists | Add reviewed orchestration/escalation routing in AEG-10 with human approval and audit | No for baseline |
| Evidence hashing re-check, provenance/consistency/support verification | Role checks supplied notes only and marks status `unknown`; no evidence content is opened, parsed or hashed | Add controlled verification against stored hashes and metadata only after sandbox/artifact controls and human review | No for baseline; required before real verification |
| Report generation, publishing, distribution and remediation tracking | Security Reporting output assembles supplied notes only; no report file, publisher or tracker exists | Add aggregate report generation and export in AEG-10/later reporting work; keep outputs advisory until then | No for baseline |
| Evidence content parsing, timeline reconstruction and correlation | PDF 03 §5 step 5 requires controlled environments; no sandbox, parser or artifact download exists | Add controlled evidence parsing/correlation inside an isolated sandbox in a later subpart | No for baseline |
| Active scanning, containment and remediation | PDF 01 §14 and PDF 04 §8 require explicit human authorization and forbid silent active actions; roster denies `network.request` | Add only after explicit human authorization and reviewed approval/tool controls | No for baseline |
| Identity provider integration, access-log parsing and malware execution/sandbox | AEG-07 roles remain extractive baselines; no sensor, sandbox or isolated analysis environment exists | Add controlled identity data integration and isolated malware analysis environment later; keep originals and analyze copies | No for baseline |
| External providers or orchestration/verification/reporting services | PDF 04 §7 requires provider review; zero-budget/local-first baseline has no provider integration; roster `allowedProviders` is empty | Add reviewed, optional provider adapters behind gateway/tool policy later; do not send real AEGIS evidence | No; documented |
| Automatic AEGIS investigation context in workflow tasks | Task builder sends only `workflow_objective`, dependencies and memory to tasks; bounded investigation metadata is not loaded automatically into task inputs | Load bounded investigation metadata (name, incident type, objective, scope text, no evidence bytes) for AEGIS workflow tasks in a later subpart | No; documented gap |
| Task-level dispatch gate | AEG-02 gate runs on workflow plan/start/approved decision; task dispatch still has no check | Add dispatch-time AEGIS gate that re-checks active/scope/authorization/evidence and never sends raw evidence | No for AEG-09; required before AEGIS execution |
| Findings/directive/verification/remediation persistence, evidence references, confidence review, reports | No findings/evidence-link model or report generator yet | Add in later AEGIS subparts; keep outputs advisory until then | No |
| Real provider evaluation and hard AEGIS provider block | Roster policy denies providers by default, but an admin can add a provider and enable the gateway; `evidence.*` is ignored but a caller could paste evidence into other text inputs | Add a hard AEGIS provider guard/redaction or reviewed opt-in before any real provider use; keep `LLM_ENABLED=false` | No for baseline; risk documented |
| Command Center investigation linking and gate coverage | Handoff workflows still have no `investigationId` | Link and gate them in AEG-10 | No |
| UI, notifications, retention and CI observation | Later UI work; retention decision open; GitHub Actions not observed | Add UI/notifications/retention later; check Actions after push | No |
| Migration on local main database | AEG-09 adds no migration; main local DB remains at migration 0012 from AEG-02 with migration 0013 pending | Run `npm run db:migrate` when ready | No for AEG-09 |

### 40.3 RISKS

| Risk | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Role output could be mistaken for real orchestration, evidence verification or a published report | Medium | Baselines are extractive and mark directives, escalations, checks, findings, remediations and confidence `unconfirmed`; verification status `unknown`; limitations state no task assignment, escalation routing, orchestration, provenance/consistency/support verification or report publishing; docs repeat this | Advisory wording and limitations are enforced in schema/tests; UI and findings review remain later; verify script checks baseline markers |
| Priority, severity, aspect or status guessed from text | Low | Priority and severity are set only by explicit prefix else `unrated`; verification aspect is explicit prefix else `unknown` and status stays `unknown`; all items `unconfirmed` | Documented and tested in Python |
| Evidence content could reach a provider through non-`evidence.*` inputs | Medium | Workflow task builder adds no evidence content; `aegis_task_context` ignores `evidence.*` and unknown inputs; tests check prompts and live task inputs lack raw/base64 evidence | Do not paste real evidence into objective or allowed text inputs; add hard provider guard/redaction later; keep `LLM_ENABLED=false` |
| AEGIS workflow tasks lack investigation metadata inputs | Medium | Task builder only adds `workflow_objective`, dependencies and memory; integration test asserts role metadata and no evidence content, not loaded investigation context | Roles still receive objective and dependencies; add bounded investigation metadata loader in a later subpart; do not describe workflow tasks as fully context-loaded |
| Workflow can finish/keep running after revocation; task dispatch not gated | Medium | AEG-02 gate applies at plan/start/approved decision only; AEG-09 adds no dispatch gate or orchestration | Documented; add dispatch-time check with later execution work; current role runs never load evidence content |
| Roster install excludes `security_analyst` | Low | Requires `agents.manage` and `investigations.manage` plus AEGIS access; security_analyst lacks `agents.manage`; owner/admin only, matching GENESIS | Intentional consistency with agent registry management; owner/admin can install, security_analyst manages investigations; docs state it |
| Existing agents are not upgraded on repeat install | Low | Idempotent by slug; repeat returns existing slugs and does not change agents; a workspace with twelve AEG-03 to AEG-08 agents gets three new AEG-09 agents | Intentional; use agent version API if policy or contract changes are needed |
| Run records store task/result content | Low | Existing CORE runtime stores task and result JSON for every run; tested AEGIS role tasks contain only bounded inputs and no evidence bytes | Do not put raw evidence in task inputs/objective; later findings persistence needs access controls |
| CI unproven and local main DB not at 0013 | Low | CI step updated for AEG-09; no migration in AEG-09; 0013 pending on main DB | Check Actions after push; run `npm run db:migrate` when ready |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only PostgreSQL, no sandbox | Unchanged. Do not expose API outside localhost; do not ingest real evidence before artifact and sandbox controls exist |

### 40.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start AEG-10 only on user command: AEGIS investigation orchestration and aggregate reporting per the project plan | contracts, `services/ai-runtime/app/agents`, `apps/api/src/aegis`, `apps/api/src/workflows` | Deterministic orchestration and reporting with tests, safe audit, evidence content excluded, no silent active actions; 2 commits and DUCK review |
| P1 | Load bounded investigation metadata into AEGIS workflow task inputs | `apps/api/src/workflows/task-builder.js` or AEGIS context loader | AEGIS workflow tasks get investigation name/objective/incident type/scope text only; no evidence bytes; tests prove raw evidence absent |
| P1 | Add dispatch-time AEGIS gate and a hard guard against AEGIS provider calls until reviewed | `apps/api/src/workflows/engine-store.js`, LLM gateway policy | Dispatch checks active/scope/authorization/evidence; AEGIS tasks cannot call a provider while policy is unapproved or if inputs look like evidence; safe audit reasons |
| P2 | Add findings persistence and review with evidence references | contracts, runtime, later migration/API | Evidence references respect investigation access; no raw evidence in provider prompts |
| P2 | Add controlled evidence parsing, forensic copy workflow, identity data integration, isolated malware sandbox and evidence-to-control mapping | future sandbox/artifact module | Untrusted evidence stays isolated; limits, logs, provenance and audit defined; no silent active actions or live capture; mapping stays human-reviewed |
| P2 | Link Command Center handoff workflows to an investigation and cover them with the gate | commands module, AEG-10 | Handoff workflow uses an authorized investigation or explicit AEG-10 gate; tests |
| P3 | Add UI, notifications, retention, CI observation and apply migration 0013 to main local DB | later paths | Earlier acceptance criteria still apply |

---

**Decision: CONTINUE.** AEG-09 delivers the Security Director, Evidence Verification Agent and Security Reporting Agent with three strict contracts, deterministic extractive baselines, schema-checked LLM paths, division-aware routing for all fifteen AEGIS roles, an allowlisted AEGIS context that ignores `evidence.*` and never reads evidence bytes, and an idempotent fifteen-role AEGIS roster install with owner/admin permissions and safe audit. All 239 Node unit tests, 193 Python tests, the AEGIS-agents integration test (2), the AEGIS integration regression (3), and all 20 verify scripts pass locally. Investigation orchestration, task assignment, escalation routing, evidence hashing/verification, report aggregation/publishing, active actions, external providers, automatic investigation context loading, dispatch-time gate, findings persistence, Command Center linking, UI, retention and CI observation are deferred and documented. No fabricated benchmarks or provider calls were made.

---

## 41. Phase 3 / AEG-10 Review — AEGIS Investigation Orchestration, Security Validation and Integration

| Field | Value |
|---|---|
| Phase / milestone | P3 / AEG-10 — AEGIS investigation orchestration, dispatch-time validation, bounded task metadata, Command Center linking and aggregate report |
| Decision | CONTINUE |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-05, FR-07, FR-09, FR-10, FR-11, FR-17, NFR-01, NFR-08, §8, §9, §14; SYNTRA_02 v1.1 §4; SYNTRA_03 v1.1 §5 steps 1–7; SYNTRA_04 v1.1 §8–§9; ADR 0006, 0009, 0010, 0021, 0022, 0029, 0030 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan ("AEG-10: Investigation Orchestration, Security Validation and Integration") and the PDFs: PDF 03 §5 steps 1–7 (case, scope, evidence, plan with reviewed steps and agents, controlled analysis, review findings with facts/hypotheses/confidence/limitations, traceable report and remediation guidance); PDF 01 FR-05/FR-07/FR-09/FR-10/FR-11/FR-17 (authorization, scope, provenance, explicit approval, facts versus hypotheses, no silent active actions); PDF 04 §8–§9 (untrusted uploads, isolated analysis, no silent active scanning/containment/remediation, no real AEGIS evidence to the experimental provider). Delivered: deterministic fifteen-role orchestration endpoint, dispatch-time AEGIS gate, bounded investigation metadata in AEGIS task inputs, optional Command Center handoff investigation linking with readiness checks, aggregate investigation report from bounded role outputs and evidence metadata only, tests, verify script update, ADR 0030 and docs. Evidence parsing, sandbox, active actions, findings/report persistence, publishing, UI and provider guard are not in AEG-10. |

### 41.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope from plan and PDFs | Plan label confirmed; PDF 03 §5 steps 1–7, PDF 01 and PDF 04 boundaries recorded in ADR 0030 and `docs/architecture/aegis-orchestration-integration.md` | Pass |
| Deterministic investigation orchestration | `AEGIS_INVESTIGATION_PLAN` has 15 unique tasks and capabilities in a validated DAG; `POST /api/workspaces/:workspaceId/aegis/investigations/:investigationId/orchestration` checks `investigations.manage` + AEGIS, validates body (`invalid_orchestration`), creates an investigation-linked AEGIS workflow, plans the fixed plan through the existing gate/agent selection, cancels failed drafts best-effort and audits `investigation.orchestrate` with ids/counts/flag/status only; unit and live integration tests pass (15 tasks planned and completed) | Pass |
| Dispatch-time AEGIS gate | `engine-store.js` re-checks `loadAegisGate` inside the tick transaction before dispatching a READY task and fails the workflow with the blocker code without dispatching; live test starts a workflow, revokes authorization, drains and observes `FAILED authorization_required` with 0 new task dispatch | Pass |
| Bounded investigation metadata in task inputs | `loadAegisInvestigationMetadata` loads name, objective, incident type, assets, exclusions and time range only; `buildAgentTask` adds `investigation.name`, `investigation.objective`, `investigation.incident_type`, `investigation.assets`, `investigation.exclusions`, `investigation.scope` bounded to 1000 chars; integration checks all 15 dispatched tasks and finds no raw or base64 evidence | Pass |
| Command Center handoff investigation linking | `handoff.investigationId` optional UUID; bad value `400 invalid_handoff`; plan transaction uses the same readiness gate (`404 investigation_not_found`, `409 investigation_not_active/scope_not_defined/authorization_required/evidence_required`), stores `workflows.investigation_id` and records the id in the handoff approval scope; unit and command-center integration tests pass | Pass |
| Aggregate investigation report | `GET /api/workspaces/:workspaceId/aegis/investigations/:investigationId/report` under AEGIS read access builds a bounded deterministic report from structured role outputs and evidence metadata (workflows max 50, contributions max 200, findings max 100, remediations max 50, evidence max 100); provenance fields, counts, status `EMPTY/IN_PROGRESS/INCOMPLETE/COMPLETE` and three disclaimers; unit test proves raw result secret is absent and evidence `content` is not selected; live report after 15 tasks has findings, remediation, limitations, assumptions, questions, evidence metadata/sha256 and no raw/base64 evidence; after a failed workflow status becomes `INCOMPLETE` | Pass |
| No active actions, evidence parsing, provider call or migration | New AEGIS orchestration/report code makes no network, provider or process call; report selects metadata columns only; no evidence content is opened or parsed; no silent active action exists; no migration added. Verify scripts enforce boundaries | Pass |
| Tests and checks | `npm test` 247 pass / 0 fail (contracts 38, database 13, shared-config 13, api 183); Python 193 pass / 0 fail; integration `aegis-agents` 3 pass (AEG-10 test added), `command-center` 4 pass (linking test added), `aegis` 3 pass regression; all 20 verify scripts pass locally; `git diff --check` clean; feat commit `18e92ab` | Pass |
| Documentation | New `docs/architecture/aegis-orchestration-integration.md` and ADR 0030; README, overview, AEGIS investigations, AEGIS agents, command center, security baseline, runbook and CI step updated | Pass |

### 41.2 MISSING / DEFERRED

| Item | Why it is not in AEG-10 | Next step | Blocking? |
|---|---|---|---|
| Findings, directives, verification and report persistence with review decisions and evidence links | No findings/report model or migration exists; report is computed on read | Add a reviewed schema, migration, versioning, evidence links and human review flow in a later AEGIS subpart | No for orchestration baseline; required before durable case records |
| Evidence content parsing, timeline reconstruction, hash re-check verification and isolated sandbox | PDF 03 §5 step 5 and PDF 04 §8 require controlled environments; AEG-10 keeps metadata-only boundaries | Add controlled parsing/verification inside an isolated sandbox with preserved originals and human review | No; required before real evidence analysis |
| Active scanning, containment, remediation and escalation routing | PDF 01 §14 and PDF 04 §8 require explicit human authorization and forbid silent active actions | Add only after reviewed tool controls, explicit authorization and approval audit | No |
| Report publishing, export, distribution, UI and notifications | Report endpoint returns JSON on read; no publisher, exporter, UI or notification | Add later UI/export/publishing work with access control and review | No |
| Hard AEGIS provider guard/redaction for pasted evidence | Role context ignores `evidence.*`, but a user could paste evidence into other text inputs; `LLM_ENABLED=false` and roster providers are empty by default | Add reviewed redaction/guard or opt-in before any real provider use; never send real AEGIS evidence to the experimental provider | No for baseline; risk documented |
| Running task interruption on revocation | Dispatch gate checks before new task dispatch; a task already running is not stopped until the next dispatch attempt or explicit cancel | Add a reviewed mid-run cancellation check in later execution work | No; documented |
| Migration 0013 on main local database | AEG-10 adds no migration; main local DB remains at migration 0012 with 0013 pending | Run `npm run db:migrate` when ready | No |
| CI observation | GitHub Actions not observed after push | Check Actions after push | No |

### 41.3 RISKS

| Risk | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Aggregate report could be mistaken for verified findings or a published report | Medium | Report includes provenance, `unconfirmed` baselines, status and three disclaimers; not persisted or published; docs repeat limits | Human review required; persistence/review/publishing remain deferred |
| Dispatch gate does not stop an already running task | Medium | Gate runs before dispatch of READY tasks; live test proves no new dispatch after revocation | Documented; add mid-run check or cancel workflow when authorization changes |
| Report depends on structured role outputs stored in run records | Low | Missing or malformed `structuredOutput` yields contribution without findings; raw results are never copied | Keep role output contracts strict; validate report inputs on future persistence work |
| Pasted evidence in free text can still reach a provider if an admin enables one | Medium | `evidence.*` inputs are ignored and roster allowed providers are empty, but other text inputs are not redacted | Keep `LLM_ENABLED=false`; do not paste real evidence; add hard guard later |
| Command Center handoff linking depends on investigation readiness at plan time | Low | Plan checks gate; dispatch gate re-checks later | Tested for missing, draft/inactive and ready cases; mid-run revocation still covered at next dispatch |
| Carried local security posture and main DB at 0013 pending | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only PostgreSQL, no sandbox; 0013 pending on main DB | Unchanged; keep API localhost-only; run migration when ready; do not ingest real evidence before artifact/sandbox controls |

### 41.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start the next plan subpart only on user command | project plan, contracts, runtime, API | Scope confirmed from plan/PDFs; tests, 2 commits and DUCK review |
| P1 | Persist findings and aggregate reports with review decisions and evidence references | contracts, later migration, `apps/api/src/aegis` | Bounded schema, workspace/investigation access, versioned review, no raw evidence bytes in prompts or logs |
| P1 | Add a hard AEGIS provider guard/redaction | LLM gateway policy and AEGIS task validation | AEGIS tasks cannot call a provider while policy is unapproved; evidence-like text inputs are blocked or redacted; safe audit reason |
| P2 | Add controlled evidence parsing, hash re-check and isolated sandbox work | future sandbox/artifact module | Untrusted evidence stays isolated; provenance, limits and audit defined; no silent active actions |
| P2 | Add report export/publishing, UI and notifications | `apps/web`, notifications, AEGIS routes | Access-controlled review, export format and delivery rules; no auto-distribution without approval |
| P3 | Apply migration 0013 to main local DB, observe CI and review retention | local environment, CI | Migration applied after backup; Actions status observed; retention decision recorded |

---

**Decision: CONTINUE.** AEG-10 delivers deterministic fifteen-role investigation orchestration, a dispatch-time AEGIS readiness gate, bounded investigation metadata in AEGIS task inputs, Command Center handoff investigation linking with readiness checks, and a read-only aggregate investigation report built from bounded role outputs and evidence metadata only. All 247 Node unit tests, 193 Python tests, the AEGIS-agents integration test (3), the Command Center integration test (4), the AEGIS integration regression (3), and all 20 verify scripts pass locally. Findings/report persistence, evidence parsing and hashing verification, isolated sandbox, active actions, publishing, provider guard, mid-run revocation stop, UI, retention, migration on the main local DB and CI observation are deferred and documented. No fabricated benchmarks, evidence content parsing or provider calls were made.

---

## 42. Phase 4 / P10 Review — Frontend Integration and Observability

| Field | Value |
|---|---|
| Phase / milestone | P4 / P10 — Frontend integration and observability baseline (roadmap P10; web client plus existing observability API integration) |
| Decision | CONTINUE |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-01, FR-02, FR-03, FR-04, FR-05, FR-13, FR-14, FR-16, FR-17, NFR-07, NFR-08, §14; SYNTRA_02 v1.1 §7; SYNTRA_03 v1.1 §2–§3, §4–§6, §12; SYNTRA_04 v1.1 §2, §4, §12, §14; ADR 0001, 0004, 0005, 0010, 0021, 0030, 0031 |
| Review status | Final |
| Scope note | Scope confirmed from the project plan and PDFs: README roadmap P10 is "Frontend integration and observability". PDF 03 §2–§3 gives the global journey and sitemap (landing, auth, main dashboard, GENESIS, AEGIS, Command Center, agent monitoring, history, notifications, usage, settings). PDF 01 FR-01–FR-05 and FR-13/FR-14/FR-16/FR-17 define auth, workspaces, plans and approvals, monitoring, artifacts, usage and audit. PDF 04 §4 fixes React + Vite + Tailwind and forbids secrets or provider keys in frontend bundles; PDF 02 §7 makes Socket.IO live update optional while state persists in PostgreSQL. Delivered: the `@syntra/web` React + Vite + Tailwind client with same-origin local `/api` proxy, memory-only access token, refresh-cookie session restore, workspaces, dashboard, Command Center, GENESIS, AEGIS, monitoring/audit/trace, notifications and usage views, web unit tests, build and `verify-web.sh`. No API, contract, Python runtime or migration change. CORS/CSRF for separate origins, Socket.IO, production hosting, settings/member UI, agent/memory/workflow UI, artifact download and browser checks of signed-in pages are deferred. |

### 42.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope from plan and PDFs | P10 confirmed from README roadmap and PDF 03 sitemap/PDF 04 frontend rules; scope and limits recorded in ADR 0031 and `docs/architecture/web-frontend.md` | Pass |
| React + Vite + Tailwind web workspace | `apps/web` workspace with React 19, Vite 8, `@vitejs/plugin-react`, Tailwind CSS 4 and `@tailwindcss/vite`; root scripts `web:dev`, `web:build`, `verify:web`; root `npm test` includes web tests; `npm run web:build` passed (30 modules; JS 304.49 kB / 86.88 kB gzip; CSS 20.43 kB) | Pass (build) |
| Shared API client and session handling | `apps/web/src/lib/http.js` keeps access token in memory, uses `credentials: 'same-origin'`, sends Bearer, calls `/api/auth/refresh` on start or after one 401, and does not loop on refresh failure; no `localStorage`/`sessionStorage`; 6 web unit tests pass including token/refresh/error/route/format/upload-size cases | Pass (unit) |
| Auth and workspaces views | Landing, login/register tabs, session restore, logout, workspace list/create and role display in `LandingAuth.jsx` and `App.jsx`; all calls use existing auth and workspace routes | Pass (build/static; browser sign-in not exercised) |
| Dashboard and observability views | `DashboardPage.jsx` and `MonitoringPage.jsx` consume `/observability/overview`, `/observability/audit`, `/observability/traces/:correlationId`, `/agents`, notifications and usage; show workflow/task/run/queue/approval/agent/audit/trace data from persisted state | Pass (build/static; API integration covered by existing CORE-10 tests, browser not exercised) |
| Command Center UI | `CommandCenterPage.jsx` lists commands, creates/classifies, plans with optional AEGIS handoff including optional `investigationId`, records approve/reject decisions, and shows linked workflows and consolidated results using existing command routes | Pass (build/static; browser not exercised) |
| GENESIS UI | `GenesisPage.jsx` lists/creates/configures/activates/archives projects and analyzes, edits, submits, reviews and revises requirements plus creates/submits/reviews architecture and database designs using existing GENESIS routes | Pass (build/static; browser not exercised) |
| AEGIS UI | `AegisPage.jsx` lists/creates/configures/activates/archives investigations, sets scope, grants/revokes authorization, uploads bounded evidence (client check 12,288 bytes; no content shown), plans the fifteen-role workflow and loads the aggregate report using existing AEGIS routes | Pass (build/static; browser not exercised) |
| Notifications and usage UI | `NotificationsPage.jsx` shows caller-owned inbox and mark-read/read-all actions; `UsagePage.jsx` shows summary, quota, by-model, by-workflow and recent ledger rows using existing routes | Pass (build/static; browser not exercised) |
| Security policy | `verify-web.sh` passed: no server secret name, provider endpoint/key field, `process.env`, browser storage, raw HTML, dynamic code, direct `fetch` outside the client, or `0.0.0.0` in web source/config; CI runs web build and web policy check | Pass |
| Local dev server and preview | Vite dev server ready on `http://127.0.0.1:5173`; HTTP 200; preview opened and page snapshot showed the SYNTRA landing content and login/register links. API was not running, so the initial `/api/auth/refresh` gave 502 and the app showed the signed-out landing page as designed | Pass (landing only) |
| Tests and checks | `npm test` 253 pass / 0 fail (contracts 38, database 13, shared-config 13, api 183, web 6); Python 193 pass / 0 fail; `npm run web:build` pass; all 21 verify scripts pass locally including `verify-web.sh`; `git diff --check` clean; feat commit `0d63919` | Pass |
| Documentation | New `docs/architecture/web-frontend.md`, ADR 0031 and `apps/web/README.md`; updated README, overview, command-center, GENESIS project/requirements/design docs, AEGIS investigations, observability, security baseline, runbook and CI | Pass |

### 42.2 MISSING / DEFERRED

| Item | Why it is not in P10 | Next step | Blocking? |
|---|---|---|---|
| Browser checks of signed-in screens against a live API | Preview verified the landing page only; signed-in pages were checked by build, static checks and unit tests, not clicked in a browser | Start API/worker, run a manual smoke or add browser automation for login, workspace, Command Center, GENESIS, AEGIS, monitoring, inbox and usage; fix any response-shape or interaction issue | No for build baseline; required before calling the UI fully verified |
| CORS and CSRF for a separate web origin | Local Vite proxy keeps `/api` same-origin; API has no CORS headers or CSRF token | Add a reviewed CORS allowlist (`CORS_ORIGINS` exists) and CSRF/Origin checks before browser and API use different origins or leave localhost | No locally; required for separate-origin deployment |
| Production web hosting / API static serving | Build output is local `apps/web/dist`; no reverse proxy or deployment config | Add deployment/reverse-proxy work in a later P10/deployment step with HTTPS, secure cookies and CSP review | No |
| Socket.IO / realtime push | PDF 02 §7 makes live updates optional; state stays in PostgreSQL | Add optional Socket.IO or polling with persisted-state fallback and auth checks | No |
| Workspace member and settings UI | Workspace list/create and role display exist; member management is API-only | Add member invite/role/remove and settings screens with role checks | No |
| Agent registry management UI | Monitoring shows registered agents; register/version/status changes remain API-only | Add registry management views with owner/admin rules | No |
| Memory UI and workflow plan/custom task UI | Existing APIs are not exposed in the web baseline | Add scoped memory and workflow plan/task views respecting division rules | No |
| Full GENESIS role workflow and artifact history UI | Projects, requirements and designs are integrated; role outputs, full workflow history and deliverables are not | Add role-workflow launch/result views and artifact views when artifact storage exists | No |
| AEGIS evidence download, artifact service and report export/publishing | Evidence is metadata-only and bounded to 12,288 bytes; report is read-only JSON in the page | Add artifact service, permissions, download and reviewed export/publishing | No; required before real evidence handling |
| Email verification, password recovery, Google OAuth | Requires an email/OAuth provider or explicit local decision (unchanged) | Decide local delivery and add reviewed provider integration | No |
| Accessibility, responsive and browser compatibility checks | Basic responsive Tailwind layout only; no browser automation or audit | Add browser checks and an accessibility pass; record findings | No for baseline |
| Migration 0013 on main local DB and CI observation | No new migration in P10; 0013 remains pending on the main local DB; GitHub Actions not observed after push | Run `npm run db:migrate` when ready; check CI after push | No |

### 42.3 RISKS

| Risk | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Signed-in UI may hide a runtime shape or interaction mismatch | Medium | Code builds, web unit tests cover helpers/client and static checks pass; landing page was previewed, not signed-in pages | Run a live smoke against local API/worker before relying on the UI; add browser checks in follow-up |
| UI uses memory-only access token and refreshes on each load | Medium | Access token is in module memory; each load calls `/api/auth/refresh` once; refresh reuse revokes the login chain | Expected security choice; use one tab per session locally; multi-tab refresh coordination can be a later follow-up |
| Separate-origin deployment has no CORS or CSRF policy | Medium | Vite proxy is same-origin localhost only; API has no CORS headers or CSRF token | Keep both on localhost; review CORS/CSRF before any separate-origin or shared deployment |
| New frontend dependency tree adds supply-chain surface | Low | React 19, Vite 8, Tailwind 4 and plugin packages added; `npm install` reported 0 vulnerabilities at install time | Keep lockfile, review dependency updates and observe CI; no provider key or secret is in the bundle |
| AEGIS evidence upload could be misused with real evidence | Low | UI checks 12,288 bytes and shows metadata only; API enforces size, scope source/time, authorization and SHA-256; `LLM_ENABLED=false` | Keep local test data only; do not enable a provider with real evidence; evidence download and sandbox remain deferred |
| No Socket.IO live status | Low | Pages load on route change and manual Refresh; state is persisted in PostgreSQL | Acceptable baseline; add optional live updates later without making browser state the source of truth |
| Carried local security posture and main DB at 0013 pending | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only PostgreSQL, no sandbox; 0013 pending on main DB | Unchanged; keep API/UI localhost-only; run migration when ready; do not ingest real evidence before artifact/sandbox controls |

### 42.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Start the next plan subpart only on user command | project plan, docs | Scope confirmed from plan/PDFs; tests, 2 commits and DUCK review |
| P1 | Smoke-test signed-in web flows against local API and worker; add browser automation if feasible | `apps/web`, local stack | Login, workspace create/select, Command Center plan/approve, GENESIS project/requirements/design, AEGIS scope/auth/evidence/orchestrate/report, monitoring, inbox and usage work without console errors or broken shapes |
| P1 | Decide CORS and CSRF policy for separate origins | `apps/api/src/app.js`, shared config, docs | Explicit allowlist and CSRF/Origin checks with tests before any separate-origin hosting; local proxy remains default |
| P2 | Add workspace member/settings, agent registry management, memory and workflow plan UI | `apps/web` pages | Role/division rules match API; denials show safe errors; no objective/secret leakage |
| P2 | Add full GENESIS role/artifact views and AEGIS artifact download/export with review | `apps/web`, artifact service, AEGIS routes | Only authorized members can view or download; provenance and audit metadata preserved; report publishing needs explicit approval |
| P2 | Add optional realtime updates (Socket.IO or polling) with persisted fallback | `apps/api`, `apps/web` | Auth-checked connection; reconnect reads persisted API state; no state only in the connection |
| P3 | Apply migration 0013 on main local DB, observe CI and run accessibility/responsive audit | local environment, CI, `apps/web` | Migration applied after backup; Actions status observed; accessibility findings recorded and fixed |

---

**Decision: CONTINUE.** P10 delivers the first React + Vite + Tailwind web client: same-origin local proxy, memory-only access token with HttpOnly refresh cookie, and integrated views for auth, workspaces, dashboard, Command Center, GENESIS, AEGIS, monitoring/audit/trace, notifications and usage. All 253 Node tests (including 6 new web tests), 193 Python tests, the Vite production build, all 21 verify scripts and the landing-page preview pass. The signed-in screens were not clicked in a browser against a live API; they are checked by build, static policy checks and unit tests only and need a live smoke test. Separate-origin CORS/CSRF, Socket.IO, production hosting, settings/member/agent/memory/workflow UI, artifact download, report export/publishing, email/OAuth and CI observation are deferred and recorded.

---

## 43. Phase 4 / P10 Follow-up Review — Signed-In Frontend Runtime Smoke Test

| Field | Value |
|---|---|
| Phase / milestone | P4 / P10 follow-up — signed-in web screens against local API, worker and Python runtime |
| Decision | CONTINUE |
| Review date | 2026-12-30 |
| Reviewed commit | `72c637f` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-01–FR-05, FR-13, FR-14, FR-16, FR-17; SYNTRA_03 v1.1 §2–§6; SYNTRA_04 v1.1 §4; ADR 0031; `docs/architecture/web-frontend.md` |
| Review status | Final |

### 43.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Signed-in screens run against local API and worker | Local API (`127.0.0.1:4000`), worker (`npm run worker:start`) and Python AI runtime (`127.0.0.1:8000`, `LLM_ENABLED=false`) were started; migrations `0012` and `0013` were applied to the main local DB (`13 applied, 0 pending, 0 drift`) | Pass |
| Live request-shape smoke through the Vite proxy | Temporary smoke script through `http://127.0.0.1:5173/api` passed 76/76 checks: register/refresh cookie, `/me`, workspace create/list, dashboard overview, notifications, usage, audit, agents, Command Center create/plan/approve/completed results, GENESIS project/requirements/designs, AEGIS roster/scope/authorization/evidence/orchestration/report, workflow plan approval, trace lookup and logout | Pass |
| Worker completes planned workflows | Command Center GENESIS workflow and AEGIS fifteen-role workflow reached `COMPLETED`; 18 runs total in monitoring; aggregate report returned complete counts and evidence metadata only | Pass |
| Runtime interaction issue fixed | Standalone AEGIS orchestration creates a workflow in `AWAITING_APPROVAL`, but the AEGIS page had no gate control. `AegisPage.jsx` now shows Review plan gate then Approve plan / Reject plan using existing `GET /workflows/:id` and `POST /workflows/:id/approvals/:approvalId/decision` routes; approved workflow then completed via worker | Pass (`72c637f`) |
| Browser preview of signed-in pages | Logged in through the browser login form and opened dashboard, Command Center, GENESIS, AEGIS, monitoring, inbox and usage; each page rendered persisted data; no page console errors after the API was running. AEGIS page approved a plan gate and loaded the aggregate report | Pass (manual preview) |
| Tests and checks after fix | `npm run test -w @syntra/web` 7 pass / 0 fail (new workflow plan gate test); `npm run web:build` pass (30 modules, JS 305.84 kB / 87.18 kB gzip, CSS 20.43 kB); `npm run verify:web` passed; smoke 76/76 passed | Pass |
| Docs updated | `apps/web/README.md` now includes the Python runtime start step and plan gate note; `docs/architecture/web-frontend.md` records the smoke test and limits; ADR 0031 updated | Pass |
| Cleanup | Temporary smoke script removed; API, worker and Python runtime background processes stopped; the existing Vite dev server stayed up. Smoke test rows stay in the local development database only | Pass |

### 43.2 MISSING / DEFERRED

| Item | Why it is still open | Next step | Blocking? |
|---|---|---|---|
| Automated browser regression suite | Smoke used a temporary API script and manual preview interaction; no Playwright/browser test suite is committed | Add a reviewed browser test setup later if the project wants it; keep it local-first and free of real evidence | No |
| Live refresh after worker completion | Pages read persisted state on load or manual Refresh; no Socket.IO or polling | Add optional realtime or polling with persisted fallback | No |
| Separate-origin CORS/CSRF, production hosting | Unchanged from P10 baseline; local same-origin proxy only | Add reviewed CORS/CSRF policy and deployment config before any non-local use | No locally; required for separate-origin deployment |
| Member/settings/agent/memory/workflow plan UI | Member management, agent registry changes, memory and custom workflow plan screens remain API-only | Add scoped pages with role and division checks | No |
| Full GENESIS role/artifact views, AEGIS evidence download and report export/publishing | Existing scope limits unchanged; evidence is bounded metadata-only | Add artifact service and reviewed export/publishing | No; required before real evidence handling |
| Accessibility, responsive and compatibility audit | Not run; only manual desktop preview and basic Tailwind layout | Run an accessibility/responsive pass and record findings | No |
| CI observation | GitHub Actions not observed after this push | Check the Actions run | No |

### 43.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Smoke test left test accounts and a test workspace in the main local DB | Low | Two smoke users/workspaces with synthetic data, including a small synthetic evidence file (`auth.log`, 25 bytes) | Local-only test data; never commit DB state or use real evidence; delete rows only with a reviewed cleanup if needed |
| Manual preview used stored desktop browser session cookie | Low | Login through local form set HttpOnly refresh cookie for the smoke user | Local loopback only; test account has no real data; logout or clear site data when done |
| Workflow completion needs manual Refresh | Low | After approving the AEGIS plan gate the page showed RUNNING until Refresh showed COMPLETED | Accepted baseline; realtime/polling is deferred |
| Migration 0012 and 0013 now applied to main local DB | Low | `db:status`: 13 applied, 0 pending, 0 drift | Recorded; previously tracked 0013 pending item is closed on the main local DB |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only PostgreSQL, no sandbox | Keep API/UI localhost-only; do not ingest real evidence before artifact/sandbox controls |

### 43.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Push the fix and DUCK commits to `origin/main` | `main` | Push succeeds; working tree clean |
| P1 | Wait for the next subpart or user request | project plan | Scope confirmed from plan/PDFs before coding |
| P1 | Decide CORS and CSRF policy for separate origins | `apps/api/src/app.js`, shared config, docs | Explicit allowlist and CSRF/Origin checks with tests before any separate-origin hosting |
| P2 | Add optional realtime or polling refresh after worker completion | `apps/web`, `apps/api` | State still comes from persisted API; no state only in a browser connection |
| P2 | Add member/settings, agent registry, memory and workflow plan UI | `apps/web` pages | Role and division rules match API; safe errors shown |
| P3 | Run accessibility/responsive audit and observe CI | `apps/web`, CI | Findings recorded and fixed; Actions run checked |

**Decision: CONTINUE.** The signed-in web screens were exercised against the local API, worker and Python runtime. All 76 live request-shape checks passed and the browser preview rendered every main view. One real interaction gap was fixed: AEGIS workflow plan gates can now be reviewed and approved or rejected in the page, with a new web unit test. Remaining items (automated browser suite, realtime refresh, separate-origin CORS/CSRF, production hosting, extra management UI, artifact/export, accessibility audit, CI observation) are deferred and recorded.

---

---

## 45. Phase 4 / P10 Follow-up Review — Automated Browser Smoke Test

| Field | Value |
|---|---|
| Phase / milestone | P4 / P10 follow-up — automated browser smoke test for signed-in web flows |
| Decision | CONTINUE |
| Review date | 2026-12-31 |
| Reviewed commit | `cd0d831` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-01–FR-05, FR-13, FR-14, FR-16, FR-17; SYNTRA_03 v1.1 §2–§6; SYNTRA_04 v1.1 §4; ADR 0031; `docs/architecture/web-frontend.md` |
| Review status | Final |

### 45.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Small automated browser smoke test exists | `apps/web/smoke/browser-smoke.mjs` uses Playwright 1.64.1 headless Chromium; root script `smoke:web`; dev dependency in `apps/web/package.json` with lockfile update in `cd0d831` | Pass |
| Flows cover login, Command Center, GENESIS, AEGIS plan gate, monitoring, inbox and usage | Browser script registers and creates a workspace, then runs Command Center create/plan/approve and worker completion; GENESIS project/requirements/design review; AEGIS create/configure/scope/authorize/evidence/plan gate approve/report; monitoring overview/agents/audit/trace; inbox mark-all-read; usage summary; logout, login and refresh-cookie restore | Pass |
| Test runs against local API and worker | Local API (`127.0.0.1:4000`), worker (`npm run worker:start`), Python AI runtime (`127.0.0.1:8000`, `LLM_ENABLED=false`) and Vite dev server (`127.0.0.1:5173`) were started; migrations were already at `13 applied, 0 pending, 0 drift` | Pass |
| Live browser run passes | `npm run smoke:web` → 13/13 checks passed: register, workspace, API test-agent setup, Command Center, worker completion and results, GENESIS, AEGIS scope/authorization/evidence/plan gate, AEGIS worker completion and report, monitoring, inbox, usage, logout/login/refresh restore, no console/page/unexpected response errors | Pass |
| Failure detection is explicit | Script fails on missing service preflight, browser page errors, app console errors, unexpected HTTP error responses, missing worker completion (with bounded polls) and wrong UI state; only the expected anonymous `POST /api/auth/refresh` 401 is allowed | Pass |
| Synthetic data only | Fresh `web-smoke-*` test account and workspace; one synthetic `smoke-auth.log` evidence item; `LLM_ENABLED=false`; no real evidence, secret or provider key used | Pass |
| Existing web checks still pass | `npm run test -w @syntra/web` → 7 unit tests pass (browser smoke is excluded from `node --test` by its `apps/web/smoke/` location); `npm run verify:web` passed with new smoke checks; `git diff --check` clean | Pass |
| Policy check updated | `infrastructure/scripts/verify-web.sh` checks the smoke file, root `smoke:web` script and Playwright dev dependency | Pass |
| No backend, contract, migration or provider change | Diff is limited to browser smoke script, package/lockfile, verify-web and docs | Pass |

### 45.2 MISSING / DEFERRED

| Item | Why it is still open | Next step | Blocking? |
|---|---|---|---|
| CI execution of the browser smoke | Needs a live local stack (Postgres, API, worker, Python runtime, Vite); CI currently runs unit tests, build and static checks only | Add a reviewed CI job with services if wanted later | No |
| Live refresh after worker completion | Pages still need a manual Refresh after the worker finishes; the smoke uses API polling plus one UI Refresh | Add optional realtime or polling with persisted fallback | No |
| Separate-origin CORS/CSRF, production hosting | Unchanged from P10 baseline; local same-origin proxy only | Add reviewed CORS/CSRF policy and deployment config before any non-local use | No locally; required for separate-origin deployment |
| Member/settings/agent/memory/workflow plan UI; full GENESIS views; AEGIS download/export | Unchanged scope limits from P10 | Add scoped pages and artifact/report controls with review | No |
| Accessibility, responsive and compatibility audit | Not run; smoke uses one desktop headless viewport | Run an accessibility/responsive pass and record findings | No |

### 45.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Browser smoke is not part of CI | Medium | `smoke:web` is a root script; CI has no live stack job | Run before frontend/runtime changes locally; do not claim CI coverage |
| Smoke runs need the local stack and Playwright Chromium | Low | Preflight checks web, API and runtime; Playwright 1.64.1 matches Chromium revision 1248 already installed on this PC | Clear failure message when a service is missing; `npx playwright install chromium` if the browser is absent |
| Smoke runs left test accounts and workspaces in the main local DB | Low | Several failed and passed `web-smoke-*` runs with synthetic rows; synthetic evidence items only | Local-only test data; never commit DB state or use real evidence; clean up only with a reviewed step if needed |
| Playwright adds dev dependencies | Low | `apps/web/node_modules/playwright` and `playwright-core` in lockfile | Dev-only; browser code and API still have no provider or secret reference; loopback only |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only PostgreSQL, no sandbox | Keep API/UI localhost-only; do not ingest real evidence before artifact/sandbox controls |

### 45.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Push the smoke and DUCK commits to `origin/main` | `main` | Push succeeds; working tree clean |
| P1 | Wait for the next subpart or user request | project plan | Scope confirmed from plan/PDFs before coding |
| P2 | Add optional realtime or polling refresh after worker completion | `apps/web`, `apps/api` | Pages update from persisted API without manual Refresh; smoke still passes |
| P2 | Decide CORS and CSRF policy for separate origins | `apps/api/src/app.js`, shared config, docs | Explicit allowlist and CSRF/Origin checks with tests before separate-origin hosting |
| P3 | Add more management UI, artifact/report export and accessibility checks | `apps/web`, API artifact service | Role and division rules match API; findings recorded and fixed |

**Decision: CONTINUE.** The P10 follow-up adds a small automated headless Chromium smoke test for the signed-in web flows. It passed 13/13 checks against the local API, worker and Python runtime and kept the unit tests, static policy checks and build scope unchanged. The browser smoke is local-only, not in CI, and uses synthetic data only; realtime refresh, CORS/CSRF, production hosting, extra management UI, artifact/export, accessibility and CI observation remain deferred and recorded.

---

## 47. Phase 1 / CORE-11 Review — Tool Registry and Controlled Execution Broker

| Field | Value |
|---|---|
| Phase / milestone | Phase 1 / CORE-11 — workspace tool registry and controlled execution broker (roadmap P4 tool registry and execution records) |
| Decision | CONTINUE |
| Review date | 2026-12-31 |
| Reviewed commit | `a482dec` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-09, FR-10, FR-17, NFR-05, §10; SYNTRA_02 v1.1 §6, §10 P4; SYNTRA_03 v1.1 §8; SYNTRA_04 v1.1 §6, §8, §14; ADR 0005, ADR 0006, ADR 0007, ADR 0009, ADR 0032 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDFs: `SYNTRA_02` P4 lists the tool registry and execution records; `SYNTRA_01` FR-09 requires identity, scope, policy, resource-limit and approval checks before each tool call; FR-17 requires tool execution audit; NFR-05 requires traceable workflow/task/run/tool-execution correlation; `SYNTRA_04` §14 forbids any agent tool call that bypasses the Tool Broker and forbids unbounded tool execution. Delivered: migration 0014 `tools` and append-only `tool_executions`, a workspace tool registry and execution broker API, a pure local handler allowlist (`core.echo`, `core.text.keywords`, `core.text.summary`), role and division checks, agent `toolPermissions` deny/allow checks, input/output/timeout bounds, optional workflow/task/run context validation, workflow approval requirement, audit rows without input/output text, unit/route tests, a live scratch-DB integration test, `verify-tools.sh` and CI step. No shell, Git, filesystem, network, provider, sandbox, UI, Python runtime, contract schema, tool versioning, idempotency, call budget or agent tool-calling integration is added. |

### 47.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope from plan and PDFs | P4 and FR-09/FR-17/NFR-05 confirmed; rules and limits recorded in ADR 0032 and `docs/architecture/tools.md` | Pass |
| Tool registry and lifecycle | Migration `0014_tool_registry.sql` `tools` table with unique workspace name, division, handler, `requires_approval`, limits, lifecycle states; `POST/GET /tools`, `GET /:toolId`, `PATCH /:toolId/status`; duplicate name `409 name_taken` | Pass |
| Broker policy checks | `apps/api/src/tools/service.js` checks membership, `tools.execute`, managed division, active tool, active same-division agent, deny then allow list, input size, context links, approval, handler input, timeout and output size; stable error codes; no internal details in responses | Pass (unit + live integration) |
| Allowlist and handler safety | `handlers.js` is the handler allowlist; unknown handler fails `400 invalid_handler`; three pure deterministic text handlers only; `verify-tools.sh` found no shell, filesystem, network, provider, env, unsafe bind or dynamic code in `apps/api/src/tools` | Pass |
| Resource limits and approval | Input/output capped at tool limit and 16,384-byte hard cap, timeout 1–5000 ms, one synchronous attempt; `requires_approval` requires an `APPROVED` `workflow_approvals` row in the same workspace, workflow and division; pending/absent approvals denied | Pass |
| Append-only execution records and audit | `tool_executions` trigger rejects UPDATE/DELETE; `tool.register`, `tool.status_change`, `tool.execute`, `tool.access` audit rows; no input content stored, only byte count and key names; audit metadata excludes input and output text (tests assert a secret marker is absent); integration test confirms UPDATE rejection | Pass |
| Permissions and divisions | `tools.read` (all roles), `tools.manage` (owner/admin), `tools.execute` (owner/admin/developer/security_analyst with division rules); read visibility follows existing read divisions; viewer read-only; cross-user non-member `404 workspace_not_found`; cross-division `403 forbidden` | Pass |
| Route and permission tests | `apps/api/test/tools-service.test.js`, `tools-routes.test.js`, updated `workspace-permissions.test.js`; 401 without token, 404 without service, route parameter/body mapping and error code mapping | Pass |
| Live integration test | `npm run test:integration:tools` passed against scratch DB `syntra_tools_test` (created and dropped): tables, migration rerun no-op, register/duplicate/invalid handler, roles and divisions, allowlist denial, viewer denial, outsider isolation, AEGIS analyst execution, approval pending/approved flow, disabled tool, audit rows and append-only guard | Pass |
| Tests and checks | `npm test` 267 pass / 0 fail (contracts 38, database 13, shared-config 13, api 196, web 7); `npm run verify:tools` PASSED; `git diff --check` and `git diff --cached --check` clean; feat commit `a482dec` | Pass |
| Documentation and CI | `docs/architecture/tools.md`, ADR 0032, README status/table/docs list, architecture overview, workspaces permission table, local runbook section and check list, CI `verify-tools.sh` step | Pass |

### 47.2 MISSING / DEFERRED

| Item | Why it is still open | Next step | Blocking? |
|---|---|---|---|
| Agent, Python runtime and orchestrator tool calling | No runtime calls the broker yet; agents still produce plans only | Connect agent tool calls only through this broker with bounded budgets in a reviewed step | No for the registry baseline; required before real agent tool use |
| Sandbox and real GENESIS/AEGIS tools | Handler allowlist has pure text handlers only; no sandbox manager, shell, Git, file, network or evidence-analysis tool | Add sandbox manager, artifact service and reviewed handlers; keep active scanning/containment/remediation forbidden | No locally; blocking before real code or evidence tools |
| Idempotency, retries and call budgets | Each execution is one synchronous attempt; no idempotency key replay, automatic retry or per-workspace/workflow call quota | Add idempotency records and bounded budgets with stable denial codes | No for manual broker calls; required before autonomous loops |
| Tool definition versioning | Tool definitions store one immutable configuration and lifecycle state only; no version rows | Add immutable tool versions before tool semantics change in place | No |
| Per-call approval binding | Approval is a workflow-level `APPROVED` row in the same workflow and division; it is not bound to a specific tool call or input hash | Bind approval to tool/input scope if a later policy needs it | No locally |
| Tool UI and contract schema | No web UI for tools or executions; no new contract schema; tool names reuse the existing permission-profile pattern | Add UI and a contract schema only when a reviewed need appears | No |
| Migration 0014 on the main local DB | The integration test uses its own scratch database and the main local DB was not migrated by this work | Run `npm run db:migrate` after a backup before using the new routes against the local API | No for tests; needed for local API use |

### 47.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| In-process timeout cannot preempt a slow synchronous handler | Medium | `runWithTimeout` uses `Promise.race`; current handlers are tiny pure functions | Keep handlers pure and bounded; use a separate isolated worker/sandbox before expensive or untrusted tools |
| No call budget, idempotency or retry policy yet | Medium | One synchronous attempt per execute call; limits apply per call only | Add bounded execution budgets and idempotency before agents call tools automatically |
| Handler output is treated as trusted once schema-bounded | Low | Handlers are local deterministic text utilities; only SUCCEEDED calls store output | Future handlers that read external or evidence data must treat output as untrusted and route through validation |
| `tool_denied_by_policy` is a defensive check for invalid overlapping lists | Low | Agent contract forbids allow/deny overlap; integration test cannot create this state through the API; unit test covers the broker check | Keep the check for corrupted or legacy rows; `tool_not_allowlisted` covers normal policy denial |
| Execution rows for unknown agents have no agent foreign key | Low | `tool_executions.agent_id` is a snapshot UUID without a delete cascade so denied calls for unknown agents can be recorded | Stores only UUID and safe policy metadata; no agent data copied |
| Main local DB has migration 0014 pending | Low | Integration test uses `syntra_tools_test`; main local DB is unchanged | Run `npm run db:migrate` after a backup before local API use; status recorded with the feature commit |
| Carried local security posture | Medium | `COOKIE_SECURE=false`, no per-IP limit, no CORS/CSRF, least-privilege DB role missing, backups only PostgreSQL, no sandbox | Keep API/UI localhost-only; do not ingest real evidence before artifact/sandbox controls |

### 47.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Push the CORE-11 feat and docs/DUCK commits to `origin/main` | `main` | Push succeeds; working tree clean |
| P1 | Wait for the next subpart or user request | project plan | Scope confirmed from plan/PDFs before coding |
| P1 | Apply migration 0014 to the main local DB after a backup if the new routes are needed locally | local PostgreSQL | `db:status` shows 14 applied, 0 pending, 0 drift |
| P2 | Add idempotency keys and bounded per-workspace/workflow tool call budgets | `apps/api/src/tools`, new migration | Replays return the stored execution; caps deny with stable codes; tests cover both |
| P2 | Add the sandbox manager and real read-only tool handlers | new sandbox service, tool handler allowlist | Isolated short-lived execution with limits; no host/secret access; audit coverage |
| P3 | Connect agent runs to the broker and add a tool history UI | runtime, orchestrator, `apps/web` | Every agent tool call passes the broker; history respects role and division rules |
| P3 | Add tool versioning and per-call approval binding | tools module, migration, contracts | Immutable tool versions; approval binds tool and input scope |

**Decision: CONTINUE.** CORE-11 adds a workspace tool registry and a controlled execution broker with a pure handler allowlist, role and division checks, agent toolPermissions allow/deny enforcement, input/output/timeout bounds, optional workflow/task/run context validation, workflow approval checks, append-only execution records and audit rows without payload text. Unit tests, route tests, the static policy check and a live scratch-database integration test pass; the full Node suite is 267 pass / 0 fail. Real sandboxed tools, agent tool calling, tool versioning, idempotency, call budgets, per-call approval binding, UI and the main-DB migration remain deferred and recorded.

---

## 48. Phase 1 / CORE-12 Review — Workspace Artifact Service

| Field | Value |
|---|---|
| Phase / milestone | Phase 1 / CORE-12 — workspace artifact service (FR-14 artifact store and download baseline) |
| Decision | CONTINUE |
| Review date | 2026-12-31 |
| Reviewed commit | `e976e1a` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-14, FR-17, NFR-01, NFR-05; SYNTRA_02 v1.1 §6; SYNTRA_04 v1.1 §6, §8, §14; ADR 0005, ADR 0006, ADR 0032, ADR 0033 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDFs: `SYNTRA_01` FR-14 requires inspect and download of generated code, reports, docs and evidence references subject to permissions; FR-17 requires audit for sensitive actions and access decisions; `SYNTRA_02` §6 names an Artifact Service for generated code, reports and evidence files; `SYNTRA_04` §6 and §8 require resource-level checks on every artifact retrieval and provenance. Delivered: migration 0015 `artifacts`, workspace artifact API (create, list, inspect, download), bounded immutable content with SHA-256, optional workflow/task/agent/run links, division-aware permissions, audit rows without content, unit/route tests, a live scratch-DB integration test, `verify-artifacts.sh` and a CI step. No MinIO/S3 upload, automatic role-output capture, tool-broker artifact writer, retention/delete flow, UI, artifact versioning or evidence-byte move is added. |

### 48.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope from plan and PDFs | FR-14, FR-17, NFR-01, NFR-05 and §6 confirmed; rules and limits recorded in ADR 0033 and `docs/architecture/artifacts.md` | Pass |
| Artifact store and metadata | Migration `0015_artifacts.sql` `artifacts` table with workspace, division, kind, title, filename, media type, description, size, SHA-256, content, optional links, creator and correlation id; unique `(workspace_id, id)`; update trigger rejects changes | Pass |
| Bounded immutable content | Content is PostgreSQL `bytea` limited to 1–12,288 bytes with `octet_length(content) = size_bytes`; canonical base64 validation; optional expected SHA-256 comparison (`artifact_hash_mismatch`); trigger `artifacts_no_update` rejects UPDATE; integration test confirms UPDATE rejection | Pass |
| Inspect and download | `GET /artifacts` lists metadata with division, kind and limit filters; `GET /artifacts/:artifactId` returns metadata; `GET /artifacts/:artifactId/download` returns raw bytes with stored media type and `content-disposition: attachment`; list and inspect never return content | Pass (unit + live integration) |
| Permissions and divisions | `artifacts.read` (all roles) and `artifacts.manage` (owner/admin/developer/security_analyst); reads follow `readDivisionsForRole`; creates use `canManageDivision`; viewer read-only; non-member `404 workspace_not_found`; cross-division `403 forbidden` | Pass |
| Provenance links | Optional `workflowId`, `taskId`, `agentId`, `runId` must exist in the same workspace and division and agree with each other; invalid links return `400 invalid_workflow`, `invalid_task`, `invalid_agent` or `invalid_run` and write a denied audit row | Pass |
| Audit without content | `artifact.create`, `artifact.access`, `artifact.download` rows; metadata holds kind, size, SHA-256 and safe reason only; tests assert content text is absent from audit rows | Pass |
| Route and permission tests | `apps/api/test/artifacts-service.test.js`, `artifacts-routes.test.js`, updated `workspace-permissions.test.js`; 401 without token, 404 without service, route mapping, download headers and error code mapping | Pass |
| Live integration test | `npm run test:integration:artifacts` passed against scratch DB `syntra_artifacts_test` (created and dropped): tables, migration rerun no-op, roles, viewer denial, cross-user and cross-division isolation, validation failures, list filters, download bytes and headers, provenance links, audit rows and immutability | Pass |
| Tests and checks | `npm test` 273 pass / 0 fail (contracts 38, database 13, shared-config 13, api 202, web 7); `npm run verify:artifacts` PASSED; `git diff --check` and `git diff --cached --check` clean; feat commit `e976e1a` | Pass |
| Documentation and CI | `docs/architecture/artifacts.md`, ADR 0033, README status/table/docs list, architecture overview, workspaces permission table, local runbook section and check list, CI `verify-artifacts.sh` step | Pass |

### 48.2 MISSING / DEFERRED

| Item | Why it is still open | Next step | Blocking? |
|---|---|---|---|
| MinIO/S3 object storage for artifacts | Content is stored in PostgreSQL `bytea` up to 12,288 bytes; no S3 client dependency or bucket use exists | Add a reviewed object-storage adapter with checksums, limits and tests; move evidence and artifact bytes together | No for the bounded baseline; required for larger files |
| Automatic role-output and report capture | GENESIS and AEGIS role agents still return blueprints and structured reports in run metadata; no runtime path creates an artifact | Add a reviewed bridge that stores bounded role outputs as artifacts with workflow/task/agent links | No for the service baseline; needed for the MVP deliverable flow |
| Artifact writer in the tool broker | Handler allowlist has pure text handlers only; no tool writes an artifact | Add a reviewed handler after the sandbox and retention rules exist | No |
| Retention, delete and archive | Artifacts are immutable and leave only through workspace cascade; no delete, archive or expiry route | Add a reviewed retention and deletion policy with audit | No; required before sensitive or long-lived content |
| UI, export and evidence download | No artifact page, report export or AEGIS evidence download exists | Add scoped web views and controls after permissions and UX review | No |
| Malware scan, encryption layer and object quota | Not built | Add with the object-storage step | No locally |

### 48.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Artifact content in PostgreSQL instead of MinIO/Silo | Low | ADR 0002 names object storage; ADR 0033 records the `bytea` choice and cap | Bounded 12,288-byte content; migrate to object storage in a reviewed step |
| Small artifact size cap | Low | `MAX_ARTIFACT_BYTES = 12288` and body limit `32kb` | Enough for text reports and notes only; raise with object storage |
| Artifact content has no delete or retention flow | Medium | No delete route; update trigger; cascade only | Do not store real evidence or sensitive data until retention and sandbox controls exist |
| Synthetic tests use direct DB inserts for workflow links | Low | Integration test inserts one workflow row to test a valid link | Scratch DB only; dropped after the test |
| Main local DB has pending migrations | Low | 0014 and 0015 are applied only by `npm run db:migrate` after a backup | Run migrate when the project owner wants the routes locally; tests use scratch DBs |

### 48.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Push the CORE-12 feat and docs/DUCK commits to `origin/main` | `main` | Push succeeds; working tree clean |
| P1 | Apply pending migrations 0014 and 0015 to the main local DB after a backup if the routes are needed locally | local PostgreSQL | `db:status` shows 15 applied, 0 pending, 0 drift |
| P2 | Add automatic capture of bounded role outputs and reports as artifacts | `apps/api/src/workflows`, `apps/api/src/artifacts`, worker | Approved run results create artifacts with workflow/task/agent links and audit; tests cover limits and permissions |
| P2 | Move artifact and evidence bytes to local object storage | new storage adapter, migration | Object key, checksum and size recorded; download goes through the same permission checks; unit and integration tests pass |
| P2 | Continue the remaining ranked gaps | project plan | Security hardening, real provider path, email/OAuth and sandbox scope confirmed before coding |
| P3 | Add artifact retention, delete/archive policy and artifact UI/export | artifacts module, `apps/web` | Role and division rules match API; audit coverage; findings recorded |

**Decision: CONTINUE.** CORE-12 adds a workspace-scoped immutable artifact service with bounded content, SHA-256, provenance links, division-aware permissions, metadata inspect, attachment download and audit rows without content. Unit tests, route tests, the static policy check and a live scratch-database integration test pass. MinIO/S3 storage, automatic role-output capture, tool-broker artifact writing, retention/delete, UI/export and the main-DB migrations remain deferred and recorded.

---

## 49. Phase 1 / CORE-13 Review — Workflow Artifact Capture

| Field | Value |
|---|---|
| Phase / milestone | Phase 1 / CORE-13 — automatic workflow task result and workflow report artifacts (FR-08, FR-14, FR-17) |
| Decision | CONTINUE |
| Review date | 2026-12-31 |
| Reviewed commit | `d187013` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-08, FR-14, FR-17, NFR-05; SYNTRA_02 v1.1 §6, P6, P7; ADR 0009, ADR 0033, ADR 0034 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDFs: FR-08 says agent results include artifact references; FR-14 requires inspect and download of generated outputs; the GENESIS P6 and AEGIS P7 vertical slices need persisted deliverables. Delivered: bounded JSON artifact capture inside the workflow tick transaction for each succeeded task and one workflow completion report, SHA-256 and links, optional structured output with omission notes, duplicate checks, unit tests, a live scratch-DB integration test and updated static checks. No migration, API, permission, standalone-run capture, object storage, sandbox or web change is added. |

### 49.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Task result capture | `apps/api/src/workflows/artifact-capture.js` builds a bounded JSON task artifact; `engine-store.js` inserts it in the same transaction as the task `SUCCEEDED` update; GENESIS kind `document`, AEGIS kind `report`; links to workflow, task, agent and run | Pass (unit + live integration) |
| Workflow completion report | When all tasks succeed and the workflow moves to `COMPLETED`, one `report` artifact `workflow-<id>.json` stores task key, title, status and bounded summaries | Pass |
| Size bounds and hash | Content is capped at 12,288 bytes; large `structuredOutput` is omitted with a `note`; long summaries are shortened; SHA-256 and `size_bytes` match the stored content | Pass |
| Idempotency and failure safety | Workflow row lock serialises ticks; pre-insert check on workspace, workflow, filename and task id prevents duplicates; insert is inside the tick transaction so failure rolls back the status update | Pass (integration test calls tick twice) |
| Integration with CORE-12 | Captured artifacts are listed and downloaded through the existing artifact API with the same role and division checks | Pass |
| Tests and checks | `apps/api/test/artifact-capture.test.js`; `tests/integration/mvp.integration.test.js` via `npm run test:integration:capture` on scratch DB `syntra_capture_test`; `npm test` 277 pass / 0 fail (contracts 38, database 13, shared-config 13, api 206, web 7); `npm run verify:artifacts` PASSED; feat commit `d187013` | Pass |
| Documentation | `docs/architecture/artifact-capture.md`, ADR 0034, artifacts doc, overview, README, local runbook | Pass |

### 49.2 MISSING / DEFERRED

| Item | Why it is still open | Next step | Blocking? |
|---|---|---|---|
| Standalone agent run capture | Only workflow tasks create artifacts; runs through `/agents/:agentId/runs` do not | Add a reviewed capture path with the same bounds and links | No for workflows; useful for manual runs |
| Large or binary outputs and object storage | Artifact content is capped at 12,288 bytes in PostgreSQL `bytea` | Add MinIO/S3 storage with raised limits and checksums | No for the baseline; required for real generated files |
| Web artifact view | No page lists or downloads artifacts yet | Add an artifact page using the existing routes | No; planned next |
| Sandboxed code execution and evidence parsing | No sandbox or evidence content parsing exists | Add with isolation and policy review | No for planning baseline; required before real evidence |

### 49.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Captured artifacts can contain role output text from model runs | Medium | Artifact content stores summary and structured output | Artifacts are immutable and permission checked; keep `LLM_ENABLED=false` and synthetic data only until sandbox and retention exist |
| Structured output is dropped silently except for a `note` field | Low | `buildTaskArtifact` adds a note when output is omitted | Full result remains in `agent_runs.result`; capture is a bounded deliverable copy |
| No retention or delete flow | Medium | Artifacts immutable, cascade only | Add reviewed retention before long-lived sensitive content |

### 49.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Push the CORE-13 feat and docs/DUCK commits to `origin/main` | `main` | Push succeeds; working tree clean |
| P1 | Add a web artifacts page and polling refresh | `apps/web` | Users list, inspect and download artifacts by division; pages refresh without manual click; tests and build pass |
| P2 | Add local security hardening: Origin/CORS policy and rate limits | `apps/api`, shared config | Explicit allowlist and bounded requests with tests; local proxy still works |
| P2 | Decide standalone-run capture, object storage and retention | workflows, artifacts, storage adapter | Reviewed scope from plan/PDFs; no silent limits |

**Decision: CONTINUE.** CORE-13 makes completed workflow task results and workflow completion reports durable, permission-checked artifacts in the same transaction as workflow progress. Unit tests, the static policy check and a live scratch-database integration test pass; the full Node suite is 277 pass / 0 fail. Standalone-run capture, large/binary outputs, object storage, retention, sandbox and the web view remain deferred and recorded.

---

## 50. Phase 4 / P10 Follow-up Review — Artifacts View and Auto-Refresh

| Field | Value |
|---|---|
| Phase / milestone | Phase 4 / P10 follow-up — artifacts view and polling refresh (FR-14 web access) |
| Decision | CONTINUE |
| Review date | 2026-12-31 |
| Reviewed commit | `613c888` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-14, NFR-09; SYNTRA_03 v1.1 user flows and states; ADR 0031, ADR 0033 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDFs: FR-14 requires inspect and download of outputs subject to permissions, NFR-09 requires visible status, and the P10 follow-up gap said pages need a manual Refresh after worker jobs finish. Delivered: a workspace artifacts view with division and kind filters, metadata, authenticated download through the shared client, 5-second polling refresh in `useAsyncData` for all data views, two new web unit tests, build and static checks. No backend change, upload/delete UI, realtime push, accessibility audit or smoke run is added. |

### 50.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Artifacts view | `apps/web/src/pages/ArtifactsPage.jsx` lists artifacts from `GET /artifacts` with division and kind filters and shows title, filename, media type, size, short SHA-256, workflow link and created time | Pass (build) |
| Authenticated download | `apps/web/src/lib/http.js` `download()` sends the Bearer token, follows one refresh on 401, parses the server filename and returns a Blob; the page saves it as a download; `verify-web.sh` checks no direct fetch outside the shared client | Pass (unit + static) |
| Auto-refresh | `useAsyncData` refreshes every 5 seconds while the tab is visible; all data pages use it; footer states the refresh; manual Refresh buttons stay | Pass |
| Routing and navigation | `artifacts` view added to `WORKSPACE_VIEWS`, `App.jsx` navigation and view switch | Pass (unit) |
| Tests and checks | `apps/web/test/web.test.js` 9 pass (2 new); `npm test` 279 pass / 0 fail (contracts 38, database 13, shared-config 13, api 206, web 9); `npm run web:build` passed; `npm run verify:web` PASSED | Pass |
| Documentation | `docs/architecture/web-frontend.md`, overview and README updated | Pass |

### 50.2 MISSING / DEFERRED

| Item | Why it is still open | Next step | Blocking? |
|---|---|---|---|
| Artifact upload, delete and retention UI | The view is read-only; the API has no delete route | Add with the retention review | No |
| Browser smoke for the artifacts view | The Playwright smoke was not updated or run for this view | Add checks and run it against the local stack | No |
| Realtime push | Polling replaces manual Refresh; Socket.IO is still deferred | Add optional realtime with persisted fallback | No |
| Accessibility and responsive audit | Not run | Run a review and record findings | No |

### 50.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Polling adds periodic API reads | Low | 5-second interval on visible pages | Local-only; interval is bounded and skips hidden tabs |
| Artifacts view not exercised in a browser by this review | Low | Build and unit tests only | Run `npm run smoke:web` or open the page locally before release |
| Blob download support depends on browser APIs | Low | `URL.createObjectURL`, anchor click | Standard in target browsers; failure shows an error alert |

### 50.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Push the web feat and docs/DUCK commits to `origin/main` | `main` | Push succeeds; working tree clean |
| P1 | Add local API security guard: Origin check and per-IP rate limits | `apps/api/src/security`, app wiring | Explicit origin allowlist and bounded requests with tests; local proxy still works |
| P2 | Update and run the browser smoke for artifacts, then add upload/delete only with retention policy | `apps/web/smoke`, artifacts module | Live smoke passes; role and division rules match API |

**Decision: CONTINUE.** The P10 follow-up adds an artifacts view for FR-14 and automatic 5-second refresh for data pages. Unit tests (9 web), the full Node suite (279 pass), the production build and static web checks pass. The view was not exercised in a live browser in this review; upload/delete, retention, realtime push, accessibility and smoke coverage remain deferred and recorded.

---

## 51. Phase 1 / CORE-14 Review — Local HTTP Security Guard

| Field | Value |
|---|---|
| Phase / milestone | Phase 1 / CORE-14 — local HTTP security guard (P9 hardening: Origin check and per-IP rate limits) |
| Decision | CONTINUE |
| Review date | 2026-12-31 |
| Reviewed commit | `ec81a3c` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 NFR-01, NFR-07, NFR-08; SYNTRA_04 v1.1 §8; ADR 0004, ADR 0005, ADR 0035 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDFs: NFR-01 requires security controls, NFR-07 requires rate limits, and the ranked gap list names CORS/CSRF policy and per-IP rate limits. Delivered: an in-process HTTP guard that checks `Origin` on state-changing requests against a localhost allowlist, applies separate per-IP fixed-window limits for auth and other API routes, returns stable `invalid_origin` and `rate_limited` errors, supports env overrides, and is mounted before body parsing. Unit tests, `verify-security.sh` and a CI step are added. No CORS headers, CSRF token, Redis limiter, database role, cookie default or backup change is added. |

### 51.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Origin check | `apps/api/src/security/http-guard.js` blocks foreign `Origin` on POST/PUT/PATCH/DELETE with `403 invalid_origin`; allowed origin (case and trailing slash insensitive) and absent origin pass; safe methods are not blocked | Pass (unit) |
| Local allowlist | Default origins cover Vite dev `5173`, preview `4173` and local API `4000` on localhost and 127.0.0.1; `CORS_ALLOWED_ORIGINS` overrides | Pass (unit) |
| Per-IP rate limits | Separate auth (`/api/auth/*`) and other API buckets; defaults 60/min and 600/min; `429 rate_limited` with `retry-after`; recovery after the window; bounded bucket memory; env overrides `AUTH_RATE_LIMIT_MAX`, `RATE_LIMIT_MAX` | Pass (unit) |
| Placement and wiring | Guard mounted after request metrics and before `express.json`; `server.js` builds it from env; no CORS headers added | Pass |
| Tests and checks | `apps/api/test/http-guard.test.js`; `npm test` 282 pass / 0 fail (contracts 38, database 13, shared-config 13, api 209, web 9); `npm run verify:security` PASSED; `npm run test:integration:capture` and `test:integration:artifacts` passed after the guard; CI step added; feat commit `ec81a3c` | Pass |
| Documentation | `docs/architecture/security-hardening.md`, ADR 0035 | Pass |

### 51.2 MISSING / DEFERRED

| Item | Why it is still open | Next step | Blocking? |
|---|---|---|---|
| CORS for separate web origin | Still local same-origin proxy; no CORS headers | Add explicit allowlist and preflight handling with review before separate-origin hosting | No locally |
| CSRF token | Origin check covers browser state-changing requests; no token | Add token flow if cookies are sent cross-site | No locally |
| Distributed/account rate limits and failed-login lockout | In-memory per-process only; no Redis or per-account counter | Add with Redis or a reviewed limit design | No locally |
| Least-privilege DB role | Local `syntra` user is still the container superuser | Create a restricted application role and migration-runner role | No locally; required before shared use |
| Secure cookies on HTTPS, full backups | Local `COOKIE_SECURE=false`; backups cover PostgreSQL only | Configure per environment; extend backup to MinIO/Redis | No locally |

### 51.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| In-memory limits reset on restart and are per process | Low | Map in `http-guard.js` | Accepted for local single-process API; note in docs |
| No Origin header requests bypass the Origin check | Low | Guard allows missing Origin for local scripts and tests | Keep API on 127.0.0.1; browser requests normally send Origin on state-changing calls |
| Rate limits could affect heavy local scripts | Low | Defaults 600/min API and 60/min auth per IP | Raise `RATE_LIMIT_MAX` or `AUTH_RATE_LIMIT_MAX` locally if needed |

### 51.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Push the CORE-14 feat and docs/DUCK commits to `origin/main` | `main` | Push succeeds; working tree clean |
| P1 | Run `verify:security` and integration checks after env changes | CI and local checks | Guard does not break local proxy or scripts |
| P2 | Add least-privilege DB role and backup coverage for MinIO/Redis | migrations, scripts, runbooks | Role cannot create roles or read other DBs; restore test passes |
| P2 | Re-run browser smoke against the local stack with the guard in place | `npm run smoke:web` | Smoke still passes; foreign Origin is rejected |

**Decision: CONTINUE.** CORE-14 adds an Origin check on state-changing requests and per-IP rate limits with localhost-safe defaults, stable error codes, env overrides, unit tests, static checks and CI wiring. CORS for separate origins, CSRF tokens, distributed limits, least-privilege database roles, secure cookie deployment settings and non-PostgreSQL backups remain deferred and recorded.

---

## 52. Phase 4 / P10 Follow-up Review — Artifacts View Browser Smoke Check

| Field | Value |
|---|---|
| Phase / milestone | Phase 4 / P10 follow-up — browser smoke coverage for the artifacts view and authenticated download |
| Decision | CONTINUE |
| Review date | 2026-12-31 |
| Reviewed commit | `4ff80ce` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-14; SYNTRA_03 v1.1 user flows; ADR 0031, ADR 0033, ADR 0034 |
| Review status | Final |
| Scope note | The P10 follow-up deferred a browser smoke check for the artifacts view. This change adds one smoke check after the AEGIS workflow completes: it confirms captured workflow and task artifacts through the API, opens the artifacts view, filters to AEGIS reports, downloads the workflow report through the browser and checks the downloaded JSON. It also records the stale local API/Vite processes found during the run. No app code, API, migration or contract change is added. |

### 52.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Artifact existence precondition | Smoke fetches `GET /artifacts?limit=100` and asserts the AEGIS workflow report (`workflow-<id>.json`) and an AEGIS task result artifact exist | Pass (live run) |
| Artifacts view check | `openView('artifacts', 'Artifacts')`, filters `Division=aegis` and `Kind=report`, waits for the report title and filename in the table | Pass (live run) |
| Authenticated download check | Clicks Download in the report row, waits for the browser download event, asserts the filename, reads the saved file and checks `type: "workflow-report"`, matching workflow id and at least one task summary | Pass (live run) |
| Full smoke run | `npm run smoke:web` passed 14/14 checks against the local API, worker, Python runtime and Vite dev server; no browser console, page or unexpected response errors | Pass |
| Local stack state fixed | Port 4000 and 5173 were held by stale project dev servers from 13:45 (old API without CORE-11/12 routes). Stopped those two PIDs and started current API and Vite; health checks 200 | Pass |
| Documentation | `docs/architecture/web-frontend.md` smoke list and result row updated to 14 checks | Pass |

### 52.2 MISSING / DEFERRED

| Item | Why it is still open | Next step | Blocking? |
|---|---|---|---|
| Browser smoke in CI | Still needs a live local stack | Add a reviewed CI job with services if wanted later | No |
| Download of binary or large artifacts | Smoke covers a JSON workflow report only | Extend when object storage and larger limits exist | No |
| Artifact upload/delete UI smoke | No such UI exists | Add with the retention review | No |

### 52.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Smoke run leaves synthetic rows in the main local DB | Low | New `web-smoke-*` account, workspace and artifacts | Local-only synthetic data; never commit DB state |
| Stale dev servers can hide new routes during local runs | Low | Old API PID 9492 and Vite PID 25452 answered before restart | Check the listener PID and command line before smoke runs; restart after backend changes |

### 52.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Push the smoke feat and docs/DUCK commits to `origin/main` | `main` | Push succeeds; working tree clean |
| P1 | Keep using `npm run smoke:web` after web or backend route changes | `apps/web/smoke/browser-smoke.mjs` | 14/14 checks pass on the local stack |
| P2 | Continue the remaining MVP gaps | project plan | Sandbox, provider, email, publishing and hardening scopes confirmed before coding |

**Decision: CONTINUE.** The browser smoke now covers the artifacts view and authenticated download and passes 14/14 checks against the local stack. The earlier 404 was caused by a stale API process on port 4000, not by app code; the stale API and Vite processes were stopped and current processes pass health checks. CI execution, binary/large downloads, upload/delete UI and remaining MVP gaps stay deferred and recorded.

---

## 53. Phase 3 / AEG-11 Review — AEGIS Evidence Parsing and Sandbox Baseline

| Field | Value |
|---|---|
| Phase / milestone | Phase 3 / AEG-11 — AEGIS evidence parsing and sandbox baseline |
| Decision | CONTINUE |
| Review date | 2026-12-31 |
| Reviewed commit | `5499a7e` |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | SYNTRA_01 v1.1 FR-05, FR-09, FR-11, NFR-01, NFR-08, §8, §14; SYNTRA_02 v1.1 §4, §8, P7; SYNTRA_03 v1.1 §5 step 5; SYNTRA_04 v1.1 §8–§9; ADR 0022, ADR 0030, ADR 0036 |
| Review status | Final |
| Scope note | Scope confirmed from the plan and PDFs before coding. PDF 03 §5 step 5 requires evidence parsing in controlled environments. PDF 04 §8 requires untrusted evidence to be analyzed as copies in isolated environments with resource and egress limits. This subpart adds a bounded deterministic UTF-8 parser in an in-process analysis boundary, a parse route, analysis list route, immutable analysis rows, hash re-check and safe audit rows. It is not an OS or container sandbox and does not execute files. |

### 53.1 ON TRACK

| Requirement | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Bounded parser | `apps/api/src/aegis/evidence-sandbox.js` parses `json`, `log` and `text` with input 12,288 bytes, 500 lines, 30 events, 5 excerpts, 20 indicators, 140-character excerpts, 12,288-byte output and 250 ms deadline; unit test covers all three formats, binary/NUL rejection, line and indicator caps, output cap and timeout | Pass (`node --test apps/api/test/aegis-evidence-analysis.test.js`, 4/4) |
| Analysis boundary | Pure module has no filesystem, network, shell, process, environment or dynamic code access; runs on a `Buffer.from(content)` copy; static check in `verify:aegis-analysis` passes | Pass |
| Integrity and readiness | `store-analysis.js` locks the investigation, requires `ACTIVE`, scope and authorization, recomputes SHA-256 and size, returns `evidence_integrity_failed` on mismatch; integration test covers revoked authorization (`409 authorization_required`) and archived investigation (`409 investigation_archived`) | Pass |
| API routes | `POST .../evidence/:evidenceId/parse` returns `201 { analysis }`; `GET .../evidence/:evidenceId/analyses` returns latest 20; body must be `{}`; viewer parse `403`, developer read `403`, binary parse `400 unsupported_evidence_format`; unit route test and live integration test pass | Pass |
| Immutable analyses | Migration 0016 adds `aegis_evidence_analyses` with composite evidence reference, bounded JSONB result, result hash and UPDATE-blocking trigger; integration test confirms UPDATE rejection and unchanged original evidence hash | Pass |
| Audit boundary | `evidence.analyze` stores investigation id, analysis id, format, line count, truncation flag and result hash only; integration test confirms evidence text, filename and indicators are absent from metadata | Pass |
| Migration order | Migration 0016 applies after 0015 on a fresh scratch DB in the new integration test; no main local DB migration is applied by tests | Pass |
| Regression | `npm test` 286 pass / 0 fail (contracts 38, database 13, shared-config 13, api 213, web 9); `test:integration:aegis-analysis` 1 pass; `test:integration:aegis` 3 pass; `verify:aegis-analysis` PASSED; `git diff --check` clean | Pass |
| Documentation | New `docs/architecture/aegis-evidence-analysis.md` and ADR 0036; `aegis-scope-evidence.md`, `SECURITY_BASELINE.md`, `local-development.md` and README status updated | Pass |

### 53.2 MISSING / DEFERRED

| Item | Why it is still open | Next step | Blocking? |
|---|---|---|---|
| OS or container sandbox | PDF 04 §8 isolation needs a reviewed container image, non-root user, cgroup limits, egress policy and no host socket | Design and review a dedicated sandbox runner before binary or malware analysis | No for UTF-8 baseline; required before real untrusted files |
| Binary, archive, PCAP and large-file parsing | Parser accepts strict UTF-8 text up to 12,288 bytes only | Add streaming bounds and format-specific parsers inside the container runner | No |
| Cross-evidence correlation and enrichment | AEG-11 parses one evidence item at a time and makes no external query | Add bounded correlation and reviewed providers in later subparts | No |
| Agent and report consumption | Role agents, aggregate report and web UI do not read analysis results yet | Wire bounded analysis references after human review of this baseline | No |
| Main local DB migration 0016 | Tests use a scratch DB; main local DB is not migrated | Run `npm run db:migrate` when ready | No |
| Malware execution or detonation | Explicitly out of scope; never execute untrusted evidence | Keep deferred until container sandbox and authorization review exist | No |

### 53.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| In-process boundary is weaker than an OS sandbox | Medium | `evidence-sandbox.js` runs in the API process | Parser has no dangerous imports and only handles bounded UTF-8 text; documented as a baseline, not isolation. Do not run on real malware |
| Parsed excerpts and indicators are unverified | Low | `result.limitations` and architecture doc | Results are advisory and need human review; no report or agent consumes them yet |
| Result hash is over the pre-storage JSON text | Low | PostgreSQL JSONB reorders keys, so hash is not recomputed from the stored text | `resultSha256` records the sandbox output hash; integrity of stored bytes is already covered by `evidence_sha256` and the evidence trigger |
| Evidence metadata can contain indicator-like text | Low | Indicators and excerpts are stored in the analysis result table | Results are workspace-scoped, permission-checked and never written to audit rows or logs |

### 53.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Push the AEG-11 feat and docs/DUCK commits to `origin/main` | `main` | Push succeeds; working tree clean |
| P1 | Apply migration 0016 to the main local DB when local API use of parse is needed | `npm run db:migrate` | `db:status` shows 16 applied, 0 pending, 0 drift |
| P2 | Review and design a container sandbox runner with hard limits and egress policy | infrastructure + AEGIS | Untrusted file cannot exceed limits or reach the network |
| P2 | Continue remaining MVP gaps | project plan | Provider, email, publishing and hardening scopes confirmed before coding |

**Decision: CONTINUE.** AEG-11 delivers a bounded deterministic UTF-8 evidence parser in an in-process sandbox baseline, parse and analysis-list routes, integrity and readiness re-checks, immutable analysis rows and safe audit metadata. All 286 Node unit tests, the new scratch-DB integration test, the AEGIS regression test and the new static check pass. OS or container isolation, binary parsing, cross-evidence correlation, agent/report consumption, UI, main DB migration and malware execution remain deferred and recorded. No evidence was executed and no external call was made.

---

## 54. Phase 3 / AEG-12 Review — AEGIS Evidence Parser Container Sandbox Runner

| Field | Value |
|---|---|
| Review date | 2026-12-31 |
| Scope | Container sandbox runner for AEGIS evidence parsing, hard limits, egress policy, tests and docs |
| Feat commit | `2679a3f` |
| Source of truth | `SYNTRA_01` §8, §14; `SYNTRA_02` §4, §8, P7; `SYNTRA_03` §5 step 5; `SYNTRA_04` §8–§9, §12; ADR 0036, ADR 0037 |
| Decision | **CONTINUE** |

### 54.1 ON TRACK

| Item | Evidence | Result |
|---|---|---|
| Scope confirmed from plan and PDFs before coding | PDF 04 §8 requires isolated, short-lived environments with CPU, memory, disk, process, wall-clock and egress limits, non-root users, minimal mounts, no host socket or secret mounts, copied originals and environment removal; extracted with `pdftotext` | Pass |
| Container image built without network pull | `npm run sandbox:build` built `syntra-aegis-sandbox:local` from local `node:22-bookworm`; Dockerfile copies only parser and entry script as root-owned read-only files, `USER 1000:1000`, no package install | Pass |
| Egress policy and mount policy | `buildDockerArgs` sets `-i --network none`, no bind mount, no volume, no host socket, no env file; evidence is sent over stdin and results returned over stdout | Pass |
| Hard limits | `--cpus 0.5`, `--memory 128m`, `--memory-swap 128m`, `--pids-limit 32`, `--ulimit nofile=64:64`, `--read-only`, tmpfs `/tmp` with `noexec,nosuid,nodev,size=8m`, `--cap-drop ALL`, `no-new-privileges:true` | Pass |
| Host-side wall-clock and output guards | 5,000 ms default timeout (500–30,000 ms), 16,384-byte stdout cap, 4,096-byte stderr cap, kill and `docker rm -f` on timeout or overflow, JSON envelope and `resultSha256` validation | Pass |
| Parse route wired to container by default | `service.js` defaults to `createContainerEvidenceSandbox()`; `server.js` reads `AEGIS_SANDBOX_MODE`, `AEGIS_SANDBOX_IMAGE`, `AEGIS_SANDBOX_TIMEOUT_MS`; `inprocess` is an explicit diagnostic fallback | Pass |
| Error mapping and safe failures | `503 sandbox_unavailable`, `504 analysis_timeout`, `500 sandbox_failed`, `400 unsupported_evidence_format`; no stderr or evidence content is returned | Pass |
| Original evidence and analysis storage unchanged | `store-analysis.js` awaits the async runner inside the same readiness, authorization, SHA-256 and size check; no schema change and no write to `aegis_evidence` | Pass |
| Unit tests | `node --test apps/api/test/aegis-container-sandbox.test.js` 3 pass; full `npm test` 289 pass (contracts 38, database 13, shared-config 13, api 216, web 9), 0 fail | Pass |
| Live container integration test | `npm run test:integration:aegis-analysis` 1 pass on scratch DB through the default container runner: log, JSON and binary parse paths, permissions, immutable rows, audit metadata, revoked authorization and archived investigation | Pass |
| Static checks | `npm run verify:aegis-sandbox` PASSED; `npm run verify:aegis-analysis` still PASSED | Pass |
| Diff and documentation | `git diff --check` and cached check clean; architecture doc, ADR 0037, security baseline, runbook, README and env example updated | Pass |

### 54.2 MISSING / DEFERRED

| Gap | Why it remains | Next step | Blocks MVP? |
|---|---|---|---|
| Per-workspace container concurrency cap | HTTP rate limits exist, but the runner does not cap parallel containers | Add a workspace-scoped semaphore or queue budget in a later hardening pass | No |
| Smaller rootless or distroless image | Baseline uses local `node:22-bookworm` with a full Debian userland to stay offline and zero-budget | Evaluate a pinned slim/rootless image with local availability | No |
| Dedicated sandbox host | Current runner calls Docker from the API host; production needs a host with no DB or secret env and a restricted Docker interface | Add worker-side deployment design for production | No for local baseline |
| Egress allowlist proxy | Policy is fail-closed `--network none` only; no external query is needed for deterministic parsing | Add reviewed egress proxy only with an approved enrichment provider | No |
| Binary, archive, PCAP and large evidence parsing | Parser still accepts strict UTF-8 text up to 12,288 bytes; main DB migration 0016 was applied in the previous task | Add format-specific bounded parsers inside the container | No for UTF-8 baseline |
| Cross-evidence correlation, agent/report/UI use | AEG-11/AEG-12 results remain advisory and unconsumed | Wire bounded analysis references after review | No |
| Malware execution or detonation | Explicitly out of scope; no untrusted file is executed | Keep deferred until a stronger sandbox and authorization review exist | No |
| Live API restart with new code | Local API process was started before AEG-12; integration tests exercise the new service and container directly | Restart the local API before manual parse checks | No |

### 54.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Base image contains a full Debian userland | Medium | Dockerfile uses `node:22-bookworm` for offline zero-budget build | Read-only root, dropped caps, non-root user, no network and no mounts reduce exposure; smaller image deferred |
| Container runner depends on Docker on the API host | Medium | `container-sandbox.js` spawns the Docker CLI | Missing image or daemon returns `503 sandbox_unavailable`; production must move to a dedicated host |
| Host lock is held during container run | Low | `analyzeEvidenceTx` awaits the runner inside the transaction, up to the 5-second timeout | Short timeout and one row lock bound the wait; a later refactor can move the run outside the transaction |
| Parser output is still advisory and unverified | Low | `result.limitations` and architecture docs | Human review required; no agent or report consumes it yet |
| Local API may still run pre-AEG-12 code | Low | Local background API process predates this change | Restart the API before a manual route check; integration test covers the new path |

### 54.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Push the AEG-12 feat and docs/DUCK commits to `origin/main` | `main` | Push succeeds; working tree clean |
| P1 | Restart the local API before manual parse testing | local dev process | Parse route uses the container image and returns 201 |
| P2 | Add per-workspace concurrency budget and smaller rootless image | AEGIS sandbox | Two workspaces cannot exhaust host containers; image has minimal userland |
| P2 | Continue remaining MVP gaps | project plan | Provider, email, publishing and hardening scopes confirmed before coding |

**Decision: CONTINUE.** AEG-12 delivers a short-lived Docker sandbox runner for AEGIS evidence parsing with fail-closed network policy, no mounts or host socket, non-root user, read-only root, dropped capabilities, CPU, memory, process, file and wall-clock limits, host-side timeout and output validation, and unchanged evidence and audit boundaries. All 289 Node unit tests, the live scratch-DB integration test through the container runner, the new hardening check and the existing AEG-11 check pass. Concurrency budgets, a smaller rootless image, binary parsing, correlation, agent/report/UI use, dedicated production host and malware detonation remain deferred. No malware was executed and no external network call was made.

---

## 55. Phase 1 Review — Complete Local MVP and User Flows

| Field | Value |
|---|---|
| Review date | 2027-01-01 |
| Scope | P1-01 accounts, P1-02 management/workflow UI, P1-03 AEGIS evidence flow, P1-04 artifacts/reports/rework, P1-05 local checks |
| Commit | Single Phase 1 commit (this commit) |
| Source of truth | `SYNTRA_01` FR-01..FR-07, FR-14, FR-15, FR-17; `SYNTRA_02`..`SYNTRA_04`; ADR 0038; `docs/planning/REMAINING_WORK_PLAN.md` |
| Decision | **CONTINUE** |

### 55.1 ON TRACK

| Item | Evidence | Result |
|---|---|---|
| Account verification and recovery | `auth_tokens` migration 0017, hashed single-use tokens, `POST /api/auth/verify-email/request`, `/confirm`, `/password/forgot`, `/password/reset`, `PATCH /api/auth/me`, `GET/PATCH /api/auth/preferences`; unit and `test:integration:phase1` pass | Pass |
| Local delivery and fail-closed SMTP | `delivery.smtpEnabled` in auth/workspace services; local token only when SMTP disabled; `SMTP_ENABLED=true` returns `503 email_delivery_unconfigured`; tests cover both | Pass |
| Workspace invitations | `workspace_invitations`, create/list/revoke and `POST /api/invitations/accept` with email match, expiry, single use and revoked token rejection; `test:integration:phase1` passes | Pass |
| Management and workflow UI | `MembersPage`, `SettingsPage`, `AgentsPage`, `MemoryPage`, `WorkflowsPage` wired in `App.jsx` and `routes.js`; workflow plan/custom tasks/approval gate and `#/forgot`, `#/reset`; `web:build` and `verify:web` pass | Pass |
| AEGIS evidence flow | Verified download route with SHA-256/size check and `evidence.download` audit metadata; AEGIS UI parse/history/download; report includes bounded analysis metadata; `test:integration:aegis-analysis` passes | Pass |
| Artifacts and rework | Artifact upload/delete UI, manager delete route with audit and no automatic expiry (ADR 0038), report JSON export and GENESIS rework draft using normal workflow approval; `test:integration:phase1` passes | Pass |
| Boundaries | No raw evidence in audit/report/rework objective, no cross-workspace access, viewer read behavior preserved; no provider, SMTP or active security action enabled | Pass |
| Checks | `npm test` exit 0; `npm run web:build` exit 0; `npm run verify:web` PASSED; integration `auth`, `workspaces`, `agents`, `artifacts`, `workflows`, `aegis-analysis`, `phase1` exit 0; migration 0017 applied to main local DB (`17 applied, 0 pending`) | Pass |
| Post-push retest | Restarted API/runtime/web/worker served the new code; `npm run smoke:web` passed 21 checks, including settings/verification, invitations, agents, memory, workflows, artifact upload/delete, AEGIS parse/history/verified download/report export and logout/login restore | Pass |
| Documentation | ADR 0038, local-development runbook Phase 1 section, plan completion record, this review | Pass |

### 55.2 MISSING / DEFERRED

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Real SMTP delivery | Local mode returns tokens in responses; production email needs an adapter | Add SMTP adapter behind `SMTP_ENABLED=true` in Phase 4 | No |
| Google OAuth | FR-01 optional login method | Deferred by plan | No |
| Automatic artifact expiry | Retention period is not fixed by SRS | Decide policy in Phase 3 shared storage; current explicit manager delete is tested | No |
| Signed external report sharing | Not in local MVP scope | Defer with sharing design | No |

### 55.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Local token returned in API response | Medium | Local-only delivery path | Only when `SMTP_ENABLED=false`; documented local test path; never logged in audit metadata; real delivery deferred |
| Password reset revokes all sessions | Low | `resetPassword` revokes user sessions | Expected safety behavior; user logs in again |
| Invitation pending unique index blocks duplicate pending invite; revoke deletes row and allows re-invite | Low | Migration 0017 and `revokeInvitation` | Tested revoke/list path |
| AEGIS rework objective includes finding text from report | Low | `createRework` builds bounded text | Report is authorized read data; draft needs normal approval; no raw evidence content is included |
| UI pages needed browser retest | Medium | Initial checks were build/static only; post-push smoke found standalone `#/settings` route and label collisions | Fixed in retest-fix commit; 21-check browser smoke passes |
| Local API process may still run old code | Low | Source changed after previous server start | Restarted for post-push retest; live endpoints covered |

### 55.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Commit all Phase 1 changes once and push to `origin/main` | `main` | One commit contains code, migration, tests and docs; push succeeds |
| P0 | Retest Phase 1 after push | local API, web build/browser smoke, integration scripts | Completed: restarted API serves new routes; unit, integration, web build/check and 21-check browser smoke pass |
| P1 | Record standalone Settings route and label fixes found by retest | `routes.js`, `App.jsx`, `ArtifactsPage.jsx`, `WorkflowsPage.jsx`, `browser-smoke.mjs` | Follow-up retest-fix commit pushed; smoke passes |
| P2 | Continue Phase 2 provider evaluation | `docs/planning/REMAINING_WORK_PLAN.md` | Scope confirmed before coding; `LLM_ENABLED=false` default preserved |

**Decision: CONTINUE.** Phase 1 closes the local MVP user-flow gaps: local verification/recovery tokens, invitations, management pages, AEGIS verified evidence download/history/report metadata, artifact upload/delete with documented retention, report export and approved GENESIS rework draft. Unit tests, scratch-DB integration tests, web build and web policy checks pass. SMTP delivery, Google OAuth, automatic expiry, signed sharing and visual browser confirmation remain deferred or scheduled for the post-push retest.

---

## 56. Phase 2 Review — P2-01 LLM Provider Evaluation and Enablement

| Field | Value |
|---|---|
| Review date | 2027-01-01 |
| Scope | P2-01 LLM provider evaluation and enablement |
| Commit | Single Phase 2 / P2-01 commit (this commit) |
| Source of truth | `REMAINING_WORK_PLAN.md` P2-01; `SYNTRA_01` FR-16, NFR-07, §9; `SYNTRA_04` §4; ADR 0039 |
| Decision | **CONTINUE** |

### 56.1 ON TRACK

| Item | Evidence | Result |
|---|---|---|
| Provider contract and default off | `LLM_ENABLED=false`, empty keys and `LLM_FALLBACK_PROVIDER=none` in `.env.example`; fake-transport provider tests; `verify:llm` passes | Pass |
| Provider evaluation | `docs/architecture/llm-provider-evaluation.md` and ADR 0039 record criteria, options, honest no-key status and synthetic-only smoke procedure | Pass |
| Fallback policy | Optional separate provider base URL/model/key; fallback only for `provider_rate_limited`, `provider_timeout`, `provider_unavailable` and only when agent `allowedProviders` includes it; non-retryable errors do not fall back; tests cover success, denial, failure | Pass |
| Prompt/model version tags | `LLM_PROMPT_VERSION` default `gateway-v1`, `modelVersion` from served/selected model, migration `0018` adds columns; gateway and usage tests cover stored tags | Pass |
| Per-workflow cost budget and alerts | `LLM_WORKFLOW_COST_BUDGET_USD` default `0`; worker denies with `workflow_cost_budget_exceeded`; owners/admins get deduplicated warning/exceeded notifications; unit tests pass | Pass |
| Provider health check | Token-protected `GET /internal/llm/health` probes `/models`, returns `disabled`/`ok`/`unavailable` with safe codes and no secrets; tests pass | Pass |
| AEGIS provider boundary | Experimental `bansos` blocked for `division=aegis` with `aegis_provider_blocked` and no provider call; gateway and executor tests pass | Pass |
| Usage attribution and safety | `llm_usage` records workflow, prompt/model tags and fallback fields append-only; no prompt/key/response content; usage API exposes tags and optional cost budget status | Pass |
| Checks | Python 206 tests pass; `npm test` passes; `npm run verify:llm` PASSED; `npm run test:integration:usage` passes; `npm run web:build` and `npm run verify:web` pass; migration `0018` applied to main local DB (`18 applied, 0 pending`) | Pass |
| Documentation | ADR 0039, provider evaluation doc, updated LLM gateway doc and `.env.example`, this review | Pass |

### 56.2 MISSING / DEFERRED

| Missing item | Requirement / impact | Required action | Blocking? |
|---|---|---|---|
| Live provider run | No approved provider key is available; no real request was sent | Operator runs the synthetic-only smoke procedure in the provider evaluation doc when a key is approved | No |
| Provider terms and billing validation | Terms, retention, rate limits and real prices are not reviewed | Review before enabling in any shared environment | No |
| Provider billing reconciliation | Cost is estimated from configured per-1k prices | Add reconciliation if paid use is approved | No |
| Model quality comparison | Prompt/model tags exist, but no quality benchmark was run | Evaluate with synthetic tasks only after approval | No |

### 56.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| Fallback could increase spend if enabled | Medium | Opt-in fallback adapter | Default `none`; requires separate key/model, agent allowlist and workflow cost budget |
| Redaction is best-effort | Medium | Gateway redacts before provider call | Never send real evidence, secrets or private code to experimental provider; documented |
| Health probe needs network and key | Low | `/internal/llm/health` calls `/models` | Endpoint returns safe `unavailable`; disabled state needs no key |
| Experimental provider blocked only for AEGIS division | Medium | `division=aegis` gateway guard | Operators must use approved providers for non-AEGIS real work; default disabled |
| Usage rows have no retention job | Low | Append-only ledger | Retention policy deferred with reviewed migration/script |
| Local API/worker may run old code | Low | Source changed after earlier local processes started | Restart local API/worker/runtime for post-push smoke/retest |

### 56.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Commit all P2-01 changes once and push to `origin/main` | `main` | One commit contains code, migration, tests and docs; push succeeds |
| P0 | Retest after push | local runtime/API/worker and checks | Restart services, verify `/internal/llm/health` disabled without key, rerun focused checks |
| P1 | Run synthetic live smoke when an approved key exists | provider evaluation procedure | One safe usage row, health `ok`, no secrets or prompt text stored |
| P2 | Continue next Phase 2 scope from plan | `todo.md` / plan | Scope confirmed before coding |

---

## 58. Phase 2 Review — P2-02 Controlled GENESIS Tool Set

| Field | Value |
|---|---|
| Project | SYNTRA |
| Phase / milestone | Phase 2 / P2-02 — controlled GENESIS tool set |
| Review date | 2027-01-01 |
| Reviewed commit | this commit |
| Reviewer | Buffy (AI engineering agent) |
| Source-of-truth documents | `SYNTRA_01` v1.1 FR-04, FR-09, FR-10, FR-17, NFR-01, NFR-05, NFR-08; `SYNTRA_04` v1.1 §8, §9, §14; `docs/planning/REMAINING_WORK_PLAN.md`; ADR 0040 |
| Review status | Final |
| Scope note | P2-02 adds broker-managed GENESIS project file, terminal, Git and check tools with an isolated short-lived project sandbox. Workflow/agent automatic calls, project bootstrap, artifact capture and UI stay in P2-03. |

### 58.1 ON TRACK

| Requirement / scope item | Evidence (path, test, output, commit) | Result |
|---|---|---|
| Scope confirmed from plan and PDFs before coding | PDF 01 FR-04/FR-09/FR-10/NFR-01 and PDF 04 §8 isolation rules extracted with `pdftotext`; plan P2-02 scope and files checked | Pass |
| Project file list/read/write tools | `services/genesis-sandbox/project-ops.js`, `apps/api/src/tools/handlers.js` `genesis.project.file.*`; unit tests in `project-ops.test.js` and `project-tools.test.js`; real container smoke wrote, listed and read a synthetic file | Pass |
| Terminal tool with allowlist | `genesis.project.terminal.exec` allows only `node`, `npm`, `git`, safe args, no shell operators; `spawnSync` with `shell: false`; unit tests reject `curl`, `rm`, shell operators and subcommands; container smoke ran `node --version` | Pass |
| Git status/diff/commit tools | `genesis.project.git.status/diff/commit`; unit tests and container smoke observed status, diff, first commit hash and second commit behavior; commit message validation tested | Pass |
| Test, static and dependency check tools | `genesis.project.check.test/static/dependencies`; unit tests cover static pass/fail, dependency listing, lockfile detection, missing package/test; container smoke observed `check.test` pass (`node --version` script), `check.dependencies` and `check.static` | Pass |
| Path boundary and out-of-project denial | Relative path validation, component `lstat` symlink rejection, `realpath` check, root prefix check; unit tests reject `..`, absolute paths, backslashes and symlinks; unit and container smoke observed `path_outside_project`; broker maps it to `403` `DENIED` with audit row | Pass |
| Per-tool schema and limits | Handler schemas reject unknown keys and missing fields; read/write/list caps 8,192/8,192/200; command 200 chars and 20 args; output 8,192 chars; tool broker input/output/time limits unchanged; tests cover oversize read/write, command limits and output cap | Pass |
| Approval rule | Project handlers declare policy; write, terminal exec and Git commit require `requiresApproval: true` at registration (`400 invalid_requires_approval` otherwise); broker requires an `APPROVED` workflow approval; unit and scratch-DB integration tests cover missing/pending/approved paths | Pass |
| GENESIS division and project scope | Project handlers reject non-GENESIS registration (`400 invalid_division`); execute needs `projectId` in the same workspace, rejects missing/unknown project (`400 invalid_project`) and archived project (`409 project_archived`); unit and integration tests pass | Pass |
| Short-lived isolated sandbox | `services/genesis-sandbox/Dockerfile` minimal `node:22-bookworm`, non-root 1000, read-only scripts and writable `/workspace` owned by 1000; image built offline with `npm run sandbox:genesis:build` | Pass |
| Sandbox Docker policy | `buildProjectDockerArgs` sets `--network none`, `--cap-drop ALL`, `no-new-privileges`, `--read-only`, tmpfs `/tmp`, non-root, `--cpus 1`, `--memory 256m`, `--memory-swap 256m`, `--pids-limit 64`, `--ulimit nofile=128`, `--stop-timeout 1`, label and one `--mount type=volume,...,target=/workspace`; no host bind, env/env-file, privileged mode or host socket; unit and static checks pass | Pass |
| Host-side timeout, output cap and cleanup | `apps/api/src/sandbox/project-sandbox.js` enforces host timer (default 5,000 ms), kills child, runs `docker rm -f`, caps stdout/stderr, validates JSON envelope and SHA-256 result hash; fake-transport tests cover tamper, overflow, error, timeout and cleanup; real container smoke with a slow test returned `sandbox_timeout` and left no labelled container behind | Pass |
| Secret and host isolation | No env vars, secrets, host bind or socket are mounted; project operations use minimal env (`PATH`, `HOME=/tmp`, `LANG`, `LC_ALL`, `GIT_CONFIG_NOSYSTEM=1`); raw input is not stored; audit metadata has no input/output content; tests assert `secret-marker` is absent from audit and execution records | Pass |
| Project attribution and audit rows | Migration `0019_genesis_project_tools.sql` adds nullable `project_id` with workspace/project FK, GENESIS-only check and index; execution response includes `projectId`; audit `tool.execute` includes `projectId` only for project scoped calls; integration test checks DB row and audit metadata | Pass |
| Migration applied and idempotent | `npm run db:migrate` applied `0019_genesis_project_tools.sql`; `db:status` shows 19 applied, 0 pending, 0 drift; scratch-DB integration migration rerun applies nothing | Pass |
| Unit tests | `npm test` exit 0: 311 tests total (contracts 38, database 13, shared-config 13, API 237 with 1 Windows-only skip, web 10), 310 pass, 0 fail | Pass |
| Scratch-DB integration test | `npm run test:integration:tools`: 2 pass, 0 fail on `syntra_tools_test` (CORE-11 and P2-02 project boundary, approval, path denial, project attribution, audit) | Pass |
| Static checks and diff | `npm run verify:genesis-tools` PASSED; `npm run verify:tools` PASSED; `git diff --check` clean; no `.env`, secrets or generated artifacts staged | Pass |
| Documentation | `docs/architecture/genesis-tools.md`, ADR 0040, updated `tools.md`, runbook, security baseline, README, `.env.example`, DUCK section and review history | Pass |

### 58.2 MISSING / DEFERRED

| Gap | Why it remains | Next step | Blocks P2-02? |
|---|---|---|---|
| Workflow and agent runtime call project tools automatically | P2-02 delivers the broker-managed tool set; P2-03 wires the delivery flow | P2-03 | No |
| Project workspace bootstrap from blueprint and source artifact capture | P2-03 scope | P2-03 | No |
| Project tool UI | No page for project tool calls yet; reads use tool execution API | Add with P2-03 output view | No |
| Per-workspace container concurrency cap | No semaphore or queue budget around project sandbox runs | Add in hardening pass | No |
| Dedicated sandbox host and smaller rootless/distroless image | Baseline calls Docker CLI from API host and uses `node:22-bookworm` for offline zero-budget build | Deployment hardening | No |
| Named project volume retention and cleanup | Volumes persist until removed manually; smoke volumes were removed after tests | Add retention cleanup with project archive/delete work | No |
| Network egress allowlist | Policy is fixed `--network none`; no allowlist proxy exists | Add only with a reviewed provider need | No |
| Checked `check.test` in Windows local unit test | Windows npm shim is `.cmd`, so the local unit test skips actual npm run; real container (Linux) smoke observed `check.test` pass | Covered by Linux container smoke and CI Linux | No |

### 58.3 RISKS / DEVIATIONS

| Risk or deviation | Severity | Evidence | Mitigation / status |
|---|---|---|---|
| API host still invokes Docker CLI | Medium | `project-sandbox.js` spawns `docker` | Missing Docker/image returns `503 sandbox_unavailable`; production must move to dedicated sandbox host |
| Base image has full Debian userland (needed for offline git) | Medium | Dockerfile `node:22-bookworm`; local `git 2.39.5` observed | Read-only root, dropped caps, non-root, no network and single named volume reduce exposure; smaller image deferred |
| Tool timeout and sandbox timer race | Low | Broker timer uses `tool.timeout_ms`; runner timer uses aligned context timeout | Runner timeout is at or below tool timeout; real smoke killed slow test and cleaned container |
| Named volumes can accumulate | Low | One volume per workspace/project; smoke volumes removed manually | Retention cleanup is a P2-03/hardening action |
| Terminal allowlist still permits `npm`/`git` script execution inside sandbox | Medium | Package test script and git commit run in container with no network, non-root, no secrets | Intentional for P2-02 checks; untrusted code stays in sandbox and no host secret is mounted |
| Root `.env` local secrets untouched | Medium | Carried from earlier phases | Sandbox receives no env file or secret; local `.env` stays ignored |

### 58.4 NEXT ACTIONS

| Priority | Action | Target path / component | Acceptance criteria |
|---|---|---|---|
| P0 | Push P2-02 commit to `origin/main` and retest local health | `main`, local API | Push succeeds; working tree clean; API `/health` 200 |
| P1 | Start P2-03 real GENESIS delivery flow | `apps/api/src/workflows/`, `genesis/`, `artifacts/`, web | Synthetic project moves from approved blueprint to sandbox tools, artifacts and approvals |
| P1 | Add project volume cleanup on archive or retention job | sandbox/project volumes | Archived project volumes are removed by a checked job |
| P2 | Add per-workspace sandbox concurrency budget and smaller rootless image | `apps/api/src/sandbox/`, Dockerfile | Two workspaces cannot exhaust host containers; minimal image passes smoke |

### 58.5 Final Decision

**CONTINUE** — P2-02 meets its exit criteria for the controlled GENESIS tool set: broker-managed file, terminal, Git and check tools, enforced project and path boundaries, command allowlist, approval rules, project attribution and audit rows, and a short-lived isolated Docker sandbox with tested timeout, output cap and cleanup. Unit tests, scratch-DB integration, static checks, image build and real container smoke pass. Automatic workflow/agent use, project bootstrap/artifacts/UI, dedicated sandbox host and volume retention stay recorded as deferred. No critical or high-severity issue blocks P2-03.

---

## 59. Review History

Append a new entry for every major phase. Do not overwrite previous reviews.

| Date | Phase | Commit | Decision | Review record |
|---|---|---|---|---|
| 2027-01-01 | Phase 1 / P1 — complete local MVP and user flows | Phase 1 commit (this commit) | CONTINUE | Section 55 of this file |
| 2026-12-22 | Documentation bootstrap | `ca8a3a1` | CONTINUE | Initial review in this file |
| 2026-12-23 | P1 / CORE-01 — repository, docs baseline, shared .env loading | `83c8f6d` | CONTINUE | Section 8 of this file |
| 2026-12-23 | P1 / CORE-02 — local compose topology (postgres, redis, qdrant, object storage) | `285614b` | CONTINUE (runtime check passed) | Section 9 of this file |
| 2026-12-23 | P1 / CORE-03 — database architecture and data management | `1bbad3f` | CONTINUE | Section 10 of this file |
| 2026-12-23 | P1 / CORE-04 — authentication, sessions and user management | `fe0fb3b` | CONTINUE (FR-01 partial: email verification and recovery deferred) | Section 11 of this file |
| 2026-12-24 | P1 / CORE-05 — workspaces, memberships and roles | `394f09b` | CONTINUE (FR-02 partial: email invitations deferred) | Section 12 of this file |
| 2026-12-24 | P1 / CORE-06 — agent registry and agent contracts | `e3a11b7` | CONTINUE (FR-06 registry baseline; runtime and roster seeding deferred) | Section 13 of this file |
| 2026-12-24 | P1 / CORE-07 — agent runtime and background task infrastructure | `9de51fb` | CONTINUE (FR-08 enforced at runtime; LLM gateway, tools, sandbox and orchestration deferred) | Section 14 of this file |
| 2026-12-24 | P1 / CORE-08 — LLM Gateway, provider abstraction and usage management | `f52d385` | CONTINUE (gateway disabled by default; live provider evaluation, fallback, cost budgets and retention deferred) | Section 15 of this file |
| 2026-12-25 | P1 / CORE-09 — central orchestrator, workflow engine and memory | `258c81d` | CONTINUE (keyword memory baseline; vector memory, task-level approvals and cross-division workflows deferred) | Section 16 of this file |
| 2026-12-25 | P1 / CORE-10 — Command Center, observability, notifications and core integration | `7f470eb` | CONTINUE (API baseline; Command Center UI, realtime/outbound delivery, auto artifact transfer, cancel route, OpenTelemetry export and retention deferred) | Section 17 of this file |
| 2026-12-26 | P2 / GEN-01 — GENESIS foundation and project management | `ec97efd` | CONTINUE (project record, configuration and lifecycle baseline; requirements analysis, approval gates and project tools deferred) | Section 19 of this file |
| 2026-12-26 | P2 / GEN-02 — GENESIS Product Manager and Business Analyst agents | `3f202ea` | CONTINUE (role contracts, deterministic baseline and LLM path, roster install baseline; requirements review/approval, output persistence and live provider evaluation deferred) | Section 21 of this file |
| 2026-12-26 | P2 / GEN-03 — GENESIS requirements analysis, approval and versioning | `0eb4d77` | CONTINUE (versioned project requirements with review decisions, one approved version, database guards; execution gating, run-output capture, notifications and UI deferred) | Section 23 of this file |
| 2026-12-26 | P2 / GEN-04 — GENESIS System Architect and Database Architect agents and design proposals | `f2743bc` | CONTINUE (architect contracts, deterministic and LLM paths, roster expanded to four roles, versioned design proposals with review decisions and database guards; draft revise, run-output capture, notifications, execution gating and UI deferred) | Section 25 of this file |
| 2026-12-27 | P2 / GEN-05 — GENESIS Frontend Engineer agent | `d7913bb` | CONTINUE (frontend contract, deterministic and LLM role path, approved-design inputs, roster expanded to five roles, safe path rule; real file execution, persisted implementation versions, design gating, artifacts and UI deferred) | Section 26 of this file |
| 2026-12-27 | P2 / GEN-06 — GENESIS Backend Engineer agent | `cca627c` | CONTINUE (backend contract, deterministic and LLM role path, approved-design and entity inputs, roster expanded to six roles, safe path rule; real file execution, persisted implementation versions, design gating, artifacts and UI deferred) | Section 27 of this file |
| 2026-12-27 | P2 / GEN-07 — GENESIS AI Engineer and Data Engineer agents | `9e6aaca` | CONTINUE (AI and data contracts, deterministic and LLM role paths, design-summary inputs, roster expanded to eight roles, safe path rule; real file execution, persisted implementation versions, design gating, artifacts and UI deferred) | Section 28 of this file |
| 2026-12-27 | P2 / GEN-08 — GENESIS DevOps, Cloud and Security Engineer agents | `d6fa470` | CONTINUE (DevOps, cloud and security contracts, deterministic and LLM role paths, design-summary inputs, roster expanded to eleven roles, safe path rule; real CI/cloud/security execution, persisted implementation versions, cloud provisioning, security scanning, design gating, artifacts and UI deferred) | Section 29 of this file |
| 2026-12-27 | P2 / GEN-09 — GENESIS QA, Performance, Code Review and Documentation Engineer agents | `ef0cb71` | CONTINUE (QA, performance, code review and documentation contracts, deterministic and LLM role paths, design-summary inputs, roster expanded to fifteen roles, safe path rule; real test/load/analysis/publishing execution, persisted versions, design gating, artifacts and UI deferred) | Section 30 of this file |
| 2026-12-28 | P2 / GEN-10 — GENESIS planning gate, coordination, project and release roles | `80abad0` | CONTINUE (coordination, project and release contracts, deterministic and LLM role paths, roster expanded to eighteen roles, planning gate on approved requirements and designs at plan/start/approval, approved context inputs, GENESIS end-to-end integration; real scheduling, release/tag/deploy execution, persisted releases, artifacts and UI deferred; GENESIS baseline complete) | Section 31 of this file |
| 2026-12-28 | P3 / AEG-01 — AEGIS foundation and investigation management | `2824511` | CONTINUE (investigation record, incident type, owner and DRAFT->CONFIGURED->ACTIVE->ARCHIVED lifecycle; investigations permissions and AEGIS-only workflow link; authorization, scope, evidence ingestion, analysis gates, AEGIS roles, artifacts and UI deferred) | Section 32 of this file |
| 2026-12-28 | P3 / AEG-02 — AEGIS authorization, scope and evidence ingestion | `c27e2ea` | CONTINUE (scope assets/time range/exclusions, confirmation-based revocable authorization with scope-change clearing, bounded immutable evidence with SHA-256 and provenance, evidence scope checks, readiness and workflow gate on plan/start/approval; parsing, sandbox, downloads, AEGIS roles, artifacts and UI deferred) | Section 33 of this file |
| 2026-12-28 | P3 / AEG-03 — AEGIS Threat Intelligence and OSINT role agents | `2377599` | CONTINUE (Threat Intelligence and OSINT contracts, deterministic extractive baselines, schema-checked LLM paths with provider-empty policy, division-aware routing, `evidence.*` ignored, two-role AEGIS roster install with safe audit; remaining 13 roles, external providers/collection, evidence parsing/sandbox, dispatch gate, findings persistence, orchestration and UI deferred) | Section 34 of this file |
| 2026-12-29 | P3 / AEG-04 — AEGIS Network Monitoring and Log Analysis role agents | `3eb7dc8` | CONTINUE (Network Monitoring and Log Analysis contracts, deterministic extractive baselines, schema-checked LLM paths with provider-empty policy, division-aware routing for four roles, `evidence.*` ignored, four-role AEGIS roster install preserving existing agents; remaining 11 roles, live capture, log/evidence parsing, sandbox, dispatch gate, findings persistence, orchestration and UI deferred) | Section 35 of this file |
| 2026-12-29 | P3 / AEG-05 — AEGIS Anomaly Detection and Vulnerability Analysis role agents | `e85e18d` | CONTINUE (Anomaly Detection and Vulnerability Analysis contracts, deterministic extractive baselines, schema-checked LLM paths with provider-empty policy, division-aware routing for six roles, `evidence.*` ignored, six-role AEGIS roster install preserving existing agents; remaining 9 roles, statistical/live detection, scanning/active testing/asset discovery, external providers, evidence parsing/sandbox, dispatch gate, findings persistence, orchestration and UI deferred) | Section 36 of this file |
| 2026-12-29 | P3 / AEG-06 — AEGIS Incident Investigation and Digital Forensics role agents | `30ac158` | CONTINUE (Incident Investigator and Digital Forensics Agent contracts, deterministic extractive baselines, schema-checked LLM paths with provider-empty policy, division-aware routing for eight roles, `evidence.*` ignored, eight-role AEGIS roster install preserving existing agents; remaining 7 roles, evidence parsing/timeline reconstruction, forensic acquisition, controlled sandbox analysis, active actions, external providers, dispatch gate, findings persistence, orchestration and UI deferred) | Section 37 of this file |
| 2026-12-29 | P3 / AEG-07 — AEGIS Identity Security and Malware Analysis role agents | `a3ba338` | CONTINUE (Identity Security and Malware Analysis contracts, deterministic extractive baselines, schema-checked LLM paths with provider-empty policy, division-aware routing for ten roles, `evidence.*` ignored, ten-role AEGIS roster install preserving existing agents; remaining 5 roles, identity provider/access-log integration, malware execution/detonation, isolated sandbox analysis, active actions, external providers, dispatch gate, findings persistence, orchestration and UI deferred) | Section 38 of this file |
| 2026-12-29 | P3 / AEG-08 — AEGIS Risk Assessment and Compliance role agents | `79f0b47` | CONTINUE (Risk Assessment and Compliance contracts, deterministic extractive baselines, schema-checked LLM paths with provider-empty policy, division-aware routing for twelve roles, `evidence.*` ignored, twelve-role AEGIS roster install preserving existing agents; remaining 3 roles, quantitative risk scoring, evidence-to-control mapping, compliance audit, isolated sandbox analysis, active actions, external providers, dispatch gate, findings persistence, orchestration and UI deferred) | Section 39 of this file |
| 2026-12-29 | P3 / AEG-09 — AEGIS Security Director, Evidence Verification and Security Reporting role agents | `3dff6a3` | CONTINUE (three final role contracts, deterministic extractive baselines, schema-checked LLM paths with provider-empty policy, division-aware routing for fifteen roles, `evidence.*` ignored, fifteen-role AEGIS roster install preserving existing agents; full AEGIS role roster complete; investigation orchestration and aggregate reporting, task assignment, escalation routing, evidence hashing/verification, report publishing, isolated sandbox analysis, active actions, external providers, dispatch gate, findings persistence, Command Center linking and UI deferred) | Section 40 of this file |
| 2026-12-30 | P3 / AEG-10 — AEGIS Investigation Orchestration, Security Validation and Integration | `18e92ab` | CONTINUE (deterministic fifteen-role orchestration endpoint, dispatch-time AEGIS gate, bounded investigation metadata in task inputs, optional Command Center handoff investigation linking with readiness checks, read-only bounded aggregate investigation report with evidence metadata only; findings/report persistence, evidence parsing/hash verification, isolated sandbox, active actions, publishing, hard provider guard, mid-run revocation stop, UI, retention, migration 0013 on main DB and CI observation deferred) | Section 41 of this file |
| 2026-12-30 | P4 / P10 — Frontend Integration and Observability | `0d63919` | CONTINUE (React + Vite + Tailwind web client with same-origin local proxy, memory access token and HttpOnly refresh cookie; auth, workspaces, dashboard, Command Center, GENESIS, AEGIS, monitoring/audit/trace, notifications and usage views; 6 web unit tests, build and verify-web pass; signed-in browser smoke, separate-origin CORS/CSRF, Socket.IO, production hosting, member/settings/agent/memory/workflow UI, artifact download, report export, email/OAuth, accessibility and CI observation deferred) | Section 42 of this file |
| 2026-12-30 | P4 / P10 follow-up — Signed-In Frontend Runtime Smoke Test | `72c637f` | CONTINUE (live API, worker and Python runtime smoke with 76/76 request-shape checks; browser preview of dashboard, Command Center, GENESIS, AEGIS, monitoring, inbox and usage; AEGIS workflow plan gate review/approve/reject control added with a 7th web test; migrations 0012/0013 applied to main local DB; automated browser suite, realtime refresh, CORS/CSRF, production hosting, management UI, artifacts/export, accessibility audit and CI observation deferred) | Section 43 of this file |
| 2026-12-31 | P4 / P10 follow-up — automated browser smoke test | `cd0d831` | CONTINUE (headless Playwright smoke 13/13 checks pass against local API, worker and Python runtime; synthetic data only; CI run, realtime refresh, CORS/CSRF, production hosting, management UI and accessibility deferred) | Section 45 of this file |
| 2026-12-31 | P1 / CORE-11 — tool registry and controlled execution broker | `a482dec` | CONTINUE (workspace tool registry and broker, pure handler allowlist, role/division and agent allowlist checks, input/output/timeout bounds, workflow approval check, append-only execution records and audit rows without payload text; unit, route, verify-tools and live scratch-DB integration tests pass; agent tool calling, sandbox and real tools, versioning, idempotency, call budgets, approval binding, UI and main-DB migration deferred) | Section 47 of this file |
| 2026-12-31 | P1 / CORE-12 — workspace artifact service | `e976e1a` | CONTINUE (workspace artifact store with bounded immutable PostgreSQL bytea content, SHA-256, provenance links, division-aware permissions, metadata list/inspect, attachment download and audit rows without content; unit, route, verify-artifacts and live scratch-DB integration tests pass; MinIO/S3 storage, automatic role-output capture, tool-broker artifact writing, retention/delete, UI/export and main-DB migrations deferred) | Section 48 of this file |
| 2026-12-31 | P1 / CORE-13 — workflow artifact capture | `d187013` | CONTINUE (bounded JSON artifact for each succeeded workflow task and one workflow completion report inside the tick transaction, SHA-256 and provenance links, structured output omitted with a note when too large, duplicate checks; unit, verify-artifacts and live scratch-DB integration tests pass; standalone-run capture, large/binary outputs, object storage, retention, sandbox and web view deferred) | Section 49 of this file |
| 2026-12-31 | P4 / P10 follow-up — artifacts view and auto-refresh | `613c888` | CONTINUE (workspace artifacts page with filters and authenticated download, 5-second polling refresh in useAsyncData across data pages, 2 new web tests; build and verify-web pass; no backend change; live browser smoke, upload/delete, retention, realtime push and accessibility deferred) | Section 50 of this file |
| 2026-12-31 | P4 / P10 follow-up — artifacts view browser smoke check | `4ff80ce` | CONTINUE (smoke check lists captured artifacts, filters AEGIS reports, downloads the workflow report through the browser and checks the JSON; 14/14 checks pass against the local stack after stopping stale API/Vite processes; CI run, binary/large downloads and upload/delete UI deferred) | Section 52 of this file |
| 2026-12-31 | P1 / CORE-14 — local HTTP security guard | `ec81a3c` | CONTINUE (Origin allowlist check on state-changing requests, per-IP fixed-window rate limits with separate auth bucket, env overrides, unit tests, verify-security script and CI step; CORS headers, CSRF token, distributed limits, least-privilege DB role, secure cookie deployment and non-PostgreSQL backups deferred) | Section 51 of this file |
| 2026-12-31 | P3 / AEG-11 — AEGIS evidence parsing and sandbox baseline | `5499a7e` | CONTINUE (bounded deterministic UTF-8 parser behind parse and analyses routes, in-process analysis boundary with hard input, line, event, indicator, output and time limits, SHA-256 re-check, immutable analysis rows, safe audit metadata, unit and integration tests and static verify script; OS/container sandbox, binary/large parsing, correlation, agent/report use, UI, main DB migration and malware execution deferred) | Section 53 of this file |
| 2026-12-31 | P3 / AEG-12 — AEGIS evidence parser container sandbox runner | `2679a3f` | CONTINUE (short-lived Docker container by default with `--network none`, no mounts or host socket, non-root user, read-only root, dropped caps, CPU/memory/process/file/wall-clock limits, host-side timeout/cleanup and output/hash validation, same bounded parser and audit boundary; 289 unit tests, live scratch-DB integration through container, build and static checks pass; concurrency budget, smaller rootless image, dedicated production host, binary/large parsing, correlation, agent/report/UI use and malware detonation deferred) | Section 54 of this file |

| 2027-01-01 | P2 / P2-01 — LLM provider evaluation and enablement | this commit | CONTINUE (fallback policy, prompt/model version tags, per-workflow cost budget, quota/cost alerts, provider health endpoint, AEGIS bansos block, migration 0018 and provider evaluation docs; 206 Python tests, unit tests, verify-llm, usage integration, web build/verify pass; no live provider key or live run, synthetic-only smoke deferred) | Section 56 of this file |
| 2027-01-01 | P2 / P2-02 — controlled GENESIS tool set | this commit | CONTINUE (broker-managed project file, terminal, Git and check tools; project path boundary, command allowlist, approval rules, project attribution migration 0019 and audit rows; short-lived isolated Docker sandbox with `--network none`, non-root, read-only root, limits, timeout cleanup and output/hash checks; 311 unit tests, scratch-DB integration, static verify, offline image build and real container smoke pass; workflow/agent use, project bootstrap/artifacts/UI, dedicated sandbox host and volume cleanup deferred) | Section 58 of this file |

---

**Rule:** If implementation evidence is missing, mark the requirement as MISSING or unverified. Never convert an assumption into a pass.

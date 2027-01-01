# SYNTRA — Remaining Work Plan

| Field | Value |
|---|---|
| Status | Phase 1 implemented; DUCK review 55 CONTINUE |
| Date | 2027-01-01 |
| Current baseline | Local-first baseline through P10, AEG-12, CORE-14 and DUCK review 54 |
| Source of truth | `SYNTRA_01` FR-01..FR-17 and NFR-01..NFR-10; `SYNTRA_02`..`SYNTRA_04`; existing ADRs 0001..0037 |

## 1. Purpose

This plan closes the remaining gaps found in the application audit. It does not start implementation.

The current system already has a working local core: auth, workspaces, agent registry, runtime, LLM gateway scaffold, workflows, memory baseline, tools broker, artifacts, GENESIS baseline, AEGIS baseline, evidence parsing in a restricted container, web views, audit, usage and tests.

The remaining work is divided into four phases:

1. **Phase 1 — Complete the local MVP and user flows**
2. **Phase 2 — Real AI and GENESIS execution**
3. **Phase 3 — AEGIS depth and shared services**
4. **Phase 4 — Production hardening and deployment readiness**

## 2. Rules for every phase

- Confirm scope from the plan and PDFs before each subpart.
- Keep `LLM_ENABLED=false` and `SMTP_ENABLED=false` by default unless a subpart explicitly enables and tests the provider.
- Never send real AEGIS evidence, secrets or private code to the experimental LLM provider.
- Keep local-first and zero-budget defaults.
- Each subpart gets tests, a static check where useful, a feature commit, a DUCK review record and a push to `main`.
- Do not commit `.env`, secrets, `backups/`, `apps/web/dist/` or `node_modules/`.
- Do not claim a capability works unless a check observed it.
- Active testing, containment, remediation, malware detonation and production deploy need explicit human approval and a separate scoped review.

## 3. Dependency order

```text
Phase 1 local MVP
   |
   +--> Phase 2 real AI and GENESIS execution
   |        |
   |        +--> Phase 3 AEGIS depth and shared services
   |                 |
   +-----------------+--> Phase 4 production hardening and deployment
```

Phase 4 depends on Phases 1–3. Some Phase 4 controls (for example TLS design and least-privilege DB role) can be designed early, but they must not be marked complete before the services they protect exist.

---

## Phase 1 — Complete the Local MVP and User Flows

**Goal:** every existing local feature is reachable, safe and complete enough for a full local demo and user acceptance test. No real external provider is required.

### P1-01 Account completion: verification, recovery and invitations

| Item | Content |
|---|---|
| Requirements | FR-01, FR-02 |
| Scope | Email verification, password recovery, workspace email invitations, SMTP adapter with `SMTP_ENABLED=false` default, safe local test path, token expiry and single use, audit rows with no token or email in metadata |
| Files | `apps/api/src/auth/`, `apps/api/src/workspaces/`, contracts, migrations, API tests, web auth/workspace pages |
| Exit criteria | User can verify email, recover password and invite a member; disabled SMTP fails closed with safe code; tokens are hashed, expire and cannot be reused; unit and integration tests pass |
| Deferred | Google OAuth stays optional and deferred |

### P1-02 Management and workflow UI completion

| Item | Content |
|---|---|
| Requirements | FR-02, FR-06, FR-07, FR-15 |
| Scope | Workspace member and settings UI; agent registry register/version/status UI; memory read/write UI; workflow plan, custom task and workflow detail UI; settings and per-user preference baseline |
| Files | `apps/web/src/pages/`, `apps/web/src/lib/`, existing APIs, web tests |
| Exit criteria | Owner/admin can manage members and agents in the UI; users can view memory and workflow tasks; role checks stay on the API; build and web tests pass; browser smoke covers the new flows |
| Deferred | Full visual design system and non-essential preferences |

### P1-03 AEGIS evidence flow completion

| Item | Content |
|---|---|
| Requirements | FR-05, FR-14, FR-17 |
| Scope | Safe evidence download route with permission, size and audit rules; analysis history in the AEGIS page; bounded analysis summary and indicator metadata in the aggregate report; clear advisory and limitation labels; no raw evidence in audit rows or model prompts |
| Files | `apps/api/src/aegis/`, `apps/api/src/artifacts/`, `apps/web/src/pages/AegisPage.jsx`, tests |
| Exit criteria | Authorized user can download evidence through a checked route and audit row; AEGIS page shows analyses and report includes bounded analysis metadata; viewer gets read-only access; no content appears in audit rows |
| Deferred | Binary evidence parsing and malware execution |

### P1-04 Artifact and report completion

| Item | Content |
|---|---|
| Requirements | FR-14, FR-03 |
| Scope | Artifact upload UI, artifact delete/retention decision and job, workflow/task artifact history, report download/export as JSON or document, Command Center return of approved AEGIS findings to GENESIS as a reviewed rework flow |
| Files | `apps/api/src/artifacts/`, `apps/web/src/pages/ArtifactsPage.jsx`, `apps/api/src/commands/`, migrations if retention needs columns, tests |
| Exit criteria | User can upload and inspect artifacts subject to permission; retention rule is documented and tested; report can be exported; AEGIS findings can return to GENESIS only through an approved rework action; no cross-workspace access |
| Deferred | Signed external sharing links and automatic publication |

### P1-05 Local acceptance and documentation pass

| Item | Content |
|---|---|
| Scope | End-to-end synthetic local acceptance run for auth, workspaces, Command Center, GENESIS and AEGIS; update runbook, README status, security baseline and DUCK review; run all unit, integration, static and browser smoke checks |
| Exit criteria | One recorded synthetic run completes all main local flows; all checks pass; open gaps are listed honestly; DUCK decision is CONTINUE |

**Phase 1 completion gate:** no main local flow is API-only, no missing account recovery path, no missing safe evidence download, and the local acceptance run passes.

### Phase 1 completion record

| Item | Result |
|---|---|
| P1-01 | Migration 0017, hashed single-use auth/invitation tokens, local delivery mode, fail-closed `SMTP_ENABLED=true`, forgot/reset/verify pages, invitation accept and Settings verification flow |
| P1-02 | Members/invitations, account settings, agents, memory and workflows views; API-side role checks kept |
| P1-03 | Evidence download with integrity check and audit, parse/history UI, report analysis metadata and disclaimers |
| P1-04 | Artifact upload/delete UI, manager delete audit, documented retention rule, report JSON export and GENESIS rework draft action with normal approval gate |
| P1-05 | Unit tests, scratch-DB integration tests, web build, web policy check and static checks pass; restarted local runtime smoke check is part of the Phase 1 retest |
| Deferred | SMTP delivery, Google OAuth, automatic artifact expiry, signed external sharing, active security action and publication of reports |

---

## Phase 2 — Real AI and GENESIS Execution

**Goal:** replace deterministic-only role behavior with a reviewed model path and give GENESIS controlled file, terminal, Git and test tools. Keep AEGIS evidence away from the experimental provider.

### P2-01 LLM provider evaluation and enablement

| Item | Content |
|---|---|
| Requirements | FR-08, FR-16, FR-17, NFR-07, NFR-10 |
| Scope | Evaluate BANSOS.GRATIS or another approved provider for structured output, context limits, rate limits, token accounting, latency, privacy and terms; add provider adapter tests with fake transport first; add fallback policy, prompt/model version tags, per-workflow cost budget, quota alerts and provider health check; keep provider disabled by default |
| Files | `services/ai-runtime/app/llm/`, `apps/api/src/runs/`, `apps/api/src/usage/`, shared config, tests |
| Exit criteria | Provider contract tests pass with no live network by default; live smoke uses synthetic data only; `LLM_ENABLED=true` is an explicit opt-in; usage, cost and quota records include workflow attribution; failure and fallback paths are tested; no key or prompt leaks to logs, audit or web |
| Blocked rule | Real AEGIS evidence and private code are forbidden with an experimental provider |

### P2-02 Controlled GENESIS tool set

| Item | Content |
|---|---|
| Requirements | FR-04, FR-09, FR-10, NFR-01 |
| Scope | Add broker-managed project file read/list/write, terminal command, Git status/diff/commit and test/static/dependency check tools; each tool has schema, path boundary, input/output/size/time limits, allowlist, approval rule and audit row; run code and shell tools in a short-lived sandbox with no host socket, no secret mount and no network by default |
| Files | `apps/api/src/tools/`, `apps/api/src/jobs/`, sandbox image/runner, contracts, migrations if needed, tests |
| Exit criteria | Unauthorized, out-of-project and unapproved calls are denied and audited; allowed calls run only inside the project boundary and sandbox; timeout, output cap and cleanup tests pass; host files and secrets are not reachable |
| Deferred | Deployment and cloud-mutation tools |

### P2-03 Real GENESIS delivery flow

| Item | Content |
|---|---|
| Requirements | FR-04, FR-08, FR-11, FR-14 |
| Scope | Project workflow can create a real project workspace copy, write approved blueprint files through the broker, run tests and checks in the sandbox, capture test results and source files as artifacts, request approval for write/shell/commit/release actions and show generated output and blockers in the web UI |
| Files | `apps/api/src/workflows/`, `apps/api/src/genesis/`, `apps/api/src/artifacts/`, `apps/web/src/pages/GenesisPage.jsx`, tests |
| Exit criteria | A synthetic project moves from idea to approved requirements and designs, generates files, runs tests in the sandbox, captures code and test artifacts, and stops for approval before commit or deploy; failures show a safe reason and retry path |
| Deferred | Production deployment and external Git hosting |

### P2-04 Execution verification and recovery

| Item | Content |
|---|---|
| Requirements | FR-11, FR-12, NFR-02 |
| Scope | Validate each tool result and artifact reference, bind approval to the exact action and project, make tool execution idempotent where possible, resume after worker restart, cap retries and preserve checkpoints; add failure and restart integration tests |
| Exit criteria | Stuck or failed tool runs are bounded and recoverable; result schema and artifact references are checked; duplicate tool calls do not repeat a consequential action; restart test passes |

**Phase 2 completion gate:** one synthetic GENESIS project completes a reviewed blueprint-to-code-to-test flow with a real approved provider option and sandboxed tools. No untrusted code runs on the API host.

---

## Phase 3 — AEGIS Depth and Shared Services

**Goal:** deepen AEGIS analysis and connect the local infrastructure that already exists behind adapters. Keep all evidence isolated and all active actions out of scope unless separately approved.

### P3-01 Evidence parsing depth in the container sandbox

| Item | Content |
|---|---|
| Requirements | FR-05, NFR-01 |
| Scope | Streaming bounds for larger text/JSON/log evidence; bounded binary metadata extraction, archive listing and PCAP flow metadata inside the container; parser timeout, memory, process and output limits; no file execution or extraction to host; static malware triage metadata only unless a separate detonation review is approved |
| Files | `services/aegis-sandbox/`, `apps/api/src/aegis/`, parser tests, migration only if analysis shape changes |
| Exit criteria | Synthetic binary, archive and PCAP samples parse within limits; zip bombs, nested archives, malformed files and oversized input fail closed; no network, host write or secret access; container cleanup verified |
| Deferred | Malware execution and detonation (separate explicit review and human approval required) |

### P3-02 Correlation, enrichment and analysis consumption

| Item | Content |
|---|---|
| Requirements | FR-05, FR-15, NFR-10 |
| Scope | Correlate bounded indicators and events across evidence items in one investigation; add provider adapter interface for threat-intelligence/OSINT with allowlist, timeout, rate limit, cost limit, secret handling and fail-closed egress policy; mark external claims unconfirmed; let report and role agents consume bounded analysis metadata without raw content |
| Files | `apps/api/src/aegis/`, `services/ai-runtime/app/agents/`, `apps/api/src/commands/`, tests |
| Exit criteria | Multi-evidence synthetic case produces linked findings with provenance and limitations; provider calls use only synthetic data in tests; blocked or missing provider returns a safe code; no cross-workspace correlation; no raw evidence in prompts or audit |
| Deferred | Active scanning, asset discovery, containment and remediation |

### P3-03 Shared storage, memory and queue adapters

| Item | Content |
|---|---|
| Requirements | FR-14, FR-15, FR-12, NFR-10 |
| Scope | Add S3-compatible artifact storage adapter using MinIO/Silo with PostgreSQL metadata and hash checks; add Qdrant vector memory with mandatory workspace/division/workflow filters; add Redis-backed queue/cache or document and test why PostgreSQL remains the durable source; retention and purge jobs for artifacts, memory and audit; backup and restore for each store |
| Files | `apps/api/src/artifacts/`, `apps/api/src/memory/`, `apps/api/src/jobs/`, packages, migrations, runbooks, tests |
| Exit criteria | Artifact bytes work with object storage and fail safely when storage is down; semantic memory never crosses tenant/division/workflow boundaries; queue restart and lease tests pass; retention jobs delete only expired allowed data; backup restore drill passes |
| Deferred | Cloud managed services |

### P3-04 Realtime and observability completion

| Item | Content |
|---|---|
| Requirements | FR-13, NFR-05, NFR-09 |
| Scope | Socket.IO live workflow/task/agent/notification updates with auth and workspace subscription checks; OpenTelemetry traces and metrics behind `OTEL_ENABLED=false` default; correlation across HTTP, workflow, task, run and tool; local dashboard or metric read path; keep database as source of truth |
| Files | `apps/api/src/`, `apps/web/src/`, `infrastructure/observability/`, tests |
| Exit criteria | Browser updates after worker completion without manual refresh; a non-member cannot subscribe to another workspace; SSE/Socket tests pass; traces correlate one synthetic workflow end to end; telemetry stays off by default and sends no secrets or evidence |
| Deferred | External hosted observability vendor |

**Phase 3 completion gate:** rich synthetic AEGIS analysis works across multiple evidence items with provenance, shared services are behind tested adapters with isolation checks, and the UI updates in near real time.

---

## Phase 4 — Production Hardening and Deployment Readiness

**Goal:** finish P11 and P12. Make the system deployable under a reviewed security, reliability and operations baseline, or record an explicit local-only release decision.

### P4-01 Security hardening

| Item | Content |
|---|---|
| Requirements | NFR-01, FR-17 |
| Scope | TLS/HTTPS and secure cookies; separate-origin CORS and CSRF token; least-privilege database role and separate worker roles; production secret manager; full 60-item security constitution; dependency, secret and container image scans; threat model; request size, timeout and distributed rate limits; input and output review for all new tools |
| Files | `docs/security/`, `apps/api/src/security/`, infrastructure, CI, tests |
| Exit criteria | Origin, CSRF, TLS, cookie, role and secret checks pass; no secret in image, log or bundle; scans have no unapproved critical or high finding; security DUCK review passes |

### P4-02 Sandbox and worker isolation for deployment

| Item | Content |
|---|---|
| Requirements | NFR-01, NFR-03 |
| Scope | Move container runs to a dedicated sandbox host or worker with a restricted Docker interface; use a smaller rootless or distroless image; add per-workspace concurrency and queue budgets; enforce egress allowlist proxy only where a provider is explicitly allowed; redact sandbox logs; verify cleanup after crash |
| Files | `services/aegis-sandbox/`, `services/ai-runtime/`, new sandbox runner, deployment config, tests |
| Exit criteria | API host has no Docker socket exposure in deployment; sandbox cannot reach the internet unless policy allows a named target; two workspaces cannot exhaust host containers; cleanup works after forced kill and restart |

### P4-03 Reliability, cost and performance validation

| Item | Content |
|---|---|
| Requirements | NFR-02, NFR-06, NFR-07 |
| Scope | Backup and restore drill for PostgreSQL and object storage; retention and audit cleanup decision; SLO and alert thresholds; dead-letter recovery drill; failure injection for database, worker, runtime, sandbox and object storage; load test for API, queue and concurrent workflows; cost budget and quota alert test; worker scaling test for GENESIS and AEGIS pools |
| Files | runbooks, scripts, tests, observability config |
| Exit criteria | Restore and failure drills pass with measured recovery time; load targets are recorded and met or documented; queue backlog and dead-letter alerts work; cost and quota alerts work; no unbounded retry or container growth |

### P4-04 Deployment, release and final documentation

| Item | Content |
|---|---|
| Requirements | NFR-04, NFR-09, roadmap P11 and P12 |
| Scope | Container build and deployment configuration with local/self-hosted defaults; migration and rollback procedure; production-like env example with no secrets; CI runs full unit, integration, static and browser checks and a run is observed; accessibility and responsive audit; operator runbooks and user guide; final requirement traceability matrix and DUCK review |
| Files | `.github/workflows/ci.yml`, deployment files, `docs/runbooks/`, `docs/requirements/`, `docs/DUCK_REVIEW.md`, README |
| Exit criteria | CI run is observed and green; deployment and rollback are exercised in a test environment; accessibility and responsive checks are recorded; FR-01..FR-17 and NFR-01..NFR-10 each show pass, accepted limit or explicit deferral; final DUCK decision recorded |
| Deferred | Paid cloud hosting is optional and needs separate approval |

**Phase 4 completion gate:** the application has a reviewed deployment path, all requirement gaps are closed or explicitly accepted, and the final security and operations checks pass.

---

## 4. Requirement coverage map

| Phase | Main requirements covered |
|---|---|
| Phase 1 | FR-01, FR-02, FR-03, FR-05, FR-06, FR-07, FR-11, FR-13, FR-14, FR-15, FR-17 |
| Phase 2 | FR-04, FR-08, FR-09, FR-10, FR-11, FR-12, FR-16, NFR-01, NFR-02, NFR-07, NFR-10 |
| Phase 3 | FR-05, FR-12, FR-13, FR-14, FR-15, NFR-05, NFR-09, NFR-10 |
| Phase 4 | All FR and NFR through hardening, validation, CI, deployment and final review |

## 5. Explicitly not planned without a new decision

- Malware execution or detonation.
- Active scanning, asset discovery, containment or remediation.
- Automatic publishing of reports to external services.
- Sending real AEGIS evidence to an experimental model provider.
- Paid cloud services or AWS deployment by default.
- Google OAuth unless a later subpart chooses it.

## 6. First step when work starts

Start with **P1-01 Account completion** and **P1-02 Management and workflow UI completion** in parallel only if their files do not overlap. Confirm scope from `SYNTRA_01` FR-01/FR-02 and `SYNTRA_03` auth/workspace flow before coding. Do not start until the user approves this plan.

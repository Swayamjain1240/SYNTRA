# SYNTRA

> **One Intelligence. Multiple Divisions. Unlimited Possibilities.**

SYNTRA is a modular multi-agent AI platform designed to coordinate specialized autonomous workflows across **software engineering** and **defensive cybersecurity intelligence**. A shared control plane manages agents, workflows, tools, memory, approvals, and observability.

> **Project status:** Early-stage development / architecture baseline. The capabilities below describe the intended system; they are not claims that the features are already implemented or production-ready.

## Table of Contents

- [Vision](#vision)
- [The Three Core Parts](#the-three-core-parts)
- [How It Works](#how-it-works)
- [Architecture](#architecture)
- [Technology Direction](#technology-direction)
- [Security and Responsible Use](#security-and-responsible-use)
- [Roadmap](#roadmap)
- [Repository Structure](#repository-structure)
- [Documentation](#documentation)
- [Engineering Principles](#engineering-principles)

## Vision

SYNTRA aims to turn complex goals into coordinated, verifiable work. Rather than relying on one general-purpose agent, it uses specialized agents with bounded responsibilities, structured task handoffs, shared platform services, and human approval at consequential decision points.

## The Three Core Parts

### 1. GENESIS — Autonomous Software Engineering

GENESIS is intended to take an approved software idea through a structured engineering lifecycle.

**Planned capabilities**
- Requirements analysis and acceptance criteria.
- System architecture and database design.
- Frontend, backend, AI, and data engineering.
- DevOps and deployment preparation.
- Testing, security review, performance analysis, and code review.
- Technical documentation and release preparation.

**Expected deliverables:** source code, architecture documents, database designs, API specifications, tests, review findings, and deployment guidance. Production deployment requires user approval.

### 2. AEGIS — Defensive Cybersecurity Intelligence

AEGIS is intended to support authorized security operations and evidence-led investigations.

**Planned capabilities**
- Threat intelligence and OSINT enrichment.
- Network telemetry and log analysis.
- Anomaly and vulnerability analysis.
- Incident investigation and digital forensics.
- Identity security, risk, and compliance analysis.
- Evidence verification and security reporting.

**Expected deliverables:** investigation summaries, evidence references, confidence and limitations, risk assessments, and remediation recommendations.

AEGIS is designed for defensive and explicitly authorized work. Active testing, containment, remediation, and other consequential actions must remain within an approved scope and require appropriate human authorization.

### 3. SYNTRA CORE — Central Intelligence and Orchestration

SYNTRA CORE is the shared platform layer that coordinates both divisions. It is not a third specialist team competing with GENESIS or AEGIS; it provides the common services they depend on.

**Planned capabilities**
- Command Center and workflow control.
- Central orchestrator and workflow/task engine.
- Agent registry, lifecycle, and capability discovery.
- LLM gateway and provider adapters.
- Shared memory with workspace and division boundaries.
- Tool registry, permission checks, and execution broker.
- Users, authentication, workspaces, roles, and authorization.
- Human approval workflows.
- Artifact and storage services.
- Background jobs, retries, checkpoints, and recovery.
- Audit logs, monitoring, usage tracking, and notifications.

## How It Works

1. A user submits an objective, constraints, and relevant context.
2. CORE validates access and determines which division or agents are eligible.
3. The orchestrator decomposes the objective into structured tasks and dependencies.
4. Specialized agents execute permitted tasks through approved tools and isolated runtimes.
5. Results are validated against evidence and acceptance criteria.
6. CORE presents progress, tool activity, blockers, and deliverables.
7. The user reviews results and approves consequential next actions.

**Example — Build and assess an application:** CORE coordinates GENESIS to design, build, and test an application. After the user approves a defined assessment scope, AEGIS performs permitted defensive analysis. CORE consolidates the engineering deliverables and security findings.

## Architecture

The following is the intended logical architecture, not a claim that every component is implemented.

```text
                         USER
                          |
                   SYNTRA COMMAND CENTER
                          |
                     SYNTRA CORE
       +------------------+-------------------+
       |                  |                   |
  Orchestrator       LLM Gateway         Shared Services
       |             Provider Adapters   Auth / Memory
       |                                 Tools / Artifacts
       |                                 Approvals / Audit
       |
       +----------------------+----------------------+
       |                                             |
    GENESIS                                         AEGIS
 Software Engineering                    Defensive Cyber Intelligence
       |                                             |
 Requirements, design,                    Telemetry, logs, evidence,
 implementation, testing,                 threat analysis, investigation,
 review and release                       risk and reporting
       |                                             |
       +----------------------+----------------------+
                              |
                     Verified Deliverables
```

### Architectural principles

- Keep division-specific execution isolated while reusing CORE services.
- Use versioned, structured task and result contracts between agents.
- Run long-running work asynchronously with durable job state.
- Apply bounded retries, timeouts, checkpoints, and idempotency.
- Treat PostgreSQL as the source of truth for durable application state.
- Keep provider-specific LLM details behind a centralized gateway.
- Enforce workspace, project, division, and investigation access boundaries.
- Execute generated code and tools in constrained, isolated environments.
- Expose progress, tool activity, approvals, and results without exposing private model reasoning.

## Technology Direction

The initial development target is **local-first and zero-budget**. Cloud deployment is deferred until there is a clear need and funding.

| Layer | Initial direction |
|---|---|
| Frontend | React + Vite |
| Application backend | Node.js + Express (JavaScript) |
| AI runtime | Python + FastAPI |
| Database | PostgreSQL 16; SQL migrations + `pg` driver (ORM deferred — ADR 0003) |
| Authentication | Argon2id passwords; short JWT access token + rotating refresh cookie; workspace roles (ADR 0004, ADR 0005) |
| Agent registry | Workspace-scoped agent versions, lifecycle and permission profiles; versioned contracts in `@syntra/contracts` (ADR 0006) |
| Agent runtime and jobs | Python FastAPI runtime with contract enforcement; PostgreSQL durable job queue with Node worker (ADR 0007) |
| Tool registry and broker | Workspace-scoped tool definitions with handler allowlist, agent allowlist checks, bounded input/output/timeout, workflow approval check, append-only execution records and audit rows (ADR 0032) |
| Artifact service | Workspace-scoped immutable artifacts for code, reports, documents and evidence references with bounded PostgreSQL bytea content, SHA-256, provenance links, division-aware permission checks, metadata list/inspect, attachment download and audit rows (ADR 0033) |
| Workflow artifact capture | Completed workflow task results and one workflow completion report are stored as bounded JSON artifacts in the workflow tick transaction, with optional structured output, safe omission notes and duplicate protection (ADR 0034) |
| LLM gateway and usage | OpenAI-compatible provider adapter behind the Python gateway; allowlist, redaction, ceilings, bounded retry; append-only usage ledger and quota API (ADR 0008) |
| Orchestrator and memory | Deterministic task planner and durable workflow engine in the Node worker; plan approval gate, DAG dependencies, checkpoints, retries; PostgreSQL scoped memory with keyword search (ADR 0009) |
| Command Center, observability and notifications | Deterministic objective classifier, division-linked workflows with approved AEGIS handoff; observability overview, audit reads and correlation traces; in-app deduplicated notifications (ADR 0010) |
| Web frontend and observability integration | React + Vite + Tailwind client for auth, workspaces, Command Center, GENESIS, AEGIS, monitoring/audit/trace, notifications, usage and artifacts views with 5-second polling refresh; access token in memory, refresh cookie same-origin via local proxy; no secret or provider call in the browser bundle (ADR 0031) |
| AEGIS foundation and investigation management | Workspace-scoped investigation record with owner, incident type, `DRAFT -> CONFIGURED -> ACTIVE -> ARCHIVED` lifecycle, archive, and an `ACTIVE` investigation link on AEGIS workflows (ADR 0021) |
| AEGIS authorization, scope and evidence ingestion | Scope assets/time range/exclusions, confirmation-based revocable authorization, immutable bounded evidence with SHA-256 and provenance, readiness detail and a workflow gate on plan/start/approval (ADR 0022) |
| AEGIS role agents | Threat Intelligence, OSINT, Network Monitoring, Log Analysis, Anomaly Detection, Vulnerability Analysis, Incident Investigator, Digital Forensics Agent, Identity Security Agent, Malware Analysis Agent, Risk Assessment Agent, Compliance Agent, Security Director, Evidence Verification Agent and Security Reporting Agent role contracts, deterministic extractive baselines, schema-checked LLM paths through the gateway, division-aware routing, and an idempotent fifteen-role AEGIS roster install (ADR 0023, ADR 0024, ADR 0025, ADR 0026, ADR 0027, ADR 0028, ADR 0029) |
| GENESIS foundation and projects | GENESIS project record with objective, stack preferences, constraints and lifecycle `DRAFT -> CONFIGURED -> ACTIVE -> ARCHIVED`; GENESIS-only permissions; workflow project link (ADR 0011) |
| GENESIS role agents | Product Manager product brief and Business Analyst requirements baseline with schema-checked role outputs; deterministic baseline by default, LLM path through the gateway when enabled; idempotent GENESIS roster install (ADR 0012) |
| GENESIS requirements | Versioned per-project requirements: deterministic analysis or GEN-02 role outputs, draft edits, submit, approve or reject with actor and timestamp, revise, supersede, one approved version per project, immutable history (ADR 0013) |
| GENESIS design proposals | System Architect and Database Architect GENESIS role agents with `architecture-proposal` and `database-proposal` contracts; versioned per-project design proposals tied to the approved requirements, submit, approve or reject, supersede, one approved version per kind, immutable history (ADR 0014) |
| GENESIS engineering role agents | Frontend, Backend, AI, Data, DevOps, Cloud, Security, QA, Performance, Code Review and Documentation Engineer roles with schema-checked blueprints; deterministic baseline by default, LLM path through the gateway; part of the eighteen-role GENESIS roster install (ADR 0015, ADR 0016, ADR 0017, ADR 0018, ADR 0019) |
| GENESIS planning gate and coordination roles | CEO / Organizational Coordinator, Project Manager and Release Manager role agents with `coordination-brief`, `project-plan` and `release-plan` contracts; project-linked GENESIS workflows plan, start and pass an approved plan only with an approved requirement and approved architecture and database designs; approved context is passed to task inputs (ADR 0020) |
| Cache / job coordination | Redis |
| Vector database | Qdrant |
| Local object storage | MinIO (S3-compatible) |
| Real-time updates | Socket.IO |
| Containers | Docker + Docker Compose |
| CI | GitHub Actions |
| Observability | OpenTelemetry; dashboards can be added as the system matures |

These are architecture decisions and intended integrations. Exact versions, libraries, and service boundaries should be recorded as implementation work is approved.

### LLM provider strategy

The initial provider experiment is **BANSOS.GRATIS** through an OpenAI-compatible API adapter and the centralized LLM Gateway. Compatibility, model availability, quotas, privacy, retention, reliability, structured output, tool calling, and rate limits must be tested before the provider is trusted.

This provider is experimental. Do not send secrets, private repositories, personal or confidential data, or real AEGIS investigation evidence to it. Provider credentials must remain server-side and outside source control, frontend bundles, prompts, and logs. Rotate any credential that has been exposed.

No paid API or cloud service is required for the initial local development baseline. Provider and infrastructure choices may change after documented evaluation.

## Security and Responsible Use

Security is a system requirement, not a later add-on.

- Authenticate users and authorize every protected resource.
- Apply least privilege to agents, tools, workspaces, and stored artifacts.
- Keep secrets out of source control, frontend bundles, prompts, and logs.
- Validate tool inputs and outputs against explicit schemas.
- Use tool allowlists and defend against prompt-injection attempts.
- Isolate code execution; do not expose the host Docker socket or mount secrets into untrusted jobs.
- Apply resource, time, and network-egress limits to execution sandboxes.
- Maintain audit trails for sensitive operations and approval decisions.
- Require explicit authorization and scope for AEGIS assessments.
- Require human approval for production deployment, active testing, containment, remediation, and other consequential actions.

## Roadmap

The implementation sequence builds shared foundations first, then delivers each division in testable vertical slices.

| Stage | Focus |
|---|---|
| P0 | Requirements, system design, and architecture baseline |
| P1 | Repository, development environment, and local infrastructure |
| P2 | Authentication, authorization, and workspace foundations |
| P3 | Core data models, APIs, and shared backend services |
| P4 | Agent registry and isolated agent runtime |
| P5 | LLM Gateway and provider evaluation |
| P6 | Orchestration, durable jobs, and workflow execution |
| P7 | GENESIS vertical slice |
| P8 | AEGIS defensive-investigation vertical slice |
| P9 | Cross-division workflows and Command Center |
| P10 | Frontend integration and observability (web baseline integrated; observability API from CORE-10) |
| P11 | Security, reliability, and performance validation |
| P12 | Deployment readiness and final documentation |

A roadmap stage is not complete merely because code exists. Its requirements, tests, security implications, and outstanding risks must be reviewed.

## Repository Structure

```text
SYNTRA/
├── .env                        # Local config and secrets; never committed
├── .env.example                # Safe template; committed
├── package.json                # npm workspaces root
├── docs/
│   ├── DUCK_REVIEW.md          # Phase-gate reviews
│   ├── architecture/           # Architecture summaries
│   ├── decisions/              # ADRs
│   ├── requirements/           # Source document index
│   ├── runbooks/               # Local development and operations
│   ├── security/               # Security baseline
│   └── source/                 # Approved v1.1 PDFs
├── apps/
│   ├── api/                    # Node.js + Express API (health, auth, workspaces, agents, runs, usage, workflows, memory, commands, GENESIS projects, roster, requirements, designs, notifications, observability) + worker
│   └── web/                    # React + Vite + Tailwind web client (P10 baseline)
├── services/
│   └── ai-runtime/             # Python + FastAPI runtime (contract checks, base executor, GENESIS role agents, LLM Gateway)
├── packages/
│   ├── shared-config/          # Root .env loading and typed config
│   └── contracts/              # Versioned agent contracts (CORE-06)
├── infrastructure/
│   ├── docker/                 # Compose files (planned)
│   ├── scripts/                # verify-env.sh and tools
│   └── observability/          # Telemetry (planned)
├── tests/                      # integration, e2e, security (planned)
└── .github/workflows/          # CI
```

Status: Phase 4 / P10 (web frontend integration and observability baseline; GENESIS baseline complete; CORE baseline complete including the CORE-11 tool registry and execution broker with pure local handlers, allowlist checks, bounds, approval check, execution records and audit rows, the CORE-12 workspace artifact service with bounded immutable content, SHA-256, provenance links, division-aware permissions, download and audit rows, and CORE-13 workflow artifact capture of completed task results and workflow reports; AEGIS baseline complete including scope, authorization, evidence, full fifteen role agents, investigation orchestration, dispatch-time validation, Command Center linking and aggregate report). `packages/shared-config`, `packages/database`, `packages/contracts`, the `apps/api` server with health, auth, workspace, agent registry, tool registry and execution broker, run, usage, workflow, memory, command, GENESIS project, roster, requirements and designs, AEGIS investigation, AEGIS roster install, notification and observability routes, the background job worker with workflow ticks and notifications, the `ai-runtime` FastAPI runtime with contract checks, a base executor, GENESIS Product Manager, Business Analyst, System Architect, Database Architect, Frontend Engineer, Backend Engineer, AI Engineer, Data Engineer, DevOps Engineer, Cloud Engineer, Security Engineer, QA Engineer, Performance Engineer, Code Reviewer, Documentation Engineer, CEO / Organizational Coordinator, Project Manager and Release Manager role agents and the optional LLM Gateway, the eighteen-role GENESIS roster install, the GENESIS planning gate on approved requirements and approved architecture and database designs, approved context inputs in project workflow tasks, AEGIS investigation management with an active-investigation workflow link, AEGIS scope, confirmation-based authorization, bounded evidence ingestion with provenance and SHA-256, the AEGIS investigation workflow gate, the AEGIS investigation orchestration endpoint, dispatch-time AEGIS gate, bounded investigation task metadata, Command Center handoff investigation linking and the aggregate investigation report, and the AEGIS Threat Intelligence, OSINT, Network Monitoring, Log Analysis, Anomaly Detection, Vulnerability Analysis, Incident Investigator, Digital Forensics Agent, Identity Security Agent, Malware Analysis Agent, Risk Assessment Agent, Compliance Agent, Security Director, Evidence Verification Agent and Security Reporting Agent role contracts, deterministic/LLM role paths and fifteen-role roster install have code, and the local Compose stack has code. Everything else is a placeholder. Email verification, password recovery, Google OAuth, email workspace invitations, live provider evaluation, sandboxed shell/Git/file tools, external tool integrations, agent tool calling, tool versioning, idempotency and call budgets, sandbox isolation, semantic vector memory, outbound notification delivery, OpenTelemetry export, AEGIS evidence download, binary parsing and malware detonation (AEG-11 adds bounded UTF-8 evidence parsing; AEG-12 runs it in a restricted short-lived Docker container), persisted release records, real delivery execution, MinIO/S3 artifact storage, standalone-run capture, report publishing, Socket.IO live push, separate-origin CORS/CSRF, production web hosting and web views beyond the P10 baseline are not built yet. `LLM_ENABLED=false` by default so no external model call happens (ADR 0004, ADR 0005, ADR 0006, ADR 0007, ADR 0008, ADR 0009, ADR 0010, ADR 0011, ADR 0012, ADR 0013, ADR 0014, ADR 0015, ADR 0016, ADR 0017, ADR 0018, ADR 0019, ADR 0020, ADR 0021, ADR 0022, ADR 0023, ADR 0024, ADR 0025, ADR 0026, ADR 0027, ADR 0028, ADR 0029, ADR 0030, ADR 0031, ADR 0032, ADR 0033, ADR 0034).

## Documentation

- [DUCK Review](docs/DUCK_REVIEW.md) — phase-gate review process, checklist, and review history.
- [Local Development Runbook](docs/runbooks/local-development.md) — setup, `.env` loading, checks.
- [Security Baseline](docs/security/SECURITY_BASELINE.md) — rules that apply now.
- [Architecture Overview](docs/architecture/overview.md) — component summary.
- [ADR 0001](docs/decisions/0001-repository-layout-and-environment.md) — layout, roadmap labels, `.env` policy.
- [ADR 0002](docs/decisions/0002-compose-topology-and-s3-image.md) — Compose topology and S3 image (Silo).
- [ADR 0003](docs/decisions/0003-database-architecture-and-sql-migrations.md) — database architecture and SQL migrations.
- [ADR 0004](docs/decisions/0004-authentication-and-sessions.md) — authentication, password hashing and session rotation.
- [Authentication and Sessions](docs/architecture/authentication.md) — auth endpoints, tokens, session model.
- [ADR 0005](docs/decisions/0005-workspace-memberships-and-role-authorization.md) — workspace memberships and role authorization.
- [Workspaces and Roles](docs/architecture/workspaces.md) — workspace endpoints, role matrix, membership checks.
- [ADR 0006](docs/decisions/0006-agent-registry-and-contracts.md) — agent registry and versioned agent contracts.
- [Agent Registry](docs/architecture/agent-registry.md) — agent endpoints, lifecycle states, permission profiles.
- [Agent Contracts](docs/architecture/agent-contracts.md) — task, result and permission-profile schemas and validation.
- [ADR 0007](docs/decisions/0007-agent-runtime-and-background-jobs.md) — agent runtime, durable background jobs and contract enforcement.
- [Agent Runtime](docs/architecture/agent-runtime.md) — run endpoints, states, runtime endpoint, error codes.
- [Background Jobs](docs/architecture/background-jobs.md) — durable queue, leases, retries, dead-letter, worker.
- [ADR 0008](docs/decisions/0008-llm-gateway-and-usage.md) — LLM Gateway, provider abstraction and usage management.
- [LLM Gateway](docs/architecture/llm-gateway.md) — provider adapter, policy, redaction, ceilings, retries, errors.
- [LLM Usage](docs/architecture/usage.md) — append-only usage ledger, quota rules and usage endpoint.
- [ADR 0009](docs/decisions/0009-orchestrator-workflow-engine-and-memory.md) — orchestrator, workflow engine and scoped memory.
- [Orchestrator and Workflow Engine](docs/architecture/orchestrator.md) — planner, workflow endpoints, approval gate, ticks, checkpoints, retries.
- [Scoped Memory](docs/architecture/memory.md) — memory scope, division policy, expiry, keyword search, engine injection.
- [ADR 0010](docs/decisions/0010-command-center-observability-notifications.md) — Command Center, observability and in-app notifications.
- [Command Center](docs/architecture/command-center.md) — objective classification, division-linked plans, AEGIS handoff gates, consolidated results.
- [Observability](docs/architecture/observability.md) — workspace overview, audit queries, correlation traces, request metrics.
- [Notifications](docs/architecture/notifications.md) — in-app notification kinds, dedupe, recipients, quota alerts.
- [ADR 0011](docs/decisions/0011-genesis-foundation-project-management.md) — GENESIS foundation and project management.
- [GENESIS Projects](docs/architecture/genesis-projects.md) — GENESIS project endpoints, lifecycle, roles, workflow project link.
- [ADR 0012](docs/decisions/0012-genesis-product-business-analyst-agents.md) — GENESIS Product Manager and Business Analyst agents.
- [GENESIS Role Agents](docs/architecture/genesis-agents.md) — role contracts, roster install, deterministic baseline, LLM path.
- [ADR 0013](docs/decisions/0013-genesis-requirements-approval-workflow.md) — GENESIS requirements analysis, approval and versioning.
- [GENESIS Requirements](docs/architecture/genesis-requirements.md) — requirement versions, analysis inputs, review decisions, supersede rules, database guards.
- [ADR 0014](docs/decisions/0014-genesis-architecture-database-design.md) — GENESIS System Architect and Database Architect agents and design proposals.
- [GENESIS Design Proposals](docs/architecture/genesis-designs.md) — architect role contracts, design versions, review decisions, supersede rules, database guards.
- [ADR 0015](docs/decisions/0015-genesis-frontend-engineer-agent.md) — GENESIS Frontend Engineer agent.
- [GENESIS Frontend Engineer](docs/architecture/genesis-frontend.md) — frontend role contract, inputs, deterministic baseline, LLM path, roster install.
- [ADR 0016](docs/decisions/0016-genesis-backend-engineer-agent.md) — GENESIS Backend Engineer agent.
- [GENESIS Backend Engineer](docs/architecture/genesis-backend.md) — backend role contract, inputs, deterministic baseline, LLM path, roster install.
- [ADR 0017](docs/decisions/0017-genesis-ai-data-engineer-agents.md) — GENESIS AI Engineer and Data Engineer agents.
- [GENESIS AI Engineer and Data Engineer](docs/architecture/genesis-ai-data.md) — AI and data role contracts, inputs, deterministic baselines, LLM path, roster install.
- [ADR 0018](docs/decisions/0018-genesis-devops-cloud-security-engineers.md) — GENESIS DevOps, Cloud and Security Engineer agents.
- [ADR 0019](docs/decisions/0019-genesis-qa-performance-code-review-documentation.md) — GENESIS QA, Performance, Code Review and Documentation Engineer agents.
- [ADR 0020](docs/decisions/0020-genesis-planning-gate-roles-and-integration.md) — GENESIS planning gate, coordination, project and release roles.
- [GENESIS Planning Gate and Release Roles](docs/architecture/genesis-planning-release.md) — GENESIS planning gate, approved context inputs, CEO, project and release roles, GENESIS end-to-end integration.
- [GENESIS DevOps, Cloud and Security Engineers](docs/architecture/genesis-devops-cloud-security.md) — DevOps, cloud and security role contracts, inputs, deterministic baselines, LLM path, roster install.
- [ADR 0021](docs/decisions/0021-aegis-foundation-investigation-management.md) — AEGIS foundation and investigation management.
- [AEGIS Investigations](docs/architecture/aegis-investigations.md) — investigation endpoints, lifecycle, roles, workflow link.
- [ADR 0022](docs/decisions/0022-aegis-authorization-scope-evidence.md) — AEGIS authorization, scope and evidence ingestion.
- [AEGIS Scope and Evidence](docs/architecture/aegis-scope-evidence.md) — scope, authorization, bounded evidence and workflow gate.
- [ADR 0023](docs/decisions/0023-aegis-threat-intelligence-osint-agents.md) — AEGIS Threat Intelligence and OSINT role agents.
- [AEGIS Role Agents](docs/architecture/aegis-agents.md) — AEGIS role contracts, deterministic/LLM paths, roster install, no-provider rules.
- [ADR 0024](docs/decisions/0024-aegis-network-monitoring-log-analysis-agents.md) — AEGIS Network Monitoring and Log Analysis role agents.
- [AEGIS Network Monitoring and Log Analysis Agents](docs/architecture/aegis-monitoring-log-agents.md) — network and log role contracts, allowlisted inputs, deterministic/LLM paths, four-role roster.
- [ADR 0025](docs/decisions/0025-aegis-anomaly-detection-vulnerability-analysis-agents.md) — AEGIS Anomaly Detection and Vulnerability Analysis role agents.
- [AEGIS Anomaly Detection and Vulnerability Analysis Agents](docs/architecture/aegis-detection-vulnerability-agents.md) — anomaly and vulnerability role contracts, allowlisted inputs, deterministic/LLM paths, six-role roster.
- [ADR 0026](docs/decisions/0026-aegis-incident-investigation-digital-forensics-agents.md) — AEGIS Incident Investigation and Digital Forensics role agents.
- [AEGIS Incident Investigation and Digital Forensics Agents](docs/architecture/aegis-incident-forensics-agents.md) — incident investigation and digital forensics role contracts, allowlisted inputs, deterministic/LLM paths, eight-role roster.
- [ADR 0027](docs/decisions/0027-aegis-identity-security-malware-analysis-agents.md) — AEGIS Identity Security and Malware Analysis role agents.
- [AEGIS Identity Security and Malware Analysis Agents](docs/architecture/aegis-identity-malware-agents.md) — identity security and malware analysis role contracts, allowlisted inputs, deterministic/LLM paths, ten-role roster.
- [ADR 0028](docs/decisions/0028-aegis-risk-assessment-compliance-agents.md) — AEGIS Risk Assessment and Compliance role agents.
- [AEGIS Risk Assessment and Compliance Agents](docs/architecture/aegis-risk-compliance-agents.md) — risk assessment and compliance role contracts, allowlisted inputs, deterministic/LLM paths, twelve-role roster at AEG-08.
- [AEGIS Security Director, Evidence Verification and Security Reporting Agents](docs/architecture/aegis-director-verification-reporting-agents.md) — final three role contracts, allowlisted inputs, deterministic/LLM paths, fifteen-role roster at AEG-09.
- [AEGIS Investigation Orchestration, Validation and Integration](docs/architecture/aegis-orchestration-integration.md) — deterministic fifteen-role plan, dispatch-time gate, bounded task metadata, Command Center investigation link and aggregate report at AEG-10.
- [Web Frontend Integration and Observability](docs/architecture/web-frontend.md) — React + Vite + Tailwind client, routes, auth token handling, local same-origin proxy and limits at P10.
- [ADR 0031](docs/decisions/0031-web-frontend-integration.md) — web frontend integration, same-origin local proxy and deferred deployment items.
- [Tool Registry and Execution Broker](docs/architecture/tools.md) — tool definitions, handler allowlist, broker policy order, execution records, approval rule and audit events (CORE-11).
- [ADR 0032](docs/decisions/0032-tool-registry-and-execution-broker.md) — tool registry and controlled execution broker decisions and limits.
- [Workspace Artifact Service](docs/architecture/artifacts.md) — artifact records, bounded content, SHA-256, provenance links, download, permissions and audit events (CORE-12).
- [ADR 0033](docs/decisions/0033-artifact-service.md) — artifact service decisions, immutability and limits.
- [Workflow Artifact Capture](docs/architecture/artifact-capture.md) — automatic task result and workflow report artifacts, size bounds and idempotency (CORE-13).
- [ADR 0034](docs/decisions/0034-workflow-artifact-capture.md) — workflow artifact capture decisions and limits.
- [Database Architecture](docs/architecture/database.md) — schema, conventions, data management.
- [Backup and Restore Runbook](docs/runbooks/backup-restore.md) — local PostgreSQL backup test.
- [Source Documents](docs/requirements/README.md) — approved v1.1 PDFs.

## Engineering Principles

- **Architecture before uncontrolled implementation:** agree on contracts and boundaries before adding components.
- **Small, verifiable phases:** keep changes reviewable and testable.
- **No silent scope changes:** document deviations and obtain approval.
- **Security by design:** include threat modelling and authorization in each relevant phase.
- **Evidence over assumptions:** distinguish implemented, tested, planned, and experimental capabilities.
- **DUCK review at every major phase:** do not advance while critical gaps remain unresolved.

---

## Author

**Swayam Jain** · [GitHub Profile](https://github.com/Swayamjain1240)

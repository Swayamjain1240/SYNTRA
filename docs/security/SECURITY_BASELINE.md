# SYNTRA — Security Baseline

| Field | Value |
|---|---|
| Status | Baseline for Phase 1 / CORE-10, Phase 2 / GEN-10 (GENESIS baseline complete), Phase 3 / AEG-10 (AEGIS scope, authorization, evidence, full fifteen role agents, orchestration, dispatch validation and aggregate report baseline) and Phase 4 / P10 (web frontend integration and observability baseline) |
| Applies to | All code, docs, tests, CI and commits |
| Full constitution | The 60-item security constitution is still to be added in a later security subpart. This file holds the rules that apply now. |

## Secrets

- `.env` is local only. It must never be committed, logged, pasted in chat, or tracked by git.
- Secrets are read by key name only. Code must not hard-code a secret or a default secret.
- `packages/shared-config` validates only **non-secret** settings and exposes `getSecret(env, key)` for secrets.
- `.env.example` holds safe placeholders only. Add a new variable there first.
- Never return a secret in an HTTP response, error message or log line.
- The experimental LLM provider must not receive secrets, private code, personal data or real AEGIS evidence.

## Authentication (implemented in CORE-04)

- Passwords: Argon2id hash only; never store, log or return a plaintext password. Policy: 12–128 characters.
- Access tokens are short-lived JWTs (15 minutes) sent as `Authorization: Bearer`.
- Refresh tokens are JWTs with a separate secret, delivered only in an HttpOnly cookie, stored in the database only as a SHA-256 hash, and rotated on every refresh.
- Reuse of a revoked refresh token revokes the whole login chain.
- Five failed logins lock the account for 15 minutes. Disabled accounts cannot log in and their access tokens stop working.
- Error responses use stable codes only. No stack traces, SQL, tokens, emails or password data in errors or audit rows.
- Local limits: `COOKIE_SECURE=false`, HTTP only, no per-IP rate limit, no CORS policy, no CSRF token yet. Do not expose this server outside localhost.
- Details: ADR 0004, `docs/architecture/authentication.md`.

## Authorization (implemented in CORE-05)

- Every `/api/workspaces` route requires a valid Bearer access token.
- Deny by default: every workspace query checks membership of the acting user in the database. A non-member gets `404 workspace_not_found`.
- Roles follow SRS §5: `owner`, `admin`, `developer`, `security_analyst`, `viewer`. Only owner and admin can update a workspace or manage members; only an owner can grant owner or admin; an admin cannot change or remove an owner or admin.
- A workspace must keep at least one owner. Demoting or removing the last owner returns `409 last_owner`.
- Workspace and member responses never include password hashes, tokens or SQL details.
- Workspace actions write audit events with no email, password, token or hash in `metadata`.
- Details: ADR 0005, `docs/architecture/workspaces.md`.

## Agent registry and contracts (implemented in CORE-06)

- Every `/api/workspaces/:workspaceId/agents` route requires a Bearer access token and checks workspace membership. All workspace roles can read the registry; only owner and admin can register agents, add versions or change lifecycle state.
- Cross-workspace access returns `404 workspace_not_found` or `404 agent_not_found`. Denials are audited with a reason.
- Agent versions are immutable: a database trigger rejects UPDATE, and workspace consistency is enforced by a composite foreign key. There is no delete route.
- Permission profiles are validated against `@syntra/contracts` before storage; `toolPermissions.allow` and `deny` must not overlap. Unknown fields are rejected.
- Contract validation errors name only path and rule; payload values, secrets and tokens are not returned or audited.
- Details: ADR 0006, `docs/architecture/agent-registry.md`, `docs/architecture/agent-contracts.md`.

## Agent runtime and background jobs (implemented in CORE-07)

- Run routes under `/api/workspaces/:workspaceId/agents/:agentId/runs` require a Bearer token and workspace membership. `agents.run` (create/cancel) is allowed for owner, admin, developer and security_analyst; viewer is read-only. Non-members get `404 workspace_not_found`; cross-workspace agents and runs get `404`.
- Only `active` agents can run. Tasks and results are validated against `@syntra/contracts` in the API and again in the Python runtime; the worker validates the result a third time and checks its ids against the stored run. Invalid output is rejected and dead-lettered, never saved.
- The internal runtime endpoint requires `x-internal-token`, compared in constant time. The token stays server-side and is not logged, returned, stored in audit rows or put in error messages. Both API and runtime bind to `127.0.0.1`.
- Every workspace job and run is scoped by `workspace_id`. Job claims use leases (`FOR UPDATE SKIP LOCKED`); retries are bounded (`max_attempts` 1–10), backoff is capped, and exhausted jobs go to `dead_letter`. Stale leases are reconciled and open runs closed.
- Audit actions `agent.run.create`, `agent.run.access`, `agent.run.cancel`, `agent.run.complete` store IDs, status and stable error codes only. Task and result payloads are not copied into audit metadata.
- No model call, tool call, shell or code execution exists in CORE-07. The base executor is deterministic and reports `modelCalled: false`, `toolCalled: false`. LLM provider access starts with the CORE-08 gateway.
- The Python timeout uses a thread pool and cannot kill a stuck thread. Execution limit settings are read but not yet enforced as an OS sandbox; do not run untrusted code in this runtime.
- Details: ADR 0007, `docs/architecture/agent-runtime.md`, `docs/architecture/background-jobs.md`.

## LLM Gateway and usage (implemented in CORE-08)

- All model provider calls go through `services/ai-runtime/app/llm/`. No other module in the runtime or API references a provider endpoint; `npm run verify:llm` checks this.
- `LLM_ENABLED=false` is the default in `.env.example` and locally. Enabling needs an allowed provider, base URL, model and `LLM_API_KEY`. Invalid or missing settings fail closed at startup with key names only.
- `LLM_API_KEY` is read with `get_secret`, held only in the provider client, sent only to the provider, and never returned, logged, audited or written to usage rows.
- The gateway enforces the agent version's `modelPolicy.allowedProviders`; an empty or non-matching allowlist denies the call (`provider_not_allowed`) before any provider request.
- Hard SYNTRA-side ceilings: prompt token estimate before the call (`LLM_MAX_PROMPT_TOKENS`), completion token cap (`LLM_MAX_COMPLETION_TOKENS` and `maxTokens`), request timeout, concurrency semaphore and bounded retries only for transient failures.
- Prompt redaction masks bearer strings, JWTs, common key formats, URL passwords and `key=value` secrets before a prompt leaves the runtime. Redaction is best-effort, not a guarantee. Do not send secrets, private code, personal data or real AEGIS evidence to the experimental provider.
- `llm_usage` is append-only (trigger blocks UPDATE/DELETE) and stores only metadata: provider, model, task class, status, tokens, latency, estimated cost, attempts, safe request/error codes and run/workflow ids. No prompt, response, message or key content is stored. Usage fails are logged without details and do not expose database errors.
- Worker quota checks run before the runtime call when `LLM_ENABLED=true` and count `ok` and `failed` requests per UTC day for the workspace and workflow. Quota denials are non-retryable and end the run `FAILED` with `workspace_quota_exceeded` or `workflow_quota_exceeded`.
- `GET /api/workspaces/:workspaceId/usage` requires a Bearer token, workspace membership and `usage.read` (all roles, matching read-only workspace visibility). Non-members get `404 workspace_not_found`.
- Details: ADR 0008, `docs/architecture/llm-gateway.md`, `docs/architecture/usage.md`.

## Orchestrator, workflows and memory (implemented in CORE-09)

- Workflow routes under `/api/workspaces/:workspaceId/workflows` need a Bearer token and workspace membership. `workflows.manage` is limited by division: owner/admin both, developer GENESIS only, security_analyst AEGIS only, viewer none. Reads are limited to readable divisions (owner/admin/viewer both; developer GENESIS; security_analyst AEGIS). Cross-workspace and non-member access returns `404 workspace_not_found`.
- Workflow state, dependencies, approvals and checkpoints live in PostgreSQL. A tick locks the workflow row in a transaction; a paused or cancelled workflow cannot dispatch tasks. Task dispatch re-checks that the agent is active, in the workflow division and has a supported contract version.
- Approval decisions are final by database trigger; checkpoints are append-only by trigger. Plan rejection and cancellation mark pending tasks/approvals cancelled and cancel active runs and pending jobs.
- Every dispatched task builds a contract-validated `agent-task` with only the workflow objective, dependency summaries and up to five scoped memory entries. No secrets should be placed in objectives or memory.
- Memory routes need membership and `memory.read`/`memory.write`. Reads and writes are scoped by workspace, division and optional workflow; expired rows are hidden; workflow IDs must match the division. `viewer` can read both divisions but cannot write. Duplicate keys in a scope return `409 memory_key_taken`.
- Workflow and memory audit metadata stores IDs, task keys, attempts, scope, division, kind, count and error codes only. It never copies objectives, memory content, approval notes or tokens. Audit writes are append-only and grow without cleanup until the retention decision.
- Qdrant semantic memory is not implemented yet; the PostgreSQL baseline uses keyword matching. When vector retrieval is added it must apply the same workspace, division and workflow filters.
- Details: ADR 0009, `docs/architecture/orchestrator.md`, `docs/architecture/memory.md`.

## Command Center, observability and notifications (implemented in CORE-10)

- Command routes under `/api/workspaces/:workspaceId/commands` need a Bearer token and workspace membership. `commands.manage` requires the caller to manage every classified division; `commands.read` requires the caller to read every classified division. A combined GENESIS + AEGIS command is therefore owner/admin managed (admin included) and readable by owner/admin/viewer only; developer and security_analyst read only single-division commands in their own division. Non-members get `404 workspace_not_found`.
- A command that includes AEGIS requires an explicit handoff (`target`, `scope`, optional `artifactRefs`). The AEGIS workflow objective and task inputs are built only from this handoff; the GENESIS objective is never passed to AEGIS. Both the plan gate and the `aegis_handoff` gate must be approved before any division workflow starts.
- Command approvals are final by database trigger (`command_approvals_final`). Rejection cancels linked `PLANNED` workflows, unfinished tasks and remaining approvals. Command writes are transactional with row locks.
- Command audit metadata holds IDs, divisions, gates, decisions, counts, status and error codes only. Objectives, handoff target/scope, artifact refs and approval notes are never audited or placed in notification payloads.
- Observability routes under `/api/workspaces/:workspaceId/observability` need membership and `observability.read`/`audit.read` (all roles, matching read-only workspace visibility). Queries are filtered by workspace and readable divisions; developers cannot filter or read AEGIS items. Responses omit objectives, job payloads, handoff scope and secrets. Audit rows stay append-only and read-only here.
- Notification routes under `/api/workspaces/:workspaceId/notifications` need membership; rows are per-user and a member cannot read or mark another user's notification. Recipients are selected by role and division at creation time; payloads carry IDs, counts, gate, status, date and window only. In-app only: no email, webhook or realtime delivery exists.
- API request counters are process-local and reset on restart. OpenTelemetry stays disabled (`OTEL_ENABLED=false`). No external telemetry is sent.
- Details: ADR 0010, `docs/architecture/command-center.md`, `docs/architecture/observability.md`, `docs/architecture/notifications.md`.

## GENESIS foundation and project management (implemented in GEN-01)

- Project routes under `/api/workspaces/:workspaceId/genesis/projects` need a Bearer token and workspace membership. `projects.manage` requires the GENESIS division (owner/admin/developer); `viewer` reads only; `security_analyst` is AEGIS-only and gets `403 forbidden`. Non-members and unknown workspaces get `404 workspace_not_found`.
- Input is validated by fixed limits: name 1–120 without control characters, objective 1–4000, stack 1–20 items of 1–80 characters, constraints 0–20 items of 1–200 characters; lists are trimmed and deduplicated. Unknown body fields are ignored; only the documented fields are stored.
- The project boundary is enforced in the database: `workflows.project_id` uses a composite workspace foreign key to `genesis_projects` and a check that only GENESIS workflows carry a project. Deleting a project only clears the link.
- Project audit rows use division `genesis` and hold status, counts, changed field names, correlation id or a denial reason only. Project name, objective, stack and constraint text are never written to audit metadata.
- Active project names are unique per workspace (`409 project_name_taken`) through a partial unique index; archived projects stay readable and read-only.
- P2-02 adds controlled project file, terminal, Git and check tools behind the tool broker and an isolated Docker sandbox. Each call checks the GENESIS project boundary, path boundary, command allowlist, limits, approval and audit row. The sandbox has `--network none`, no host bind, no host socket, no secret mount, non-root user and resource limits. No workflow or agent calls these tools automatically yet; project bootstrap and artifact capture remain P2-03.
- Details: ADR 0011, `docs/architecture/genesis-projects.md`.

## AEGIS foundation and investigation management (implemented in AEG-01)

- Investigation routes under `/api/workspaces/:workspaceId/aegis/investigations` need a Bearer token and workspace membership. `investigations.manage` requires the AEGIS division (owner/admin/security_analyst); `viewer` reads only; `developer` is GENESIS-only and gets `403 forbidden`. Non-members and unknown workspaces get `404 workspace_not_found`.
- Input is validated by fixed limits: name 1–120 without control characters, objective 1–4000, `incidentType` one of the fixed list at configuration. Unknown body fields are ignored.
- The investigation boundary is enforced in the database: `workflows.investigation_id` uses a composite workspace foreign key to `aegis_investigations` and a check that only AEGIS workflows carry an investigation. Deleting an investigation only clears the link.
- Investigation audit rows use division `aegis` and hold status, correlation id, changed field names or a denial reason only. Investigation name, objective and incident type are never written to audit metadata.
- AEG-01 alone stores no authorization, scope, exclusions, assets, time ranges or evidence. AEG-02 adds those fields and the workflow gate described below. Do not treat an `ACTIVE` investigation as authorized until the AEG-02 authorization is granted and scope is defined.
- No sandbox, tool, network call or model call is used by AEG-01.
- Details: ADR 0021, `docs/architecture/aegis-investigations.md`.

## AEGIS authorization, scope and evidence ingestion (implemented in AEG-02)

- Scope routes and authorization routes need a manager in the AEGIS division (owner, admin or `security_analyst`); viewer reads evidence metadata only; developer gets `403 forbidden`. Non-members and unknown workspaces get `404 workspace_not_found`.
- Scope must include at least one asset and a `from < to` time range, with up to 20 assets and 20 exclusions. Scope is limited to `DRAFT` and `CONFIGURED`; once `ACTIVE`, scope is locked (`409 scope_locked`). A scope change clears prior authorization in the same transaction.
- Authorization requires explicit `confirmed: true`, an `authority` and optional `reference`, and a defined scope. It records the acting manager and time and can be revoked. Revoking authorization or changing scope blocks the AEGIS workflow gate until a new confirmation is recorded.
- Uploaded evidence is untrusted. AEG-02 stores at most 12,288 bytes per item and 100 items per investigation in PostgreSQL `bytea`; server computes SHA-256, checks an optional client hash, stores size, kind, source, collection time and provenance, and rejects duplicate hashes per investigation. Rows are immutable by trigger. No upload is parsed, executed, detonated, scanned or sent to a model or external service.
- Evidence ingestion requires an `ACTIVE` investigation, defined scope and current authorization. Source must match a scope asset and collection time must fall inside the scope time range. Filenames reject path separators, `..` and leading dots.
- Evidence list and detail routes return metadata only, never stored bytes. There is no download route in AEG-02; download belongs to the artifact service and needs its own permission checks.
- Investigation-linked AEGIS workflows must pass the gate at plan, start and an approved plan decision: `ACTIVE` investigation, defined scope, current authorization and at least one evidence item. Denials write safe audit reasons. Workflows without `investigationId`, including Command Center handoffs, are not covered until AEG-10.
- Audit metadata omits assets, time range, exclusions, authority/reference text, filenames, source, content and expected hash. It stores status, counts, granted flag, investigation id, kind, size and SHA-256 only.
- Do not put real evidence in the experimental provider or in git. No sandbox, malware triage isolation or artifact storage integration exists yet.
- Details: ADR 0022, `docs/architecture/aegis-scope-evidence.md`.

## AEGIS Threat Intelligence and OSINT role agents (implemented in AEG-03)

- AEGIS role tasks route only for `division: "aegis"` and the two AEG-03 role titles: Threat Intelligence Agent (`threat_intelligence_agent`) and OSINT Agent (`osint_agent`). GENESIS role titles do not run on AEGIS tasks and AEGIS titles do not run on GENESIS tasks.
- Roster install `POST /api/workspaces/:workspaceId/aegis/roster/install` needs `agents.manage`, `investigations.manage` and AEGIS division management; owner/admin manage, viewer/developer/security_analyst get `403 forbidden`, non-members `404`. Agents start in `draft`, use version `1.0.0`, contract `1.0`, model policy `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }`, and tools `allow: ["artifacts.read"]`, `deny: ["shell.exec", "filesystem.write", "network.request"]`.
- AEGIS role runtime context reads only allowlisted investigation metadata and role analysis inputs. Inputs named `evidence.*` and unknown inputs are ignored, so raw evidence content is not included in baselines or role prompts. The workflow task builder also adds no evidence content to task inputs. Never put real evidence text in other task input fields or in the workflow objective.
- No external threat-intelligence provider, OSINT collection, network call, tool call or sandbox exists. Deterministic baselines are extractive and mark indicators, claims and enrichments as `unconfirmed`; OSINT claims are marked observed, inferred or hypothesis. Sources are not verified.
- The LLM path uses only the central LLM Gateway, sets protocol fields in the runtime and validates the entire answer against the role schema; invalid output returns `invalid_role_output` without echoing model text. Do not enable a real provider with real AEGIS evidence. Allowed provider list is empty by default, so every provider is denied until an owner/admin changes the policy.
- Roster audit action `aegis.roster_install` metadata holds role keys and created/existing slugs only. No migration is added; existing agent and version tables are used.
- AEGIS role output is advisory and needs human review. No evidence parsing, tool execution, dispatch-time gate, investigation orchestration or reporting exists yet.
- Details: ADR 0023, `docs/architecture/aegis-agents.md`.

## AEGIS Network Monitoring and Log Analysis role agents (implemented in AEG-04)

- AEGIS role tasks now route four titles only for `division: "aegis"`: Threat Intelligence Agent (`threat_intelligence_agent`), OSINT Agent (`osint_agent`), Network Monitoring Agent (`network_monitoring_agent`) and Log Analysis Agent (`log_analysis_agent`). GENESIS role titles do not run on AEGIS tasks and AEGIS titles do not run on GENESIS tasks.
- The same `POST /api/workspaces/:workspaceId/aegis/roster/install` route registers all four roles in `draft` state. Permission, model policy (`analysis`, empty `allowedProviders`, `maxTokens: 4000`), tool permissions (`allow: ["artifacts.read"]`, deny shell, filesystem write and network) and audit (`aegis.roster_install`, role keys and slugs only) are unchanged. Install stays idempotent by slug; existing AEG-03 agents are reported as existing and not changed.
- Network Monitoring produces `network-monitoring-report`; Log Analysis produces `log-analysis-report`. Both use only allowlisted task inputs and ignore `evidence.*` and unknown inputs. The workflow task builder still adds no evidence content.
- No live network capture, packet analysis, log file read/parser, telemetry collector, network call, tool call or sandbox exists. Deterministic baselines are extractive and mark telemetry items, log events and findings `unconfirmed`; findings use observed, inferred or hypothesis labels. Sources, levels, protocols and correlations are not verified.
- The LLM path uses only the central LLM Gateway, sets protocol fields in the runtime and validates the entire answer against the role schema; invalid output returns `invalid_role_output` without echoing model text. Do not enable a real provider with real AEGIS evidence. Allowed provider list is empty by default.
- AEGIS role output is advisory and needs human review. No evidence parsing, tool execution, dispatch-time gate, investigation orchestration or reporting exists yet.
- Details: ADR 0024, `docs/architecture/aegis-monitoring-log-agents.md`.

## AEGIS Anomaly Detection and Vulnerability Analysis role agents (implemented in AEG-05)

- AEGIS role tasks now route six titles only for `division: "aegis"`: Threat Intelligence Agent (`threat_intelligence_agent`), OSINT Agent (`osint_agent`), Network Monitoring Agent (`network_monitoring_agent`), Log Analysis Agent (`log_analysis_agent`), Anomaly Detection Agent (`anomaly_detection_agent`) and Vulnerability Analysis Agent (`vulnerability_analysis_agent`). GENESIS role titles do not run on AEGIS tasks and AEGIS titles do not run on GENESIS tasks.
- The same `POST /api/workspaces/:workspaceId/aegis/roster/install` route registers all six roles in `draft` state. Permission, model policy (`analysis`, empty `allowedProviders`, `maxTokens: 4000`), tool permissions (`allow: ["artifacts.read"]`, deny shell, filesystem write and network) and audit (`aegis.roster_install`, role keys and slugs only) are unchanged. Install stays idempotent by slug; existing AEG-03/AEG-04 agents are reported as existing and not changed.
- Anomaly Detection produces `anomaly-detection-report`; Vulnerability Analysis produces `vulnerability-analysis-report`. Both use only allowlisted task inputs and ignore `evidence.*` and unknown inputs. The workflow task builder still adds no evidence content.
- No statistical baseline, live monitoring, vulnerability scan, active testing, asset discovery, network call, tool call or sandbox exists. Deterministic baselines are extractive and mark anomalies, weaknesses and findings `unconfirmed`; findings use observed, inferred or hypothesis labels. Vulnerability severity is explicit in input or `unrated`; it is not guessed. Assets, weaknesses, sources, patterns and severity are not verified.
- The LLM path uses only the central LLM Gateway, sets protocol fields in the runtime and validates the entire answer against the role schema; invalid output returns `invalid_role_output` without echoing model text. Do not enable a real provider with real AEGIS evidence. Allowed provider list is empty by default. Optional vulnerability providers need separate review before use.
- Active testing, scanning, containment and remediation need explicit human authorization and are not performed by these roles. AEGIS role output is advisory and needs human review. No evidence parsing, tool execution, dispatch-time gate, investigation orchestration or reporting exists yet.
- Details: ADR 0025, `docs/architecture/aegis-detection-vulnerability-agents.md`.

## AEGIS Incident Investigation and Digital Forensics role agents (implemented in AEG-06)

- AEGIS role tasks now route eight titles only for `division: "aegis"`: Threat Intelligence Agent (`threat_intelligence_agent`), OSINT Agent (`osint_agent`), Network Monitoring Agent (`network_monitoring_agent`), Log Analysis Agent (`log_analysis_agent`), Anomaly Detection Agent (`anomaly_detection_agent`), Vulnerability Analysis Agent (`vulnerability_analysis_agent`), Incident Investigator (`incident_investigator`) and Digital Forensics Agent (`digital_forensics_agent`). GENESIS role titles do not run on AEGIS tasks and AEGIS titles do not run on GENESIS tasks.
- The same `POST /api/workspaces/:workspaceId/aegis/roster/install` route registers all eight roles in `draft` state. Permission, model policy (`analysis`, empty `allowedProviders`, `maxTokens: 4000`), tool permissions (`allow: ["artifacts.read"]`, deny shell, filesystem write and network) and audit (`aegis.roster_install`, role keys and slugs only) are unchanged. Install stays idempotent by slug; existing earlier AEGIS agents are reported as existing and not changed.
- Incident Investigator produces `incident-investigation-report`; Digital Forensics Agent produces `digital-forensics-report`. Both use only allowlisted task inputs and ignore `evidence.*` and unknown inputs. The workflow task builder still adds no evidence content.
- No evidence content is opened, read, parsed or analyzed. No timeline reconstruction, forensic acquisition, sandbox execution, active scanning, containment or remediation exists. Deterministic baselines are extractive and mark hypotheses, artifacts, findings and confidence `unconfirmed`; findings use observed, inferred or hypothesis labels. Artifact type is explicit in input or `other`; it is not guessed. Hypotheses, artifacts, sources, types and confidence are not verified.
- Real evidence analysis must use isolated controlled environments, preserve originals and analyze copies where appropriate. Uploaded evidence is untrusted. Active actions need explicit human authorization and are not performed by these roles. AEGIS role output is advisory and needs human review.
- The LLM path uses only the central LLM Gateway, sets protocol fields in the runtime and validates the entire answer against the role schema; invalid output returns `invalid_role_output` without echoing model text. Do not enable a real provider with real AEGIS evidence. Allowed provider list is empty by default. No forensic tool, sandbox or external provider is added.
- No evidence parsing, tool execution, dispatch-time gate, investigation orchestration or reporting exists yet.
- Details: ADR 0026, `docs/architecture/aegis-incident-forensics-agents.md`.

## AEGIS Identity Security and Malware Analysis role agents (implemented in AEG-07)

- AEGIS role tasks now route ten titles only for `division: "aegis"`: Threat Intelligence Agent (`threat_intelligence_agent`), OSINT Agent (`osint_agent`), Network Monitoring Agent (`network_monitoring_agent`), Log Analysis Agent (`log_analysis_agent`), Anomaly Detection Agent (`anomaly_detection_agent`), Vulnerability Analysis Agent (`vulnerability_analysis_agent`), Incident Investigator (`incident_investigator`), Digital Forensics Agent (`digital_forensics_agent`), Identity Security Agent (`identity_security_agent`) and Malware Analysis Agent (`malware_analysis_agent`). GENESIS role titles do not run on AEGIS tasks and AEGIS titles do not run on GENESIS tasks.
- The same `POST /api/workspaces/:workspaceId/aegis/roster/install` route registers all ten roles in `draft` state. Permission, model policy (`analysis`, empty `allowedProviders`, `maxTokens: 4000`), tool permissions (`allow: ["artifacts.read"]`, deny shell, filesystem write and network) and audit (`aegis.roster_install`, role keys and slugs only) are unchanged. Install stays idempotent by slug; existing earlier AEGIS agents are reported as existing and not changed.
- Identity Security Agent produces `identity-security-report`; Malware Analysis Agent produces `malware-analysis-report`. Both use only allowlisted task inputs and ignore `evidence.*` and unknown inputs. The workflow task builder still adds no evidence content.
- No identity provider query, access-log parsing, live monitoring, malware execution, detonation, static/dynamic analysis, sandbox execution, evidence content parsing, external malware service, active scanning, containment or remediation exists. Deterministic baselines are extractive and mark access events, samples, findings and confidence `unconfirmed`; findings use observed, inferred or hypothesis labels. Event outcome is explicit in input or `unknown`; sample kind is explicit in input or `other`; neither is guessed. Events, outcomes, samples, kinds, sources and confidence are not verified.
- Real malware triage needs dedicated isolated analysis environments. Uploaded evidence is untrusted; preserve originals and analyze copies where appropriate. Active actions need explicit human authorization and are not performed by these roles. AEGIS role output is advisory and needs human review.
- The LLM path uses only the central LLM Gateway, sets protocol fields in the runtime and validates the entire answer against the role schema; invalid output returns `invalid_role_output` without echoing model text. Do not enable a real provider with real AEGIS evidence. Allowed provider list is empty by default. No identity provider, malware sandbox, external malware service or provider is added.
- No evidence parsing, tool execution, dispatch-time gate, investigation orchestration or reporting exists yet.
- Details: ADR 0027, `docs/architecture/aegis-identity-malware-agents.md`.

## AEGIS Risk Assessment and Compliance role agents (implemented in AEG-08)

- AEGIS role tasks now route twelve titles only for `division: "aegis"`, adding Risk Assessment Agent (`risk_assessment_agent`) and Compliance Agent (`compliance_agent`). GENESIS role titles do not run on AEGIS tasks and AEGIS titles do not run on GENESIS tasks.
- The same `POST /api/workspaces/:workspaceId/aegis/roster/install` route registers all twelve roles in `draft` state. Permission, model policy (`analysis`, empty `allowedProviders`, `maxTokens: 4000`), tool permissions (`allow: ["artifacts.read"]`, deny shell, filesystem write and network) and audit (`aegis.roster_install`, role keys and slugs only) are unchanged. Install stays idempotent by slug; existing earlier AEGIS agents are reported as existing and not changed.
- Risk Assessment Agent produces `risk-assessment-report`; Compliance Agent produces `compliance-report`. Both use only allowlisted task inputs and ignore `evidence.*` and unknown inputs. The workflow task builder still adds no evidence content.
- No quantitative risk scoring, likelihood or impact estimation, risk ranking model, evidence content parsing, evidence-to-control mapping, control framework assessment, compliance audit, external service, active scanning, containment or remediation exists. Deterministic baselines are extractive and mark risks, controls, findings and confidence `unconfirmed`; findings use observed, inferred or hypothesis labels. Risk likelihood and impact are always `unknown`; priority and control status are explicit in input or `unrated`/`unknown`; neither is guessed. Entries and sources are not verified.
- Active actions need explicit human authorization and are not performed by these roles. AEGIS role output is advisory and needs human review. No evidence is mapped by the roles; real control mapping needs controlled evidence references and human review.
- The LLM path uses only the central LLM Gateway, sets protocol fields in the runtime and validates the entire answer against the role schema; invalid output returns `invalid_role_output` without echoing model text. Do not enable a real provider with real AEGIS evidence. Allowed provider list is empty by default. No risk scoring service, control framework service, external provider or tool is added.
- No evidence parsing, tool execution, dispatch-time gate, investigation orchestration or reporting exists yet.
- Details: ADR 0028, `docs/architecture/aegis-risk-compliance-agents.md`.

## AEGIS Security Director, Evidence Verification and Security Reporting role agents (implemented in AEG-09)

- AEGIS role tasks now route all fifteen PDF 02 §4 titles only for `division: "aegis"`, adding Security Director (`security_director`), Evidence Verification Agent (`evidence_verification_agent`) and Security Reporting Agent (`security_reporting_agent`). GENESIS role titles do not run on AEGIS tasks and AEGIS titles do not run on GENESIS tasks.
- The same `POST /api/workspaces/:workspaceId/aegis/roster/install` route registers all fifteen roles in `draft` state. Permission, model policy (`analysis`, empty `allowedProviders`, `maxTokens: 4000`), tool permissions (`allow: ["artifacts.read"]`, deny shell, filesystem write and network) and audit (`aegis.roster_install`, role keys and slugs only) are unchanged. Install stays idempotent by slug; existing earlier AEGIS agents are reported as existing and not changed.
- Security Director produces `security-director-brief`; Evidence Verification Agent produces `evidence-verification-report`; Security Reporting Agent produces `security-report`. All three use only allowlisted task inputs and ignore `evidence.*` and unknown inputs. The workflow task builder still adds no evidence content.
- No investigation orchestration, task assignment, escalation routing, evidence opening, parsing, hashing or verification, report aggregation, publishing or distribution, external service, active scanning, containment or remediation exists. Deterministic baselines are extractive and mark entries, findings and confidence `unconfirmed`; findings use observed, inferred or hypothesis labels. Directive priority and escalation severity are explicit in input or `unrated`; verification aspect is explicit in input or `unknown` and status stays `unknown`; remediation priority is explicit or `unrated`; nothing is guessed. Entries and sources are not verified.
- Active actions need explicit human authorization and are not performed by these roles. AEGIS role output is advisory and needs human review. Real evidence verification and report publication need controlled evidence references and human review.
- The LLM path uses only the central LLM Gateway, sets protocol fields in the runtime and validates the entire answer against the role schema; invalid output returns `invalid_role_output` without echoing model text. Do not enable a real provider with real AEGIS evidence. Allowed provider list is empty by default. No orchestration service, verification service, report service, external provider or tool is added.
- Details: ADR 0029, `docs/architecture/aegis-director-verification-reporting-agents.md`.

## AEGIS investigation orchestration, validation and integration (implemented in AEG-10)

- `POST /api/workspaces/:workspaceId/aegis/investigations/:investigationId/orchestration` creates an investigation-linked AEGIS workflow and plans the fixed fifteen-task role DAG. Permission is `investigations.manage` plus AEGIS access; audit `investigation.orchestrate` stores ids, counts, flag and status only.
- The workflow engine re-checks the AEGIS gate inside the tick transaction before dispatching a READY task (`ACTIVE`, scope, authorization and evidence). A failure fails the workflow with the blocker code and dispatches no task. A task already running is not interrupted until the next dispatch attempt or explicit cancel.
- AEGIS task inputs add bounded investigation metadata (name, objective, incident type, assets, exclusions, scope text). Evidence content, filenames, hashes and bytes are never selected or added.
- Command Center handoff accepts an optional `investigationId`; planning checks the readiness gate and links the workflow. Bad UUID gives `400 invalid_handoff`; missing, inactive or not-ready investigation gives `404`/`409`. Handoff text stays out of audit metadata.
- `GET /api/workspaces/:workspaceId/aegis/investigations/:investigationId/report` is read-only under AEGIS read access. It aggregates bounded structured role outputs and evidence metadata with provenance and disclaimers; raw result JSON, task inputs, prompts, hidden reasoning and evidence content are excluded. The report is not persisted or published.
- No external provider, network call, tool execution, evidence parsing, sandbox, active action, containment or remediation is added. No migration; main local DB remains at migration 0012 with 0013 pending. Details: ADR 0030, `docs/architecture/aegis-orchestration-integration.md`.

## AEGIS evidence parsing and sandbox baseline (implemented in AEG-11)

- `POST /api/workspaces/:workspaceId/aegis/investigations/:investigationId/evidence/:evidenceId/parse` and `GET .../analyses` need a Bearer token and workspace membership. Parse needs `investigations.manage` plus AEGIS (owner, admin, `security_analyst`); viewer reads analyses only; developer gets `403 forbidden`.
- Parse locks the investigation and requires `ACTIVE`, defined scope and current authorization. It recomputes the evidence SHA-256 and size and stops with `409 evidence_integrity_failed` on mismatch. Original evidence bytes are never changed.
- The parser runs in an in-process sandbox baseline on a fresh copy. It has no filesystem, network, shell, process, environment or model access; `verify:aegis-analysis` checks this statically. Hard limits: 12,288 input bytes, 500 lines, 30 events, 5 excerpts, 20 indicators, 12,288 output bytes and a 250 ms deadline.
- Uploaded evidence stays untrusted. Only strict UTF-8 text is parsed (`json`, `log`, `text`). Invalid UTF-8, NUL bytes and oversized buffers return `400 unsupported_evidence_format`; deadline overruns return `504 analysis_timeout`.
- Results contain bounded structural metadata, log events or text excerpts and unverified indicators. They are advisory and need human review. No content is executed, detonated or sent to a model or external service.
- `aegis_evidence_analyses` rows are immutable by trigger and bounded to 12,288 bytes of JSON. Audit action `evidence.analyze` stores identifiers, format, line count, truncation flag and result hash only; evidence bytes, excerpts, indicators and filenames are never audited.
- Real OS or container isolation, non-root users, cgroup limits, egress policy, binary parsing and malware execution are not implemented. Do not use this baseline on real malware.
- Details: ADR 0036, `docs/architecture/aegis-evidence-analysis.md`.

## AEGIS evidence parser container sandbox runner (implemented in AEG-12)

- The parse route uses a short-lived Docker container by default (`AEGIS_SANDBOX_MODE=container`). `inprocess` is a local diagnostic fallback only. The image `syntra-aegis-sandbox:local` is built by `npm run sandbox:build` from the local `node:22-bookworm` base without a network pull and runs as `USER 1000:1000`.
- Container hardening: `--network none`, `--read-only`, `noexec,nosuid,nodev` tmpfs, `--cap-drop ALL`, `no-new-privileges:true`, `--cpus 0.5`, `--memory 128m`, `--memory-swap 128m`, `--pids-limit 32`, `--ulimit nofile=64:64` and a 5-second host wall-clock timeout (range 500–30,000 ms). There are no bind mounts, volumes, Docker socket, `.env` file or host env variables; evidence goes over stdin.
- Host-side guards cap stdout at 16,384 bytes and stderr at 4,096 bytes, validate the JSON envelope and `resultSha256`, and force-remove the container on timeout or output overflow. Error codes: `503 sandbox_unavailable`, `504 analysis_timeout`, `500 sandbox_failed`.
- Original evidence is still immutable and SHA-256 re-checked before a copy is sent. No malware execution, detonation, active scanning or binary parsing is added; the parser still accepts strict UTF-8 text up to 12,288 bytes.
- The runner needs Docker on the API host. In production it must run on a dedicated host with a restricted Docker interface and no database or secret environment. No per-workspace container concurrency cap exists yet.
- Details: ADR 0037, `docs/architecture/aegis-container-sandbox.md`.

## GENESIS role agents (implemented in GEN-02)

- `POST /api/workspaces/:workspaceId/genesis/roster/install` needs a Bearer token, `agents.manage` and `projects.manage` plus GENESIS division management, so owner or admin only. Developer, viewer and security_analyst get `403 forbidden`; non-members get `404 workspace_not_found`.
- The endpoint installs only the eighteen fixed GENESIS role definitions (slug, role, capability, version `1.0.0`, model policy `planning` with no allowed providers, tool permissions allow `artifacts.read` and deny `shell.exec`, `filesystem.write`, `network.request`). Request data cannot supply agent fields, endpoints or instructions. Invalid `roles` gives `400 invalid_roles` before any write.
- Install is idempotent by slug and never edits existing agents. Agents start `draft`; activation uses the existing owner/admin agent status route.
- Audit rows use action `genesis.roster_install`, division `genesis`, `resource_type = "roster"` and hold `roles`, `created` and `existing` slugs only; no project or prompt content is audited.
- Role agents receive project text as untrusted task input. Deterministic baselines copy given text into the role output and flag missing decisions; they do not fetch, call tools, execute shell commands or call a model.
- With the LLM gateway enabled, role calls go through the gateway (provider allowlist, redaction, token ceilings, timeouts, bounded retries). The model answer must be valid JSON that matches the role schema; otherwise the run fails with `invalid_role_output` and the model text is not copied into results or errors.
- Details: ADR 0012, `docs/architecture/genesis-agents.md`.

## GENESIS requirements (implemented in GEN-03)

- Requirement routes under `/api/workspaces/:workspaceId/genesis/projects/:projectId/requirements` need a Bearer token and workspace membership. Reads need `projects.read` and readable GENESIS division; analyze, edit, submit, revise and review need `projects.manage` and GENESIS management (owner/admin/developer). Viewer is read-only; security_analyst is AEGIS-only (`403 forbidden`); non-members and unknown workspaces get `404 workspace_not_found`.
- Every requirement query is scoped by `workspace_id` and `project_id`. Migration 0010 adds a composite foreign key to `genesis_projects (workspace_id, id)` with cascade, so a requirement cannot point at another workspace's project.
- Input is validated by fixed rules: analyze accepts only `productBrief` and `requirementsBaseline` (both checked against the GEN-02 contracts); draft edits accept only the six content fields and must pass the requirements-baseline contract; review accepts only `decision` (`approved`/`rejected`) and an optional note without control characters (≤ 1000). Invalid input returns a stable `400` code with no payload details.
- Database guards protect history: `genesis_requirements_guard` fixes identity columns, rejects content changes after `DRAFT`, allows only `DRAFT -> IN_REVIEW` and `IN_REVIEW -> APPROVED | REJECTED`, and allows an `APPROVED` row to change only to `SUPERSEDED` with review fields unchanged. A partial unique index allows one `APPROVED` version per project. Writes on archived projects return `409 project_archived`.
- Audit rows use division `genesis`, `resource_type = "requirements"`, and hold ids, version, status, counts, changed field names, decision, superseded versions or a denial reason only. Requirement text, summaries, product briefs and review notes are never written to audit metadata or logs.
- Deterministic analysis copies project text into requirement content; it does not execute or fetch anything. Review decisions are recorded with actor and timestamp and are final.
- Details: ADR 0013, `docs/architecture/genesis-requirements.md`.

## GENESIS design proposals (implemented in GEN-04)

- Design routes under `/api/workspaces/:workspaceId/genesis/projects/:projectId/designs` need a Bearer token and workspace membership. Reads need `projects.read` and readable GENESIS division; create, submit and review need `projects.manage` and GENESIS management (owner/admin/developer). Viewer is read-only; security_analyst is AEGIS-only (`403 forbidden`); non-members and unknown workspaces get `404 workspace_not_found`.
- Every design query is scoped by `workspace_id` and `project_id`. Migration 0011 adds a composite foreign key to `genesis_projects (workspace_id, id)` with cascade and a composite foreign key `(workspace_id, project_id, requirement_id)` to `genesis_requirements` with cascade, so a design cannot point at another workspace's project or requirement.
- Input is validated by fixed rules: create accepts only `kind` (`architecture`/`database`) and the matching `architectureProposal` or `databaseProposal` object (checked against the GEN-04 contracts, or omitted for a deterministic baseline that needs the current `APPROVED` requirements version); review accepts only `decision` (`approved`/`rejected`) and an optional note without control characters (≤ 1000). Invalid input returns a stable `400` code with no payload details.
- Database guards protect history: `genesis_designs_guard` fixes identity columns, rejects content changes after `DRAFT`, allows only `DRAFT -> IN_REVIEW` and `IN_REVIEW -> APPROVED | REJECTED`, and allows an `APPROVED` row to change only to `SUPERSEDED` with review fields unchanged. Table checks tie the proposal `role` and `mode` to `kind` and `analysis_mode`. A partial unique index allows one `APPROVED` version per project and kind. Writes on archived projects return `409 project_archived`.
- Audit rows use division `genesis`, `resource_type = "designs"`, and hold ids, requirement version, kind, version, status, analysis mode, counts, decision, superseded versions or a denial reason only. Design summaries, proposal content and review notes are never written to audit metadata or logs.
- Deterministic design baselines copy project and requirement text into proposal content; they do not execute or fetch anything. Role agents follow the GEN-02 rules: no tool call, and with the gateway enabled the answer must match the role schema (`invalid_role_output` on failure). Review decisions are recorded with actor and timestamp and are final.
- Details: ADR 0014, `docs/architecture/genesis-designs.md`.

## GENESIS frontend engineer (implemented in GEN-05)

- The `frontend_engineer` role agent runs only through the GENESIS role route in the Python runtime and the existing run contract. It has no shell, file-write or network tool; its permission profile allows `artifacts.read` and denies `shell.exec`, `filesystem.write` and `network.request`.
- The `frontend-implementation` contract limits every field and list. File paths use relative, safe paths; both JS and Python validation reject `..` path segments (`safe_path`) before an object is accepted.
- The role prompt separates untrusted project and design text from the instructions. Model answers must pass the contract or become `FAILED` with `invalid_role_output`; model text and payload values are never copied into errors.
- No file is written to disk and no artifact is stored. The output is a blueprint for review.
- Roster install keeps owner/admin-only access, writes role slugs only to audit metadata, and starts new agents in `draft`.
- Details: ADR 0015, `docs/architecture/genesis-frontend.md`.

## GENESIS backend engineer (implemented in GEN-06)

- The `backend_engineer` role agent runs only through the GENESIS role route in the Python runtime and the existing run contract. It has no shell, file-write, test-run or network tool; its permission profile allows `artifacts.read` and denies `shell.exec`, `filesystem.write` and `network.request`.
- The `backend-implementation` contract limits every field and list. Module and file paths use relative, safe paths; both JS and Python validation reject `..` path segments (`safe_path`) before an object is accepted.
- The role prompt separates untrusted project and design text from the instructions. Model answers must pass the contract or become `FAILED` with `invalid_role_output`; model text and payload values are never copied into errors.
- No file is written to disk, no test runs and no artifact is stored. The output is a blueprint for review.
- Roster install keeps owner/admin-only access, writes role slugs only to audit metadata, and starts new agents in `draft`.
- Details: ADR 0016, `docs/architecture/genesis-backend.md`.

## GENESIS AI and data engineers (implemented in GEN-07)

- The `ai_engineer` and `data_engineer` role agents run only through the GENESIS role route in the Python runtime and the existing run contract. They have no shell, file-write, test-run or network tool; their permission profile allows `artifacts.read` and denies `shell.exec`, `filesystem.write` and `network.request`.
- The `ai-integration` and `data-pipeline` contracts limit every field and list. File paths use relative, safe paths; both JS and Python validation reject `..` path segments (`safe_path`) before an object is accepted.
- AI plans route every model call through the LLM Gateway and keep gateway and safety guardrails. The baseline does not generate provider endpoints, provider keys or direct provider calls.
- The role prompts separate untrusted project and design text from the instructions. Model answers must pass the contract or become `FAILED` with `invalid_role_output`; model text and payload values are never copied into errors.
- No file is written to disk, no test runs and no artifact is stored. The output is a blueprint for review.
- Roster install keeps owner/admin-only access, writes role slugs only to audit metadata, and starts new agents in `draft`.
- Details: ADR 0017, `docs/architecture/genesis-ai-data.md`.

## GENESIS DevOps, cloud and security engineers (implemented in GEN-08)

- The `devops_engineer`, `cloud_engineer` and `security_engineer` role agents run only through the GENESIS role route in the Python runtime and the existing run contract. They have no shell, file-write, test-run, cloud or network tool; their permission profile allows `artifacts.read` and denies `shell.exec`, `filesystem.write` and `network.request`.
- The `devops-automation`, `cloud-deployment` and `security-review` contracts limit every field and list. File paths use relative, safe paths; both JS and Python validation reject `..` path segments (`safe_path`) before an object is accepted.
- Cloud plans default to `Not decided` and keep the local-first posture from PDF 04 §10. No cloud credential, provider endpoint or resource is generated. Production deployment still needs human approval.
- Security plans report only findings supplied in task inputs and mark unknown severity `unrated`. The five default controls are candidate checks from SRS §8; no scan or test runs.
- The role prompts separate untrusted project and design text from the instructions. Model answers must pass the contract or become `FAILED` with `invalid_role_output`; model text and payload values are never copied into errors.
- No file is written to disk, no build, scan or cloud change runs and no artifact is stored. The output is a blueprint for review.
- Roster install keeps owner/admin-only access, writes role slugs only to audit metadata, and starts new agents in `draft`.
- Details: ADR 0018, `docs/architecture/genesis-devops-cloud-security.md`.

## GENESIS QA, performance, code review and documentation engineers (implemented in GEN-09)

- The `qa_engineer`, `performance_engineer`, `code_reviewer` and `documentation_engineer` role agents run only through the GENESIS role route in the Python runtime and the existing run contract. They have no shell, file-write, test-run, load-tool, scanner or network tool; their permission profile allows `artifacts.read` and denies `shell.exec`, `filesystem.write` and `network.request`.
- The `qa-test-plan`, `performance-plan`, `code-review` and `documentation-plan` contracts limit every field and list. File paths use relative, safe paths; both JS and Python validation reject `..` path segments (`safe_path`) before an object is accepted.
- QA and performance plans invent no test cases, findings or measured numbers. Targets, scenarios, test cases and documents come only from task inputs; missing input becomes open questions.
- Code review plans report only findings supplied in task inputs and mark unknown severity `unrated`. The five default checklist items are candidate checks from NFR-04; no static analysis runs.
- The role prompts separate untrusted project and design text from the instructions. Model answers must pass the contract or become `FAILED` with `invalid_role_output`; model text and payload values are never copied into errors.
- No file is written to disk, no test, load run or analysis runs and no artifact is stored. The output is a blueprint for review.
- Roster install keeps owner/admin-only access, writes role slugs only to audit metadata, and starts new agents in `draft`.
- Details: ADR 0019, `docs/architecture/genesis-quality-docs.md`.

## GENESIS planning gate, coordination, project and release roles (implemented in GEN-10)

- The `ceo_coordinator`, `project_manager` and `release_manager` role agents run only through the GENESIS role route in the Python runtime and the existing run contract. They have no shell, file-write, release, deploy or network tool; their permission profile allows `artifacts.read` and denies `shell.exec`, `filesystem.write` and `network.request`.
- Project-linked GENESIS workflows can plan, start or pass an approved plan decision only when the linked project is `ACTIVE`, has one `APPROVED` requirements version, and has `APPROVED` `architecture` and `database` designs. Denials return `409 requirement_not_approved`, `409 design_not_approved`, `409 project_not_active` or `404 project_not_found` and write a denied audit row with a safe reason. Project text is never written to audit metadata.
- The gate reads existing project, requirement and design rows by workspace and project id. A successful plan audit row holds `genesisGate` versions only (`requirementVersion`, `architectureVersion`, `databaseVersion`).
- At dispatch, the workflow engine loads the approved requirement and designs inside the workflow transaction and adds bounded `project.*`, `requirements.*` and `design.*` inputs (each at most 1000 characters) to the task. Task text stays untrusted input.
- The coordination, project and release contracts reject unknown fields and bound every list. The baselines invent no dates, results, owners, approvals or release tags. The CEO brief does not replace deterministic orchestration, the project plan does not change workflows, and the release plan does not tag, release or deploy.
- With the LLM gateway enabled, role calls go through the gateway. The model answer must match the role schema or the run fails with `invalid_role_output`; model text is not copied into results or errors.
- No migration is added. Persisted releases, real delivery execution, artifact storage and the web UI stay open.
- Details: ADR 0020, `docs/architecture/genesis-planning-release.md`.

## Web frontend and observability integration (implemented in P10)

- `apps/web` is a React + Vite + Tailwind client. Browser source and Vite config contain no server secret name, provider endpoint, provider key field, `process.env`, `localStorage`/`sessionStorage`, raw HTML (`dangerouslySetInnerHTML`) or dynamic code (`eval`, `new Function`). `verify-web.sh` checks these rules.
- The access token stays in a module variable in memory only. The refresh token stays in the HttpOnly cookie set by the API. The client sends cookies with `credentials: 'same-origin'` and calls `POST /api/auth/refresh` once on start or after one `401`; a failed refresh does not loop.
- The Vite dev server binds to `127.0.0.1` and proxies `/api` to the local API on the same origin, so the refresh cookie works locally without CORS headers. Do not expose the dev server or API outside localhost. Separate-origin hosting still needs a CORS/CSRF review.
- All API calls go through `apps/web/src/lib/http.js`. Screens call only existing API routes; no new backend route, migration, runtime contract or provider path is added.
- React escapes rendered text. The AEGIS evidence form checks the 12,288-byte limit on the client, but the API still enforces size, scope source/time, authorization and SHA-256. Evidence content is never shown or downloaded. Handoff target/scope and investigation metadata stay visible only to API-authorized members and are not audited.
- Report views are read-only aggregates. No Socket.IO live push, report export/publishing, email/OAuth flow, production hosting or outbound telemetry exists.
- Details: ADR 0031, `docs/architecture/web-frontend.md`.

## Access and execution (applies from later phases)

- Deny by default. Authenticate users and authorize every protected resource.
- Enforce workspace, project, division and investigation boundaries.
- Validate tool inputs and outputs against versioned schemas. Use tool allowlists.
- Isolate code execution. Do not expose the host Docker socket or mount secrets into untrusted jobs.
- Apply CPU, memory, time and network-egress limits (`EXECUTION_NETWORK_ENABLED=false` by default).
- Keep audit trails for sensitive actions and approval decisions.
- Require explicit scope and human approval for active security testing, containment, remediation and production deployment.

## Local development defaults in `.env`

| Setting | Value | Note |
|---|---|---|
| `LLM_ENABLED` / `LLM_PROVIDER` | `false` / `none` | No paid or external model call. Set `true` only with a server-side key and synthetic data |
| `SMTP_ENABLED` | `false` | No email send |
| `OTEL_ENABLED` | `false` | No telemetry export |
| `COOKIE_SECURE` | `false` | localhost HTTP only; must be `true` in production |
| `EXECUTION_NETWORK_ENABLED` | `false` | Sandbox has no network by default |
| `QDRANT_API_KEY` | empty | local only; do not expose to an untrusted network |

## Check

Run `npm run verify:env` (or `bash infrastructure/scripts/verify-env.sh`). It prints key names only and checks that `.env` is ignored and not tracked.


## Phase 1 local MVP controls

- Email verification, password reset and invitation tokens are random 32-byte values. Only SHA-256 hashes are stored in `auth_tokens`/`workspace_invitations`; tokens expire and are single use. Audit metadata holds counts and IDs only, not tokens, emails or content.
- With `SMTP_ENABLED=false` in local mode, token endpoints return a one-time local token for testing. With `SMTP_ENABLED=true` and no SMTP adapter, the routes fail closed with `503 email_delivery_unconfigured`. Real SMTP delivery is deferred.
- AEGIS evidence download requires investigation read and `evidence.access`. The route re-checks SHA-256 and size before sending bytes and writes `evidence.download` audit metadata without content, filename or source. The AEGIS page keeps evidence content out of browser storage and report JSON.
- Aggregate report analyses include only bounded metadata (format, line count, truncation, indicator count, severity levels, result hash); raw content and raw excerpts stay out.
- GENESIS rework from AEGIS report findings creates a DRAFT workflow through the normal workflow service; it does not bypass planning or approval gates.
- Artifacts stay until an authorized manager deletes them. Delete needs `artifacts.manage` and division management scope and writes an audit row with kind, size and hash only. There is no automatic expiry in Phase 1 (ADR 0038).
- Browser source still has no secret names, provider key fields, token storage, raw HTML or dynamic code; `npm run verify:web` passes.
- Web UI pages added in Phase 1 are covered by build/static checks and API integration tests. Visual browser confirmation is listed as part of the post-commit Phase 1 retest.

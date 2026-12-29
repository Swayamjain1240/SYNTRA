# SYNTRA — Agent Contracts (CORE-06)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-06; runtime enforcement added in CORE-07; `allowedProviders` enforced by the gateway in CORE-08; role output contracts added in GEN-02, GEN-04, GEN-05, GEN-06, GEN-07, GEN-08, GEN-09, GEN-10, AEG-03, AEG-04, AEG-05, AEG-06, AEG-07, AEG-08 and AEG-09 |
| Source of truth | `SYNTRA_01` FR-06, FR-08; `SYNTRA_02` §3, §6, P4; `SYNTRA_03` §8; ADR 0006 |
| Code | `packages/contracts/` (`@syntra/contracts` `0.1.0`, contract version `1.0`) |

## Purpose

Agents exchange typed task messages and structured results, not free chat. `@syntra/contracts` holds the versioned schemas for those messages and the permission profile that the registry stores. CORE-06 defines and validates the contracts; CORE-07 enforces them in the API, worker and Python runtime.

## Versioning

- Current contract version: `1.0`.
- `SUPPORTED_CONTRACT_VERSIONS = ['1.0']`; `CONTRACT_VERSION = '1.0'`.
- Schemas live in `packages/contracts/schemas/v1/` as JSON Schema draft 2020-12 documents with ids under `https://syntra.local/contracts/1.0/`.
- A new contract version adds a new schema folder and a new entry in the supported list. Existing versions are not edited in place.
- Every payload carries `contractVersion: "1.0"`. Registry version rows store `contract_version` and reject unsupported values (`400 unsupported_contract_version`).

## Schemas

### `agent-task` (agent input, FR-08)

| Field | Type | Rule |
|---|---|---|
| `contractVersion` | string | must be `1.0` |
| `taskId`, `workspaceId`, `workflowId`, `agentId` | string | UUID |
| `division` | string | `genesis` or `aegis` |
| `objective` | string | 1–4000 characters |
| `inputs` | array | max 50; items `{ name (required, 1–120), description?, artifactRef? }` |
| `constraints` | array | max 32 strings, 1–500 characters each |
| `metadata` | object | optional |

Required: `contractVersion`, `taskId`, `workspaceId`, `workflowId`, `agentId`, `division`, `objective`, `inputs`, `constraints`. Unknown fields are rejected.

### `agent-result` (agent output, FR-08)

| Field | Type | Rule |
|---|---|---|
| `contractVersion` | string | must be `1.0` |
| `taskId`, `workspaceId`, `agentId` | string | UUID |
| `status` | string | `SUCCEEDED`, `FAILED`, `TIMED_OUT`, `CANCELLED` |
| `summary` | string | 1–4000 characters |
| `outputs` | array | max 100; items `{ name (required), kind? (`text`, `json`, `file`, `code`, `finding`, `other`), summary?, artifactRef? }` |
| `artifacts` | array | max 100; items `{ ref (required, 1–500), mediaType?, sha256? (64 lower-case hex) }` |
| `metadata` | object | required (may be empty) |
| `error` | object | optional; `{ code (1–120), message (1–2000) }`; required when status is `FAILED` or `TIMED_OUT` |

The result `status` covers terminal outcomes. Intermediate run states (`CREATED`, `ACTIVE`) belong to the runtime and its run records (CORE-07), per PDF 03 §8.

### `agent-permission-profile` (registry version fields, FR-06)

| Field | Type | Rule |
|---|---|---|
| `contractVersion` | string | must be `1.0` |
| `capabilities` | array | max 32 unique strings matching `^[a-z0-9][a-z0-9._-]{0,79}$` |
| `modelPolicy` | object | `{ taskClass (1–80), allowedProviders (array, max 10, pattern names), maxTokens? (1–200000) }`, no other keys |
| `toolPermissions` | object | `{ allow: string[], deny: string[] }`, each max 64 unique tool names matching `^[a-z0-9][a-z0-9._:-]{0,119}$`; the two lists must not overlap |

### Role output contracts (GEN-02, GEN-04, GEN-05, GEN-06, GEN-07, GEN-08, GEN-09, GEN-10, AEG-03, AEG-04, AEG-05, AEG-06, AEG-07, AEG-08, AEG-09)

Thirty-three optional output schemas support the eighteen GENESIS role agents and the fifteen AEGIS role agents (AEG-03 to AEG-09). They are validated by the same validator and do not change `agent-task` or `agent-result`; role results carry the structured object in `metadata.structuredOutput = { schema, data }`.

| Schema | Required fields | Rules |
|---|---|---|
| `product-brief` | `contractVersion` (`1.0`), `role` (`product_manager`), `mode` (`deterministic` or `llm`), `summary`, `goals`, `targetUsers`, `features`, `successMetrics`, `assumptions`, `openQuestions` | `summary` 1–4000; each list max 20 strings of 1–300; `features` items `{ name (1–160), priority (must, should, could), value (1–300) }`; unknown fields rejected |
| `requirements-baseline` | `contractVersion` (`1.0`), `role` (`business_analyst`), `mode` (`deterministic` or `llm`), `summary`, `functionalRequirements`, `nonFunctionalRequirements`, `constraints`, `assumptions`, `unresolvedQuestions` | `functionalRequirements` max 50 items `{ id (^FR-[0-9]{2,3}$), title (1–160), description (1–600), priority, acceptanceCriteria (1–5 strings, 1–300) }`; `nonFunctionalRequirements` max 30 items `{ id (^NFR-[0-9]{2,3}$), category (security, performance, reliability, maintainability, usability, portability, compliance, other), statement (1–400) }`; other lists max 20 strings of 1–300; unknown fields rejected |

| `architecture-proposal` | `contractVersion` (`1.0`), `role` (`system_architect`), `mode`, `summary`, `components` (1–20 items `{ name, responsibility, technology }`), `decisions` (1–20 items `{ title, choice, rationale }`), `dependencies` (0–30 items `{ from, to, description }`), `assumptions`, `unresolvedQuestions` | `summary` 1–4000; text fields bounded; list limits as shown; unknown fields rejected |
| `database-proposal` | `contractVersion` (`1.0`), `role` (`database_architect`), `mode`, `summary`, `entities` (0–20 items `{ name, description, fields }` with 0–40 fields `{ name, type, nullable }`), `relationships` (0–30 items `{ from, to, cardinality, description }`, cardinality `one_to_one`, `one_to_many` or `many_to_many`), `integrityRules` (0–30 strings), `queryPatterns` (0–20 items `{ name, description }`), `assumptions`, `unresolvedQuestions` | `summary` 1–4000; text fields bounded; list limits as shown; unknown fields rejected |
| `frontend-implementation` | `contractVersion` (`1.0`), `role` (`frontend_engineer`), `mode`, `summary`, `framework`, `routes` (1–20 items `{ path, name, purpose }`, path starts with `/`), `components` (1–20 items `{ name, responsibility, file }`), `files` (0–40 items `{ path, purpose }`), `apiCalls` (0–30 items `{ method, path, purpose }`, method `GET`/`POST`/`PUT`/`PATCH`/`DELETE`), `tests`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; relative file paths use a safe character set and reject `..` segments (semantic rule `safe_path`); unknown fields rejected (GEN-05) |

| `backend-implementation` | `contractVersion` (`1.0`), `role` (`backend_engineer`), `mode`, `summary`, `runtime`, `endpoints` (0–30 items `{ method, path, purpose }`, method `GET`/`POST`/`PUT`/`PATCH`/`DELETE`, path starts with `/`), `modules` (1–20 items `{ name, responsibility, path }`), `files` (0–40 items `{ path, purpose }`), `integrations` (0–20 strings), `tests`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; relative module and file paths use a safe character set and reject `..` segments (semantic rule `safe_path`); unknown fields rejected (GEN-06) |

| `ai-integration` | `contractVersion` (`1.0`), `role` (`ai_engineer`), `mode`, `summary`, `modelAccess`, `features` (0–20 items `{ name, purpose }`), `workflows` (0–20 items `{ name, purpose }`), `guardrails` (0–20 strings), `files` (0–40 items `{ path, purpose }`), `tests`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; text fields bounded; relative file paths use a safe character set and reject `..` segments (semantic rule `safe_path`); unknown fields rejected (GEN-07) |
| `data-pipeline` | `contractVersion` (`1.0`), `role` (`data_engineer`), `mode`, `summary`, `schedule`, `sources` (0–20 items `{ name, type, purpose }`), `transformations` (0–30 items `{ name, purpose }`), `destinations` (0–20 items `{ name, type, purpose }`), `files` (0–40 items `{ path, purpose }`), `tests`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `schedule` 1–120; text fields bounded; relative file paths use a safe character set and reject `..` segments (semantic rule `safe_path`); unknown fields rejected (GEN-07) |

| `devops-automation` | `contractVersion` (`1.0`), `role` (`devops_engineer`), `mode`, `summary`, `ciSystem`, `pipelines` (0–20 items `{ name, trigger, purpose }`), `environments` (0–20 items `{ name, purpose }`), `checks` (0–20 strings), `files` (0–40 items `{ path, purpose }`), `tests`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; text fields bounded; relative file paths use a safe character set and reject `..` segments (semantic rule `safe_path`); unknown fields rejected (GEN-08) |
| `cloud-deployment` | `contractVersion` (`1.0`), `role` (`cloud_engineer`), `mode`, `summary`, `provider`, `components` (0–20 items `{ name, type, purpose }`), `environments` (0–20 items `{ name, purpose }`), `deploymentSteps` (0–20 items `{ name, purpose }`), `files` (0–40 items `{ path, purpose }`), `tests`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; text fields bounded; relative file paths use a safe character set and reject `..` segments (semantic rule `safe_path`); unknown fields rejected (GEN-08) |
| `security-review` | `contractVersion` (`1.0`), `role` (`security_engineer`), `mode`, `summary`, `reviewScope`, `findings` (0–20 items `{ title, severity (high, medium, low, unrated), recommendation }`), `controls` (0–20 strings), `files` (0–40 items `{ path, purpose }`), `tests`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; text fields bounded; relative file paths use a safe character set and reject `..` segments (semantic rule `safe_path`); unknown fields rejected (GEN-08) |
| `qa-test-plan` | `contractVersion` (`1.0`), `role` (`qa_engineer`), `mode`, `summary`, `testScope`, `testCases` (0–20 items `{ name, type, purpose }`), `checks` (0–20 strings), `files` (0–40 items `{ path, purpose }`), `tests`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; text fields bounded; relative file paths use a safe character set and reject `..` segments (semantic rule `safe_path`); unknown fields rejected (GEN-09) |
| `performance-plan` | `contractVersion` (`1.0`), `role` (`performance_engineer`), `mode`, `summary`, `workload`, `targets` (0–20 items `{ name, metric, target }`), `scenarios` (0–20 items `{ name, purpose }`), `files` (0–40 items `{ path, purpose }`), `tests`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; text fields bounded; relative file paths use a safe character set and reject `..` segments (semantic rule `safe_path`); unknown fields rejected (GEN-09) |
| `code-review` | `contractVersion` (`1.0`), `role` (`code_reviewer`), `mode`, `summary`, `reviewScope`, `checklist` (0–20 strings), `findings` (0–20 items `{ title, severity (high, medium, low, unrated), recommendation }`), `files` (0–40 items `{ path, purpose }`), `tests`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; text fields bounded; relative file paths use a safe character set and reject `..` segments (semantic rule `safe_path`); unknown fields rejected (GEN-09) |
| `documentation-plan` | `contractVersion` (`1.0`), `role` (`documentation_engineer`), `mode`, `summary`, `docScope`, `documents` (0–20 items `{ name, audience, purpose }`), `files` (0–40 items `{ path, purpose }`), `tests`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; text fields bounded; relative file paths use a safe character set and reject `..` segments (semantic rule `safe_path`); unknown fields rejected (GEN-09) |
| `coordination-brief` | `contractVersion` (`1.0`), `role` (`ceo_coordinator`), `mode`, `summary`, `focus`, `priorities` (0–20 items `{ name, priority (must, should, could), rationale }`), `escalations` (0–20 items `{ title, severity (high, medium, low, unrated), recommendation }`), `decisions`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `focus` 1–160; text fields bounded; lists max 20; no file path fields; unknown fields rejected (GEN-10) |
| `project-plan` | `contractVersion` (`1.0`), `role` (`project_manager`), `mode`, `summary`, `planScope`, `milestones` (0–20 items `{ name, purpose }`), `dependencies` (0–30 items `{ from, to, description }`), `risks` (0–20 items `{ title, severity (high, medium, low, unrated), recommendation }`), `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `planScope` 1–160; text fields bounded; no file path fields; unknown fields rejected (GEN-10) |
| `release-plan` | `contractVersion` (`1.0`), `role` (`release_manager`), `mode`, `summary`, `releaseScope`, `version`, `readinessChecks` (0–20 strings), `steps` (0–20 items `{ name, purpose }`), `blockers` (0–20 items `{ title, severity (high, medium, low, unrated), recommendation }`), `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `releaseScope` 1–160; `version` 1–80; no file path fields; unknown fields rejected (GEN-10) |
| `threat-intel-brief` | `contractVersion` (`1.0`), `role` (`threat_intelligence_agent`), `mode`, `summary`, `enrichmentScope`, `indicators` (0–20 items `{ value, type (ip, domain, url, hash, email, technique, other), confidence (high, medium, low, unconfirmed), source }`), `enrichments` (0–20 items `{ finding, assessment, confidence, recommendation }`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `enrichmentScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-03) |
| `osint-assessment` | `contractVersion` (`1.0`), `role` (`osint_agent`), `mode`, `summary`, `collectionScope`, `sources` (0–20 items `{ name, type (public_web, registry, social_media, news, code_repository, certificate, dns, other), reliability (high, medium, low, unknown), purpose }`), `findings` (0–20 items `{ claim, basis (observed, inferred, hypothesis), confidence (high, medium, low, unconfirmed), source, recommendation }`), `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `collectionScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-03) |
| `network-monitoring-report` | `contractVersion` (`1.0`), `role` (`network_monitoring_agent`), `mode`, `summary`, `monitoringScope`, `telemetry` (0–20 items `{ value, protocol (tcp, udp, icmp, http, tls, dns, other), confidence (high, medium, low, unconfirmed), source }`), `findings` (0–20 items `{ observation, classification (observed, inferred, hypothesis), confidence (high, medium, low, unconfirmed), recommendation }`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `monitoringScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-04) |
| `log-analysis-report` | `contractVersion` (`1.0`), `role` (`log_analysis_agent`), `mode`, `summary`, `analysisScope`, `events` (0–20 items `{ value, source, level (debug, info, notice, warning, error, critical, unknown), confidence (high, medium, low, unconfirmed) }`), `findings` (0–20 items `{ observation, classification (observed, inferred, hypothesis), confidence (high, medium, low, unconfirmed), recommendation }`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `analysisScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-04) |
| `anomaly-detection-report` | `contractVersion` (`1.0`), `role` (`anomaly_detection_agent`), `mode`, `summary`, `detectionScope`, `anomalies` (0–20 items `{ observation, pattern (spike, drop, outlier, sequence, repeated_event, other), confidence (high, medium, low, unconfirmed), source }`), `findings` (0–20 items `{ observation, classification (observed, inferred, hypothesis), confidence (high, medium, low, unconfirmed), recommendation }`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `detectionScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-05) |
| `vulnerability-analysis-report` | `contractVersion` (`1.0`), `role` (`vulnerability_analysis_agent`), `mode`, `summary`, `assessmentScope`, `assets` (0–20 strings 1–160), `weaknesses` (0–20 items `{ weakness, severity (critical, high, medium, low, unrated), confidence (high, medium, low, unconfirmed), source }`), `findings` (0–20 items `{ observation, classification (observed, inferred, hypothesis), confidence (high, medium, low, unconfirmed), recommendation }`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `assessmentScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-05) |
| `incident-investigation-report` | `contractVersion` (`1.0`), `role` (`incident_investigator`), `mode`, `summary`, `investigationScope`, `hypotheses` (0–20 items `{ hypothesis, confidence (high, medium, low, unconfirmed), source }`), `findings` (0–20 items `{ observation, classification (observed, inferred, hypothesis), confidence (high, medium, low, unconfirmed), recommendation }`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `investigationScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-06) |
| `digital-forensics-report` | `contractVersion` (`1.0`), `role` (`digital_forensics_agent`), `mode`, `summary`, `forensicsScope`, `artifacts` (0–20 items `{ artifact, type (file, memory, disk, log, network, other), confidence (high, medium, low, unconfirmed), source }`), `findings` (0–20 items `{ observation, classification (observed, inferred, hypothesis), confidence (high, medium, low, unconfirmed), recommendation }`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `forensicsScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-06) |
| `identity-security-report` | `contractVersion` (`1.0`), `role` (`identity_security_agent`), `mode`, `summary`, `reviewScope`, `accessEvents` (0–20 items `{ event, outcome (success, failure, denied, unknown), confidence (high, medium, low, unconfirmed), source }`), `findings` (0–20 items `{ observation, classification (observed, inferred, hypothesis), confidence (high, medium, low, unconfirmed), recommendation }`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `reviewScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-07) |
| `malware-analysis-report` | `contractVersion` (`1.0`), `role` (`malware_analysis_agent`), `mode`, `summary`, `triageScope`, `samples` (0–20 items `{ sample, kind (file, hash, memory, network, other), confidence (high, medium, low, unconfirmed), source }`), `findings` (0–20 items `{ observation, classification (observed, inferred, hypothesis), confidence (high, medium, low, unconfirmed), recommendation }`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `triageScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-07) |
| `risk-assessment-report` | `contractVersion` (`1.0`), `role` (`risk_assessment_agent`), `mode`, `summary`, `assessmentScope`, `risks` (0–20 items `{ risk, likelihood (high, medium, low, unknown), impact (high, medium, low, unknown), priority (critical, high, medium, low, unrated), confidence (high, medium, low, unconfirmed), source }`), `findings` (0–20 items `{ observation, classification (observed, inferred, hypothesis), confidence (high, medium, low, unconfirmed), recommendation }`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `assessmentScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-08) |
| `compliance-report` | `contractVersion` (`1.0`), `role` (`compliance_agent`), `mode`, `summary`, `mappingScope`, `controls` (0–20 items `{ control, status (met, partial, not_met, unknown), confidence (high, medium, low, unconfirmed), source }`), `findings` (0–20 items `{ observation, classification (observed, inferred, hypothesis), confidence (high, medium, low, unconfirmed), recommendation }`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `mappingScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-08) |
| `security-director-brief` | `contractVersion` (`1.0`), `role` (`security_director`), `mode`, `summary`, `strategyScope`, `directives` (0–20 items `{ directive, priority (critical, high, medium, low, unrated), confidence (high, medium, low, unconfirmed), source }`), `escalations` (0–20 items `{ escalation, severity (critical, high, medium, low, unrated), confidence, source }`), `findings` (0–20 items `{ observation, classification (observed, inferred, hypothesis), confidence, recommendation }`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `strategyScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-09) |
| `evidence-verification-report` | `contractVersion` (`1.0`), `role` (`evidence_verification_agent`), `mode`, `summary`, `verificationScope`, `checks` (0–20 items `{ item, aspect (provenance, consistency, support, unknown), status (supported, partial, unsupported, unknown), confidence (high, medium, low, unconfirmed), source }`), `findings`, `sources`, `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `verificationScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-09) |
| `security-report` | `contractVersion` (`1.0`), `role` (`security_reporting_agent`), `mode`, `summary`, `reportScope`, `findings`, `remediations` (0–20 items `{ remediation, priority (critical, high, medium, low, unrated), confidence (high, medium, low, unconfirmed), source }`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions` | `summary` 1–4000; `reportScope` 1–160; text fields bounded; no evidence content field; unknown fields rejected (AEG-09) |

JS helpers: `validateProductBrief`, `validateRequirementsBaseline`, `validateArchitectureProposal`, `validateDatabaseProposal`, `validateFrontendImplementation`, `validateBackendImplementation`, `validateAiIntegration`, `validateDataPipeline`, `validateDevopsAutomation`, `validateCloudDeployment`, `validateSecurityReview`, `validateQaTestPlan`, `validatePerformancePlan`, `validateCodeReview`, `validateDocumentationPlan`, `validateCoordinationBrief`, `validateProjectPlan`, `validateReleasePlan`, `validateThreatIntelBrief`, `validateOsintAssessment`, `validateNetworkMonitoringReport`, `validateLogAnalysisReport`, `validateAnomalyDetectionReport`, `validateVulnerabilityAnalysisReport`, `validateIncidentInvestigationReport`, `validateDigitalForensicsReport`, `validateIdentitySecurityReport`, `validateMalwareAnalysisReport`, `validateRiskAssessmentReport`, `validateComplianceReport`, `validateSecurityDirectorBrief`, `validateEvidenceVerificationReport`, `validateSecurityReport`; `SCHEMAS` and `listContracts()` include all thirty-three (thirty-six schemas). Python helpers: `validate_product_brief`, `validate_requirements_baseline`, `validate_architecture_proposal`, `validate_database_proposal`, `validate_frontend_implementation`, `validate_backend_implementation`, `validate_ai_integration`, `validate_data_pipeline`, `validate_devops_automation`, `validate_cloud_deployment`, `validate_security_review`, `validate_qa_test_plan`, `validate_performance_plan`, `validate_code_review`, `validate_documentation_plan`, `validate_coordination_brief`, `validate_project_plan`, `validate_release_plan`, `validate_threat_intel_brief`, `validate_osint_assessment`, `validate_network_monitoring_report`, `validate_log_analysis_report`, `validate_anomaly_detection_report`, `validate_vulnerability_analysis_report`, `validate_incident_investigation_report`, `validate_digital_forensics_report`, `validate_identity_security_report`, `validate_malware_analysis_report`, `validate_risk_assessment_report`, `validate_compliance_report`, `validate_security_director_brief`, `validate_evidence_verification_report`, `validate_security_report`; `SCHEMA_FILES` includes all thirty-three schema files.

## Validation

- `validateSchema(schemaId, data)` uses a small dependency-free validator in `packages/contracts/src/validate.js`. No new external package is needed.
- Return shape: `{ valid: true, errors: [] }` or `{ valid: false, errors: [{ path, rule, message }] }`. Errors name the path and rule only; data values are not echoed.
- Supported JSON Schema subset: `type` (single or array), `const`, `enum`, `required`, `properties`, `additionalProperties`, `items`, `minItems`, `maxItems`, `uniqueItems`, `minLength`, `maxLength`, `pattern`, `format` (`uuid`, `date-time`), `minimum`, `maximum`.
- Semantic rules:
  - `agent-result` with status `FAILED` or `TIMED_OUT` must include `error`.
  - `toolPermissions.allow` and `toolPermissions.deny` must be disjoint.
  - `frontend-implementation`, `backend-implementation`, `ai-integration`, `data-pipeline`, `devops-automation`, `cloud-deployment`, `security-review`, `qa-test-plan`, `performance-plan`, `code-review` and `documentation-plan` file paths (and backend module paths) must not contain a `..` segment.
- `assertValidAgentTask`, `assertValidAgentResult`, `assertValidPermissionProfile` throw `ContractValidationError` with `contract` and `errors`. The message is fixed (`Invalid <contract> contract`) and carries no payload data.

```js
import { validateAgentResult, assertValidAgentTask } from '@syntra/contracts';

const check = validateAgentResult(payload);
if (!check.valid) console.log(check.errors); // [{ path, rule, message }]
```

## Use in the registry API

The registry service validates each version's permission profile with `validatePermissionProfile` before a row is written. Errors return `400 invalid_permission_profile`; the API does not return validation paths or payload values. Stored versions keep `contractVersion`, `capabilities`, `modelPolicy` and `toolPermissions`.

## Runtime enforcement (CORE-07)

- API run creation calls `validateAgentTask` before a run or job row is written; invalid input returns `400 invalid_agent_task`.
- The Python runtime (`services/ai-runtime/app/contracts.py`) reads the same schema files and validates `agent-task` before work and `agent-result` before returning it. Invalid task: `400 invalid_agent_task`; invalid result from an executor: `422 invalid_agent_result`.
- The API worker calls `validateAgentResult` again and checks that `taskId`, `workspaceId` and `agentId` match the stored run. Invalid or mismatched output is dead-lettered and the run becomes `FAILED` (`invalid_agent_result` or `result_mismatch`).
- Since CORE-08 the worker sends the stored `modelPolicy` to the runtime as `{ task, modelPolicy }`. The LLM Gateway denies any provider not listed in `modelPolicy.allowedProviders` (`provider_not_allowed`); an empty list denies every provider. `taskClass` selects the model and `maxTokens` is clamped by `LLM_MAX_COMPLETION_TOKENS`. See `docs/architecture/llm-gateway.md`.
- Errors name path and rule only; payload values are never echoed in responses, logs or audit rows.
- Python duplicates the documented keyword subset. Parity tests in `services/ai-runtime/tests/test_contracts.py` and `packages/contracts/test/contracts.test.js` cover the same cases. Update both when a schema changes.

## Checks

```bash
npm test                                             # contracts package has 19 unit tests; also run by the root test command
python -m unittest discover -s services/ai-runtime/tests -v   # Python parity tests
```

Tests cover contract metadata, strict unknown-field rejection, type/format/limit rules, error-required statuses, tool allow/deny overlap, duplicates, assertion helpers and safe error output.

## Limits

- The validator is a deliberate subset, not a full JSON Schema engine. If schemas need more keywords later, add keyword support with tests or adopt a reviewed library.
- Schemas are files inside the package; runtime consumers use the exported functions, not copies of the JSON.
- No schema signing or remote registry exists. Contract changes ship with code review and tests.

# SYNTRA — GENESIS Requirements Analysis and Approval (GEN-03)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 2 / GEN-03 |
| Source of truth | `SYNTRA_01` FR-04, FR-10, FR-17, NFR-01, NFR-08, §8; `SYNTRA_03` §4 step 4; `SYNTRA_04` §6; ADR 0009, ADR 0011, ADR 0012, ADR 0013 |
| Code | `apps/api/src/genesis/{requirements-validation,operations-requirements,store-requirements,store-requirement-flow,store-requirement-review,requirements-routes}.js`, migration `0010_genesis_requirements.sql` |

## What is implemented

| Requirement (FR-04 / PDF 03 §4 step 4) | Status | Note |
|---|---|---|
| Analyze requirements for a project | Done baseline | `POST .../requirements/analyze` stores a new `DRAFT` version from the project record (deterministic) or from GEN-02 role outputs (`productBrief`, `requirementsBaseline`) after contract validation |
| Review and revise requirements | Done baseline | `DRAFT` versions are editable; `POST .../revise` copies an `APPROVED` or `REJECTED` version into a new `DRAFT` version |
| Persist approval and version requirements | Done baseline | `submit` moves `DRAFT` to `IN_REVIEW`; `review` records `approved` or `rejected`, actor and timestamp, sets `REVIEWED`/`APPROVED`, and `SUPERSEDED` replaces the previous approved version in the same transaction |
| Current approved requirements | Done baseline | `GET .../requirements/approved` returns the single `APPROVED` version or `null` |
| Project boundary and audit | Done baseline | Every row is scoped by workspace and project with a composite foreign key; audit rows are content-free |
| Using approved requirements in design proposals | Done baseline (GEN-04) | `POST .../designs` needs the current approved version and stores its id and version; see `docs/architecture/genesis-designs.md` |
| Using approved requirements in task planning and execution | Not yet | GEN-10 planning gate and later subparts read the approved version |
| Requirements UI | Done baseline (P10) | `apps/web` GENESIS route: analyze, draft summary edit, submit, review approve/reject and revise; contract-role output upload and diffs remain later work |

## States

```text
DRAFT --submit--> IN_REVIEW --approve--> APPROVED --supersede--> SUPERSEDED
  ^                  \--reject-------> REJECTED
  |                                      |
  +------------ revise (copy) -----------+   (APPROVED can also be revised)
```

- Content (`summary`, `productBrief`, requirement lists, constraints, assumptions, unresolved questions) is editable only while the version is `DRAFT` (`409 requirement_not_editable`).
- `submit` works only from `DRAFT` (`409 requirement_not_submittable`).
- `review` works only from `IN_REVIEW` (`409 requirement_not_reviewable`); a decision is final.
- `revise` works only from `APPROVED` or `REJECTED` (`409 requirement_not_revisable`) and always makes a new `DRAFT` version with `derivedFromVersion` set.
- Approving a version supersedes the previous `APPROVED` version of the same project. At most one `APPROVED` row exists per project (unique partial index).
- Writes on an `ARCHIVED` project return `409 project_archived`; reads stay available.

## Analysis inputs

`POST .../requirements/analyze` accepts an optional JSON body:

| Body | Rule |
|---|---|
| `{}` | Deterministic baseline from the stored project record |
| `{ "productBrief": {...} }` | Validated against the `product-brief` contract; stored with the version |
| `{ "requirementsBaseline": {...} }` | Validated against the `requirements-baseline` contract; content and `analysisMode` (`deterministic` or `llm`) come from it |
| Both | Both validated and stored |
| Anything else | `400 invalid_requirements` |

Deterministic baseline rules (same shape as the GEN-02 Business Analyst baseline):

- Objective sentences (up to 5, split on sentence end, newline or `;`) become `FR-01..` with priority `must`, then `should`, then `could`; each gets the two generic acceptance criteria.
- Project `constraints` are copied; `assumptions` gets the stack preference or `No technology stack preference was provided.`
- Missing constraints, stack or non-functional requirements become unresolved questions.
- No non-functional requirements are generated.

A new version number is the current maximum + 1; a project row lock serializes version numbers.

## Draft edits

`PATCH .../requirements/:requirementId` accepts any of `summary`, `functionalRequirements`, `nonFunctionalRequirements`, `constraints`, `assumptions`, `unresolvedQuestions` (at least one, no other keys). The merged content must pass `validateRequirementsBaseline` with role `business_analyst` and the row analysis mode; otherwise `400 invalid_requirements`. `productBrief` is fixed at analysis time.

## Review decision

`POST .../requirements/:requirementId/review` body: `{ "decision": "approved" | "rejected", "note": "optional text" }`.

- Other keys, a wrong decision value, a non-string note, a note over 1000 characters or a note with control characters give `400 invalid_review_decision`.
- The row stores `reviewed_by_user_id`, `reviewed_at` and `review_note`; `submitted_at` stays.
- On approval, previous `APPROVED` versions of the project become `SUPERSEDED` in the same transaction; audit metadata lists `supersededVersions`.

## HTTP endpoints

All routes are under `/api/workspaces/:workspaceId/genesis/projects/:projectId/requirements` and need a Bearer token and workspace membership.

| Method | Path | Permission | Success | Main errors |
|---|---|---|---|---|
| GET | `/` | `projects.read` + GENESIS | `200` `{ requirements }` newest version first, optional `?status=` | `400 invalid_status`; `403 forbidden`; `404 project_not_found` |
| POST | `/analyze` | `projects.manage` + GENESIS | `201` `{ requirement }` in `DRAFT` | `400 invalid_requirements`; `403 forbidden`; `404 project_not_found`; `409 project_archived`, `requirement_version_conflict` |
| GET | `/approved` | `projects.read` + GENESIS | `200` `{ requirement }` or `{ requirement: null }` | `403 forbidden`; `404 project_not_found` |
| GET | `/:requirementId` | `projects.read` + GENESIS | `200` `{ requirement }` | `403 forbidden`; `404 project_not_found`, `requirement_not_found` |
| PATCH | `/:requirementId` | `projects.manage` + GENESIS | `200` `{ requirement }` | `400 invalid_requirements`; `403 forbidden`; `404 requirement_not_found`; `409 project_archived`, `requirement_not_editable` |
| POST | `/:requirementId/submit` | `projects.manage` + GENESIS | `200` `{ requirement }` in `IN_REVIEW` | `400 invalid_requirements`; `404 requirement_not_found`; `409 project_archived`, `requirement_not_submittable` |
| POST | `/:requirementId/revise` | `projects.manage` + GENESIS | `201` new `{ requirement }` in `DRAFT` | `400 invalid_requirements`; `404 requirement_not_found`; `409 project_archived`, `requirement_not_revisable` |
| POST | `/:requirementId/review` | `projects.manage` + GENESIS | `200` `{ requirement }` in `APPROVED` or `REJECTED` | `400 invalid_review_decision`; `404 requirement_not_found`; `409 project_archived`, `requirement_not_reviewable` |

- Roles: owner, admin and developer manage GENESIS (`projects.manage`); viewer reads only; security_analyst is AEGIS-only (`403 forbidden`); non-members and unknown workspaces get `404 workspace_not_found`.
- Requirement ids must be UUIDs; otherwise `404 requirement_not_found`. Project ids must be UUIDs; otherwise `404 project_not_found`.
- Requirement response fields: `id`, `workspaceId`, `projectId`, `version`, `status`, `analysisMode`, `derivedFromVersion`, `summary`, `productBrief`, `functionalRequirements`, `nonFunctionalRequirements`, `constraints`, `assumptions`, `unresolvedQuestions`, `correlationId`, `createdByUserId`, `createdAt`, `updatedAt`, `submittedAt`, `reviewedByUserId`, `reviewedAt`, `reviewNote`.

## Audit events

Division `genesis`; `resource_type = "requirements"`; metadata holds ids, version, status, counts, changed field names, decision, superseded versions or a denial reason only. Requirement text, summary, notes and product brief are never audited.

| Action | Outcomes | Metadata |
|---|---|---|
| `requirements.analyze` | ok; denied | `{ projectId, version, status, analysisMode, functionalCount, nonFunctionalCount, hasProductBrief }`; reason |
| `requirements.update` | ok; denied | `{ projectId, version, status, changed }`; reason |
| `requirements.submit` | ok; denied | `{ projectId, version, status }`; reason |
| `requirements.revise` | ok; denied | `{ projectId, version, derivedFromVersion, status }`; reason |
| `requirements.review` | ok; denied | `{ projectId, version, decision, status, supersededVersions }`; reason |
| `requirements.access` | denied | reason (`not_member`, `insufficient_role`, `division_forbidden`, `project_not_found`, `requirement_not_found`) |

## Data model (migration 0010)

- `genesis_requirements`: uuid PK; `workspace_id` (cascade) and `project_id` with composite FK to `genesis_projects (workspace_id, id)` cascade; `version` 1–100000 unique per project; `status` check (`DRAFT`, `IN_REVIEW`, `APPROVED`, `REJECTED`, `SUPERSEDED`); `analysis_mode` check (`deterministic`, `llm`); `derived_from_version` (must be lower than `version`); `summary` 1–4000 and JSONB content columns with type checks; `correlation_id`; creator; timestamps (`created_at`, `updated_at` trigger, `submitted_at`); review columns (`reviewed_by_user_id`, `reviewed_at`, `review_note` ≤ 1000).
- Table checks link status with timestamps: `DRAFT` has no `submitted_at`; non-`DRAFT` has `submitted_at`; `APPROVED`/`REJECTED`/`SUPERSEDED` have reviewer and time; `DRAFT`/`IN_REVIEW` have no review fields.
- Indexes: unique `(workspace_id, id)`; unique `(workspace_id, project_id, version)`; unique partial `genesis_requirements_one_approved` on `(workspace_id, project_id) WHERE status = 'APPROVED'`; version and status lookup indexes.
- Trigger `genesis_requirements_guard`: identity columns are immutable; content is immutable after `DRAFT`; only `DRAFT → IN_REVIEW` and `IN_REVIEW → APPROVED | REJECTED` status moves are allowed; an `APPROVED` row can only become `SUPERSEDED` with review fields unchanged; other updates raise an exception.

## Checks

```bash
npm test
npm run db:migrate
npm run test:integration:genesis-requirements
npm run verify:genesis-requirements
```

Related: `docs/architecture/genesis-projects.md`, `docs/architecture/genesis-agents.md`, `docs/architecture/genesis-designs.md`, `docs/architecture/database.md`, ADR 0013, ADR 0014.

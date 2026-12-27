# @syntra/contracts

Versioned task, result and agent permission profile contracts shared by the API, runtime and divisions.

- Contract version: `1.0` (first release, CORE-06).
- Schemas live in `schemas/v1/` as JSON Schema draft 2020-12 documents.
- Validation uses a small dependency-free subset validator in `src/validate.js`.
- Exports: `CONTRACT_VERSION`, `SUPPORTED_CONTRACT_VERSIONS`, `SCHEMAS`, `validateSchema`, `validateAgentTask`, `validateAgentResult`, `validatePermissionProfile`, `validateProductBrief`, `validateRequirementsBaseline`, `validateArchitectureProposal`, `validateDatabaseProposal`, `validateFrontendImplementation`, `validateBackendImplementation`, `validateAiIntegration`, `validateDataPipeline`, `validateDevopsAutomation`, `validateCloudDeployment`, `validateSecurityReview`, `validateQaTestPlan`, `validatePerformancePlan`, `validateCodeReview`, `validateDocumentationPlan`, `assertValid*`, `ContractValidationError`.

## Contracts

| Schema id | File | Purpose |
|---|---|---|
| `agent-task` | `schemas/v1/agent-task.schema.json` | Input for one agent task (FR-08) |
| `agent-result` | `schemas/v1/agent-result.schema.json` | Structured result, status, artifacts and error (FR-08) |
| `agent-permission-profile` | `schemas/v1/agent-permission-profile.schema.json` | Capabilities, model policy and tool permissions (FR-06) |
| `product-brief` | `schemas/v1/product-brief.schema.json` | Product Manager output (GEN-02) |
| `requirements-baseline` | `schemas/v1/requirements-baseline.schema.json` | Business Analyst output (GEN-02) |
| `architecture-proposal` | `schemas/v1/architecture-proposal.schema.json` | System Architect output (GEN-04) |
| `database-proposal` | `schemas/v1/database-proposal.schema.json` | Database Architect output (GEN-04) |
| `frontend-implementation` | `schemas/v1/frontend-implementation.schema.json` | Frontend Engineer output (GEN-05) |
| `backend-implementation` | `schemas/v1/backend-implementation.schema.json` | Backend Engineer output (GEN-06) |
| `ai-integration` | `schemas/v1/ai-integration.schema.json` | AI Engineer output (GEN-07) |
| `data-pipeline` | `schemas/v1/data-pipeline.schema.json` | Data Engineer output (GEN-07) |
| `devops-automation` | `schemas/v1/devops-automation.schema.json` | DevOps Engineer output (GEN-08) |
| `cloud-deployment` | `schemas/v1/cloud-deployment.schema.json` | Cloud Engineer output (GEN-08) |
| `security-review` | `schemas/v1/security-review.schema.json` | Security Engineer output (GEN-08) |
| `qa-test-plan` | `schemas/v1/qa-test-plan.schema.json` | QA Engineer output (GEN-09) |
| `performance-plan` | `schemas/v1/performance-plan.schema.json` | Performance Engineer output (GEN-09) |
| `code-review` | `schemas/v1/code-review.schema.json` | Code Reviewer output (GEN-09) |
| `documentation-plan` | `schemas/v1/documentation-plan.schema.json` | Documentation Engineer output (GEN-09) |

Rules beyond JSON Schema: an `agent-result` with status `FAILED` or `TIMED_OUT` must include `error`; `toolPermissions.allow` and `toolPermissions.deny` must not overlap; role file paths must not contain a `..` segment (`safe_path`).

```bash
npm test   # runs the contract tests in packages/contracts/test
```

Details: `docs/architecture/agent-contracts.md`, ADR 0006.

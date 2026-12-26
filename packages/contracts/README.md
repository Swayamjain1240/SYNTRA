# @syntra/contracts

Versioned task, result and agent permission profile contracts shared by the API, runtime and divisions.

- Contract version: `1.0` (first release, CORE-06).
- Schemas live in `schemas/v1/` as JSON Schema draft 2020-12 documents.
- Validation uses a small dependency-free subset validator in `src/validate.js`.
- Exports: `CONTRACT_VERSION`, `SUPPORTED_CONTRACT_VERSIONS`, `SCHEMAS`, `validateSchema`, `validateAgentTask`, `validateAgentResult`, `validatePermissionProfile`, `validateProductBrief`, `validateRequirementsBaseline`, `validateArchitectureProposal`, `validateDatabaseProposal`, `assertValid*`, `ContractValidationError`.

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

Rules beyond JSON Schema: an `agent-result` with status `FAILED` or `TIMED_OUT` must include `error`; `toolPermissions.allow` and `toolPermissions.deny` must not overlap.

```bash
npm test   # runs the contract tests in packages/contracts/test
```

Details: `docs/architecture/agent-contracts.md`, ADR 0006.

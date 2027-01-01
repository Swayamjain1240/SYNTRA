# SYNTRA — AEGIS Evidence Parsing and Sandbox Baseline (AEG-11)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 3 / AEG-11, container runner added in AEG-12 |
| Source of truth | `SYNTRA_01` FR-05, FR-09, FR-11, NFR-01, NFR-08, §8, §14; `SYNTRA_02` §4, §8, P7; `SYNTRA_03` §5 step 5; `SYNTRA_04` §8–§9; ADR 0022, ADR 0030, ADR 0036 |
| Code | `apps/api/src/aegis/evidence-sandbox.js`, `store-analysis.js`, `operations-analysis.js`; migration `0016_aegis_evidence_analysis.sql` |

## Scope confirmed from the plan and PDFs

The project plan names this subpart AEGIS evidence parsing and sandbox baseline (AEG-11). The PDFs define it:

- PDF 03 §5 step 5: after approval, AEGIS parses, correlates and enriches evidence in controlled environments.
- PDF 04 §8: AEGIS file and malware triage use dedicated isolated analysis environments. Uploaded evidence is untrusted. Preserve originals and analyze copies. Apply CPU, memory, disk, process and wall-clock limits; use non-root users; restrict network egress; prevent host socket and secret mounts; capture bounded outputs; destroy or recycle environments after execution.
- PDF 01 §8 and §14: evidence is untrusted; do not send real AEGIS evidence to the experimental model provider; preserve provenance, timestamps and integrity metadata.
- PDF 02 §4: the Log Analysis, Digital Forensics and Malware Analysis roles parse or analyze evidence in controlled environments.

AEG-11 delivers a bounded, deterministic parser for uploaded evidence behind a new API route, a pure in-process analysis boundary with hard limits, hash re-check of the stored evidence, immutable analysis rows and safe audit rows. It does not deliver a container or OS sandbox, malware execution, detonation, active scanning, external enrichment, evidence correlation across items or model calls.

## Sandbox boundary

`apps/api/src/aegis/evidence-sandbox.js` is the bounded parser. Since AEG-12 the parse route runs it inside a short-lived restricted Docker container by default; see `docs/architecture/aegis-container-sandbox.md` and ADR 0037. `AEGIS_SANDBOX_MODE=inprocess` keeps the AEG-11 in-process path for local diagnostics only.

- It receives a fresh `Buffer.from(content)` copy. The original evidence row and bytes are never changed.
- It has no filesystem, network, shell, process, environment or model access. `verify:aegis-analysis` checks this statically.
- Hard limits: input 12,288 bytes, 500 processed lines, 30 log events, 5 text excerpts, 30 JSON keys, 20 indicators, 140-character excerpts and 12,288 output bytes; wall-clock deadline 250 ms.
- Output is bounded by trimming events, excerpts and indicators until the JSON result fits. A `truncated` flag and a `limitations` list are part of the result.
- Invalid UTF-8, NUL bytes or an empty/oversized buffer return `400 unsupported_evidence_format`. A deadline overrun returns `504 analysis_timeout`.
- AEG-12 adds the container runner with no network, no mounts, non-root user, read-only root, dropped capabilities and CPU/memory/process/file/wall-clock limits. The same parser runs inside it. Malware execution and binary parsing remain deferred.

## Parser behavior

The parser is deterministic and never evaluates content.

| Format | Detection | Bounded result |
|---|---|---|
| `json` | Content starts with `{` or `[` and parses as JSON | Top-level type, key list or array item count. Values are not copied. |
| `log` | Evidence kind `log` or `telemetry`, or lines contain a timestamp and level | Level counts (`debug`, `info`, `warn`, `error`, `critical`, `other`) and up to 30 events with line number, timestamp, level and 140-character cleaned message |
| `text` | All other valid UTF-8 text | Up to 5 cleaned non-empty line excerpts with line numbers |

All formats also extract up to 20 deduplicated indicators: IPv4 addresses, `http`/`https` URLs and email addresses. Indicators are marked unverified in the limitations.

## HTTP endpoints

All routes are under `/api/workspaces/:workspaceId/aegis/investigations` and need a Bearer token and workspace membership. Parse uses `investigations.manage` + AEGIS (owner, admin, `security_analyst`). Analysis reads use `investigations.read` + AEGIS (viewer reads; developer gets `403 forbidden`).

| Method | Path | Success | Main errors |
|---|---|---|---|
| POST | `/:investigationId/evidence/:evidenceId/parse` | `201 { analysis }` | `400 invalid_analysis_request / unsupported_evidence_format`; `403 forbidden`; `404 investigation_not_found / evidence_not_found`; `409 investigation_archived / investigation_not_active / scope_not_defined / authorization_required / evidence_integrity_failed`; `504 analysis_timeout` |
| GET | `/:investigationId/evidence/:evidenceId/analyses` | `200 { analyses }` latest 20, newest first | `403 forbidden`; `404 investigation_not_found / evidence_not_found` |

The POST body must be an empty object `{}`. Unknown fields return `400 invalid_analysis_request`.

`parseEvidence` locks the investigation in a transaction and re-checks: investigation exists, is `ACTIVE`, has a defined scope and current authorization. It loads the evidence bytes, recomputes SHA-256 and size and compares them with the stored row (`409 evidence_integrity_failed` on mismatch). Only then it runs the sandbox on a copy and inserts one immutable analysis row.

## Audit events

Division `aegis`, resource type `evidence`.

| Action | Outcomes | Metadata |
|---|---|---|
| `evidence.analyze` | ok; denied | ok: `{ investigationId, analysisId, format, lineCount, truncated, resultSha256 }`; denied: `{ reason }` |

Audit metadata never holds evidence bytes, parsed excerpts, indicators, filenames, source names or result JSON. Access denials use the existing `evidence.access` action.

## Data model (migration 0016)

- Adds a unique constraint on `aegis_evidence (workspace_id, investigation_id, id)` for the composite reference.
- `aegis_evidence_analyses`: UUID id, `workspace_id` cascade, `investigation_id`, `evidence_id`, `format` enum (`json`, `log`, `text`), `evidence_sha256`, `result_sha256`, bounded `result` JSONB (object, at most 12,288 bytes as text), `line_count` 0–100,000, `truncated`, creator, `correlation_id`, `created_at`; composite foreign keys to the investigation and evidence; evidence index; trigger `aegis_evidence_analyses_immutable` rejects UPDATE.

## Limits and deferred work

- The sandbox is in-process. It is not a container, VM or OS isolation layer and does not execute files. Do not use it on real malware or treat its output as verified.
- Supported content is UTF-8 text only up to 12,288 bytes. Binary files, archives, PCAP, memory images and large logs return `unsupported_evidence_format` until a container runner and streaming limits exist.
- No cross-evidence correlation, timeline reconstruction, external threat-intelligence enrichment, hash lookup, report persistence or agent tool call uses the analysis result yet.
- Analyses are not exposed in the web UI. The aggregate investigation report still uses evidence metadata only.
- Migration 0016 is not applied automatically to the main local database; run `npm run db:migrate`.

## Checks

```bash
npm test
npm run test:integration:aegis-analysis
npm run verify:aegis-analysis
```

Related: `docs/architecture/aegis-scope-evidence.md`, `docs/architecture/tools.md`, `docs/security/SECURITY_BASELINE.md`, ADR 0036.

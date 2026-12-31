# ADR 0036 — AEGIS Evidence Parsing and Sandbox Baseline (AEG-11)

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-12-31 |
| Phase / milestone | Phase 3 / AEG-11 |

## Context

PDF 03 §5 step 5 requires AEGIS to parse evidence in controlled environments. PDF 04 §8 requires untrusted evidence to be analyzed as copies in isolated environments with CPU, memory, disk, process, time and network limits. The AEG-02 baseline stores evidence as immutable bytes up to 12,288 bytes per item and exposes metadata only. AEG-03 to AEG-10 added role agents, orchestration and an aggregate report that uses role outputs and evidence metadata only. The AEG-10 review listed evidence content parsing, hash re-check verification and an isolated sandbox as the next work.

## Decision

1. **Bounded deterministic parser.** Add `evidence-sandbox.js` with a strict UTF-8 text parser. It classifies `json`, `log` or `text`, extracts bounded structural metadata, log levels and events, text excerpts and a small list of unverified indicators. It never evaluates or executes content.
2. **In-process boundary with hard limits.** The parser runs on a fresh copy of the evidence buffer in the API process. It has no filesystem, network, shell, process, environment or model access. Input is capped at 12,288 bytes, lines at 500, events at 30, indicators at 20, output at 12,288 bytes and the wall-clock deadline at 250 ms.
3. **Integrity and readiness re-check.** Parsing locks the investigation, requires `ACTIVE`, defined scope and current authorization, recomputes evidence SHA-256 and size, and runs the parser only on a matching copy.
4. **Immutable analyses.** Migration 0016 adds `aegis_evidence_analyses` with composite workspace and evidence references, bounded JSONB result, result SHA-256 and an UPDATE-blocking trigger. Each parse inserts one new row. Reads list the latest 20.
5. **Permissions and audit.** Parse needs `investigations.manage` plus AEGIS. Analysis reads need `investigations.read` plus AEGIS. The audit event `evidence.analyze` records identifiers, format, line count, truncation flag and result hash only. Evidence bytes, excerpts, indicators and filenames are not audited.
6. **Honest isolation limit.** This is a sandbox baseline, not an OS or container sandbox. Container isolation, non-root users, cgroup limits, network egress policy and untrusted binary or malware execution remain deferred.

## Consequences

- A user can parse uploaded UTF-8 evidence without any external service and get a reproducible, hash-addressed result.
- Binary, malformed or oversized evidence returns `400 unsupported_evidence_format`, and slow parses return `504 analysis_timeout`.
- Results are advisory and unverified. Role agents, reports and the web UI do not consume them yet.
- A later container runner must replace the in-process boundary before real malware, binary or large-file analysis.

## Alternatives rejected

- **Container sandbox now.** The local stack has no reviewed sandbox image, cgroup limits or egress policy. Adding an unreviewed Docker socket path would break the no-host-socket rule in PDF 04 §8.
- **Store parsed text inline.** Storing excerpts or indicators in audit rows or log lines would widen the data exposure. Results stay in the bounded analysis table only.
- **Parse in the Python runtime.** The runtime is for agent execution and model calls. Evidence parsing stays in the AEGIS API module behind its own permission and readiness checks.

## Links

- `docs/architecture/aegis-evidence-analysis.md`
- `infrastructure/database/migrations/0016_aegis_evidence_analysis.sql`
- `docs/architecture/aegis-scope-evidence.md`

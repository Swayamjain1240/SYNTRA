# SYNTRA — Web Frontend Integration and Observability (P10)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 4 / P10 (roadmap P10 frontend integration and observability) |
| Source of truth | `SYNTRA_01` FR-01, FR-02, FR-03, FR-04, FR-05, FR-13, FR-14, FR-16, FR-17, NFR-07, NFR-08, §14; `SYNTRA_02` §7; `SYNTRA_03` §2–§3, §6, §12; `SYNTRA_04` §2, §4, §12, §14; ADR 0031 |
| Code | `apps/web/`, `apps/web/smoke/`, `infrastructure/scripts/verify-web.sh` |
| Existing APIs used | auth, workspaces, commands, GENESIS projects/requirements/designs, AEGIS investigations/scope/authorization/evidence/orchestration/report, notifications, observability, usage, agents |

## Scope confirmed from the plan and PDFs

The README roadmap names P10 **Frontend integration and observability**. The PDFs define the web client and views:

- `SYNTRA_01` FR-01 and FR-02: register, login/logout, session handling, workspace selection and roles.
- FR-03 and PDF 03 §6: Command Center objective intake, classification, plan review, approval and consolidated result.
- FR-04 and PDF 03 §4: GENESIS project setup, requirements review and design approval.
- FR-05 and PDF 03 §5: AEGIS investigation, scope, authorization, evidence and aggregate report.
- FR-13 and FR-17: workflow, task, agent, approval, audit and trace views; PDF 03 §3 lists the main dashboard, monitoring, notifications, usage and settings areas.
- `SYNTRA_04` §4: React, Vite and Tailwind CSS; no provider key in frontend bundles, prompts, logs, screenshots or source control; no workflow state only in a browser connection.
- `SYNTRA_02` §7: Socket.IO live updates are optional for this baseline; the client recovers state from the API.

P10 delivers the first web client scaffold and real API integration for the core flows. It does not add a database migration, new backend contract, provider call, active action, Socket.IO live push, email delivery, artifact download or production deployment.

## Application shape

| Path | Purpose |
|---|---|
| `apps/web/package.json` | `@syntra/web` workspace with React 19, Vite, Tailwind CSS and `node --test` tests |
| `apps/web/vite.config.js` | Build plus local dev server on `127.0.0.1`; proxies `/api` to the local API |
| `apps/web/src/App.jsx` | Session restore, header, workspace switcher and hash routes |
| `apps/web/src/lib/http.js` | Shared API client: access token in memory, Bearer header, one refresh retry on 401 |
| `apps/web/src/lib/routes.js` | Small hash router for workspace views |
| `apps/web/src/pages/` | Landing/auth/workspaces, dashboard, command center, GENESIS, AEGIS, monitoring, notifications and usage |
| `apps/web/src/components/ui.jsx` | Shared cards, badges, alerts, fields and buttons |
| `apps/web/src/lib/files.js` | Bounded evidence file check (12,288 bytes) and base64 read |
| `apps/web/smoke/browser-smoke.mjs` | Headless Playwright smoke test for the signed-in web flows against the local stack |

## Routes and views

Hash routing is used so the local preview needs no server rewrite rule:

- `#/` landing overview, `#/login`, `#/register`, `#/workspaces`
- `#/w/:workspaceId/dashboard` — overview counts, pending approvals, recent workflows, inbox and usage snapshot
- `#/w/:workspaceId/commands` — command list, create, classify, plan, AEGIS handoff form, approval decisions, linked workflows and consolidated results
- `#/w/:workspaceId/genesis` — project list, create, configure, activate/archive, requirements analyze/edit/submit/review/revise and design create/submit/review
- `#/w/:workspaceId/aegis` — investigation list, create, configure, activate/archive, scope, authorization grant/revoke, bounded evidence upload, orchestration plan, workflow plan gate review (approve or reject) and aggregate report
- `#/w/:workspaceId/monitoring` — observability overview, queue, recent failures, pending approvals, agent list, audit events and correlation trace lookup
- `#/w/:workspaceId/notifications` — caller-owned inbox, mark read and mark all read
- `#/w/:workspaceId/usage` — ledger summary, quota, by-model, by-workflow and recent rows

The header shows the signed-in user, workspace name and role, workspace navigation and logout. Unknown workspace ids show the workspace picker instead of cross-workspace data.

## Authentication and token handling

- The access token stays in a module variable in memory only. It is not written to `localStorage`, `sessionStorage`, cookies or the DOM.
- The refresh token stays in the server-set HttpOnly cookie with `Path=/api/auth`. The API client uses `credentials: 'same-origin'`.
- On start the client calls `POST /api/auth/refresh` once to restore the session. If refresh fails, the app shows the landing/login state.
- A protected request that receives `401` tries one refresh, repeats the request once and otherwise returns the original error. A failed refresh does not loop.
- Logout calls `POST /api/auth/logout`, clears the in-memory token and returns to the login page.

## Local development and same-origin proxy

The Vite dev server binds to `127.0.0.1` and proxies `/api` to `API_PUBLIC_URL` (default `http://127.0.0.1:4000`). Browser requests go to the Vite origin, so the refresh cookie is same-origin and no CORS headers are needed yet. The client never reads server secrets or root `.env`.

```bash
# Terminal 1: Python AI runtime (agent runs need it; LLM stays disabled)
cd services/ai-runtime && python -m app.server

# Terminal 2: local API and worker (see runbook)
npm run api:start
npm run worker:start

# Terminal 3: web client on http://127.0.0.1:5173
npm run web:dev

# Production-style bundle check (output in ignored apps/web/dist)
npm run web:build

# Static policy check and web unit tests
npm run verify:web
npm run test -w @syntra/web
```

## Boundaries and limits

| Item | Status | Note |
|---|---|---|
| Core web flows | Done baseline | Auth, workspaces, dashboard, Command Center, GENESIS, AEGIS, monitoring/audit/trace, inbox and usage use the existing API |
| Same-origin local dev | Done baseline | Vite proxy on localhost; no CORS/CSRF change yet |
| Production static hosting / reverse proxy | Not yet | No API static file serving or deployment configuration |
| CORS and CSRF for a separate web origin | Not yet | Required before the browser and API run on different origins or outside localhost |
| Socket.IO / live push | Not yet | Manual refresh and page load reads; workflow state stays in PostgreSQL |
| Workspace member/settings UI | Not yet | Workspace list/create and role display exist; member management remains API-only |
| Agent registry management UI | Not yet | Monitoring shows registered agents; register/version/status changes remain API-only |
| Memory UI and workflow plan/custom task UI | Not yet | APIs exist; not exposed in this web baseline |
| GENESIS role workflow and full artifact views | Not yet | Projects, requirements and designs are integrated; full role-output and artifact history views remain later work |
| AEGIS evidence download and artifact service | Not yet | Upload is bounded to 12,288 bytes; reads show metadata only |
| Report publishing/export | Not yet | Report is read-only aggregate JSON shown in the page; no export or distribution |
| Email verification, password recovery, Google OAuth | Not yet | Still requires an email/OAuth provider or explicit local decision |
| Settings UI and per-user preferences | Not yet | No preferences API exists |
| Signed-in smoke test | Automated (2026-12-31) | Headless Playwright browser smoke (`npm run smoke:web`) passes 14 checks against the local API, worker and Python runtime: login/register, workspace, Command Center, GENESIS, AEGIS plan gate and report, artifacts view and authenticated download, monitoring, inbox and usage, with no browser console or unexpected response errors. It needs the local stack running and is not part of CI; the earlier manual preview (2026-12-30) also passed |
| Accessibility, responsive and visual checks | Not yet | Basic responsive Tailwind layout only; no automated accessibility or responsive audit in this baseline |
| Real AEGIS evidence to a provider | Forbidden | `LLM_ENABLED=false`; never paste real evidence or secrets into the UI |

## Signed-in runtime smoke test (2026-12-30)

Local API, worker, Python AI runtime (`LLM_ENABLED=false`) and Vite dev server were started. Local migrations `0012` and `0013` were applied to the main local database. A temporary smoke workspace ran all UI request shapes through the Vite `/api` proxy:

- Auth: register through proxy sets the HttpOnly refresh cookie; refresh restores the session; `/me`, workspace create/list and logout work.
- Command Center: create and classify a GENESIS command, plan, approve the command gate, worker completes the three tasks and consolidated results appear.
- GENESIS: create/configure/activate project, analyze/update/submit/approve requirements, create/submit/approve architecture and database designs.
- AEGIS: install and activate the fifteen-role roster, create/configure/scope/authorize/activate investigation, upload bounded evidence, orchestrate the fifteen-role workflow, approve the plan gate, wait for worker completion and load the aggregate report.
- Observability: dashboard counts, pending approvals, notifications mark-read/read-all, audit events, correlation trace, usage summary and quota all match the page fields.
- Browser preview: signed in through the login page and opened dashboard, Command Center, GENESIS, AEGIS, monitoring, inbox and usage; pages rendered persisted data with no page console errors after the API was running.

One runtime interaction issue was found and fixed: standalone AEGIS orchestration creates a workflow in `AWAITING_APPROVAL`, and the page had no control to decide the plan gate. The AEGIS workflow table now shows **Review plan gate** and then **Approve plan** or **Reject plan** using the existing `GET /workflows/:id` and `POST /workflows/:id/approvals/:approvalId/decision` routes. A unit test covers those calls. Pages still need manual **Refresh** after a worker finishes because live push is deferred.

The smoke data stays in the local development database as test rows. No smoke workspace or account is committed. The API, worker and Python runtime processes used for the check were stopped afterwards; the existing Vite dev server stayed up.

## Automated browser smoke test (2026-12-31)

`npm run smoke:web` runs `apps/web/smoke/browser-smoke.mjs` with Playwright 1.64.1 headless Chromium. It expects the web dev server on `http://127.0.0.1:5173`, the API on `http://127.0.0.1:4000`, the Python runtime on `http://127.0.0.1:8000` and the worker running (`LLM_ENABLED=false`). It fails fast with a clear message when a service is not reachable.

The smoke test uses a fresh test account and workspace with synthetic data only. It creates one active command agent and installs and activates the fifteen-role AEGIS roster through the API. The browser then performs these flows through the real UI:

- Register, create a workspace and load the dashboard.
- Command Center: create a GENESIS-only command, plan it, approve the gate, wait for worker completion and read consolidated results.
- GENESIS: create and configure a project, activate it, analyze/submit/approve requirements, create/submit/approve an architecture design.
- AEGIS: create/configure/scope/authorize/activate an investigation, upload a small synthetic evidence file, plan the fifteen-role workflow, review and approve the plan gate in the page, wait for worker completion and load the aggregate report.
- Artifacts: open the artifacts view, filter AEGIS reports, confirm captured workflow and task artifacts exist, download the workflow report and check the downloaded JSON.
- Monitoring: overview, agents, audit events and correlation trace lookup.
- Inbox: read notifications and mark all read.
- Usage: summary, quota and ledger sections.
- Log out, log in through the form and reload to confirm the refresh-cookie session restore.

The script also fails on browser page errors, app console errors and unexpected HTTP error responses. It allows only the expected anonymous `POST /api/auth/refresh` 401 on first load. Test rows stay in the local development database. The command is not routed in CI because it needs the live local stack. Playwright is a dev dependency of `@syntra/web`; no server secret or provider key is used.

## Artifacts view and auto-refresh

- A workspace `artifacts` view lists artifacts from the CORE-12 API with division and kind filters, size, short SHA-256, workflow link and created time. Download uses the shared API client with the Bearer token, follows one refresh on 401 and saves the bytes with the server filename. Viewer is read-only; the API enforces all permissions.
- `useAsyncData` refreshes every 5 seconds when the tab is visible, so pages update after worker jobs finish without a manual Refresh click. Pages still have a Refresh button. Pass `{ pollMs: 0 }` to turn polling off.
- The view is read-only. Artifact upload, delete and retention controls are not in the web client.

## Security notes

- No server secret, provider key or provider endpoint is referenced by browser code. `verify-web.sh` checks key names, provider terms, `process.env`, browser storage and raw HTML patterns.
- React escapes all rendered strings. No `dangerouslySetInnerHTML`, `eval` or `new Function` exists.
- Access tokens are memory-only. Refresh tokens stay HttpOnly. XSS would still be able to act in the page while it is open; keep dependencies updated and do not add untrusted script sources.
- The AEGIS evidence form checks size on the client, but the API enforces all limits, scope source/time checks, authorization and SHA-256. Client checks do not replace server validation.
- Handoff target/scope and evidence metadata are shown only to workspace members allowed by the API. They are not written to audit metadata.
- CORE-14 adds an Origin allowlist check on state-changing requests and per-IP rate limits; the Vite proxy origin is allowed. CORS headers for separate origins and CSRF tokens are still not built. Do not expose the local stack outside localhost.
- No secret, evidence content or real account token is committed. Test accounts only in examples.

## Checks

```bash
npm test                         # includes @syntra/web node tests (9 tests)
npm run web:build                # Vite production build
npm run verify:web               # static frontend policy checks
npm run smoke:web                # headless browser smoke against the local stack
npm run verify:command-center    # existing API checks still pass
```

Related: ADR 0031, `docs/architecture/overview.md`, `docs/architecture/command-center.md`, `docs/architecture/observability.md`, `docs/architecture/aegis-orchestration-integration.md`, `docs/security/SECURITY_BASELINE.md`.

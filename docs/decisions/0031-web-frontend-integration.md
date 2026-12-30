# ADR 0031 — Web Frontend Integration and Same-Origin Local Proxy (P10)

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-12-30 |
| Scope | Phase 4 / P10 frontend integration and observability |
| Related | ADR 0001, ADR 0004, ADR 0005, ADR 0010, ADR 0021, ADR 0030 |

## Context

Roadmap P10 is "Frontend integration and observability". `SYNTRA_03` defines the landing, authentication, dashboard, GENESIS, AEGIS, Command Center, agent monitoring, history, notifications and usage views. `SYNTRA_04` fixes React, Vite and Tailwind CSS for the browser client and forbids provider keys or secrets in frontend bundles. The API is complete through AEG-10 and has no CORS headers; the refresh cookie uses `Path=/api/auth` and `SameSite=Lax`.

## Decision

1. **Create the `@syntra/web` workspace under `apps/web`.** Use React 19, Vite, `@vitejs/plugin-react` and Tailwind CSS v4 through `@tailwindcss/vite`. Root scripts are `web:dev`, `web:build`, `verify:web` and workspace tests run in root `npm test`.
2. **Use a small hash router.** Routes use `#/w/:workspaceId/<view>` so local preview needs no server rewrite rule and no new server route. Unknown workspace ids show the workspace picker.
3. **Keep the local API same-origin with a Vite proxy.** The dev server binds to `127.0.0.1:5173` and proxies `/api` to `API_PUBLIC_URL` (default `http://127.0.0.1:4000`). This lets the HttpOnly refresh cookie stay same-origin locally. No CORS headers or CSRF token are added in P10; a separate-origin deployment needs a reviewed CORS/CSRF decision first.
4. **Keep the access token in memory only.** The client stores the short access JWT in a module variable and calls `POST /api/auth/refresh` on start or after one `401`. It does not use `localStorage`, `sessionStorage` or a readable cookie. The refresh token stays in the server-set HttpOnly cookie.
5. **Use the existing API only.** All screens call existing routes for auth, workspaces, commands, GENESIS projects/requirements/designs, AEGIS investigations/scope/authorization/evidence/orchestration/report, workflow plan gate decisions, notifications, observability, usage and agents. No database migration, runtime contract or Python change is added.
6. **Show persisted state only.** No Socket.IO/WebSocket live push is added. Users reload pages or press Refresh. Workflow and command state stay in PostgreSQL as before.
7. **Keep browser code free of secrets and provider logic.** No server secret name, provider endpoint, key field, `process.env`, raw HTML or dynamic code evaluation exists in `apps/web/src`. `verify-web.sh` enforces these rules.
8. **Use bounded evidence upload.** The AEGIS evidence form reads one local file up to 12,288 bytes and sends base64; the API still enforces all limits, scope source/time checks, authorization and SHA-256. Evidence content is never shown or downloaded.
9. **Document deferred items.** Member/settings UI, agent registry management UI, memory UI, workflow plan UI, full GENESIS role/artifact views, AEGIS download/artifact service, report publishing/export, email/OAuth flows, Socket.IO, CORS/CSRF for separate origins, and accessibility/browser visual checks are not in this baseline.

## Consequences

- Local development needs two processes: the API (and worker for workflows) plus the Vite dev server. The browser uses `http://127.0.0.1:5173`; cookies work without cross-origin changes.
- The bundle includes React and client code only. It has no secret or provider endpoint; `LLM_ENABLED=false` remains the provider control.
- API tests and domain boundaries are unchanged; web tests cover the API client, refresh retry, routing, formatting and upload size checks.
- A production build can be made with `npm run web:build`; serving it and a separate-origin API remain deployment work with a CORS/CSRF review.
- The UI is an integration baseline. A signed-in smoke test on 2026-12-30 ran login, workspaces, Command Center, GENESIS, AEGIS, monitoring, inbox and usage against the local API, worker and Python runtime, and found and fixed one missing workflow plan gate control on the AEGIS page. Responsive and accessibility audits are still pending and must be reported as unseen until done.

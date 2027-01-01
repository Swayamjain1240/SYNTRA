// Integration test for CORE-11 tool registry and controlled execution broker.
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:tools
// Uses a scratch database (syntra_tools_test), created and dropped by this test.
// The local syntra database is not changed. No external model, network or shell tool is used.

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, readConfig, getSecret } from '@syntra/shared-config';
import { createPool, resolveDatabaseUrl, runMigrations } from '@syntra/database';
import { createApp } from '../../apps/api/src/app.js';
import { createAuthService } from '../../apps/api/src/auth/service.js';
import { createStore } from '../../apps/api/src/auth/store.js';
import { createTokenService } from '../../apps/api/src/auth/tokens.js';
import { createWorkspaceService, createWorkspaceStore } from '../../apps/api/src/workspaces/index.js';
import { createAgentService, createAgentStore } from '../../apps/api/src/agents/index.js';
import { createToolService, createToolStore, createToolHandlers } from '../../apps/api/src/tools/index.js';
import { ProjectSandboxError } from '../../apps/api/src/sandbox/index.js';

const SCRATCH_DB = 'syntra_tools_test';
const PASSWORD = 'correct-horse-battery';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);
const MISSING_ID = '99999999-9999-4999-8999-999999999999';

let adminPool;
let pool;
let server;
let baseUrl;
const projectSandboxCalls = [];

async function fakeProjectSandbox(payload, context) {
  projectSandboxCalls.push({ payload, context });
  if (payload.action === 'file.write' && payload.path.includes('..')) {
    throw new ProjectSandboxError('path_outside_project');
  }
  if (payload.action === 'file.write') {
    return { path: payload.path, bytes: Buffer.byteLength(payload.content, 'utf8') };
  }
  if (payload.action === 'file.list') {
    return { path: payload.path ?? '', entries: [], count: 0, truncated: false };
  }
  return { ok: true };
}

before(async () => {
  loadEnv();
  const localUrl = new URL(resolveDatabaseUrl(process.env, { target: 'local' }));
  const adminUrl = new URL(localUrl);
  adminUrl.pathname = '/postgres';
  adminPool = createPool({ env: { DATABASE_URL_LOCAL: adminUrl.toString() } });
  await adminPool.query(`DROP DATABASE IF EXISTS ${SCRATCH_DB} WITH (FORCE)`);
  await adminPool.query(`CREATE DATABASE ${SCRATCH_DB}`);

  const testUrl = new URL(localUrl);
  testUrl.pathname = `/${SCRATCH_DB}`;
  pool = createPool({ env: { DATABASE_URL_LOCAL: testUrl.toString() } });
  await runMigrations(pool, { dir: MIGRATIONS_DIR });

  const config = readConfig(process.env);
  const tokens = createTokenService({
    accessSecret: getSecret(process.env, 'JWT_ACCESS_SECRET'),
    refreshSecret: getSecret(process.env, 'JWT_REFRESH_SECRET'),
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshTtl: process.env.JWT_REFRESH_TTL || '7d',
  });
  const authService = createAuthService({ store: createStore(pool), tokens });
  const workspaceService = createWorkspaceService({ store: createWorkspaceStore(pool) });
  const agentService = createAgentService({ store: createAgentStore(pool) });
  const toolService = createToolService({
    store: createToolStore(pool),
    handlers: createToolHandlers({ projectSandbox: fakeProjectSandbox }),
  });
  const app = createApp(config, { authService, workspaceService, agentService, toolService });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (pool) await pool.end();
  if (adminPool) {
    await adminPool.query(`DROP DATABASE IF EXISTS ${SCRATCH_DB} WITH (FORCE)`);
    await adminPool.end();
  }
});

async function api(method, path, { token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  return fetch(baseUrl + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function register(email, displayName) {
  const res = await api('POST', '/api/auth/register', {
    body: { email, password: PASSWORD, displayName },
  });
  assert.equal(res.status, 201, `register ${email}`);
  const body = await res.json();
  return { id: body.user.id, email: body.user.email, token: body.accessToken };
}

function agentPayload(overrides = {}) {
  return {
    name: 'Tool Agent',
    slug: 'tool-agent',
    division: 'genesis',
    role: 'Engineer',
    description: 'Uses allowlisted tools.',
    version: '1.0.0',
    capabilities: ['tool.use'],
    modelPolicy: { taskClass: 'tools', allowedProviders: [] },
    toolPermissions: { allow: ['core.text.keywords', 'core.echo'], deny: ['shell.exec'] },
    ...overrides,
  };
}

test('tool registry and broker enforce allowlists, roles, approvals and audit rows', async () => {
  const owner = await register('c11-owner@example.test', 'Owner User');
  const developer = await register('c11-developer@example.test', 'Developer User');
  const analyst = await register('c11-analyst@example.test', 'Analyst User');
  const viewer = await register('c11-viewer@example.test', 'Viewer User');
  const outsider = await register('c11-outsider@example.test', 'Outsider User');

  const wsRes = await api('POST', '/api/workspaces', {
    token: owner.token,
    body: { name: 'Tool Lab' },
  });
  assert.equal(wsRes.status, 201);
  const ws = (await wsRes.json()).workspace;
  for (const [email, role] of [
    [developer.email, 'developer'],
    [analyst.email, 'security_analyst'],
    [viewer.email, 'viewer'],
  ]) {
    const added = await api('POST', `/api/workspaces/${ws.id}/members`, {
      token: owner.token,
      body: { email, role },
    });
    assert.equal(added.status, 201);
  }
  const toolsPath = `/api/workspaces/${ws.id}/tools`;

  async function createActiveAgent(payload) {
    const res = await api('POST', `/api/workspaces/${ws.id}/agents`, {
      token: owner.token,
      body: payload,
    });
    const body = await res.json();
    assert.equal(res.status, 201, JSON.stringify(body));
    const agent = body.agent;
    const active = await api('PATCH', `/api/workspaces/${ws.id}/agents/${agent.id}/status`, {
      token: owner.token,
      body: { lifecycleState: 'active' },
    });
    assert.equal(active.status, 200);
    return (await active.json()).agent;
  }

  async function createTool(token, overrides = {}) {
    return api('POST', toolsPath, {
      token,
      body: {
        name: 'core.text.keywords',
        description: 'Extract keywords from supplied text.',
        division: 'genesis',
        handler: 'core.text.keywords',
        maxInputBytes: 1024,
        maxOutputBytes: 1024,
        timeoutMs: 500,
        ...overrides,
      },
    });
  }

  const genesisAgent = await createActiveAgent(agentPayload());
  const limitedAgent = await createActiveAgent(
    agentPayload({
      slug: 'limited-agent',
      name: 'Limited Agent',
      toolPermissions: { allow: [], deny: [] },
    }),
  );
  const aegisAgent = await createActiveAgent(
    agentPayload({
      slug: 'aegis-agent',
      name: 'AEGIS Agent',
      division: 'aegis',
      role: 'Security Analyst',
      toolPermissions: { allow: ['aegis.text.summary'], deny: ['shell.exec'] },
    }),
  );

  const tables = await pool.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
  );
  const names = tables.rows.map((r) => r.table_name);
  for (const expected of ['tools', 'tool_executions']) {
    assert.ok(names.includes(expected), `missing table ${expected}`);
  }
  const again = await runMigrations(pool, { dir: MIGRATIONS_DIR });
  assert.deepEqual(again.applied, [], 'second migration run must apply nothing');

  const noAuth = await api('GET', toolsPath);
  assert.equal(noAuth.status, 401);
  assert.deepEqual(await noAuth.json(), { error: 'unauthorized' });

  const created = await createTool(owner.token);
  assert.equal(created.status, 201);
  const keywordsTool = (await created.json()).tool;
  assert.equal(keywordsTool.name, 'core.text.keywords');
  assert.equal(keywordsTool.lifecycleState, 'draft');
  assert.equal(keywordsTool.requiresApproval, false);
  assert.deepEqual(keywordsTool.limits, { maxInputBytes: 1024, maxOutputBytes: 1024, timeoutMs: 500 });

  const duplicate = await createTool(owner.token);
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), { error: 'name_taken' });

  const badHandler = await createTool(owner.token, { name: 'bad.tool', handler: 'core.shell' });
  assert.equal(badHandler.status, 400);
  assert.deepEqual(await badHandler.json(), { error: 'invalid_handler' });

  const developerRegister = await createTool(developer.token, { name: 'dev.tool', handler: 'core.echo' });
  assert.equal(developerRegister.status, 403);
  assert.deepEqual(await developerRegister.json(), { error: 'forbidden' });

  const activated = await api('PATCH', `${toolsPath}/${keywordsTool.id}/status`, {
    token: owner.token,
    body: { lifecycleState: 'active' },
  });
  assert.equal(activated.status, 200);
  assert.equal((await activated.json()).tool.lifecycleState, 'active');

  // Draft tools cannot be executed.
  const draftToolRes = await createTool(owner.token, {
    name: 'core.text.summary',
    division: 'genesis',
    handler: 'core.text.summary',
  });
  assert.equal(draftToolRes.status, 201);
  const draftTool = (await draftToolRes.json()).tool;
  const draftExecution = await api('POST', `${toolsPath}/${draftTool.id}/execute`, {
    token: developer.token,
    body: { agentId: genesisAgent.id, input: { text: 'First sentence. Second sentence.' } },
  });
  assert.equal(draftExecution.status, 409);
  assert.deepEqual(await draftExecution.json(), { error: 'tool_not_active' });

  // Successful execution by a developer with an allowlisted active agent.
  const okRes = await api('POST', `${toolsPath}/${keywordsTool.id}/execute`, {
    token: developer.token,
    body: {
      agentId: genesisAgent.id,
      input: { text: 'alpha beta alpha gamma' },
      correlationId: 'corr-tools-1',
    },
  });
  assert.equal(okRes.status, 200);
  const okExecution = (await okRes.json()).execution;
  assert.equal(okExecution.status, 'SUCCEEDED');
  assert.deepEqual(okExecution.output, { keywords: ['alpha', 'beta', 'gamma'], wordCount: 4 });
  assert.equal(okExecution.correlationId, 'corr-tools-1');
  assert.equal(okExecution.toolId, keywordsTool.id);
  assert.equal(okExecution.agentVersionId, genesisAgent.currentVersion.id);

  const detailRes = await api('GET', `${toolsPath}/executions/${okExecution.id}`, {
    token: viewer.token,
  });
  assert.equal(detailRes.status, 200);
  assert.deepEqual((await detailRes.json()).execution.output, okExecution.output);

  const listExecRes = await api(
    'GET',
    `${toolsPath}/executions?toolId=${keywordsTool.id}&status=SUCCEEDED`,
    { token: viewer.token },
  );
  assert.equal(listExecRes.status, 200);
  const listedExecutions = (await listExecRes.json()).executions;
  assert.equal(listedExecutions.length, 1);
  assert.equal(listedExecutions[0].id, okExecution.id);
  assert.equal('output' in listedExecutions[0], false);

  // Viewer cannot execute; the denied call is recorded.
  const viewerRes = await api('POST', `${toolsPath}/${keywordsTool.id}/execute`, {
    token: viewer.token,
    body: { agentId: genesisAgent.id, input: { text: 'viewer secret-marker' } },
  });
  assert.equal(viewerRes.status, 403);
  assert.deepEqual(await viewerRes.json(), { error: 'forbidden' });

  // Allowlist and explicit deny policy.
  const notAllowed = await api('POST', `${toolsPath}/${keywordsTool.id}/execute`, {
    token: developer.token,
    body: { agentId: limitedAgent.id, input: { text: 'secret-marker' } },
  });
  assert.equal(notAllowed.status, 403);
  assert.deepEqual(await notAllowed.json(), { error: 'tool_not_allowlisted' });

  // Cross-user isolation.
  const outsiderList = await api('GET', toolsPath, { token: outsider.token });
  assert.equal(outsiderList.status, 404);
  assert.deepEqual(await outsiderList.json(), { error: 'workspace_not_found' });
  const outsiderExec = await api('POST', `${toolsPath}/${keywordsTool.id}/execute`, {
    token: outsider.token,
    body: { agentId: genesisAgent.id, input: { text: 'alpha' } },
  });
  assert.equal(outsiderExec.status, 404);
  assert.deepEqual(await outsiderExec.json(), { error: 'workspace_not_found' });

  // Division isolation: AEGIS tool and analyst succeed; developer is denied.
  const aegisToolRes = await createTool(owner.token, {
    name: 'aegis.text.summary',
    description: 'Summarize supplied text.',
    division: 'aegis',
    handler: 'core.text.summary',
  });
  assert.equal(aegisToolRes.status, 201);
  const aegisTool = (await aegisToolRes.json()).tool;
  const aegisActive = await api('PATCH', `${toolsPath}/${aegisTool.id}/status`, {
    token: owner.token,
    body: { lifecycleState: 'active' },
  });
  assert.equal(aegisActive.status, 200);

  const devAegisTool = await api('POST', `${toolsPath}/${aegisTool.id}/execute`, {
    token: developer.token,
    body: { agentId: genesisAgent.id, input: { text: 'One. Two.' } },
  });
  assert.equal(devAegisTool.status, 403);
  assert.deepEqual(await devAegisTool.json(), { error: 'forbidden' });

  const analystExec = await api('POST', `${toolsPath}/${aegisTool.id}/execute`, {
    token: analyst.token,
    body: { agentId: aegisAgent.id, input: { text: 'First sentence. Second sentence.', maxSentences: 1 } },
  });
  assert.equal(analystExec.status, 200);
  const analystBody = (await analystExec.json()).execution;
  assert.equal(analystBody.status, 'SUCCEEDED');
  assert.deepEqual(analystBody.output, { summary: 'First sentence.', sentenceCount: 2 });

  const devListAegis = await api('GET', `${toolsPath}?division=aegis`, { token: developer.token });
  assert.equal(devListAegis.status, 403);
  const devList = await api('GET', toolsPath, { token: developer.token });
  assert.equal(devList.status, 200);
  const devTools = (await devList.json()).tools;
  assert.ok(devTools.every((tool) => tool.division === 'genesis'));
  const ownerAegisList = await api('GET', `${toolsPath}?division=aegis`, { token: owner.token });
  assert.equal(ownerAegisList.status, 200);
  assert.equal((await ownerAegisList.json()).tools.length, 1);

  // Approval-required tool: refused without approval, accepted with an approved workflow approval.
  const echoRes = await createTool(owner.token, {
    name: 'core.echo',
    description: 'Echo text with approval.',
    division: 'genesis',
    handler: 'core.echo',
    requiresApproval: true,
  });
  assert.equal(echoRes.status, 201);
  const echoTool = (await echoRes.json()).tool;
  const echoActive = await api('PATCH', `${toolsPath}/${echoTool.id}/status`, {
    token: owner.token,
    body: { lifecycleState: 'active' },
  });
  assert.equal(echoActive.status, 200);

  const unapproved = await api('POST', `${toolsPath}/${echoTool.id}/execute`, {
    token: developer.token,
    body: { agentId: genesisAgent.id, input: { text: 'needs approval' } },
  });
  assert.equal(unapproved.status, 409);
  assert.deepEqual(await unapproved.json(), { error: 'approval_required' });

  const wf = await pool.query(
    `INSERT INTO workflows (workspace_id, division, title, objective, status, correlation_id)
     VALUES ($1, 'genesis', 'Tool approval workflow', 'Approve echo tool use', 'RUNNING', 'corr-wf-tools')
     RETURNING id`,
    [ws.id],
  );
  const workflowId = wf.rows[0].id;
  const approval = await pool.query(
    `INSERT INTO workflow_approvals (workspace_id, workflow_id, gate, status, requested_by_user_id)
     VALUES ($1, $2, 'tool', 'PENDING', $3)
     RETURNING id`,
    [ws.id, workflowId, owner.id],
  );
  const approvalId = approval.rows[0].id;

  const pendingExec = await api('POST', `${toolsPath}/${echoTool.id}/execute`, {
    token: developer.token,
    body: {
      agentId: genesisAgent.id,
      input: { text: 'pending approval' },
      workflowId,
      approvalId,
    },
  });
  assert.equal(pendingExec.status, 409);
  assert.deepEqual(await pendingExec.json(), { error: 'approval_not_approved' });

  await pool.query(
    `UPDATE workflow_approvals
     SET status = 'APPROVED', decided_by_user_id = $3, decided_at = now()
     WHERE workspace_id = $1 AND id = $2`,
    [ws.id, approvalId, owner.id],
  );
  const approvedExec = await api('POST', `${toolsPath}/${echoTool.id}/execute`, {
    token: developer.token,
    body: {
      agentId: genesisAgent.id,
      input: { text: 'approved text' },
      workflowId,
      approvalId,
      correlationId: 'corr-approved',
    },
  });
  assert.equal(approvedExec.status, 200);
  const approvedBody = (await approvedExec.json()).execution;
  assert.equal(approvedBody.status, 'SUCCEEDED');
  assert.deepEqual(approvedBody.output, { text: 'approved text' });
  assert.equal(approvedBody.workflowId, workflowId);
  assert.equal(approvedBody.approvalId, approvalId);

  const badWorkflow = await api('POST', `${toolsPath}/${keywordsTool.id}/execute`, {
    token: developer.token,
    body: {
      agentId: genesisAgent.id,
      input: { text: 'alpha' },
      workflowId: MISSING_ID,
    },
  });
  assert.equal(badWorkflow.status, 400);
  assert.deepEqual(await badWorkflow.json(), { error: 'invalid_workflow' });

  // Disabled tool is refused.
  const disabled = await api('PATCH', `${toolsPath}/${keywordsTool.id}/status`, {
    token: owner.token,
    body: { lifecycleState: 'disabled' },
  });
  assert.equal(disabled.status, 200);
  const afterDisable = await api('POST', `${toolsPath}/${keywordsTool.id}/execute`, {
    token: developer.token,
    body: { agentId: genesisAgent.id, input: { text: 'alpha' } },
  });
  assert.equal(afterDisable.status, 409);
  assert.deepEqual(await afterDisable.json(), { error: 'tool_not_active' });

  // Denied executions and audit rows exist; input and output content are not stored in audit rows.
  const deniedRows = await pool.query(
    `SELECT status, error_code, input_keys::text AS input_keys
     FROM tool_executions
     WHERE workspace_id = $1 AND status = 'DENIED'
     ORDER BY created_at`,
    [ws.id],
  );
  const codes = deniedRows.rows.map((row) => row.error_code);
  for (const expected of [
    'tool_not_active',
    'forbidden',
    'tool_not_allowlisted',
    'approval_required',
    'approval_not_approved',
  ]) {
    assert.ok(codes.includes(expected), `missing denied execution ${expected}`);
  }
  assert.equal(deniedRows.rows.every((row) => row.input_keys === '["text"]'), true);

  const auditRows = await pool.query(
    `SELECT action, outcome, metadata
     FROM audit_events
     WHERE workspace_id = $1 AND action = 'tool.execute'
     ORDER BY created_at`,
    [ws.id],
  );
  assert.ok(auditRows.rows.some((row) => row.outcome === 'ok'));
  assert.ok(auditRows.rows.some((row) => row.outcome === 'denied'));
  const auditText = JSON.stringify(auditRows.rows);
  assert.equal(auditText.includes('secret-marker'), false);
  assert.equal(auditText.includes('approved text'), false);

  const toolAudit = await pool.query(
    `SELECT action, outcome FROM audit_events
     WHERE workspace_id = $1 AND action IN ('tool.register', 'tool.status_change')
     ORDER BY created_at`,
    [ws.id],
  );
  assert.ok(toolAudit.rows.some((row) => row.action === 'tool.register' && row.outcome === 'ok'));
  assert.ok(toolAudit.rows.some((row) => row.action === 'tool.register' && row.outcome === 'denied'));
  assert.ok(toolAudit.rows.some((row) => row.action === 'tool.status_change' && row.outcome === 'ok'));

  // Execution rows are append-only.
  await assert.rejects(
    () => pool.query('UPDATE tool_executions SET status = $3 WHERE workspace_id = $1 AND id = $2', [
      ws.id,
      okExecution.id,
      'DENIED',
    ]),
    /append-only/,
  );
});

test('GENESIS project tools enforce project boundary, approval, sandbox policy and audit rows', async () => {
  projectSandboxCalls.length = 0;
  const owner = await register('p202-owner@example.test', 'Project Owner');
  const wsRes = await api('POST', '/api/workspaces', {
    token: owner.token,
    body: { name: 'Project Tool Lab' },
  });
  assert.equal(wsRes.status, 201);
  const ws = (await wsRes.json()).workspace;

  const projectRes = await pool.query(
    `INSERT INTO genesis_projects (workspace_id, name, objective, status, correlation_id, created_by_user_id)
     VALUES ($1, 'Synthetic Project', 'Exercise project tools', 'ACTIVE', 'corr-p202', $2)
     RETURNING id`,
    [ws.id, owner.id],
  );
  const projectId = projectRes.rows[0].id;
  const archivedRes = await pool.query(
    `INSERT INTO genesis_projects (workspace_id, name, objective, status, correlation_id, created_by_user_id)
     VALUES ($1, 'Archived Project', 'Archived project tools', 'ARCHIVED', 'corr-p202-arch', $2)
     RETURNING id`,
    [ws.id, owner.id],
  );
  const archivedProjectId = archivedRes.rows[0].id;

  const agentRes = await api('POST', `/api/workspaces/${ws.id}/agents`, {
    token: owner.token,
    body: agentPayload({
      name: 'Project Builder',
      slug: 'project-builder',
      toolPermissions: {
        allow: ['genesis.project.file.write', 'genesis.project.file.list'],
        deny: [],
      },
    }),
  });
  assert.equal(agentRes.status, 201);
  const agentDraft = (await agentRes.json()).agent;
  const agentActive = await api('PATCH', `/api/workspaces/${ws.id}/agents/${agentDraft.id}/status`, {
    token: owner.token,
    body: { lifecycleState: 'active' },
  });
  assert.equal(agentActive.status, 200);
  const agent = (await agentActive.json()).agent;

  const toolsPath = `/api/workspaces/${ws.id}/tools`;
  const createRes = await api('POST', toolsPath, {
    token: owner.token,
    body: {
      name: 'genesis.project.file.write',
      description: 'Write a file in the project workspace.',
      division: 'genesis',
      handler: 'genesis.project.file.write',
      requiresApproval: true,
      maxInputBytes: 16384,
      maxOutputBytes: 8192,
      timeoutMs: 5000,
    },
  });
  assert.equal(createRes.status, 201, JSON.stringify(await createRes.clone().json()));
  const writeTool = (await createRes.json()).tool;
  const missingApproval = await api('POST', toolsPath, {
    token: owner.token,
    body: {
      name: 'genesis.project.file.write',
      description: 'Write without approval.',
      division: 'genesis',
      handler: 'genesis.project.file.write',
      requiresApproval: false,
    },
  });
  assert.equal(missingApproval.status, 400);
  assert.deepEqual(await missingApproval.json(), { error: 'invalid_requires_approval' });

  const listRes = await api('POST', toolsPath, {
    token: owner.token,
    body: {
      name: 'genesis.project.file.list',
      description: 'List project files.',
      division: 'genesis',
      handler: 'genesis.project.file.list',
      maxInputBytes: 1024,
      maxOutputBytes: 8192,
      timeoutMs: 5000,
    },
  });
  assert.equal(listRes.status, 201);
  const listTool = (await listRes.json()).tool;
  for (const tool of [writeTool, listTool]) {
    const active = await api('PATCH', `${toolsPath}/${tool.id}/status`, {
      token: owner.token,
      body: { lifecycleState: 'active' },
    });
    assert.equal(active.status, 200);
  }

  // No project reference is denied and recorded.
  const noProject = await api('POST', `${toolsPath}/${listTool.id}/execute`, {
    token: owner.token,
    body: { agentId: agent.id, input: {} },
  });
  assert.equal(noProject.status, 400);
  assert.deepEqual(await noProject.json(), { error: 'invalid_project' });
  const archived = await api('POST', `${toolsPath}/${listTool.id}/execute`, {
    token: owner.token,
    body: { agentId: agent.id, projectId: archivedProjectId, input: {} },
  });
  assert.equal(archived.status, 409);
  assert.deepEqual(await archived.json(), { error: 'project_archived' });

  // Read tool runs inside the sandbox for the active project.
  const listOk = await api('POST', `${toolsPath}/${listTool.id}/execute`, {
    token: owner.token,
    body: { agentId: agent.id, projectId, input: {}, correlationId: 'corr-p202-list' },
  });
  assert.equal(listOk.status, 200);
  const listExec = (await listOk.json()).execution;
  assert.equal(listExec.status, 'SUCCEEDED');
  assert.equal(listExec.projectId, projectId);
  assert.equal(projectSandboxCalls.at(-1).context.projectId, projectId);
  assert.equal(projectSandboxCalls.at(-1).payload.action, 'file.list');

  // Write tool needs an approved workflow approval and records project attribution.
  const wf = await pool.query(
    `INSERT INTO workflows (workspace_id, division, project_id, title, objective, status, correlation_id)
     VALUES ($1, 'genesis', $2, 'Project tool workflow', 'Approve project write', 'RUNNING', 'corr-p202-wf')
     RETURNING id`,
    [ws.id, projectId],
  );
  const workflowId = wf.rows[0].id;
  const approval = await pool.query(
    `INSERT INTO workflow_approvals (workspace_id, workflow_id, gate, status, requested_by_user_id)
     VALUES ($1, $2, 'tool', 'APPROVED', $3)
     RETURNING id`,
    [ws.id, workflowId, owner.id],
  );
  const approvalId = approval.rows[0].id;

  const unapproved = await api('POST', `${toolsPath}/${writeTool.id}/execute`, {
    token: owner.token,
    body: {
      agentId: agent.id,
      projectId,
      workflowId,
      input: { path: 'src/app.js', content: 'secret-marker' },
    },
  });
  assert.equal(unapproved.status, 409);
  assert.deepEqual(await unapproved.json(), { error: 'approval_required' });

  const writeOk = await api('POST', `${toolsPath}/${writeTool.id}/execute`, {
    token: owner.token,
    body: {
      agentId: agent.id,
      projectId,
      workflowId,
      approvalId,
      input: { path: 'src/app.js', content: 'secret-marker' },
      correlationId: 'corr-p202-write',
    },
  });
  assert.equal(writeOk.status, 200);
  const writeExec = (await writeOk.json()).execution;
  assert.equal(writeExec.status, 'SUCCEEDED');
  assert.equal(writeExec.projectId, projectId);
  assert.equal(writeExec.workflowId, workflowId);
  assert.equal(writeExec.approvalId, approvalId);
  assert.deepEqual(writeExec.output, { path: 'src/app.js', bytes: 13 });
  const dbExecution = await pool.query(
    'SELECT project_id, error_code FROM tool_executions WHERE workspace_id = $1 AND id = $2',
    [ws.id, writeExec.id],
  );
  assert.equal(dbExecution.rows[0].project_id, projectId);

  // Sandbox path denial becomes a denied execution and audit row.
  const escape = await api('POST', `${toolsPath}/${writeTool.id}/execute`, {
    token: owner.token,
    body: {
      agentId: agent.id,
      projectId,
      workflowId,
      approvalId,
      input: { path: '../escape', content: 'secret-marker' },
    },
  });
  assert.equal(escape.status, 403);
  assert.deepEqual(await escape.json(), { error: 'path_outside_project' });
  const deniedRow = await pool.query(
    `SELECT status, error_code, project_id FROM tool_executions
     WHERE workspace_id = $1 AND error_code = 'path_outside_project'
     ORDER BY created_at DESC LIMIT 1`,
    [ws.id],
  );
  assert.equal(deniedRow.rows[0].status, 'DENIED');
  assert.equal(deniedRow.rows[0].project_id, projectId);

  const auditRows = await pool.query(
    `SELECT metadata FROM audit_events
     WHERE workspace_id = $1 AND action = 'tool.execute'
     ORDER BY created_at`,
    [ws.id],
  );
  assert.ok(auditRows.rows.some((row) => row.metadata.projectId === projectId));
  assert.equal(JSON.stringify(auditRows.rows).includes('secret-marker'), false);
});

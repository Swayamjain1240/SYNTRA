// Integration test for AEG-03 AEGIS Threat Intelligence and OSINT role agents.
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:aegis-agents
// Uses a scratch database (syntra_aeg03_test), created and dropped by this test.
// The local syntra database is not changed. The Python runtime is faked in-process.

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
import { createRunService, createRunStore } from '../../apps/api/src/runs/index.js';
import {
  createWorkflowService,
  createWorkflowStore,
  createWorkflowEngineStore,
  createWorkflowEngine,
} from '../../apps/api/src/workflows/index.js';
import { createMemoryStore } from '../../apps/api/src/memory/index.js';
import {
  createInvestigationService,
  createInvestigationStore,
} from '../../apps/api/src/aegis/index.js';
import {
  createJobStore,
  createJobWorker,
  createAgentRunHandler,
  createAgentRunDeadLetterHandler,
  createWorkflowTickHandler,
} from '../../apps/api/src/jobs/index.js';

const SCRATCH_DB = 'syntra_aeg03_test';
const PASSWORD = 'correct-horse-battery';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);
const THREAT_SLUG = 'threat-intelligence-agent';
const OSINT_SLUG = 'osint-agent';
const RAW_EVIDENCE = 'AEG-03-EVIDENCE-ONLY-SECRET\n';

let adminPool;
let pool;
let server;
let baseUrl;
let worker;
let engine;
const runtimeState = { calls: [], handler: null };
const runtimeClient = {
  async executeAgentTask(task) {
    runtimeState.calls.push(task);
    return runtimeState.handler(task);
  },
};
const ctx = {};

function validResult(task, summary) {
  return {
    contractVersion: task.contractVersion,
    taskId: task.taskId,
    workspaceId: task.workspaceId,
    agentId: task.agentId,
    status: 'SUCCEEDED',
    summary: summary ?? `Completed ${task.metadata?.taskKey ?? 'task'}.`,
    outputs: [{ name: 'summary', kind: 'text', summary: task.objective }],
    artifacts: [],
    metadata: { runtime: 'ai-runtime', modelCalled: false, toolCalled: false },
  };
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
  const agentStore = createAgentStore(pool);
  const agentService = createAgentService({ store: agentStore });
  const runsStore = createRunStore(pool);
  const jobStore = createJobStore(pool);
  const runService = createRunService({ store: runsStore, jobMaxAttempts: 2 });
  const workflowStore = createWorkflowStore(pool);
  const engineStore = createWorkflowEngineStore(pool);
  const workflowService = createWorkflowService({ store: workflowStore });
  const investigationService = createInvestigationService({
    store: createInvestigationStore(pool),
    agentStore,
  });
  engine = createWorkflowEngine({
    workflowStore,
    engineStore,
    memoryStore: createMemoryStore(pool),
    jobStore,
    jobMaxAttempts: 2,
    retryDelayMs: 0,
  });
  const app = createApp(config, {
    authService,
    workspaceService,
    agentService,
    runService,
    workflowService,
    investigationService,
  });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  worker = createJobWorker({
    store: jobStore,
    handlers: {
      'agent.run': createAgentRunHandler({
        runsStore,
        runtimeClient,
        onRunFinished: (run) => engine.scheduleForRun(run),
      }),
      'workflow.tick': createWorkflowTickHandler({ workflowEngine: engine }),
    },
    queues: ['aegis', 'genesis'],
    workerId: 'aeg03-test-worker',
    leaseMs: 30000,
    backoff: { baseDelayMs: 0, maxDelayMs: 0 },
    onDeadLetter: createAgentRunDeadLetterHandler({
      runsStore,
      onRunFinished: (run) => engine.scheduleForRun(run),
    }),
    logger: { error() {} },
  });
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

async function drain(maxSteps = 60) {
  for (let step = 0; step < maxSteps; step += 1) {
    const result = await worker.runOnce();
    if (!result.worked) return step;
  }
  throw new Error('worker did not drain');
}

test('AEGIS roster install creates the two role agents once, enforces permissions and writes safe audit', async () => {
  ctx.owner = await register('aeg03-owner@example.test', 'Owner User');
  ctx.dev = await register('aeg03-dev@example.test', 'Developer User');
  ctx.sec = await register('aeg03-sec@example.test', 'Security User');
  ctx.viewer = await register('aeg03-viewer@example.test', 'Viewer User');
  ctx.outsider = await register('aeg03-outsider@example.test', 'Outsider User');

  const wsRes = await api('POST', '/api/workspaces', {
    token: ctx.owner.token,
    body: { name: 'AEGIS Roster Lab' },
  });
  assert.equal(wsRes.status, 201);
  ctx.ws = (await wsRes.json()).workspace;
  for (const [email, role] of [
    ['aeg03-dev@example.test', 'developer'],
    ['aeg03-sec@example.test', 'security_analyst'],
    ['aeg03-viewer@example.test', 'viewer'],
  ]) {
    const added = await api('POST', `/api/workspaces/${ctx.ws.id}/members`, {
      token: ctx.owner.token,
      body: { email, role },
    });
    assert.equal(added.status, 201);
  }

  const rosterPath = `/api/workspaces/${ctx.ws.id}/aegis/roster/install`;
  assert.equal((await api('POST', rosterPath, { body: {} })).status, 401);
  assert.equal((await api('POST', rosterPath, { token: ctx.outsider.token, body: {} })).status, 404);
  assert.equal((await api('POST', rosterPath, { token: ctx.viewer.token, body: {} })).status, 403);
  assert.equal((await api('POST', rosterPath, { token: ctx.dev.token, body: {} })).status, 403);
  const secDenied = await api('POST', rosterPath, { token: ctx.sec.token, body: {} });
  assert.equal(secDenied.status, 403);
  assert.deepEqual(await secDenied.json(), { error: 'forbidden' });

  for (const body of [
    { roles: [] },
    { roles: ['product_manager'] },
    { roles: ['threat_intelligence_agent', 'threat_intelligence_agent'] },
    { roles: 7 },
  ]) {
    const invalid = await api('POST', rosterPath, { token: ctx.owner.token, body });
    assert.equal(invalid.status, 400, JSON.stringify(body));
    assert.deepEqual(await invalid.json(), { error: 'invalid_roles' });
  }
  const empty = await pool.query('SELECT count(*)::int AS n FROM agents WHERE workspace_id = $1', [ctx.ws.id]);
  assert.equal(empty.rows[0].n, 0, 'invalid requests must not register agents');

  const created = await api('POST', rosterPath, { token: ctx.owner.token, body: {} });
  assert.equal(created.status, 201);
  const roster = (await created.json()).roster;
  assert.deepEqual(roster.roles, ['threat_intelligence_agent', 'osint_agent']);
  assert.deepEqual(roster.created, [THREAT_SLUG, OSINT_SLUG]);
  assert.deepEqual(roster.existing, []);
  assert.equal(roster.agents.length, 2);
  const threat = roster.agents[0];
  const osint = roster.agents[1];
  assert.equal(threat.role, 'Threat Intelligence Agent');
  assert.equal(threat.slug, THREAT_SLUG);
  assert.equal(threat.division, 'aegis');
  assert.equal(threat.lifecycleState, 'draft');
  assert.equal(threat.version, '1.0.0');
  assert.deepEqual(threat.capabilities, ['threat.intelligence']);
  assert.equal(osint.role, 'OSINT Agent');
  assert.equal(osint.slug, OSINT_SLUG);
  assert.equal(osint.division, 'aegis');
  assert.equal(osint.lifecycleState, 'draft');
  assert.deepEqual(osint.capabilities, ['osint.assessment']);

  const rows = await pool.query(
    `SELECT a.slug, a.role, a.division, v.version, v.contract_version, v.capabilities,
            v.model_policy, v.tool_permissions
     FROM agents a
     JOIN agent_versions v ON v.workspace_id = a.workspace_id AND v.agent_id = a.id
     WHERE a.workspace_id = $1 ORDER BY a.slug`,
    [ctx.ws.id],
  );
  assert.equal(rows.rows.length, 2);
  for (const row of rows.rows) {
    assert.equal(row.division, 'aegis');
    assert.equal(row.version, '1.0.0');
    assert.equal(row.contract_version, '1.0');
    assert.equal(row.model_policy.taskClass, 'analysis');
    assert.deepEqual(row.model_policy.allowedProviders, []);
    assert.equal(row.model_policy.maxTokens, 4000);
    assert.deepEqual(row.tool_permissions.allow, ['artifacts.read']);
    assert.ok(row.tool_permissions.deny.includes('network.request'));
    assert.ok(row.tool_permissions.deny.includes('shell.exec'));
  }

  const audits = await pool.query(
    `SELECT action, resource_type, outcome, division, metadata
     FROM audit_events WHERE workspace_id = $1 AND action = 'aegis.roster_install'
       AND outcome = 'ok' ORDER BY id`,
    [ctx.ws.id],
  );
  assert.equal(audits.rows.length, 1);
  assert.equal(audits.rows[0].resource_type, 'roster');
  assert.equal(audits.rows[0].outcome, 'ok');
  assert.equal(audits.rows[0].division, 'aegis');
  assert.deepEqual(audits.rows[0].metadata.roles, ['threat_intelligence_agent', 'osint_agent']);
  assert.deepEqual(audits.rows[0].metadata.created, [THREAT_SLUG, OSINT_SLUG]);
  assert.deepEqual(audits.rows[0].metadata.existing, []);
  const deniedAudits = await pool.query(
    `SELECT outcome, metadata FROM audit_events
     WHERE workspace_id = $1 AND action = 'aegis.roster_install' AND outcome = 'denied' ORDER BY id`,
    [ctx.ws.id],
  );
  assert.ok(deniedAudits.rows.length >= 3);
  assert.ok(deniedAudits.rows.every((row) => row.metadata && typeof row.metadata.reason === 'string'));

  const again = await api('POST', rosterPath, { token: ctx.owner.token, body: {} });
  assert.equal(again.status, 200);
  const againBody = (await again.json()).roster;
  assert.deepEqual(againBody.created, []);
  assert.deepEqual(againBody.existing, [THREAT_SLUG, OSINT_SLUG]);
  const count = await pool.query('SELECT count(*)::int AS n FROM agents WHERE workspace_id = $1', [ctx.ws.id]);
  assert.equal(count.rows[0].n, 2);

  for (const agent of [threat, osint]) {
    const active = await api('PATCH', `/api/workspaces/${ctx.ws.id}/agents/${agent.id}/status`, {
      token: ctx.owner.token,
      body: { lifecycleState: 'active' },
    });
    assert.equal(active.status, 200);
    assert.equal((await active.json()).agent.lifecycleState, 'active');
  }
  ctx.threat = threat;
  ctx.osint = osint;
  const listed = await api('GET', `/api/workspaces/${ctx.ws.id}/agents?division=aegis`, {
    token: ctx.viewer.token,
  });
  assert.equal(listed.status, 200);
  assert.equal((await listed.json()).agents.length, 2);
});

test('AEGIS workflow sends role metadata to Threat Intelligence and OSINT agents without evidence content', async () => {
  runtimeState.calls = [];
  runtimeState.handler = async (task) => validResult(task);
  const invBase = `/api/workspaces/${ctx.ws.id}/aegis/investigations`;

  const created = await api('POST', invBase, {
    token: ctx.sec.token,
    body: { name: 'AEG-03 Roster Case', objective: 'Investigate suspicious login events.' },
  });
  assert.equal(created.status, 201);
  const inv = (await created.json()).investigation;
  assert.equal((await api('PUT', `${invBase}/${inv.id}/configuration`, {
    token: ctx.sec.token,
    body: { incidentType: 'incident' },
  })).status, 200);
  assert.equal((await api('PUT', `${invBase}/${inv.id}/scope`, {
    token: ctx.sec.token,
    body: {
      assets: ['auth-logs'],
      timeRange: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' },
      exclusions: [],
    },
  })).status, 200);
  assert.equal((await api('POST', `${invBase}/${inv.id}/authorization`, {
    token: ctx.sec.token,
    body: { confirmed: true, authority: 'Security Manager', reference: 'CASE-43' },
  })).status, 200);
  assert.equal((await api('POST', `${invBase}/${inv.id}/activate`, {
    token: ctx.sec.token,
  })).status, 200);
  const evidence = await api('POST', `${invBase}/${inv.id}/evidence`, {
    token: ctx.sec.token,
    body: {
      filename: 'auth.log',
      kind: 'log',
      source: 'auth-logs',
      collectedAt: '2026-12-01T10:00:00Z',
      contentBase64: Buffer.from(RAW_EVIDENCE).toString('base64'),
    },
  });
  assert.equal(evidence.status, 201);

  const wfBase = `/api/workspaces/${ctx.ws.id}/workflows`;
  const wfRes = await api('POST', wfBase, {
    token: ctx.sec.token,
    body: {
      division: 'aegis',
      title: 'AEG-03 role dispatch',
      objective: 'Enrich suspicious login findings with permitted public sources.',
      investigationId: inv.id,
      maxParallelTasks: 2,
    },
  });
  assert.equal(wfRes.status, 201);
  const wf = (await wfRes.json()).workflow;

  const planned = await api('POST', `${wfBase}/${wf.id}/plan`, {
    token: ctx.sec.token,
    body: {
      requireApproval: false,
      tasks: [
        {
          key: 'threat',
          title: 'Threat enrichment',
          objective: 'Enrich login findings with threat intelligence.',
          capability: 'threat.intelligence',
        },
        {
          key: 'osint',
          title: 'OSINT assessment',
          objective: 'Assess permitted public sources for the case.',
          capability: 'osint.assessment',
          dependsOn: ['threat'],
        },
      ],
    },
  });
  assert.equal(planned.status, 200);
  const plannedBody = (await planned.json()).workflow;
  assert.equal(plannedBody.status, 'PLANNED');
  const byKey = Object.fromEntries(plannedBody.tasks.map((t) => [t.taskKey, t]));
  assert.equal(byKey.threat.agentId, ctx.threat.id);
  assert.equal(byKey.osint.agentId, ctx.osint.id);

  const started = await api('POST', `${wfBase}/${wf.id}/start`, { token: ctx.sec.token });
  assert.equal(started.status, 200);
  assert.equal((await started.json()).workflow.status, 'RUNNING');

  await drain();
  const doneRes = await api('GET', `${wfBase}/${wf.id}`, { token: ctx.sec.token });
  assert.equal(doneRes.status, 200);
  const done = (await doneRes.json()).workflow;
  assert.equal(done.status, 'COMPLETED');
  assert.ok(done.tasks.every((t) => t.status === 'SUCCEEDED'));

  assert.equal(runtimeState.calls.length, 2);
  const threatTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'threat');
  const osintTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'osint');
  assert.ok(threatTask && osintTask);
  assert.equal(threatTask.division, 'aegis');
  assert.equal(threatTask.objective, 'Enrich login findings with threat intelligence.');
  assert.equal(threatTask.metadata.agentRole, 'Threat Intelligence Agent');
  assert.equal(threatTask.metadata.agentSlug, THREAT_SLUG);
  assert.ok(threatTask.inputs.map((i) => i.name).includes('workflow_objective'));
  assert.equal(osintTask.division, 'aegis');
  assert.equal(osintTask.objective, 'Assess permitted public sources for the case.');
  assert.equal(osintTask.metadata.agentRole, 'OSINT Agent');
  assert.equal(osintTask.metadata.agentSlug, OSINT_SLUG);
  assert.ok(osintTask.inputs.map((i) => i.name).includes('dependency.threat'));

  const serialized = JSON.stringify(runtimeState.calls);
  assert.equal(serialized.includes(RAW_EVIDENCE.trim()), false, 'raw evidence must not enter task inputs');
  assert.equal(
    serialized.includes(Buffer.from(RAW_EVIDENCE).toString('base64')),
    false,
    'evidence content must not enter task inputs',
  );

  const planAudit = await pool.query(
    `SELECT metadata FROM audit_events
     WHERE workspace_id = $1 AND resource_type = 'workflow' AND action = 'workflow.plan' AND outcome = 'ok'
     ORDER BY id DESC LIMIT 1`,
    [ctx.ws.id],
  );
  assert.equal(planAudit.rows[0].metadata.aegisGate.investigationId, inv.id);
  assert.equal(planAudit.rows[0].metadata.aegisGate.evidenceCount, 1);
});

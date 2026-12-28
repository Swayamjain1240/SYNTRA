// Integration test for GEN-02 GENESIS Product Manager and Business Analyst agents.
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:genesis-agents
// Uses a scratch database (syntra_gen02_test), created and dropped by this test.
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
import { createProjectService, createProjectStore } from '../../apps/api/src/genesis/index.js';
import {
  createJobStore,
  createJobWorker,
  createAgentRunHandler,
  createAgentRunDeadLetterHandler,
  createWorkflowTickHandler,
} from '../../apps/api/src/jobs/index.js';

const SCRATCH_DB = 'syntra_gen02_test';
const PASSWORD = 'correct-horse-battery';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);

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
  const projectService = createProjectService({ store: createProjectStore(pool), agentStore });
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
    projectService,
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
    queues: ['genesis', 'aegis'],
    workerId: 'gen02-test-worker',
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

test('roster install creates role agents once, enforces permissions and writes audit', async () => {
  ctx.owner = await register('gen02-owner@example.test', 'Owner User');
  ctx.dev = await register('gen02-dev@example.test', 'Developer User');
  ctx.sec = await register('gen02-sec@example.test', 'Security User');
  ctx.viewer = await register('gen02-viewer@example.test', 'Viewer User');
  ctx.outsider = await register('gen02-outsider@example.test', 'Outsider User');

  const wsRes = await api('POST', '/api/workspaces', { token: ctx.owner.token, body: { name: 'Roster Lab' } });
  assert.equal(wsRes.status, 201);
  ctx.ws = (await wsRes.json()).workspace;
  for (const [email, role] of [
    ['gen02-dev@example.test', 'developer'],
    ['gen02-sec@example.test', 'security_analyst'],
    ['gen02-viewer@example.test', 'viewer'],
  ]) {
    const added = await api('POST', `/api/workspaces/${ctx.ws.id}/members`, {
      token: ctx.owner.token,
      body: { email, role },
    });
    assert.equal(added.status, 201);
  }

  const rosterPath = `/api/workspaces/${ctx.ws.id}/genesis/roster/install`;
  assert.equal((await api('POST', rosterPath, { body: {} })).status, 401);
  assert.equal((await api('POST', rosterPath, { token: ctx.outsider.token, body: {} })).status, 404);
  assert.equal((await api('POST', rosterPath, { token: ctx.viewer.token, body: {} })).status, 403);
  assert.equal((await api('POST', rosterPath, { token: ctx.dev.token, body: {} })).status, 403);
  const secDenied = await api('POST', rosterPath, { token: ctx.sec.token, body: {} });
  assert.equal(secDenied.status, 403);
  assert.deepEqual(await secDenied.json(), { error: 'forbidden' });

  for (const body of [{ roles: [] }, { roles: ['qa'] }, { roles: 7 }]) {
    const invalid = await api('POST', rosterPath, { token: ctx.owner.token, body });
    assert.equal(invalid.status, 400, JSON.stringify(body));
    assert.deepEqual(await invalid.json(), { error: 'invalid_roles' });
  }
  const empty = await pool.query('SELECT count(*)::int AS n FROM agents WHERE workspace_id = $1', [ctx.ws.id]);
  assert.equal(empty.rows[0].n, 0, 'invalid requests must not register agents');

  const created = await api('POST', rosterPath, { token: ctx.owner.token, body: {} });
  assert.equal(created.status, 201);
  const roster = (await created.json()).roster;
  const roles = ['product_manager', 'business_analyst', 'system_architect', 'database_architect', 'frontend_engineer', 'backend_engineer', 'ai_engineer', 'data_engineer', 'devops_engineer', 'cloud_engineer', 'security_engineer', 'qa_engineer', 'performance_engineer', 'code_reviewer', 'documentation_engineer', 'ceo_coordinator', 'project_manager', 'release_manager'];
  const slugs = ['product-manager', 'business-analyst', 'system-architect', 'database-architect', 'frontend-engineer', 'backend-engineer', 'ai-engineer', 'data-engineer', 'devops-engineer', 'cloud-engineer', 'security-engineer', 'qa-engineer', 'performance-engineer', 'code-reviewer', 'documentation-engineer', 'ceo-coordinator', 'project-manager', 'release-manager'];
  assert.deepEqual(roster.roles, roles);
  assert.deepEqual(roster.created, slugs);
  assert.deepEqual(roster.existing, []);
  assert.equal(roster.agents.length, 18);
  const pm = roster.agents[0];
  const ba = roster.agents[1];
  const sa = roster.agents[2];
  const da = roster.agents[3];
  const fe = roster.agents[4];
  const be = roster.agents[5];
  const ai = roster.agents[6];
  const de = roster.agents[7];
  const dv = roster.agents[8];
  const cl = roster.agents[9];
  const se = roster.agents[10];
  const qa = roster.agents[11];
  const pe = roster.agents[12];
  const cr = roster.agents[13];
  const dc = roster.agents[14];
  const ceo = roster.agents[15];
  const pjm = roster.agents[16];
  const rm = roster.agents[17];
  assert.equal(pm.role, 'Product Manager');
  assert.equal(pm.slug, 'product-manager');
  assert.equal(pm.division, 'genesis');
  assert.equal(pm.lifecycleState, 'draft');
  assert.equal(pm.version, '1.0.0');
  assert.deepEqual(pm.capabilities, ['product.analysis']);
  assert.equal(ba.role, 'Business Analyst');
  assert.equal(ba.slug, 'business-analyst');
  assert.deepEqual(ba.capabilities, ['requirements.analysis']);
  assert.equal(sa.role, 'System Architect');
  assert.equal(sa.slug, 'system-architect');
  assert.deepEqual(sa.capabilities, ['architecture.design']);
  assert.equal(da.role, 'Database Architect');
  assert.equal(da.slug, 'database-architect');
  assert.deepEqual(da.capabilities, ['database.design']);
  assert.equal(fe.role, 'Frontend Engineer');
  assert.equal(fe.slug, 'frontend-engineer');
  assert.deepEqual(fe.capabilities, ['frontend.implementation']);
  assert.equal(be.role, 'Backend Engineer');
  assert.equal(be.slug, 'backend-engineer');
  assert.deepEqual(be.capabilities, ['backend.implementation']);
  assert.equal(ai.role, 'AI Engineer');
  assert.equal(ai.slug, 'ai-engineer');
  assert.deepEqual(ai.capabilities, ['ai.integration']);
  assert.equal(de.role, 'Data Engineer');
  assert.equal(de.slug, 'data-engineer');
  assert.deepEqual(de.capabilities, ['data.pipeline']);
  assert.equal(dv.role, 'DevOps Engineer');
  assert.equal(dv.slug, 'devops-engineer');
  assert.deepEqual(dv.capabilities, ['devops.automation']);
  assert.equal(cl.role, 'Cloud Engineer');
  assert.equal(cl.slug, 'cloud-engineer');
  assert.deepEqual(cl.capabilities, ['cloud.deployment']);
  assert.equal(se.role, 'Security Engineer');
  assert.equal(se.slug, 'security-engineer');
  assert.deepEqual(se.capabilities, ['security.review']);
  assert.equal(qa.role, 'QA Engineer');
  assert.equal(qa.slug, 'qa-engineer');
  assert.deepEqual(qa.capabilities, ['qa.testing']);
  assert.equal(pe.role, 'Performance Engineer');
  assert.equal(pe.slug, 'performance-engineer');
  assert.deepEqual(pe.capabilities, ['performance.optimization']);
  assert.equal(cr.role, 'Code Reviewer');
  assert.equal(cr.slug, 'code-reviewer');
  assert.deepEqual(cr.capabilities, ['code.review']);
  assert.equal(dc.role, 'Documentation Engineer');
  assert.equal(dc.slug, 'documentation-engineer');
  assert.deepEqual(dc.capabilities, ['documentation.authoring']);
  assert.equal(ceo.role, 'CEO / Organizational Coordinator');
  assert.equal(ceo.slug, 'ceo-coordinator');
  assert.deepEqual(ceo.capabilities, ['coordination.escalation']);
  assert.equal(pjm.role, 'Project Manager');
  assert.equal(pjm.slug, 'project-manager');
  assert.deepEqual(pjm.capabilities, ['project.planning']);
  assert.equal(rm.role, 'Release Manager');
  assert.equal(rm.slug, 'release-manager');
  assert.deepEqual(rm.capabilities, ['release.management']);
  ctx.pm = pm;
  ctx.ba = ba;
  ctx.sa = sa;
  ctx.da = da;
  ctx.fe = fe;
  ctx.be = be;
  ctx.ai = ai;
  ctx.de = de;
  ctx.dv = dv;
  ctx.cl = cl;
  ctx.se = se;
  ctx.qa = qa;
  ctx.pe = pe;
  ctx.cr = cr;
  ctx.dc = dc;
  ctx.ceo = ceo;
  ctx.pjm = pjm;
  ctx.rm = rm;

  const versionRows = await pool.query(
    `SELECT a.slug, v.version, v.contract_version, v.capabilities, v.model_policy, v.tool_permissions
     FROM agent_versions v JOIN agents a ON a.id = v.agent_id
     WHERE v.workspace_id = $1 ORDER BY a.slug`,
    [ctx.ws.id],
  );
  assert.equal(versionRows.rowCount, 18);
  for (const row of versionRows.rows) {
    assert.equal(row.version, '1.0.0');
    assert.equal(row.contract_version, '1.0');
    assert.equal(row.model_policy.taskClass, 'planning');
    assert.deepEqual(row.model_policy.allowedProviders, []);
    assert.ok(row.tool_permissions.deny.includes('shell.exec'));
  }

  const audit = await pool.query(
    `SELECT action, resource_type, resource_id, outcome, division, metadata
     FROM audit_events
     WHERE workspace_id = $1 AND action = 'genesis.roster_install' ORDER BY id`,
    [ctx.ws.id],
  );
  const okAudits = audit.rows.filter((r) => r.outcome === 'ok');
  assert.equal(okAudits.length, 1);
  assert.equal(okAudits[0].resource_type, 'roster');
  assert.equal(okAudits[0].resource_id, ctx.ws.id);
  assert.equal(okAudits[0].division, 'genesis');
  assert.deepEqual(okAudits[0].metadata.created, slugs);
  assert.deepEqual(okAudits[0].metadata.existing, []);
  assert.ok(audit.rows.some((r) => r.outcome === 'denied' && r.resource_type === 'roster'));

  const again = await api('POST', rosterPath, { token: ctx.owner.token, body: {} });
  assert.equal(again.status, 200);
  const againBody = (await again.json()).roster;
  assert.deepEqual(againBody.created, []);
  assert.deepEqual(againBody.existing, slugs);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM agents WHERE workspace_id = $1', [ctx.ws.id])).rows[0].n, 18);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM agent_versions WHERE workspace_id = $1', [ctx.ws.id])).rows[0].n, 18);

  const subset = await api('POST', rosterPath, { token: ctx.owner.token, body: { roles: ['business_analyst'] } });
  assert.equal(subset.status, 200);
  assert.deepEqual((await subset.json()).roster.existing, ['business-analyst']);

  for (const agent of [ctx.pm, ctx.ba, ctx.sa, ctx.da, ctx.fe, ctx.be, ctx.ai, ctx.de, ctx.dv, ctx.cl, ctx.se, ctx.qa, ctx.pe, ctx.cr, ctx.dc, ctx.ceo, ctx.pjm, ctx.rm]) {
    const active = await api('PATCH', `/api/workspaces/${ctx.ws.id}/agents/${agent.id}/status`, {
      token: ctx.owner.token,
      body: { lifecycleState: 'active' },
    });
    assert.equal(active.status, 200);
    assert.equal((await active.json()).agent.lifecycleState, 'active');
  }
  const listed = await api('GET', `/api/workspaces/${ctx.ws.id}/agents?division=genesis`, { token: ctx.viewer.token });
  assert.equal(listed.status, 200);
  assert.equal((await listed.json()).agents.length, 18);
});

test('GENESIS workflow sends role metadata for all eighteen role tasks', async () => {
  runtimeState.calls = [];
  runtimeState.handler = async (task) => validResult(task);
  const token = ctx.dev.token;

  const created = await api('POST', `/api/workspaces/${ctx.ws.id}/workflows`, {
    token,
    body: {
      division: 'genesis',
      title: 'Product discovery',
      objective: 'Build a local-first shop API for small shops.',
      maxParallelTasks: 2,
    },
  });
  assert.equal(created.status, 201);
  const wf = (await created.json()).workflow;

  const plan = {
    requireApproval: false,
    tasks: [
      { key: 'product', title: 'Product brief', objective: 'Analyze the product idea.', capability: 'product.analysis' },
      {
        key: 'requirements',
        title: 'Requirements baseline',
        objective: 'Write the requirements baseline.',
        capability: 'requirements.analysis',
        dependsOn: ['product'],
      },
      {
        key: 'frontend',
        title: 'Frontend plan',
        objective: 'Produce the frontend implementation plan.',
        capability: 'frontend.implementation',
        dependsOn: ['requirements'],
      },
      {
        key: 'backend',
        title: 'Backend plan',
        objective: 'Produce the backend implementation plan.',
        capability: 'backend.implementation',
        dependsOn: ['requirements'],
      },
      {
        key: 'ai',
        title: 'AI plan',
        objective: 'Produce the AI integration plan.',
        capability: 'ai.integration',
        dependsOn: ['requirements'],
      },
      {
        key: 'data',
        title: 'Data plan',
        objective: 'Produce the data pipeline plan.',
        capability: 'data.pipeline',
        dependsOn: ['requirements'],
      },
      {
        key: 'devops',
        title: 'DevOps plan',
        objective: 'Produce the DevOps automation plan.',
        capability: 'devops.automation',
        dependsOn: ['requirements'],
      },
      {
        key: 'cloud',
        title: 'Cloud plan',
        objective: 'Produce the cloud deployment plan.',
        capability: 'cloud.deployment',
        dependsOn: ['requirements'],
      },
      {
        key: 'security',
        title: 'Security plan',
        objective: 'Produce the security review plan.',
        capability: 'security.review',
        dependsOn: ['requirements'],
      },
      {
        key: 'qa',
        title: 'QA plan',
        objective: 'Produce the QA test plan.',
        capability: 'qa.testing',
        dependsOn: ['requirements'],
      },
      {
        key: 'performance',
        title: 'Performance plan',
        objective: 'Produce the performance plan.',
        capability: 'performance.optimization',
        dependsOn: ['requirements'],
      },
      {
        key: 'code_review',
        title: 'Code review plan',
        objective: 'Produce the code review plan.',
        capability: 'code.review',
        dependsOn: ['requirements'],
      },
      {
        key: 'documentation',
        title: 'Documentation plan',
        objective: 'Produce the documentation plan.',
        capability: 'documentation.authoring',
        dependsOn: ['requirements'],
      },
      {
        key: 'coordination',
        title: 'Coordination brief',
        objective: 'Produce the coordination brief.',
        capability: 'coordination.escalation',
        dependsOn: ['requirements'],
      },
      {
        key: 'project_plan',
        title: 'Project plan',
        objective: 'Produce the project plan.',
        capability: 'project.planning',
        dependsOn: ['requirements'],
      },
      {
        key: 'release',
        title: 'Release plan',
        objective: 'Produce the release plan.',
        capability: 'release.management',
        dependsOn: ['requirements'],
      },
    ],
  };
  const planned = await api('POST', `/api/workspaces/${ctx.ws.id}/workflows/${wf.id}/plan`, { token, body: plan });
  assert.equal(planned.status, 200);
  const plannedBody = (await planned.json()).workflow;
  const byKey = Object.fromEntries(plannedBody.tasks.map((t) => [t.taskKey, t]));
  assert.equal(byKey.product.agentId, ctx.pm.id);
  assert.equal(byKey.requirements.agentId, ctx.ba.id);
  assert.equal(byKey.frontend.agentId, ctx.fe.id);
  assert.equal(byKey.backend.agentId, ctx.be.id);
  assert.equal(byKey.ai.agentId, ctx.ai.id);
  assert.equal(byKey.data.agentId, ctx.de.id);
  assert.equal(byKey.devops.agentId, ctx.dv.id);
  assert.equal(byKey.cloud.agentId, ctx.cl.id);
  assert.equal(byKey.security.agentId, ctx.se.id);
  assert.equal(byKey.qa.agentId, ctx.qa.id);
  assert.equal(byKey.performance.agentId, ctx.pe.id);
  assert.equal(byKey.code_review.agentId, ctx.cr.id);
  assert.equal(byKey.documentation.agentId, ctx.dc.id);
  assert.equal(byKey.coordination.agentId, ctx.ceo.id);
  assert.equal(byKey.project_plan.agentId, ctx.pjm.id);
  assert.equal(byKey.release.agentId, ctx.rm.id);

  const started = await api('POST', `/api/workspaces/${ctx.ws.id}/workflows/${wf.id}/start`, { token });
  assert.equal(started.status, 200);
  assert.equal((await started.json()).workflow.status, 'RUNNING');

  await drain();
  const doneRes = await api('GET', `/api/workspaces/${ctx.ws.id}/workflows/${wf.id}`, { token });
  assert.equal(doneRes.status, 200);
  const done = (await doneRes.json()).workflow;
  assert.equal(done.status, 'COMPLETED');
  assert.ok(done.tasks.every((t) => t.status === 'SUCCEEDED'));

  assert.equal(runtimeState.calls.length, 16);
  const [pmTask, baTask] = runtimeState.calls;
  const feTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'frontend');
  const beTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'backend');
  const aiTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'ai');
  const dataTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'data');
  const devopsTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'devops');
  const cloudTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'cloud');
  const securityTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'security');
  const qaTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'qa');
  const performanceTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'performance');
  const codeReviewTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'code_review');
  const documentationTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'documentation');
  const coordinationTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'coordination');
  const projectPlanTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'project_plan');
  const releaseTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'release');
  assert.ok(feTask && beTask && aiTask && dataTask && devopsTask && cloudTask && securityTask);
  assert.ok(qaTask && performanceTask && codeReviewTask && documentationTask);
  assert.ok(coordinationTask && projectPlanTask && releaseTask);
  assert.equal(pmTask.division, 'genesis');
  assert.equal(pmTask.objective, 'Analyze the product idea.');
  assert.equal(pmTask.metadata.taskKey, 'product');
  assert.equal(pmTask.metadata.agentRole, 'Product Manager');
  assert.equal(pmTask.metadata.agentSlug, 'product-manager');
  assert.equal(baTask.objective, 'Write the requirements baseline.');
  assert.equal(baTask.metadata.taskKey, 'requirements');
  assert.equal(baTask.metadata.agentRole, 'Business Analyst');
  assert.equal(baTask.metadata.agentSlug, 'business-analyst');
  const baInputs = baTask.inputs.map((i) => i.name);
  assert.ok(baInputs.includes('workflow_objective'));
  assert.ok(baInputs.includes('dependency.product'));
  assert.equal(feTask.objective, 'Produce the frontend implementation plan.');
  assert.equal(feTask.metadata.taskKey, 'frontend');
  assert.equal(feTask.metadata.agentRole, 'Frontend Engineer');
  assert.equal(feTask.metadata.agentSlug, 'frontend-engineer');
  const feInputs = feTask.inputs.map((i) => i.name);
  assert.ok(feInputs.includes('dependency.requirements'));
  assert.equal(beTask.objective, 'Produce the backend implementation plan.');
  assert.equal(beTask.metadata.agentRole, 'Backend Engineer');
  assert.equal(beTask.metadata.agentSlug, 'backend-engineer');
  const beInputs = beTask.inputs.map((i) => i.name);
  assert.ok(beInputs.includes('dependency.requirements'));
  assert.equal(aiTask.objective, 'Produce the AI integration plan.');
  assert.equal(aiTask.metadata.agentRole, 'AI Engineer');
  assert.equal(aiTask.metadata.agentSlug, 'ai-engineer');
  assert.ok(aiTask.inputs.map((i) => i.name).includes('dependency.requirements'));
  assert.equal(dataTask.objective, 'Produce the data pipeline plan.');
  assert.equal(dataTask.metadata.agentRole, 'Data Engineer');
  assert.equal(dataTask.metadata.agentSlug, 'data-engineer');
  assert.ok(dataTask.inputs.map((i) => i.name).includes('dependency.requirements'));
  assert.equal(devopsTask.objective, 'Produce the DevOps automation plan.');
  assert.equal(devopsTask.metadata.agentRole, 'DevOps Engineer');
  assert.equal(devopsTask.metadata.agentSlug, 'devops-engineer');
  assert.ok(devopsTask.inputs.map((i) => i.name).includes('dependency.requirements'));
  assert.equal(cloudTask.objective, 'Produce the cloud deployment plan.');
  assert.equal(cloudTask.metadata.agentRole, 'Cloud Engineer');
  assert.equal(cloudTask.metadata.agentSlug, 'cloud-engineer');
  assert.ok(cloudTask.inputs.map((i) => i.name).includes('dependency.requirements'));
  assert.equal(securityTask.objective, 'Produce the security review plan.');
  assert.equal(securityTask.metadata.agentRole, 'Security Engineer');
  assert.equal(securityTask.metadata.agentSlug, 'security-engineer');
  assert.ok(securityTask.inputs.map((i) => i.name).includes('dependency.requirements'));
  assert.equal(qaTask.objective, 'Produce the QA test plan.');
  assert.equal(qaTask.metadata.agentRole, 'QA Engineer');
  assert.equal(qaTask.metadata.agentSlug, 'qa-engineer');
  assert.ok(qaTask.inputs.map((i) => i.name).includes('dependency.requirements'));
  assert.equal(performanceTask.objective, 'Produce the performance plan.');
  assert.equal(performanceTask.metadata.agentRole, 'Performance Engineer');
  assert.equal(performanceTask.metadata.agentSlug, 'performance-engineer');
  assert.ok(performanceTask.inputs.map((i) => i.name).includes('dependency.requirements'));
  assert.equal(codeReviewTask.objective, 'Produce the code review plan.');
  assert.equal(codeReviewTask.metadata.agentRole, 'Code Reviewer');
  assert.equal(codeReviewTask.metadata.agentSlug, 'code-reviewer');
  assert.ok(codeReviewTask.inputs.map((i) => i.name).includes('dependency.requirements'));
  assert.equal(documentationTask.objective, 'Produce the documentation plan.');
  assert.equal(documentationTask.metadata.agentRole, 'Documentation Engineer');
  assert.equal(documentationTask.metadata.agentSlug, 'documentation-engineer');
  assert.ok(documentationTask.inputs.map((i) => i.name).includes('dependency.requirements'));
  assert.equal(coordinationTask.metadata.agentRole, 'CEO / Organizational Coordinator');
  assert.equal(coordinationTask.metadata.agentSlug, 'ceo-coordinator');
  assert.ok(coordinationTask.inputs.map((i) => i.name).includes('dependency.requirements'));
  assert.equal(projectPlanTask.metadata.agentRole, 'Project Manager');
  assert.equal(projectPlanTask.metadata.agentSlug, 'project-manager');
  assert.ok(projectPlanTask.inputs.map((i) => i.name).includes('dependency.requirements'));
  assert.equal(releaseTask.metadata.agentRole, 'Release Manager');
  assert.equal(releaseTask.metadata.agentSlug, 'release-manager');
  assert.ok(releaseTask.inputs.map((i) => i.name).includes('dependency.requirements'));

  const runs = await pool.query(
    `SELECT task, status FROM agent_runs
     WHERE workspace_id = $1 AND workflow_id = $2 ORDER BY created_at, id`,
    [ctx.ws.id, wf.id],
  );
  assert.equal(runs.rowCount, 16);
  assert.ok(runs.rows.every((r) => r.status === 'SUCCEEDED'));
  assert.equal(runs.rows[0].task.metadata.agentRole, 'Product Manager');
  assert.equal(runs.rows[1].task.metadata.agentRole, 'Business Analyst');
  assert.equal(runs.rows[1].task.metadata.agentSlug, 'business-analyst');
  const frontendRun = runs.rows.find((r) => r.task.metadata.taskKey === 'frontend');
  const backendRun = runs.rows.find((r) => r.task.metadata.taskKey === 'backend');
  assert.ok(frontendRun && backendRun);
  assert.equal(frontendRun.task.metadata.agentRole, 'Frontend Engineer');
  assert.equal(frontendRun.task.metadata.agentSlug, 'frontend-engineer');
  assert.equal(backendRun.task.metadata.agentRole, 'Backend Engineer');
  assert.equal(backendRun.task.metadata.agentSlug, 'backend-engineer');
  const aiRun = runs.rows.find((r) => r.task.metadata.taskKey === 'ai');
  const dataRun = runs.rows.find((r) => r.task.metadata.taskKey === 'data');
  assert.ok(aiRun && dataRun);
  assert.equal(aiRun.task.metadata.agentRole, 'AI Engineer');
  assert.equal(aiRun.task.metadata.agentSlug, 'ai-engineer');
  assert.equal(dataRun.task.metadata.agentRole, 'Data Engineer');
  assert.equal(dataRun.task.metadata.agentSlug, 'data-engineer');
  const devopsRun = runs.rows.find((r) => r.task.metadata.taskKey === 'devops');
  const cloudRun = runs.rows.find((r) => r.task.metadata.taskKey === 'cloud');
  const securityRun = runs.rows.find((r) => r.task.metadata.taskKey === 'security');
  assert.ok(devopsRun && cloudRun && securityRun);
  assert.equal(devopsRun.task.metadata.agentRole, 'DevOps Engineer');
  assert.equal(devopsRun.task.metadata.agentSlug, 'devops-engineer');
  assert.equal(cloudRun.task.metadata.agentRole, 'Cloud Engineer');
  assert.equal(cloudRun.task.metadata.agentSlug, 'cloud-engineer');
  assert.equal(securityRun.task.metadata.agentRole, 'Security Engineer');
  assert.equal(securityRun.task.metadata.agentSlug, 'security-engineer');
  const qaRun = runs.rows.find((r) => r.task.metadata.taskKey === 'qa');
  const performanceRun = runs.rows.find((r) => r.task.metadata.taskKey === 'performance');
  const codeReviewRun = runs.rows.find((r) => r.task.metadata.taskKey === 'code_review');
  const documentationRun = runs.rows.find((r) => r.task.metadata.taskKey === 'documentation');
  assert.ok(qaRun && performanceRun && codeReviewRun && documentationRun);
  assert.equal(qaRun.task.metadata.agentRole, 'QA Engineer');
  assert.equal(qaRun.task.metadata.agentSlug, 'qa-engineer');
  assert.equal(performanceRun.task.metadata.agentRole, 'Performance Engineer');
  assert.equal(performanceRun.task.metadata.agentSlug, 'performance-engineer');
  assert.equal(codeReviewRun.task.metadata.agentRole, 'Code Reviewer');
  assert.equal(codeReviewRun.task.metadata.agentSlug, 'code-reviewer');
  assert.equal(documentationRun.task.metadata.agentRole, 'Documentation Engineer');
  assert.equal(documentationRun.task.metadata.agentSlug, 'documentation-engineer');
  const coordinationRun = runs.rows.find((r) => r.task.metadata.taskKey === 'coordination');
  const projectPlanRun = runs.rows.find((r) => r.task.metadata.taskKey === 'project_plan');
  const releaseRun = runs.rows.find((r) => r.task.metadata.taskKey === 'release');
  assert.ok(coordinationRun && projectPlanRun && releaseRun);
  assert.equal(coordinationRun.task.metadata.agentRole, 'CEO / Organizational Coordinator');
  assert.equal(coordinationRun.task.metadata.agentSlug, 'ceo-coordinator');
  assert.equal(projectPlanRun.task.metadata.agentRole, 'Project Manager');
  assert.equal(projectPlanRun.task.metadata.agentSlug, 'project-manager');
  assert.equal(releaseRun.task.metadata.agentRole, 'Release Manager');
  assert.equal(releaseRun.task.metadata.agentSlug, 'release-manager');
});

test('GEN-10 planning gate blocks unapproved projects and loads approved context into tasks', async () => {
  runtimeState.calls = [];
  runtimeState.handler = async (task) => validResult(task);
  const owner = ctx.owner.token;
  const dev = ctx.dev.token;
  const gbase = `/api/workspaces/${ctx.ws.id}/genesis/projects`;
  const created = await api('POST', gbase, {
    token: dev,
    body: { name: 'Planning Gate', objective: 'Build a local-first shop API for small shops.' },
  });
  assert.equal(created.status, 201);
  const project = (await created.json()).project;
  const configured = await api('PUT', `${gbase}/${project.id}/configuration`, {
    token: dev,
    body: { stack: ['Node.js', 'PostgreSQL'], constraints: ['No paid APIs'] },
  });
  assert.equal(configured.status, 200);
  assert.equal((await api('POST', `${gbase}/${project.id}/activate`, { token: dev })).status, 200);

  const wfBase = `/api/workspaces/${ctx.ws.id}/workflows`;
  const createdWf = await api('POST', wfBase, {
    token: dev,
    body: {
      division: 'genesis',
      title: 'Gate project workflow',
      objective: 'Plan the work for the shop API.',
      projectId: project.id,
    },
  });
  assert.equal(createdWf.status, 201);
  const wf = (await createdWf.json()).workflow;
  assert.equal(wf.projectId, project.id);
  const planBody = {
    requireApproval: false,
    tasks: [
      { key: 'coordination', title: 'Coordination brief', capability: 'coordination.escalation' },
      { key: 'project_plan', title: 'Project plan', capability: 'project.planning' },
      {
        key: 'release',
        title: 'Release plan',
        capability: 'release.management',
        dependsOn: ['coordination', 'project_plan'],
      },
    ],
  };
  const plan = () => api('POST', `${wfBase}/${wf.id}/plan`, { token: dev, body: planBody });

  let res = await plan();
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: 'requirement_not_approved' });

  const reqBase = `${gbase}/${project.id}/requirements`;
  const analyzed = await api('POST', `${reqBase}/analyze`, { token: dev, body: {} });
  assert.equal(analyzed.status, 201);
  const requirement = (await analyzed.json()).requirement;
  assert.equal((await api('POST', `${reqBase}/${requirement.id}/submit`, { token: dev, body: {} })).status, 200);
  const reqApproved = await api('POST', `${reqBase}/${requirement.id}/review`, {
    token: owner,
    body: { decision: 'approved' },
  });
  assert.equal(reqApproved.status, 200);
  const approvedReq = (await reqApproved.json()).requirement;
  assert.equal(approvedReq.status, 'APPROVED');

  res = await plan();
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: 'design_not_approved' });

  const designBase = `${gbase}/${project.id}/designs`;
  const archCreated = await api('POST', designBase, { token: dev, body: { kind: 'architecture' } });
  assert.equal(archCreated.status, 201);
  const arch = (await archCreated.json()).design;
  assert.equal((await api('POST', `${designBase}/${arch.id}/submit`, { token: dev, body: {} })).status, 200);
  const archApproved = await api('POST', `${designBase}/${arch.id}/review`, {
    token: owner,
    body: { decision: 'approved' },
  });
  assert.equal(archApproved.status, 200);

  res = await plan();
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: 'design_not_approved' });

  const databaseProposal = {
    contractVersion: '1.0',
    role: 'database_architect',
    mode: 'llm',
    summary: 'Database proposal for the shop API.',
    entities: [
      {
        name: 'Product',
        description: 'A catalogue product.',
        fields: [{ name: 'id', type: 'uuid', nullable: false }],
      },
    ],
    relationships: [],
    integrityRules: ['Every entity has a stable primary key.'],
    queryPatterns: [{ name: 'List products', description: 'Read products for the catalogue.' }],
    assumptions: ['PostgreSQL is available.'],
    unresolvedQuestions: [],
  };
  const dbCreated = await api('POST', designBase, {
    token: dev,
    body: { kind: 'database', databaseProposal },
  });
  assert.equal(dbCreated.status, 201);
  const databaseDesign = (await dbCreated.json()).design;
  assert.equal((await api('POST', `${designBase}/${databaseDesign.id}/submit`, { token: dev, body: {} })).status, 200);
  const dbApproved = await api('POST', `${designBase}/${databaseDesign.id}/review`, {
    token: owner,
    body: { decision: 'approved' },
  });
  assert.equal(dbApproved.status, 200);

  const planned = await plan();
  assert.equal(planned.status, 200);
  const plannedBody = (await planned.json()).workflow;
  assert.equal(plannedBody.status, 'PLANNED');
  const byKey = Object.fromEntries(plannedBody.tasks.map((t) => [t.taskKey, t]));
  assert.equal(byKey.coordination.agentId, ctx.ceo.id);
  assert.equal(byKey.project_plan.agentId, ctx.pjm.id);
  assert.equal(byKey.release.agentId, ctx.rm.id);

  const started = await api('POST', `${wfBase}/${wf.id}/start`, { token: dev });
  assert.equal(started.status, 200);
  await drain();
  const done = (await (await api('GET', `${wfBase}/${wf.id}`, { token: dev })).json()).workflow;
  assert.equal(done.status, 'COMPLETED');
  assert.equal(runtimeState.calls.length, 3);
  for (const call of runtimeState.calls) {
    const inputs = Object.fromEntries(call.inputs.map((i) => [i.name, i.description]));
    assert.equal(inputs['requirements.summary'], approvedReq.summary);
    assert.ok(inputs['requirements.functional'].includes('FR-01'));
    assert.ok(inputs['design.architecture'].includes('Application'));
    assert.ok(inputs['design.database'].includes('Product'));
    assert.equal(inputs['design.entities'], 'Product: id:uuid');
    assert.ok(inputs['project.stack'].includes('Node.js'));
    assert.ok(inputs['project.constraints'].includes('No paid APIs'));
    assert.ok(inputs['design.queries'].includes('List products'));
  }

  const planAudit = await pool.query(
    `SELECT metadata FROM audit_events
     WHERE workspace_id = $1 AND action = 'workflow.plan' AND outcome = 'ok' AND resource_id = $2`,
    [ctx.ws.id, wf.id],
  );
  assert.equal(planAudit.rowCount, 1);
  assert.deepEqual(planAudit.rows[0].metadata.genesisGate, {
    requirementVersion: approvedReq.version,
    architectureVersion: 1,
    databaseVersion: 1,
  });

  const createdWf2 = await api('POST', wfBase, {
    token: dev,
    body: { division: 'genesis', title: 'Gate start check', objective: 'Check the start gate.', projectId: project.id },
  });
  assert.equal(createdWf2.status, 201);
  const wf2 = (await createdWf2.json()).workflow;
  const planned2 = await api('POST', `${wfBase}/${wf2.id}/plan`, {
    token: dev,
    body: {
      requireApproval: false,
      tasks: [{ key: 'release', title: 'Release check', capability: 'release.management' }],
    },
  });
  assert.equal(planned2.status, 200);
  assert.equal((await api('POST', `${gbase}/${project.id}/archive`, { token: owner })).status, 200);
  const deniedStart = await api('POST', `${wfBase}/${wf2.id}/start`, { token: dev });
  assert.equal(deniedStart.status, 409);
  assert.deepEqual(await deniedStart.json(), { error: 'project_not_active' });
  const deniedAudit = await pool.query(
    `SELECT outcome, metadata FROM audit_events
     WHERE workspace_id = $1 AND action = 'workflow.start' AND outcome = 'denied' AND resource_id = $2`,
    [ctx.ws.id, wf2.id],
  );
  assert.equal(deniedAudit.rowCount, 1);
  assert.equal(deniedAudit.rows[0].metadata.reason, 'project_not_active');
});

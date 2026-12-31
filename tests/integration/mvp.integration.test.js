// Integration test for CORE-13 workflow artifact capture.
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:capture
// Uses a scratch database (syntra_capture_test), created and dropped by this test.
// The local syntra database is not changed. Synthetic data only.

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
import {
  createArtifactService,
  createArtifactStore,
} from '../../apps/api/src/artifacts/index.js';
import { createWorkflowStore } from '../../apps/api/src/workflows/index.js';
import { createWorkflowEngineStore } from '../../apps/api/src/workflows/engine-store.js';
import { createWorkflowEngine } from '../../apps/api/src/workflows/engine.js';

const SCRATCH_DB = 'syntra_capture_test';
const PASSWORD = 'correct-horse-battery';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);

let adminPool;
let pool;
let server;
let baseUrl;
let engine;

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
  const artifactService = createArtifactService({ store: createArtifactStore(pool) });
  const app = createApp(config, { authService, workspaceService, agentService, artifactService });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  engine = createWorkflowEngine({
    workflowStore: createWorkflowStore(pool),
    engineStore: createWorkflowEngineStore(pool),
    jobStore: null,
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

async function setupWorkspace() {
  const reg = await api('POST', '/api/auth/register', {
    body: { email: 'c13-owner@example.test', password: PASSWORD, displayName: 'Owner User' },
  });
  assert.equal(reg.status, 201);
  const user = await reg.json();
  const wsRes = await api('POST', '/api/workspaces', {
    token: user.accessToken,
    body: { name: 'Capture Lab' },
  });
  assert.equal(wsRes.status, 201);
  const workspace = (await wsRes.json()).workspace;
  const agentRes = await api('POST', `/api/workspaces/${workspace.id}/agents`, {
    token: user.accessToken,
    body: {
      name: 'Capture Agent',
      slug: 'capture-agent',
      division: 'genesis',
      role: 'Engineer',
      description: 'Produces task results.',
      version: '1.0.0',
      capabilities: ['docs.write'],
      modelPolicy: { taskClass: 'docs', allowedProviders: [] },
      toolPermissions: { allow: ['artifacts.read'], deny: [] },
    },
  });
  assert.equal(agentRes.status, 201);
  const agent = (await agentRes.json()).agent;
  return { user: user.user, workspace, agent };
}

async function seedRunningTask({ workspace, agent, user, division, result }) {
  const wf = await pool.query(
    `INSERT INTO workflows
       (workspace_id, division, title, objective, status, correlation_id, created_by_user_id)
     VALUES ($1, $2, $3, $4, 'RUNNING', 'corr-capture', $5)
     RETURNING *`,
    [workspace.id, division, `${division} workflow`, 'Produce a result.', user.id],
  );
  const workflow = wf.rows[0];
  const task = await pool.query(
    `INSERT INTO workflow_tasks
       (workspace_id, workflow_id, task_key, position, title, objective, agent_id,
        max_attempts, attempt_count, status)
     VALUES ($1, $2, 'build-report', 0, 'Build report', 'Write the report.', $3, 2, 0, 'RUNNING')
     RETURNING *`,
    [workspace.id, workflow.id, agent.id],
  );
  const run = await pool.query(
    `INSERT INTO agent_runs
       (workspace_id, agent_id, agent_version_id, task_id, workflow_id, division,
        contract_version, status, correlation_id, task, result)
     VALUES ($1, $2, $3, $4, $5, $6, '1.0', 'SUCCEEDED', 'corr-run', '{}'::jsonb, $7::jsonb)
     RETURNING *`,
    [
      workspace.id,
      agent.id,
      agent.currentVersion.id,
      task.rows[0].id,
      workflow.id,
      division,
      JSON.stringify(result),
    ],
  );
  await pool.query(
    `UPDATE workflow_tasks SET run_id = $3, attempt_count = 1
     WHERE workspace_id = $1 AND id = $2`,
    [workspace.id, task.rows[0].id, run.rows[0].id],
  );
  return { workflow, task: { ...task.rows[0], run_id: run.rows[0].id } };
}

test('completed workflow tasks and workflows create bounded artifacts', async () => {
  const { user, workspace, agent } = await setupWorkspace();

  const { workflow, task } = await seedRunningTask({
    workspace,
    agent,
    user,
    division: 'genesis',
    result: {
      status: 'SUCCEEDED',
      summary: 'Built the report secret-marker.',
      metadata: { structuredOutput: { plan: ['step-1', 'step-2'] } },
    },
  });

  const first = await engine.tick(workflow.id);
  assert.equal(first.outcome, 'completed');
  assert.equal(first.workflowStatus, 'COMPLETED');

  const rows = await pool.query(
    'SELECT * FROM artifacts WHERE workspace_id = $1 ORDER BY created_at, id',
    [workspace.id],
  );
  assert.equal(rows.rowCount, 2);
  const taskArtifact = rows.rows.find((row) => row.task_id !== null);
  const workflowArtifact = rows.rows.find((row) => row.task_id === null);
  assert.ok(taskArtifact);
  assert.ok(workflowArtifact);

  assert.equal(taskArtifact.division, 'genesis');
  assert.equal(taskArtifact.kind, 'document');
  assert.equal(taskArtifact.filename, 'task-build-report.json');
  assert.equal(taskArtifact.workflow_id, workflow.id);
  assert.equal(taskArtifact.task_id, task.id);
  assert.equal(taskArtifact.agent_id, agent.id);
  assert.equal(taskArtifact.run_id, task.run_id);
  assert.equal(taskArtifact.created_by_user_id, user.id);
  assert.equal(taskArtifact.correlation_id, 'corr-capture');
  assert.equal(taskArtifact.sha256, createHash('sha256').update(taskArtifact.content).digest('hex'));
  assert.equal(taskArtifact.size_bytes, taskArtifact.content.length);
  const taskPayload = JSON.parse(taskArtifact.content.toString('utf8'));
  assert.equal(taskPayload.type, 'task-result');
  assert.equal(taskPayload.summary, 'Built the report secret-marker.');
  assert.deepEqual(taskPayload.structuredOutput, { plan: ['step-1', 'step-2'] });

  assert.equal(workflowArtifact.kind, 'report');
  assert.equal(workflowArtifact.filename, `workflow-${workflow.id}.json`);
  assert.equal(workflowArtifact.workflow_id, workflow.id);
  assert.equal(workflowArtifact.task_id, null);
  assert.equal(workflowArtifact.agent_id, null);
  assert.equal(workflowArtifact.run_id, null);
  const wfPayload = JSON.parse(workflowArtifact.content.toString('utf8'));
  assert.equal(wfPayload.type, 'workflow-report');
  assert.equal(wfPayload.taskCount, 1);
  assert.equal(wfPayload.tasks[0].taskKey, 'build-report');

  // A second tick is a no-op and must not duplicate artifacts.
  const second = await engine.tick(workflow.id);
  assert.equal(second.outcome, 'noop');
  const again = await pool.query('SELECT COUNT(*)::int AS count FROM artifacts WHERE workspace_id = $1', [
    workspace.id,
  ]);
  assert.equal(again.rows[0].count, 2);

  // The artifact API can list and download the captured artifacts.
  const login = await api('POST', '/api/auth/login', {
    body: { email: 'c13-owner@example.test', password: PASSWORD },
  });
  assert.equal(login.status, 200);
  const token = (await login.json()).accessToken;
  const listed = await api('GET', `/api/workspaces/${workspace.id}/artifacts`, { token });
  assert.equal(listed.status, 200);
  assert.equal((await listed.json()).artifacts.length, 2);
  const download = await api(
    'GET',
    `/api/workspaces/${workspace.id}/artifacts/${taskArtifact.id}/download`,
    { token },
  );
  assert.equal(download.status, 200);
  const downloaded = JSON.parse(await download.text());
  assert.equal(downloaded.type, 'task-result');

  // Oversized structured output is omitted to keep the artifact within the size limit.
  const big = await seedRunningTask({
    workspace,
    agent,
    user,
    division: 'aegis',
    result: {
      status: 'SUCCEEDED',
      summary: 'AEGIS analysis complete.',
      metadata: { structuredOutput: { blob: 'x'.repeat(20000) } },
    },
  });
  const bigTick = await engine.tick(big.workflow.id);
  assert.equal(bigTick.outcome, 'completed');
  const bigRows = await pool.query(
    `SELECT * FROM artifacts WHERE workspace_id = $1 AND workflow_id = $2`,
    [workspace.id, big.workflow.id],
  );
  assert.equal(bigRows.rowCount, 2);
  for (const row of bigRows.rows) {
    assert.ok(row.size_bytes <= 12288);
    const payload = JSON.parse(row.content.toString('utf8'));
    assert.equal('structuredOutput' in payload, false);
    assert.ok(row.created_at);
  }
  const aegisTaskArtifact = bigRows.rows.find((row) => row.task_id !== null);
  assert.equal(aegisTaskArtifact.division, 'aegis');
  assert.equal(aegisTaskArtifact.kind, 'report');
});

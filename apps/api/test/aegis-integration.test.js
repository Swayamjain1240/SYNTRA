import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import {
  createInvestigationService,
  InvestigationError,
  buildInvestigationReport,
  createInvestigationStore,
} from '../src/aegis/index.js';
import { AEGIS_INVESTIGATION_PLAN, PlanError, normalizePlan } from '../src/workflows/planner.js';
import { buildAgentTask } from '../src/workflows/task-builder.js';
import { WorkflowError } from '../src/workflows/service.js';

const WS = '11111111-1111-4111-8111-111111111111';
const INV = '22222222-2222-4222-8222-222222222222';
const USER = '44444444-4444-4444-8444-444444444444';
const WF = '55555555-5555-4555-8555-555555555555';
const AGENT = '66666666-6666-4666-8666-666666666666';

function investigationRow(overrides = {}) {
  return {
    id: INV,
    workspace_id: WS,
    name: 'Suspicious login',
    objective: 'Investigate repeated failed logins.',
    incident_type: 'incident',
    status: 'ACTIVE',
    correlation_id: 'corr-1',
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function fakeStore(overrides = {}) {
  const state = {
    role: 'security_analyst',
    audits: [],
    investigation: investigationRow(),
    reportData: {
      investigation: investigationRow(),
      evidence: [{
        id: '77777777-7777-4777-8777-777777777777',
        filename: 'auth.log',
        kind: 'log',
        source: 'auth-logs',
        collected_at: '2026-12-01T10:00:00.000Z',
        sha256: 'a'.repeat(64),
        size_bytes: 42,
        content: Buffer.from('SECRET-EVIDENCE-BYTES'),
      }],
      workflows: [{
        id: WF,
        title: 'Investigation: Suspicious login',
        status: 'COMPLETED',
        started_at: '2026-01-01T01:00:00.000Z',
        finished_at: '2026-01-01T02:00:00.000Z',
      }],
      tasks: [{
        workflow_id: WF,
        task_key: 'logs',
        title: 'Log analysis',
        status: 'SUCCEEDED',
        result_summary: 'Log analysis complete.',
        agent_role: 'Log Analysis Agent',
        agent_slug: 'log-analysis-agent',
        result: {
          metadata: {
            structuredOutput: {
              schema: 'log-analysis-report',
              data: {
                mode: 'deterministic',
                findings: [{
                  observation: 'Repeated login failures from one client.',
                  classification: 'observed',
                  confidence: 'unconfirmed',
                  recommendation: 'Review lockout policy.',
                }],
                limitations: ['No live collection was performed.'],
                assumptions: ['Logs were supplied by the operator.'],
                unresolvedQuestions: ['Which account was targeted?'],
                sources: ['Task input (not verified)'],
              },
            },
          },
        },
      }],
    },
  };
  const base = {
    state,
    async getMembership(workspaceId, userId) {
      return workspaceId === WS && userId !== 'outsider' ? state.role : null;
    },
    async getInvestigation() {
      return state.investigation;
    },
    async getInvestigationReportData() {
      return state.reportData;
    },
    async audit(event) {
      state.audits.push(event);
    },
  };
  return Object.assign(base, overrides);
}

function fakeWorkflowService(overrides = {}) {
  const calls = [];
  const base = {
    calls,
    async createWorkflow(actorId, workspaceId, input) {
      calls.push(['createWorkflow', actorId, workspaceId, input]);
      return { status: 'created', workflow: { id: WF, status: 'DRAFT' } };
    },
    async planWorkflow(actorId, workspaceId, workflowId, input) {
      calls.push(['planWorkflow', actorId, workspaceId, workflowId, input]);
      return { id: WF, status: input.requireApproval ? 'AWAITING_APPROVAL' : 'PLANNED', tasks: [] };
    },
    async cancelWorkflow(actorId, workspaceId, workflowId) {
      calls.push(['cancelWorkflow', actorId, workspaceId, workflowId]);
      return { id: workflowId, status: 'CANCELLED' };
    },
  };
  return Object.assign(base, overrides);
}

async function expectError(fn, code, status) {
  await assert.rejects(fn, (err) => {
    assert.ok(err instanceof InvestigationError);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

test('AEGIS investigation plan covers all fifteen roles and task builder adds bounded metadata only', () => {
  assert.equal(AEGIS_INVESTIGATION_PLAN.length, 15);
  assert.equal(new Set(AEGIS_INVESTIGATION_PLAN.map((task) => task.key)).size, 15);
  assert.equal(new Set(AEGIS_INVESTIGATION_PLAN.map((task) => task.capability)).size, 15);
  const normalized = normalizePlan({ tasks: AEGIS_INVESTIGATION_PLAN }, { division: 'aegis', objective: 'Assess.' });
  assert.equal(normalized.tasks.length, 15);
  assert.equal(normalized.tasks[0].key, 'threat');
  assert.deepEqual(normalized.tasks.at(-1).dependsOn, ['director', 'verification']);

  const workflow = {
    id: WF,
    workspace_id: WS,
    division: 'aegis',
    objective: 'Assess the investigation.',
  };
  const task = {
    id: '88888888-8888-4888-8888-888888888888',
    task_key: 'logs',
    objective: 'Analyze logs.',
    agent_id: AGENT,
    attempt_count: 0,
  };
  const built = buildAgentTask({
    workflow,
    task,
    investigationContext: {
      name: 'Suspicious login',
      objective: 'Investigate repeated failed logins.',
      incidentType: 'incident',
      assets: ['auth-logs', 'gateway-flows'],
      exclusions: ['Admin console'],
      timeFrom: '2026-12-01T00:00:00.000Z',
      timeTo: '2026-12-02T00:00:00.000Z',
    },
  });
  assert.equal(built.valid, true);
  const byName = Object.fromEntries(built.task.inputs.map((input) => [input.name, input.description]));
  assert.equal(byName['investigation.name'], 'Suspicious login');
  assert.equal(byName['investigation.objective'], 'Investigate repeated failed logins.');
  assert.equal(byName['investigation.incident_type'], 'incident');
  assert.ok(byName['investigation.scope'].includes('Assets: auth-logs, gateway-flows'));
  assert.ok(byName['investigation.scope'].includes('Time range: 2026-12-01T00:00:00.000Z to 2026-12-02T00:00:00.000Z'));
  assert.ok(byName['investigation.scope'].includes('Exclusions: Admin console'));
  assert.equal(JSON.stringify(built.task).includes('SECRET-EVIDENCE-BYTES'), false);
});

test('orchestrateInvestigation validates input, plans fifteen tasks, audits safely and cancels failed drafts', async () => {
  const store = fakeStore();
  const workflowService = fakeWorkflowService();
  const service = createInvestigationService({
    store,
    workflowService,
    now: () => '2026-01-02T00:00:00.000Z',
  });

  const planned = await service.orchestrateInvestigation(USER, WS, INV, { requireApproval: false, idempotencyKey: 'orch-1' });
  assert.equal(planned.status, 'PLANNED');
  assert.equal(workflowService.calls[0][3].division, 'aegis');
  assert.equal(workflowService.calls[0][3].investigationId, INV);
  assert.equal(workflowService.calls[0][3].title, 'Investigation: Suspicious login');
  assert.equal(workflowService.calls[0][3].idempotencyKey, 'orch-1');
  assert.equal(workflowService.calls[1][4].tasks.length, 15);
  assert.equal(workflowService.calls[1][4].requireApproval, false);
  const audit = store.state.audits.at(-1);
  assert.equal(audit.action, 'investigation.orchestrate');
  assert.equal(audit.division, 'aegis');
  assert.equal(audit.outcome, 'ok');
  assert.deepEqual(audit.metadata, {
    workflowId: WF,
    taskCount: 15,
    requireApproval: false,
    status: 'PLANNED',
  });
  assert.equal(JSON.stringify(audit).includes('Suspicious login'), false);

  await expectError(
    () => service.orchestrateInvestigation(USER, WS, INV, { unknown: true }),
    'invalid_orchestration',
    400,
  );
  await expectError(
    () => service.orchestrateInvestigation(USER, WS, INV, { requireApproval: 'yes' }),
    'invalid_orchestration',
    400,
  );
  await expectError(
    () => service.orchestrateInvestigation(USER, WS, INV, { idempotencyKey: 'bad key!' }),
    'invalid_idempotency_key',
    400,
  );
  await expectError(() => service.orchestrateInvestigation(USER, WS, 'bad', {}), 'investigation_not_found', 404);
  store.state.investigation = null;
  await expectError(() => service.orchestrateInvestigation(USER, WS, INV, {}), 'investigation_not_found', 404);

  store.state.investigation = investigationRow();
  const failing = fakeWorkflowService({
    async planWorkflow() {
      throw new WorkflowError('no_eligible_agent', 409);
    },
  });
  const failingService = createInvestigationService({ store, workflowService: failing });
  await expectError(
    () => failingService.orchestrateInvestigation(USER, WS, INV, {}),
    'no_eligible_agent',
    409,
  );
  assert.equal(failing.calls.some((call) => call[0] === 'cancelWorkflow'), true);
  assert.equal(store.state.audits.at(-1).outcome, 'denied');
  assert.equal(store.state.audits.at(-1).metadata.reason, 'no_eligible_agent');

  const noWorkflow = createInvestigationService({ store });
  await expectError(() => noWorkflow.orchestrateInvestigation(USER, WS, INV, {}), 'orchestration_unavailable', 503);

  store.state.role = 'viewer';
  await expectError(() => service.orchestrateInvestigation(USER, WS, INV, {}), 'forbidden', 403);
  store.state.role = 'developer';
  await expectError(() => service.orchestrateInvestigation(USER, WS, INV, {}), 'forbidden', 403);
});

test('aggregate report is bounded, deterministic and excludes evidence content and raw results', async () => {
  const data = {
    investigation: investigationRow(),
    evidence: [{
      id: '77777777-7777-4777-8777-777777777777',
      filename: 'auth.log',
      kind: 'log',
      source: 'auth-logs',
      collected_at: '2026-12-01T10:00:00.000Z',
      sha256: 'a'.repeat(64),
      size_bytes: 42,
    }],
    workflows: [{
      id: WF,
      title: 'Investigation: Suspicious login',
      status: 'COMPLETED',
      started_at: '2026-01-01T01:00:00.000Z',
      finished_at: '2026-01-01T02:00:00.000Z',
    }],
    tasks: [
      {
        workflow_id: WF,
        task_key: 'reporting',
        title: 'Security reporting',
        status: 'SUCCEEDED',
        result_summary: 'Reporting complete.',
        agent_role: 'Security Reporting Agent',
        agent_slug: 'security-reporting-agent',
        result: {
          metadata: {
            structuredOutput: {
              schema: 'security-report',
              data: {
                mode: 'deterministic',
                findings: [{
                  observation: 'Repeated login failures from one client.',
                  classification: 'observed',
                  confidence: 'unconfirmed',
                  recommendation: 'Review lockout policy.',
                }],
                remediations: [{
                  remediation: 'Review account lockout policy.',
                  priority: 'high',
                  confidence: 'unconfirmed',
                  source: 'Task input (not verified)',
                }],
                limitations: ['No findings aggregation was performed in the role baseline.'],
                assumptions: ['Logs are complete.'],
                unresolvedQuestions: ['Which account was targeted?'],
                sources: ['Task input (not verified)'],
              },
            },
            rawSecret: 'RAW-RESULT-SECRET',
          },
        },
      },
      {
        workflow_id: WF,
        task_key: 'broken',
        title: 'Malformed output',
        status: 'SUCCEEDED',
        result_summary: 'Done.',
        agent_role: 'OSINT Agent',
        agent_slug: 'osint-agent',
        result: { metadata: { structuredOutput: { schema: 'osint-assessment', data: 'not-an-object' } } },
      },
      {
        workflow_id: 'missing-workflow',
        task_key: 'orphan',
        title: 'Orphan',
        status: 'FAILED',
        result_summary: null,
        agent_role: null,
        agent_slug: null,
        result: null,
      },
    ],
  };
  const report = buildInvestigationReport({ ...data, generatedAt: '2026-01-02T00:00:00.000Z' });
  assert.equal(report.status, 'COMPLETE');
  assert.equal(report.generatedAt, '2026-01-02T00:00:00.000Z');
  assert.equal(report.investigationId, INV);
  assert.equal(report.investigation.name, 'Suspicious login');
  assert.equal(report.counts.tasks, 2);
  assert.equal(report.counts.contributions, 2, 'tasks from unknown workflows are excluded');
  assert.equal(report.counts.findings, 1);
  assert.equal(report.counts.remediations, 1);
  assert.equal(report.findings[0].role, 'Security Reporting Agent');
  assert.equal(report.findings[0].observation, 'Repeated login failures from one client.');
  assert.equal(report.remediations[0].priority, 'high');
  assert.equal(report.evidence.length, 1);
  assert.equal(report.evidence[0].filename, 'auth.log');
  assert.equal(report.evidence[0].content, undefined);
  assert.equal(report.disclaimers.length, 3);
  const serialized = JSON.stringify(report);
  assert.equal(serialized.includes('RAW-RESULT-SECRET'), false);
  assert.equal(serialized.includes('SECRET-EVIDENCE-BYTES'), false);

  assert.equal(buildInvestigationReport({ investigation: investigationRow(), generatedAt: 'x' }).status, 'EMPTY');
  const incomplete = buildInvestigationReport({
    investigation: investigationRow(),
    workflows: data.workflows,
    tasks: [{ ...data.tasks[0], status: 'FAILED' }],
    generatedAt: 'x',
  });
  assert.equal(incomplete.status, 'INCOMPLETE');
  const inProgress = buildInvestigationReport({
    investigation: investigationRow(),
    workflows: [{ ...data.workflows[0], status: 'RUNNING' }],
    tasks: [{ ...data.tasks[0], status: 'RUNNING' }],
    generatedAt: 'x',
  });
  assert.equal(inProgress.status, 'IN_PROGRESS');
});

test('getInvestigationReport enforces AEGIS read policy and returns the aggregate report', async () => {
  const store = fakeStore();
  const service = createInvestigationService({ store, now: () => '2026-01-02T00:00:00.000Z' });
  const report = await service.getInvestigationReport(USER, WS, INV);
  assert.equal(report.investigationId, INV);
  assert.equal(report.findings.length, 1);
  assert.equal(report.disclaimers.length, 3);

  store.state.role = 'viewer';
  assert.equal((await service.getInvestigationReport(USER, WS, INV)).status, 'COMPLETE');
  store.state.role = 'developer';
  await expectError(() => service.getInvestigationReport(USER, WS, INV), 'forbidden', 403);
  store.state.role = 'security_analyst';
  await expectError(() => service.getInvestigationReport(USER, WS, 'bad'), 'investigation_not_found', 404);
  store.state.reportData = null;
  await expectError(() => service.getInvestigationReport(USER, WS, INV), 'investigation_not_found', 404);
});

test('AEG-10 routes forward orchestration and report calls and map errors', async () => {
  const calls = [];
  const investigationService = {
    async orchestrateInvestigation(...args) {
      calls.push(['orchestrateInvestigation', ...args]);
      return { id: WF, status: 'PLANNED' };
    },
    async getInvestigationReport(...args) {
      calls.push(['getInvestigationReport', ...args]);
      return { investigationId: INV, status: 'COMPLETE' };
    },
  };
  const authService = {
    async authenticate(token) {
      if (token !== 'good-token') throw new AuthError('unauthorized', 401);
      return { id: USER, email: 'user@example.test' };
    },
  };
  const app = createApp(
    { app: { name: 'SYNTRA', env: 'local' } },
    { authService, investigationService },
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
  try {
    const path = `/api/workspaces/${WS}/aegis/investigations/${INV}`;
    assert.equal((await fetch(`${baseUrl}${path}/orchestration`)).status, 401);
    const orchestrated = await fetch(`${baseUrl}${path}/orchestration`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ requireApproval: false }),
    });
    assert.equal(orchestrated.status, 201);
    assert.equal((await orchestrated.json()).workflow.id, WF);
    assert.deepEqual(calls[0], ['orchestrateInvestigation', USER, WS, INV, { requireApproval: false }]);

    const reported = await fetch(`${baseUrl}${path}/report`, { headers });
    assert.equal(reported.status, 200);
    assert.equal((await reported.json()).report.status, 'COMPLETE');
    assert.deepEqual(calls[1], ['getInvestigationReport', USER, WS, INV]);

    investigationService.getInvestigationReport = async () => {
      throw new InvestigationError('investigation_not_found', 404);
    };
    const missing = await fetch(`${baseUrl}${path}/report`, { headers });
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: 'investigation_not_found' });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('investigation store exposes report queries without selecting evidence content', () => {
  const calls = [];
  const pool = {
    async query(sql, params) {
      calls.push([sql, params]);
      if (sql.startsWith('SELECT * FROM aegis_investigations')) return { rows: [investigationRow()], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
  };
  const store = createInvestigationStore(pool);
  assert.equal(typeof store.getInvestigationReportData, 'function');
  return store.getInvestigationReportData({ workspaceId: WS, investigationId: INV }).then((data) => {
    assert.equal(data.investigation.id, INV);
    assert.equal(calls.length, 5);
    const evidenceSql = calls[1][0];
    assert.equal(evidenceSql.includes('content'), false, 'evidence content must not be selected');
    assert.equal(calls[3][0].includes('workflow_tasks'), true);
    assert.equal(calls[4][0].includes('aegis_evidence_analyses'), true);
    assert.equal(calls[4][0].includes('result->'), true);
    assert.equal(calls[4][0].includes('content'), false);
  });
});

test('AEGIS plan error stays distinct from workflow errors', () => {
  assert.equal(new PlanError('no_eligible_agent', 409).code, 'no_eligible_agent');
});

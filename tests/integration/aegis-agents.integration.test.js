// Integration test for AEG-09 AEGIS role agents: Threat Intelligence, OSINT,
// Network Monitoring, Log Analysis, Anomaly Detection, Vulnerability Analysis,
// Incident Investigator, Digital Forensics Agent, Identity Security Agent,
// Malware Analysis Agent, Risk Assessment Agent, Compliance Agent, Security Director,
// Evidence Verification Agent and Security Reporting Agent.
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:aegis-agents
// Uses a scratch database (syntra_aeg09_test), created and dropped by this test.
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

const SCRATCH_DB = 'syntra_aeg09_test';
const PASSWORD = 'correct-horse-battery';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);
const THREAT_SLUG = 'threat-intelligence-agent';
const OSINT_SLUG = 'osint-agent';
const NETWORK_SLUG = 'network-monitoring-agent';
const LOGS_SLUG = 'log-analysis-agent';
const ANOMALY_SLUG = 'anomaly-detection-agent';
const VULNERABILITY_SLUG = 'vulnerability-analysis-agent';
const INCIDENT_SLUG = 'incident-investigator';
const FORENSICS_SLUG = 'digital-forensics-agent';
const IDENTITY_SLUG = 'identity-security-agent';
const MALWARE_SLUG = 'malware-analysis-agent';
const RISK_SLUG = 'risk-assessment-agent';
const COMPLIANCE_SLUG = 'compliance-agent';
const DIRECTOR_SLUG = 'security-director';
const VERIFICATION_SLUG = 'evidence-verification-agent';
const REPORTING_SLUG = 'security-reporting-agent';
const ALL_SLUGS = [
  THREAT_SLUG,
  OSINT_SLUG,
  NETWORK_SLUG,
  LOGS_SLUG,
  ANOMALY_SLUG,
  VULNERABILITY_SLUG,
  INCIDENT_SLUG,
  FORENSICS_SLUG,
  IDENTITY_SLUG,
  MALWARE_SLUG,
  RISK_SLUG,
  COMPLIANCE_SLUG,
  DIRECTOR_SLUG,
  VERIFICATION_SLUG,
  REPORTING_SLUG,
];
const ALL_ROLES = [
  'threat_intelligence_agent',
  'osint_agent',
  'network_monitoring_agent',
  'log_analysis_agent',
  'anomaly_detection_agent',
  'vulnerability_analysis_agent',
  'incident_investigator',
  'digital_forensics_agent',
  'identity_security_agent',
  'malware_analysis_agent',
  'risk_assessment_agent',
  'compliance_agent',
  'security_director',
  'evidence_verification_agent',
  'security_reporting_agent',
];
const RAW_EVIDENCE = 'AEG-09-EVIDENCE-ONLY-SECRET\n';
const AEGIS_INVESTIGATION_KEYS = [
  'threat', 'osint', 'network', 'logs', 'anomaly', 'vulnerability', 'incident',
  'forensics', 'identity', 'malware', 'risk', 'compliance', 'director',
  'verification', 'reporting',
];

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
    workflowService,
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
    workerId: 'aeg09-test-worker',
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

async function drain(maxSteps = 200) {
  for (let step = 0; step < maxSteps; step += 1) {
    const result = await worker.runOnce();
    if (!result.worked) return step;
  }
  throw new Error('worker did not drain');
}

test('AEGIS roster install creates the fifteen role agents once, enforces permissions and writes safe audit', async () => {
  ctx.owner = await register('aeg09-owner@example.test', 'Owner User');
  ctx.dev = await register('aeg09-dev@example.test', 'Developer User');
  ctx.sec = await register('aeg09-sec@example.test', 'Security User');
  ctx.viewer = await register('aeg09-viewer@example.test', 'Viewer User');
  ctx.outsider = await register('aeg09-outsider@example.test', 'Outsider User');

  const wsRes = await api('POST', '/api/workspaces', {
    token: ctx.owner.token,
    body: { name: 'AEGIS Roster Lab' },
  });
  assert.equal(wsRes.status, 201);
  ctx.ws = (await wsRes.json()).workspace;
  for (const [email, role] of [
    ['aeg09-dev@example.test', 'developer'],
    ['aeg09-sec@example.test', 'security_analyst'],
    ['aeg09-viewer@example.test', 'viewer'],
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
    { roles: ['identity_security_agent', 'identity_security_agent'] },
    { roles: ['risk_assessment_agent', 'risk_assessment_agent'] },
    { roles: ['security_director', 'security_director'] },
    { roles: 15 },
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
  assert.deepEqual(roster.roles, ALL_ROLES);
  assert.deepEqual(roster.created, ALL_SLUGS);
  assert.deepEqual(roster.existing, []);
  assert.equal(roster.agents.length, 15);
  const threat = roster.agents[0];
  const osint = roster.agents[1];
  const network = roster.agents[2];
  const logs = roster.agents[3];
  const anomaly = roster.agents[4];
  const vulnerability = roster.agents[5];
  const incident = roster.agents[6];
  const forensics = roster.agents[7];
  const identity = roster.agents[8];
  const malware = roster.agents[9];
  const risk = roster.agents[10];
  const compliance = roster.agents[11];
  const director = roster.agents[12];
  const verification = roster.agents[13];
  const reporting = roster.agents[14];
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
  assert.equal(network.role, 'Network Monitoring Agent');
  assert.equal(network.slug, NETWORK_SLUG);
  assert.equal(network.division, 'aegis');
  assert.equal(network.lifecycleState, 'draft');
  assert.equal(network.version, '1.0.0');
  assert.deepEqual(network.capabilities, ['network.monitoring']);
  assert.equal(logs.role, 'Log Analysis Agent');
  assert.equal(logs.slug, LOGS_SLUG);
  assert.equal(logs.division, 'aegis');
  assert.equal(logs.lifecycleState, 'draft');
  assert.equal(logs.version, '1.0.0');
  assert.deepEqual(logs.capabilities, ['log.analysis']);
  assert.equal(anomaly.role, 'Anomaly Detection Agent');
  assert.equal(anomaly.slug, ANOMALY_SLUG);
  assert.equal(anomaly.division, 'aegis');
  assert.equal(anomaly.lifecycleState, 'draft');
  assert.equal(anomaly.version, '1.0.0');
  assert.deepEqual(anomaly.capabilities, ['anomaly.detection']);
  assert.equal(vulnerability.role, 'Vulnerability Analysis Agent');
  assert.equal(vulnerability.slug, VULNERABILITY_SLUG);
  assert.equal(vulnerability.division, 'aegis');
  assert.equal(vulnerability.lifecycleState, 'draft');
  assert.equal(vulnerability.version, '1.0.0');
  assert.deepEqual(vulnerability.capabilities, ['vulnerability.analysis']);
  assert.equal(incident.role, 'Incident Investigator');
  assert.equal(incident.slug, INCIDENT_SLUG);
  assert.equal(incident.division, 'aegis');
  assert.equal(incident.lifecycleState, 'draft');
  assert.equal(incident.version, '1.0.0');
  assert.deepEqual(incident.capabilities, ['incident.investigation']);
  assert.equal(forensics.role, 'Digital Forensics Agent');
  assert.equal(forensics.slug, FORENSICS_SLUG);
  assert.equal(forensics.division, 'aegis');
  assert.equal(forensics.lifecycleState, 'draft');
  assert.equal(forensics.version, '1.0.0');
  assert.deepEqual(forensics.capabilities, ['digital.forensics']);
  assert.equal(identity.role, 'Identity Security Agent');
  assert.equal(identity.slug, IDENTITY_SLUG);
  assert.equal(identity.division, 'aegis');
  assert.equal(identity.lifecycleState, 'draft');
  assert.equal(identity.version, '1.0.0');
  assert.deepEqual(identity.capabilities, ['identity.security']);
  assert.equal(malware.role, 'Malware Analysis Agent');
  assert.equal(malware.slug, MALWARE_SLUG);
  assert.equal(malware.division, 'aegis');
  assert.equal(malware.lifecycleState, 'draft');
  assert.equal(malware.version, '1.0.0');
  assert.deepEqual(malware.capabilities, ['malware.analysis']);
  assert.equal(risk.role, 'Risk Assessment Agent');
  assert.equal(risk.slug, RISK_SLUG);
  assert.equal(risk.division, 'aegis');
  assert.equal(risk.lifecycleState, 'draft');
  assert.equal(risk.version, '1.0.0');
  assert.deepEqual(risk.capabilities, ['risk.assessment']);
  assert.equal(compliance.role, 'Compliance Agent');
  assert.equal(compliance.slug, COMPLIANCE_SLUG);
  assert.equal(compliance.division, 'aegis');
  assert.equal(compliance.lifecycleState, 'draft');
  assert.equal(compliance.version, '1.0.0');
  assert.deepEqual(compliance.capabilities, ['compliance.mapping']);
  assert.equal(director.role, 'Security Director');
  assert.equal(director.slug, DIRECTOR_SLUG);
  assert.equal(director.division, 'aegis');
  assert.equal(director.lifecycleState, 'draft');
  assert.equal(director.version, '1.0.0');
  assert.deepEqual(director.capabilities, ['security.director']);
  assert.equal(verification.role, 'Evidence Verification Agent');
  assert.equal(verification.slug, VERIFICATION_SLUG);
  assert.equal(verification.division, 'aegis');
  assert.equal(verification.lifecycleState, 'draft');
  assert.equal(verification.version, '1.0.0');
  assert.deepEqual(verification.capabilities, ['evidence.verification']);
  assert.equal(reporting.role, 'Security Reporting Agent');
  assert.equal(reporting.slug, REPORTING_SLUG);
  assert.equal(reporting.division, 'aegis');
  assert.equal(reporting.lifecycleState, 'draft');
  assert.equal(reporting.version, '1.0.0');
  assert.deepEqual(reporting.capabilities, ['security.reporting']);

  const rows = await pool.query(
    `SELECT a.slug, a.role, a.division, v.version, v.contract_version, v.capabilities,
            v.model_policy, v.tool_permissions
     FROM agents a
     JOIN agent_versions v ON v.workspace_id = a.workspace_id AND v.agent_id = a.id
     WHERE a.workspace_id = $1 ORDER BY a.slug`,
    [ctx.ws.id],
  );
  assert.equal(rows.rows.length, 15);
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
  assert.deepEqual(audits.rows[0].metadata.roles, ALL_ROLES);
  assert.deepEqual(audits.rows[0].metadata.created, ALL_SLUGS);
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
  assert.deepEqual(againBody.existing, ALL_SLUGS);
  const count = await pool.query('SELECT count(*)::int AS n FROM agents WHERE workspace_id = $1', [ctx.ws.id]);
  assert.equal(count.rows[0].n, 15);

  for (const agent of [threat, osint, network, logs, anomaly, vulnerability, incident, forensics, identity, malware, risk, compliance, director, verification, reporting]) {
    const active = await api('PATCH', `/api/workspaces/${ctx.ws.id}/agents/${agent.id}/status`, {
      token: ctx.owner.token,
      body: { lifecycleState: 'active' },
    });
    assert.equal(active.status, 200);
    assert.equal((await active.json()).agent.lifecycleState, 'active');
  }
  ctx.threat = threat;
  ctx.osint = osint;
  ctx.network = network;
  ctx.logs = logs;
  ctx.anomaly = anomaly;
  ctx.vulnerability = vulnerability;
  ctx.incident = incident;
  ctx.forensics = forensics;
  ctx.identity = identity;
  ctx.malware = malware;
  ctx.risk = risk;
  ctx.compliance = compliance;
  ctx.director = director;
  ctx.verification = verification;
  ctx.reporting = reporting;
  const listed = await api('GET', `/api/workspaces/${ctx.ws.id}/agents?division=aegis`, {
    token: ctx.viewer.token,
  });
  assert.equal(listed.status, 200);
  assert.equal((await listed.json()).agents.length, 15);
});

test('AEGIS workflow sends role metadata to all fifteen role agents without evidence content', async () => {
  runtimeState.calls = [];
  runtimeState.handler = async (task) => validResult(task);
  const invBase = `/api/workspaces/${ctx.ws.id}/aegis/investigations`;

  const created = await api('POST', invBase, {
    token: ctx.sec.token,
    body: { name: 'AEG-09 Roster Case', objective: 'Investigate suspicious login events.' },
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
      assets: ['auth-logs', 'gateway-flows'],
      timeRange: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' },
      exclusions: [],
    },
  })).status, 200);
  assert.equal((await api('POST', `${invBase}/${inv.id}/authorization`, {
    token: ctx.sec.token,
    body: { confirmed: true, authority: 'Security Manager', reference: 'CASE-47' },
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
      title: 'AEG-09 role dispatch',
      objective: 'Review patterns, authorized assets, incident hypotheses, forensic notes, identity events, malware samples, risks, controls, strategy, verification and reporting for the suspicious login case.',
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
        {
          key: 'network',
          title: 'Network monitoring',
          objective: 'Analyze authorized network telemetry for the case.',
          capability: 'network.monitoring',
          dependsOn: ['threat'],
        },
        {
          key: 'logs',
          title: 'Log analysis',
          objective: 'Analyze system and application log summaries for the case.',
          capability: 'log.analysis',
          dependsOn: ['network'],
        },
        {
          key: 'anomaly',
          title: 'Anomaly detection',
          objective: 'Identify unusual patterns for the case.',
          capability: 'anomaly.detection',
          dependsOn: ['logs'],
        },
        {
          key: 'vulnerability',
          title: 'Vulnerability analysis',
          objective: 'Assess authorized assets and known weaknesses for the case.',
          capability: 'vulnerability.analysis',
          dependsOn: ['logs'],
        },
        {
          key: 'incident',
          title: 'Incident investigation',
          objective: 'Coordinate incident hypotheses and findings for the case.',
          capability: 'incident.investigation',
          dependsOn: ['anomaly', 'vulnerability'],
        },
        {
          key: 'forensics',
          title: 'Digital forensics',
          objective: 'Review forensic artifacts for the case in a controlled environment.',
          capability: 'digital.forensics',
          dependsOn: ['logs'],
        },
        {
          key: 'identity',
          title: 'Identity security',
          objective: 'Review identity and access events for the case.',
          capability: 'identity.security',
          dependsOn: ['logs'],
        },
        {
          key: 'malware',
          title: 'Malware analysis',
          objective: 'Triage malware samples for the case in isolated analysis.',
          capability: 'malware.analysis',
          dependsOn: ['forensics'],
        },
        {
          key: 'risk',
          title: 'Risk assessment',
          objective: 'Assess likelihood, impact and priority for the case risks.',
          capability: 'risk.assessment',
          dependsOn: ['incident', 'identity'],
        },
        {
          key: 'compliance',
          title: 'Compliance mapping',
          objective: 'Map supplied notes to selected control requirements for the case.',
          capability: 'compliance.mapping',
          dependsOn: ['risk'],
        },
        {
          key: 'director',
          title: 'Security direction',
          objective: 'Coordinate investigation strategy and escalation for the case.',
          capability: 'security.director',
          dependsOn: ['compliance'],
        },
        {
          key: 'verification',
          title: 'Evidence verification',
          objective: 'Check provenance, consistency and support for the case.',
          capability: 'evidence.verification',
          dependsOn: ['risk'],
        },
        {
          key: 'reporting',
          title: 'Security reporting',
          objective: 'Produce findings and remediation reports for the case.',
          capability: 'security.reporting',
          dependsOn: ['director', 'verification'],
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
  assert.equal(byKey.network.agentId, ctx.network.id);
  assert.equal(byKey.logs.agentId, ctx.logs.id);
  assert.equal(byKey.anomaly.agentId, ctx.anomaly.id);
  assert.equal(byKey.vulnerability.agentId, ctx.vulnerability.id);
  assert.equal(byKey.incident.agentId, ctx.incident.id);
  assert.equal(byKey.forensics.agentId, ctx.forensics.id);
  assert.equal(byKey.identity.agentId, ctx.identity.id);
  assert.equal(byKey.malware.agentId, ctx.malware.id);
  assert.equal(byKey.risk.agentId, ctx.risk.id);
  assert.equal(byKey.compliance.agentId, ctx.compliance.id);
  assert.equal(byKey.director.agentId, ctx.director.id);
  assert.equal(byKey.verification.agentId, ctx.verification.id);
  assert.equal(byKey.reporting.agentId, ctx.reporting.id);

  const started = await api('POST', `${wfBase}/${wf.id}/start`, { token: ctx.sec.token });
  assert.equal(started.status, 200);
  assert.equal((await started.json()).workflow.status, 'RUNNING');

  await drain();
  const doneRes = await api('GET', `${wfBase}/${wf.id}`, { token: ctx.sec.token });
  assert.equal(doneRes.status, 200);
  const done = (await doneRes.json()).workflow;
  assert.equal(done.status, 'COMPLETED');
  assert.ok(done.tasks.every((t) => t.status === 'SUCCEEDED'));

  assert.equal(runtimeState.calls.length, 15);
  const threatTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'threat');
  const osintTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'osint');
  const networkTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'network');
  const logsTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'logs');
  const anomalyTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'anomaly');
  const vulnerabilityTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'vulnerability');
  const incidentTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'incident');
  const forensicsTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'forensics');
  const identityTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'identity');
  const malwareTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'malware');
  const riskTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'risk');
  const complianceTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'compliance');
  const directorTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'director');
  const verificationTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'verification');
  const reportingTask = runtimeState.calls.find((t) => t.metadata.taskKey === 'reporting');
  assert.ok(
    threatTask &&
      osintTask &&
      networkTask &&
      logsTask &&
      anomalyTask &&
      vulnerabilityTask &&
      incidentTask &&
      forensicsTask &&
      identityTask &&
      malwareTask &&
      riskTask &&
      complianceTask &&
      directorTask &&
      verificationTask &&
      reportingTask,
  );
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
  assert.equal(networkTask.division, 'aegis');
  assert.equal(networkTask.objective, 'Analyze authorized network telemetry for the case.');
  assert.equal(networkTask.metadata.agentRole, 'Network Monitoring Agent');
  assert.equal(networkTask.metadata.agentSlug, NETWORK_SLUG);
  assert.ok(networkTask.inputs.map((i) => i.name).includes('dependency.threat'));
  assert.equal(logsTask.division, 'aegis');
  assert.equal(logsTask.objective, 'Analyze system and application log summaries for the case.');
  assert.equal(logsTask.metadata.agentRole, 'Log Analysis Agent');
  assert.equal(logsTask.metadata.agentSlug, LOGS_SLUG);
  assert.ok(logsTask.inputs.map((i) => i.name).includes('dependency.network'));
  assert.equal(anomalyTask.division, 'aegis');
  assert.equal(anomalyTask.objective, 'Identify unusual patterns for the case.');
  assert.equal(anomalyTask.metadata.agentRole, 'Anomaly Detection Agent');
  assert.equal(anomalyTask.metadata.agentSlug, ANOMALY_SLUG);
  assert.ok(anomalyTask.inputs.map((i) => i.name).includes('dependency.logs'));
  assert.equal(vulnerabilityTask.division, 'aegis');
  assert.equal(vulnerabilityTask.objective, 'Assess authorized assets and known weaknesses for the case.');
  assert.equal(vulnerabilityTask.metadata.agentRole, 'Vulnerability Analysis Agent');
  assert.equal(vulnerabilityTask.metadata.agentSlug, VULNERABILITY_SLUG);
  assert.ok(vulnerabilityTask.inputs.map((i) => i.name).includes('dependency.logs'));
  assert.equal(incidentTask.division, 'aegis');
  assert.equal(incidentTask.objective, 'Coordinate incident hypotheses and findings for the case.');
  assert.equal(incidentTask.metadata.agentRole, 'Incident Investigator');
  assert.equal(incidentTask.metadata.agentSlug, INCIDENT_SLUG);
  const incidentInputs = incidentTask.inputs.map((i) => i.name);
  assert.ok(incidentInputs.includes('dependency.anomaly'));
  assert.ok(incidentInputs.includes('dependency.vulnerability'));
  assert.equal(forensicsTask.division, 'aegis');
  assert.equal(forensicsTask.objective, 'Review forensic artifacts for the case in a controlled environment.');
  assert.equal(forensicsTask.metadata.agentRole, 'Digital Forensics Agent');
  assert.equal(forensicsTask.metadata.agentSlug, FORENSICS_SLUG);
  assert.ok(forensicsTask.inputs.map((i) => i.name).includes('dependency.logs'));
  assert.equal(identityTask.division, 'aegis');
  assert.equal(identityTask.objective, 'Review identity and access events for the case.');
  assert.equal(identityTask.metadata.agentRole, 'Identity Security Agent');
  assert.equal(identityTask.metadata.agentSlug, IDENTITY_SLUG);
  assert.ok(identityTask.inputs.map((i) => i.name).includes('dependency.logs'));
  assert.equal(malwareTask.division, 'aegis');
  assert.equal(malwareTask.objective, 'Triage malware samples for the case in isolated analysis.');
  assert.equal(malwareTask.metadata.agentRole, 'Malware Analysis Agent');
  assert.equal(malwareTask.metadata.agentSlug, MALWARE_SLUG);
  assert.ok(malwareTask.inputs.map((i) => i.name).includes('dependency.forensics'));
  assert.equal(riskTask.division, 'aegis');
  assert.equal(riskTask.objective, 'Assess likelihood, impact and priority for the case risks.');
  assert.equal(riskTask.metadata.agentRole, 'Risk Assessment Agent');
  assert.equal(riskTask.metadata.agentSlug, RISK_SLUG);
  const riskInputs = riskTask.inputs.map((i) => i.name);
  assert.ok(riskInputs.includes('dependency.incident'));
  assert.ok(riskInputs.includes('dependency.identity'));
  assert.equal(complianceTask.division, 'aegis');
  assert.equal(complianceTask.objective, 'Map supplied notes to selected control requirements for the case.');
  assert.equal(complianceTask.metadata.agentRole, 'Compliance Agent');
  assert.equal(complianceTask.metadata.agentSlug, COMPLIANCE_SLUG);
  assert.ok(complianceTask.inputs.map((i) => i.name).includes('dependency.risk'));
  assert.equal(directorTask.division, 'aegis');
  assert.equal(directorTask.objective, 'Coordinate investigation strategy and escalation for the case.');
  assert.equal(directorTask.metadata.agentRole, 'Security Director');
  assert.equal(directorTask.metadata.agentSlug, DIRECTOR_SLUG);
  assert.ok(directorTask.inputs.map((i) => i.name).includes('dependency.compliance'));
  assert.equal(verificationTask.division, 'aegis');
  assert.equal(verificationTask.objective, 'Check provenance, consistency and support for the case.');
  assert.equal(verificationTask.metadata.agentRole, 'Evidence Verification Agent');
  assert.equal(verificationTask.metadata.agentSlug, VERIFICATION_SLUG);
  assert.ok(verificationTask.inputs.map((i) => i.name).includes('dependency.risk'));
  assert.equal(reportingTask.division, 'aegis');
  assert.equal(reportingTask.objective, 'Produce findings and remediation reports for the case.');
  assert.equal(reportingTask.metadata.agentRole, 'Security Reporting Agent');
  assert.equal(reportingTask.metadata.agentSlug, REPORTING_SLUG);
  const reportingInputs = reportingTask.inputs.map((i) => i.name);
  assert.ok(reportingInputs.includes('dependency.director'));
  assert.ok(reportingInputs.includes('dependency.verification'));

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

function roleResult(task) {
  const result = validResult(task);
  if (task.metadata?.agentSlug === 'log-analysis-agent') {
    result.metadata.structuredOutput = {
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
    };
  }
  if (task.metadata?.agentSlug === 'security-reporting-agent') {
    result.metadata.structuredOutput = {
      schema: 'security-report',
      data: {
        mode: 'deterministic',
        findings: [{
          observation: 'Suspicious login pattern needs review.',
          classification: 'hypothesis',
          confidence: 'unconfirmed',
          recommendation: 'Validate the pattern before action.',
        }],
        remediations: [{
          remediation: 'Review account lockout policy.',
          priority: 'high',
          confidence: 'unconfirmed',
          source: 'Task input (not verified)',
        }],
        limitations: ['No findings aggregation was performed in the role baseline.'],
        assumptions: ['Role notes are complete.'],
        unresolvedQuestions: ['Which account was targeted?'],
        sources: ['Task input (not verified)'],
      },
    };
  }
  return result;
}

test('AEG-10 orchestration plans all fifteen roles, dispatch gate stops revoked cases, metadata is bounded and report is aggregate only', async () => {
  runtimeState.calls = [];
  runtimeState.handler = async (task) => roleResult(task);
  const invBase = `/api/workspaces/${ctx.ws.id}/aegis/investigations`;
  const created = await api('POST', invBase, {
    token: ctx.sec.token,
    body: { name: 'AEG-10 Orchestration Case', objective: 'Investigate suspicious login events.' },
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
      assets: ['auth-logs', 'gateway-flows'],
      timeRange: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' },
      exclusions: ['Admin console'],
    },
  })).status, 200);
  assert.equal((await api('POST', `${invBase}/${inv.id}/authorization`, {
    token: ctx.sec.token,
    body: { confirmed: true, authority: 'Security Manager', reference: 'CASE-10' },
  })).status, 200);
  assert.equal((await api('POST', `${invBase}/${inv.id}/activate`, { token: ctx.sec.token })).status, 200);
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
  const evidenceSha = (await evidence.json()).evidence.sha256;

  assert.equal((await api('POST', `${invBase}/${inv.id}/orchestration`, {
    token: ctx.viewer.token, body: { requireApproval: false },
  })).status, 403);
  const orchestrated = await api('POST', `${invBase}/${inv.id}/orchestration`, {
    token: ctx.sec.token,
    body: { requireApproval: false },
  });
  assert.equal(orchestrated.status, 201);
  const workflow = (await orchestrated.json()).workflow;
  assert.equal(workflow.status, 'PLANNED');
  assert.equal(workflow.investigationId, inv.id);
  assert.equal(workflow.tasks.length, 15);
  assert.deepEqual(workflow.tasks.map((task) => task.taskKey), AEGIS_INVESTIGATION_KEYS);
  const wfBase = `/api/workspaces/${ctx.ws.id}/workflows`;
  assert.equal((await api('POST', `${wfBase}/${workflow.id}/start`, { token: ctx.sec.token })).status, 200);
  await drain();
  const done = (await (await api('GET', `${wfBase}/${workflow.id}`, { token: ctx.sec.token })).json()).workflow;
  assert.equal(done.status, 'COMPLETED');
  assert.equal(runtimeState.calls.length, 15);
  for (const call of runtimeState.calls) {
    const inputs = Object.fromEntries(call.inputs.map((input) => [input.name, input.description]));
    assert.equal(inputs['investigation.name'], 'AEG-10 Orchestration Case');
    assert.equal(inputs['investigation.objective'], 'Investigate suspicious login events.');
    assert.equal(inputs['investigation.incident_type'], 'incident');
    assert.ok(inputs['investigation.scope'].includes('Assets: auth-logs, gateway-flows'));
    assert.ok(inputs['investigation.scope'].includes('Exclusions: Admin console'));
  }
  const dispatched = JSON.stringify(runtimeState.calls);
  assert.equal(dispatched.includes(RAW_EVIDENCE.trim()), false);
  assert.equal(dispatched.includes(Buffer.from(RAW_EVIDENCE).toString('base64')), false);

  const reportRes = await api('GET', `${invBase}/${inv.id}/report`, { token: ctx.viewer.token });
  assert.equal(reportRes.status, 200);
  const report = (await reportRes.json()).report;
  assert.equal(report.status, 'COMPLETE');
  assert.equal(report.counts.tasks, 15);
  assert.equal(report.counts.contributions, 15);
  assert.ok(report.findings.length >= 2);
  assert.ok(report.findings.some((finding) => finding.role === 'Log Analysis Agent'));
  assert.equal(report.remediations.length, 1);
  assert.equal(report.remediations[0].priority, 'high');
  assert.ok(report.limitations.length >= 2);
  assert.ok(report.assumptions.length >= 2);
  assert.ok(report.unresolvedQuestions.length >= 1);
  assert.equal(report.evidence.length, 1);
  assert.equal(report.evidence[0].filename, 'auth.log');
  assert.equal(report.evidence[0].sha256, evidenceSha);
  assert.equal(report.evidence[0].content, undefined);
  assert.equal(report.disclaimers.length, 3);
  const reportText = JSON.stringify(report);
  assert.equal(reportText.includes(RAW_EVIDENCE.trim()), false);
  assert.equal(reportText.includes(Buffer.from(RAW_EVIDENCE).toString('base64')), false);

  const orchestrateAudit = await pool.query(
    `SELECT metadata FROM audit_events
     WHERE workspace_id = $1 AND action = 'investigation.orchestrate' AND outcome = 'ok'
     ORDER BY id DESC LIMIT 1`,
    [ctx.ws.id],
  );
  assert.equal(orchestrateAudit.rows[0].metadata.workflowId, workflow.id);
  assert.equal(orchestrateAudit.rows[0].metadata.taskCount, 15);
  assert.equal(JSON.stringify(orchestrateAudit.rows[0].metadata).includes('Suspicious login'), false);

  // Dispatch-time gate: revoke authorization after start and before the worker tick.
  const second = await api('POST', `${invBase}/${inv.id}/orchestration`, {
    token: ctx.sec.token,
    body: { requireApproval: false },
  });
  assert.equal(second.status, 201);
  const secondWf = (await second.json()).workflow;
  assert.equal((await api('POST', `${wfBase}/${secondWf.id}/start`, { token: ctx.sec.token })).status, 200);
  assert.equal((await api('DELETE', `${invBase}/${inv.id}/authorization`, { token: ctx.sec.token })).status, 200);
  await drain();
  const stopped = (await (await api('GET', `${wfBase}/${secondWf.id}`, { token: ctx.sec.token })).json()).workflow;
  assert.equal(stopped.status, 'FAILED');
  assert.equal(stopped.error.code, 'authorization_required');
  assert.equal(runtimeState.calls.length, 15, 'no task dispatch after authorization revocation');
  const afterStop = (await (await api('GET', `${invBase}/${inv.id}/report`, { token: ctx.sec.token })).json()).report;
  assert.equal(afterStop.status, 'INCOMPLETE');
  assert.equal(afterStop.counts.workflows, 2);
});

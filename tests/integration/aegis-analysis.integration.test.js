// Integration test for AEG-11 AEGIS evidence parsing and sandbox baseline.
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:aegis-analysis
// Uses a scratch database (syntra_aegis_analysis_test), created and dropped by this test.
// The local syntra database is not changed. No runtime or worker is needed.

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
import {
  createInvestigationService,
  createInvestigationStore,
} from '../../apps/api/src/aegis/index.js';

const SCRATCH_DB = 'syntra_aegis_analysis_test';
const PASSWORD = 'correct-horse-battery';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);

let adminPool;
let pool;
let server;
let baseUrl;
const ctx = {};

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
  const investigationService = createInvestigationService({ store: createInvestigationStore(pool) });
  const app = createApp(config, { authService, workspaceService, investigationService });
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
  return { id: body.user.id, token: body.accessToken };
}

test('evidence parse runs through the bounded sandbox, stores results and keeps boundaries', async () => {
  ctx.owner = await register('ana-owner@example.test', 'Owner');
  ctx.sec = await register('ana-sec@example.test', 'Security');
  ctx.viewer = await register('ana-viewer@example.test', 'Viewer');
  ctx.dev = await register('ana-dev@example.test', 'Developer');

  const wsRes = await api('POST', '/api/workspaces', { token: ctx.owner.token, body: { name: 'Analysis Lab' } });
  assert.equal(wsRes.status, 201);
  ctx.ws = (await wsRes.json()).workspace;
  for (const [email, role] of [
    ['ana-sec@example.test', 'security_analyst'],
    ['ana-viewer@example.test', 'viewer'],
    ['ana-dev@example.test', 'developer'],
  ]) {
    const added = await api('POST', `/api/workspaces/${ctx.ws.id}/members`, {
      token: ctx.owner.token,
      body: { email, role },
    });
    assert.equal(added.status, 201);
  }

  const base = `/api/workspaces/${ctx.ws.id}/aegis/investigations`;
  const created = await api('POST', base, {
    token: ctx.sec.token,
    body: { name: 'Evidence parse case', objective: 'Review synthetic login logs.' },
  });
  assert.equal(created.status, 201);
  const inv = (await created.json()).investigation;
  assert.equal((await api('PUT', `${base}/${inv.id}/configuration`, {
    token: ctx.sec.token, body: { incidentType: 'incident' },
  })).status, 200);
  assert.equal((await api('PUT', `${base}/${inv.id}/scope`, {
    token: ctx.sec.token,
    body: {
      assets: ['auth-logs'],
      timeRange: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' },
    },
  })).status, 200);
  assert.equal((await api('POST', `${base}/${inv.id}/authorization`, {
    token: ctx.sec.token, body: { confirmed: true, authority: 'Security Manager' },
  })).status, 200);
  assert.equal((await api('POST', `${base}/${inv.id}/activate`, { token: ctx.sec.token })).status, 200);

  const logText = [
    '2026-12-01T10:00:00Z INFO login ok for alice from 192.168.1.10',
    '2026-12-01T10:01:00Z WARN failed login for bob@example.test',
    '2026-12-01T10:02:00Z ERROR denied from 10.0.0.5 https://vpn.example.test/login',
  ].join('\n');
  const log = Buffer.from(logText);
  const ingest = await api('POST', `${base}/${inv.id}/evidence`, {
    token: ctx.sec.token,
    body: {
      filename: 'auth.log',
      kind: 'log',
      source: 'auth-logs',
      collectedAt: '2026-12-01T10:00:00Z',
      contentBase64: log.toString('base64'),
    },
  });
  assert.equal(ingest.status, 201);
  const evidence = (await ingest.json()).evidence;

  const json = Buffer.from('{"user":"alice","items":[1,2,3]}');
  const jsonIngest = await api('POST', `${base}/${inv.id}/evidence`, {
    token: ctx.sec.token,
    body: {
      filename: 'context.json',
      kind: 'file',
      source: 'auth-logs',
      collectedAt: '2026-12-01T10:05:00Z',
      contentBase64: json.toString('base64'),
    },
  });
  assert.equal(jsonIngest.status, 201);
  const jsonEvidence = (await jsonIngest.json()).evidence;

  const binary = Buffer.from([0x00, 0x01, 0x02, 0xff]);
  const binIngest = await api('POST', `${base}/${inv.id}/evidence`, {
    token: ctx.sec.token,
    body: {
      filename: 'sample.bin',
      kind: 'file',
      source: 'auth-logs',
      collectedAt: '2026-12-01T10:06:00Z',
      contentBase64: binary.toString('base64'),
    },
  });
  assert.equal(binIngest.status, 201);
  const binEvidence = (await binIngest.json()).evidence;

  const evidencePath = `${base}/${inv.id}/evidence/${evidence.id}`;
  assert.equal((await api('POST', `${evidencePath}/parse`, { body: {} })).status, 401);
  assert.equal((await api('POST', `${evidencePath}/parse`, { token: ctx.viewer.token, body: {} })).status, 403);
  assert.equal((await api('POST', `${evidencePath}/parse`, { token: ctx.dev.token, body: {} })).status, 403);
  const badBody = await api('POST', `${evidencePath}/parse`, {
    token: ctx.sec.token, body: { command: 'rm' },
  });
  assert.equal(badBody.status, 400);
  assert.deepEqual(await badBody.json(), { error: 'invalid_analysis_request' });

  const parsed = await api('POST', `${evidencePath}/parse`, { token: ctx.sec.token, body: {} });
  assert.equal(parsed.status, 201);
  const analysis = (await parsed.json()).analysis;
  assert.equal(analysis.evidenceId, evidence.id);
  assert.equal(analysis.format, 'log');
  assert.equal(analysis.evidenceSha256, evidence.sha256);
  assert.equal(analysis.truncated, false);
  assert.equal(analysis.result.type, 'evidence-analysis');
  assert.equal(analysis.result.mode, 'deterministic-sandbox');
  assert.deepEqual(analysis.result.details.levels, {
    debug: 0, info: 1, warn: 1, error: 1, critical: 0, other: 0,
  });
  assert.equal(analysis.result.details.events.length, 3);
  assert.equal(analysis.result.indicators.some((i) => i.type === 'ipv4' && i.value === '10.0.0.5'), true);
  assert.match(analysis.resultSha256, /^[0-9a-f]{64}$/);
  assert.notEqual(analysis.resultSha256, analysis.evidenceSha256);
  assert.equal(JSON.stringify(analysis).includes(log.toString('base64')), false);
  assert.equal('content' in analysis, false);

  const parsedJson = await api('POST', `${base}/${inv.id}/evidence/${jsonEvidence.id}/parse`, {
    token: ctx.sec.token, body: {},
  });
  assert.equal(parsedJson.status, 201);
  const jsonAnalysis = (await parsedJson.json()).analysis;
  assert.equal(jsonAnalysis.format, 'json');
  assert.deepEqual(jsonAnalysis.result.details.keys, ['user', 'items']);
  assert.equal(JSON.stringify(jsonAnalysis.result).includes('alice'), false);

  const parsedBin = await api('POST', `${base}/${inv.id}/evidence/${binEvidence.id}/parse`, {
    token: ctx.sec.token, body: {},
  });
  assert.equal(parsedBin.status, 400);
  assert.deepEqual(await parsedBin.json(), { error: 'unsupported_evidence_format' });

  const list = await api('GET', `${evidencePath}/analyses`, { token: ctx.viewer.token });
  assert.equal(list.status, 200);
  const listed = (await list.json()).analyses;
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, analysis.id);
  assert.equal((await api('GET', `${evidencePath}/analyses`, { token: ctx.dev.token })).status, 403);
  assert.equal((await api('GET', `${base}/${inv.id}/evidence/bad/analyses`, {
    token: ctx.viewer.token,
  })).status, 404);

  const download = await api('GET', `${evidencePath}/download`, { token: ctx.viewer.token });
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('content-disposition'), 'attachment; filename="auth.log"');
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), log);
  assert.equal((await api('GET', `${evidencePath}/download`)).status, 401);

  const reportRes = await api('GET', `${base}/${inv.id}/report`, { token: ctx.viewer.token });
  assert.equal(reportRes.status, 200);
  const report = (await reportRes.json()).report;
  assert.equal(report.counts.analyses, 2);
  assert.equal(report.analyses.length, 2);
  const summary = report.analyses.find((item) => item.evidenceId === evidence.id);
  assert.equal(summary.lineCount, 3);
  assert.ok(summary.indicatorCount >= 1);
  assert.equal(summary.resultSha256, analysis.resultSha256);
  assert.equal(JSON.stringify(report).includes('login ok'), false);

  await assert.rejects(
    () => pool.query('UPDATE aegis_evidence_analyses SET format = $1 WHERE id = $2', ['text', analysis.id]),
    /aegis evidence analyses are immutable/,
  );
  const original = await pool.query('SELECT sha256 FROM aegis_evidence WHERE id = $1', [evidence.id]);
  assert.equal(original.rows[0].sha256, evidence.sha256, 'original evidence hash is unchanged');

  const audits = await pool.query(
    `SELECT action, outcome, division, metadata::text AS metadata FROM audit_events
     WHERE workspace_id = $1 AND resource_type = 'evidence' ORDER BY id`,
    [ctx.ws.id],
  );
  const parseAudits = audits.rows.filter((a) => a.action === 'evidence.analyze' && a.outcome === 'ok');
  assert.equal(parseAudits.length, 2, 'successful log and JSON parses are audited');
  assert.ok(parseAudits.every((a) => a.division === 'aegis'));
  assert.ok(audits.rows.some((a) => a.action === 'evidence.analyze' && a.outcome === 'denied'));
  const downloadAudits = audits.rows.filter((a) => a.action === 'evidence.download' && a.outcome === 'ok');
  assert.equal(downloadAudits.length, 1);
  const metaText = [...parseAudits, ...downloadAudits].map((a) => a.metadata).join(' ');
  for (const secret of ['auth.log', 'login ok', 'bob@example.test', 'alice', '10.0.0.5']) {
    assert.equal(metaText.includes(secret), false, 'analysis audit metadata must not hold evidence content');
  }

  assert.equal((await api('DELETE', `${base}/${inv.id}/authorization`, { token: ctx.sec.token })).status, 200);
  const revoked = await api('POST', `${evidencePath}/parse`, { token: ctx.sec.token, body: {} });
  assert.equal(revoked.status, 409);
  assert.deepEqual(await revoked.json(), { error: 'authorization_required' });
  assert.equal((await api('POST', `${base}/${inv.id}/authorization`, {
    token: ctx.sec.token, body: { confirmed: true, authority: 'Security Manager' },
  })).status, 200);
  assert.equal((await api('POST', `${base}/${inv.id}/archive`, { token: ctx.sec.token })).status, 200);
  const archived = await api('POST', `${evidencePath}/parse`, { token: ctx.sec.token, body: {} });
  assert.equal(archived.status, 409);
  assert.deepEqual(await archived.json(), { error: 'investigation_archived' });
});

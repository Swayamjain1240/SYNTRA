import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  runEvidenceSandbox,
  SandboxError,
  SANDBOX_LIMITS,
} from '../src/aegis/evidence-sandbox.js';
import { createInvestigationService, InvestigationError } from '../src/aegis/service.js';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';

const WS = '11111111-1111-4111-8111-111111111111';
const INV = '22222222-2222-4222-8222-222222222222';
const EVIDENCE = '33333333-3333-4333-8333-333333333333';
const ANALYSIS = '44444444-4444-4444-8444-444444444444';
const USER = '55555555-5555-4555-8555-555555555555';
const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };

function analysisRow(overrides = {}) {
  return {
    id: ANALYSIS,
    workspace_id: WS,
    investigation_id: INV,
    evidence_id: EVIDENCE,
    format: 'log',
    evidence_sha256: 'a'.repeat(64),
    result_sha256: 'b'.repeat(64),
    result: { type: 'evidence-analysis', format: 'log' },
    line_count: 3,
    truncated: false,
    created_by_user_id: USER,
    correlation_id: 'corr-analysis',
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function fakeStore(overrides = {}) {
  const state = {
    role: 'security_analyst',
    audits: [],
    calls: [],
    analyzeResult: { status: 'ok', analysis: analysisRow() },
    analyses: [analysisRow()],
    investigation: { id: INV, workspace_id: WS, status: 'ACTIVE' },
  };
  const base = {
    state,
    async getMembership(workspaceId, userId) {
      return workspaceId === WS && userId !== 'outsider' ? state.role : null;
    },
    async getInvestigation() {
      return state.investigation;
    },
    async analyzeEvidence(payload) {
      state.calls.push(['analyzeEvidence', payload]);
      if (state.analyzeResult.status === 'ok') {
        if (typeof payload.analyze !== 'function') throw new Error('analyze callback missing');
      }
      return state.analyzeResult;
    },
    async listEvidenceAnalyses(payload) {
      state.calls.push(['listEvidenceAnalyses', payload]);
      return state.analyses;
    },
    async audit(event) {
      state.audits.push(event);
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

test('sandbox parses JSON, logs and text deterministically with bounds and no execution', () => {
  const json = Buffer.from('{"user":"alice","source":"10.0.0.5","items":[1,2]}');
  const jsonOut = runEvidenceSandbox(json, { kind: 'file' });
  assert.equal(jsonOut.format, 'json');
  assert.equal(jsonOut.result.details.topLevel, 'object');
  assert.deepEqual(jsonOut.result.details.keys, ['user', 'source', 'items']);
  assert.equal(jsonOut.result.mode, 'deterministic-sandbox');
  assert.equal(jsonOut.truncated, false);
  assert.equal(jsonOut.resultSha256, createHash('sha256').update(JSON.stringify(jsonOut.result)).digest('hex'));
  assert.equal(JSON.stringify(jsonOut.result).includes('alice'), false, 'JSON values must not be copied');

  const log = Buffer.from([
    '2026-12-01T10:00:00Z INFO login ok from 192.168.1.10',
    '2026-12-01T10:01:00Z WARN failed login for bob@example.test',
    '2026-12-01T10:02:00Z ERROR denied https://vpn.example.test/login',
    '2026-12-01T10:03:00Z ERROR denied https://vpn.example.test/login',
  ].join('\n'));
  const logOut = runEvidenceSandbox(log, { kind: 'log' });
  assert.equal(logOut.format, 'log');
  assert.deepEqual(logOut.result.details.levels, {
    debug: 0, info: 1, warn: 1, error: 2, critical: 0, other: 0,
  });
  assert.equal(logOut.result.details.events.length, 4);
  assert.equal(logOut.result.details.events[1].level, 'warn');
  assert.equal(logOut.result.details.events[0].timestamp, '2026-12-01T10:00:00Z');
  assert.deepEqual(
    logOut.result.indicators.map((i) => i.type),
    ['ipv4', 'email', 'url'],
  );
  assert.equal(logOut.result.indicators.filter((i) => i.value === 'https://vpn.example.test/login').length, 1);

  const text = Buffer.from('plain evidence line one\n\nplain evidence line two\n');
  const textOut = runEvidenceSandbox(text, { kind: 'context' });
  assert.equal(textOut.format, 'text');
  assert.equal(textOut.result.details.excerpts.length, 2);
  assert.equal(textOut.result.stats.lineCount, 4);
  assert.equal(textOut.result.stats.nonEmptyLineCount, 2);

  const arr = runEvidenceSandbox(Buffer.from('[1,2,3]'), { kind: 'other' });
  assert.equal(arr.result.details.topLevel, 'array');
  assert.equal(arr.result.details.itemCount, 3);
});

test('sandbox rejects unsafe formats, enforces limits and rejects on timeout', () => {
  for (const [content, code] of [
    [Buffer.from([0x00, 0x41]), 'unsupported_evidence_format'],
    [Buffer.from([0xff, 0xfe, 0xfd]), 'unsupported_evidence_format'],
    [Buffer.alloc(0), 'unsupported_evidence_format'],
    [Buffer.alloc(SANDBOX_LIMITS.maxInputBytes + 1, 0x41), 'unsupported_evidence_format'],
  ]) {
    assert.throws(() => runEvidenceSandbox(content, { kind: 'file' }), (err) => {
      assert.ok(err instanceof SandboxError);
      assert.equal(err.code, code);
      return true;
    });
  }

  const manyLines = Buffer.from(
    Array.from({ length: 700 }, (_, i) => `ERROR line ${i}`).join('\n'),
  );
  assert.ok(manyLines.length <= SANDBOX_LIMITS.maxInputBytes);
  const bounded = runEvidenceSandbox(manyLines, { kind: 'log' });
  assert.equal(bounded.truncated, true);
  assert.equal(bounded.result.stats.lineCount, 700);
  assert.equal(bounded.result.stats.processedLineCount, SANDBOX_LIMITS.maxLines);
  assert.equal(bounded.result.details.events.length, 0, 'beyond-limit lines are not exposed');
  assert.ok(Buffer.byteLength(JSON.stringify(bounded.result)) <= SANDBOX_LIMITS.maxOutputBytes);

  const manyIndicators = Buffer.from(
    Array.from({ length: 25 }, (_, i) => `source 10.0.0.${i + 1}`).join('\n'),
  );
  const capped = runEvidenceSandbox(manyIndicators, { kind: 'text' });
  assert.equal(capped.truncated, true);
  assert.equal(capped.result.indicators.length, SANDBOX_LIMITS.maxIndicators);
  assert.ok(Buffer.byteLength(JSON.stringify(capped.result)) <= SANDBOX_LIMITS.maxOutputBytes);

  let tick = 0;
  const jumpyNow = () => {
    tick += 1000;
    return tick;
  };
  assert.throws(
    () => runEvidenceSandbox(Buffer.from('a'.repeat(20)), { kind: 'text', now: jumpyNow }),
    (err) => {
      assert.ok(err instanceof SandboxError);
      assert.equal(err.code, 'analysis_timeout');
      return true;
    },
  );
});

test('parseEvidence audits metadata only, rechecks access and maps sandbox errors', async () => {
  const store = fakeStore();
  const sandboxRunner = async () => ({
    result: { type: 'evidence-analysis', format: 'log' },
    resultSha256: 'b'.repeat(64),
    format: 'log',
    lineCount: 3,
    truncated: false,
    durationMs: 1,
  });
  const service = createInvestigationService({ store, newId: () => 'corr-analysis', sandboxRunner });

  const analysis = await service.parseEvidence(USER, WS, INV, EVIDENCE, {});
  assert.equal(analysis.id, ANALYSIS);
  assert.equal(analysis.evidenceId, EVIDENCE);
  assert.equal(analysis.format, 'log');
  const call = store.state.calls.find((c) => c[0] === 'analyzeEvidence')[1];
  assert.equal(call.workspaceId, WS);
  assert.equal(call.investigationId, INV);
  assert.equal(call.evidenceId, EVIDENCE);
  assert.equal(call.actorId, USER);
  assert.equal(call.correlationId, 'corr-analysis');
  assert.equal(call.analyze, sandboxRunner);
  const audit = store.state.audits.filter((a) => a.action === 'evidence.analyze').at(-1);
  assert.equal(audit.division, 'aegis');
  assert.equal(audit.resourceType, 'evidence');
  assert.equal(audit.resourceId, EVIDENCE);
  assert.deepEqual(audit.metadata, {
    investigationId: INV,
    analysisId: ANALYSIS,
    format: 'log',
    lineCount: 3,
    truncated: false,
    resultSha256: 'b'.repeat(64),
  });

  await expectError(
    () => service.parseEvidence(USER, WS, INV, EVIDENCE, { extra: true }),
    'invalid_analysis_request',
    400,
  );
  await expectError(() => service.parseEvidence(USER, WS, 'bad', EVIDENCE, {}), 'investigation_not_found', 404);
  await expectError(() => service.parseEvidence(USER, WS, INV, 'bad', {}), 'evidence_not_found', 404);

  for (const [status, code, httpStatus] of [
    ['investigation_not_found', 'investigation_not_found', 404],
    ['investigation_archived', 'investigation_archived', 409],
    ['investigation_not_active', 'investigation_not_active', 409],
    ['scope_not_defined', 'scope_not_defined', 409],
    ['authorization_required', 'authorization_required', 409],
    ['evidence_not_found', 'evidence_not_found', 404],
    ['evidence_integrity_failed', 'evidence_integrity_failed', 409],
    ['unsupported_evidence_format', 'unsupported_evidence_format', 400],
    ['analysis_timeout', 'analysis_timeout', 504],
    ['sandbox_unavailable', 'sandbox_unavailable', 503],
    ['sandbox_failed', 'sandbox_failed', 500],
  ]) {
    store.state.analyzeResult = { status };
    await expectError(() => service.parseEvidence(USER, WS, INV, EVIDENCE, {}), code, httpStatus);
  }

  store.state.analyzeResult = { status: 'ok', analysis: analysisRow() };
  store.state.role = 'viewer';
  await expectError(() => service.parseEvidence(USER, WS, INV, EVIDENCE, {}), 'forbidden', 403);
  assert.equal((await service.listEvidenceAnalyses(USER, WS, INV, EVIDENCE)).length, 1);
  store.state.role = 'developer';
  await expectError(() => service.listEvidenceAnalyses(USER, WS, INV, EVIDENCE), 'forbidden', 403);
  assert.equal(store.state.audits.at(-1).metadata.reason, 'division_forbidden');
  store.state.role = 'owner';
  store.listEvidenceAnalyses = async () => null;
  await expectError(() => service.listEvidenceAnalyses(USER, WS, INV, EVIDENCE), 'evidence_not_found', 404);
  store.listEvidenceAnalyses = async () => [analysisRow()];
  store.getInvestigation = async () => null;
  await expectError(() => service.listEvidenceAnalyses(USER, WS, INV, EVIDENCE), 'investigation_not_found', 404);
});

test('evidence parse and analyses routes forward calls, need auth and hide details', async () => {
  const calls = [];
  const service = {
    async parseEvidence(...args) {
      calls.push(['parseEvidence', ...args]);
      return { id: ANALYSIS, format: 'log' };
    },
    async listEvidenceAnalyses(...args) {
      calls.push(['listEvidenceAnalyses', ...args]);
      return [{ id: ANALYSIS }];
    },
  };
  const authService = {
    async authenticate(token) {
      if (token !== 'good-token') throw new AuthError('unauthorized', 401);
      return { id: USER };
    },
  };
  const app = createApp(CONFIG, { authService, investigationService: service });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const path = `/api/workspaces/${WS}/aegis/investigations/${INV}/evidence/${EVIDENCE}`;
  try {
    assert.equal((await fetch(`${base}${path}/parse`, { method: 'POST' })).status, 401);
    const parsed = await fetch(`${base}${path}/parse`, {
      method: 'POST',
      headers: { authorization: 'Bearer good-token', 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(parsed.status, 201);
    assert.deepEqual(await parsed.json(), { analysis: { id: ANALYSIS, format: 'log' } });
    assert.deepEqual(calls[0], ['parseEvidence', USER, WS, INV, EVIDENCE, {}]);

    const listed = await fetch(`${base}${path}/analyses`, {
      headers: { authorization: 'Bearer good-token' },
    });
    assert.equal(listed.status, 200);
    assert.deepEqual(await listed.json(), { analyses: [{ id: ANALYSIS }] });
    assert.deepEqual(calls[1], ['listEvidenceAnalyses', USER, WS, INV, EVIDENCE]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

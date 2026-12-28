import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createInvestigationService, InvestigationError } from '../src/aegis/service.js';
import { evaluateAegisReadiness } from '../src/aegis/readiness.js';

const WS = '11111111-1111-4111-8111-111111111111';
const INV = '22222222-2222-4222-8222-222222222222';
const EVIDENCE = '33333333-3333-4333-8333-333333333333';
const USER = '44444444-4444-4444-8444-444444444444';
const FROM = '2026-12-01T00:00:00.000Z';
const TO = '2026-12-02T00:00:00.000Z';
const CONTENT = Buffer.from('2026-12-01T10:00:00Z login failed for alice\n');
const CONTENT_B64 = CONTENT.toString('base64');
const CONTENT_SHA = createHash('sha256').update(CONTENT).digest('hex');

function investigationRow(overrides = {}) {
  return {
    id: INV,
    workspace_id: WS,
    name: 'Suspicious login',
    objective: 'Investigate repeated failed logins.',
    incident_type: 'incident',
    status: 'ACTIVE',
    correlation_id: 'corr-1',
    idempotency_key: null,
    created_by_user_id: USER,
    created_at: '2026-01-01T00:00:00.000Z',
    configured_at: '2026-01-01T00:00:00.000Z',
    archived_at: null,
    updated_at: '2026-01-01T00:00:00.000Z',
    scope_assets: ['auth-logs', 'vpn.example.test'],
    scope_time_from: FROM,
    scope_time_to: TO,
    scope_exclusions: ['Admin console'],
    scope_defined_at: '2026-01-01T01:00:00.000Z',
    scope_defined_by_user_id: USER,
    authorization_authority: 'Security Manager',
    authorization_reference: 'CASE-42',
    authorized_by_user_id: USER,
    authorized_at: '2026-01-01T02:00:00.000Z',
    ...overrides,
  };
}

function evidenceRow(overrides = {}) {
  return {
    id: EVIDENCE,
    workspace_id: WS,
    investigation_id: INV,
    filename: 'auth.log',
    kind: 'log',
    source: 'auth-logs',
    collected_at: '2026-12-01T10:00:00.000Z',
    ingested_at: '2026-01-01T03:00:00.000Z',
    sha256: CONTENT_SHA,
    size_bytes: CONTENT.length,
    uploaded_by_user_id: USER,
    correlation_id: 'corr-ev',
    created_at: '2026-01-01T03:00:00.000Z',
    ...overrides,
  };
}

function fakeStore(overrides = {}) {
  const state = {
    role: 'security_analyst',
    audits: [],
    calls: [],
    investigation: investigationRow(),
    evidence: [evidenceRow()],
    scopeResult: { status: 'ok' },
    grantResult: { status: 'ok' },
    revokeResult: { status: 'ok' },
    ingestResult: { status: 'ok' },
  };
  const base = {
    state,
    async getMembership(workspaceId, userId) {
      return workspaceId === WS && userId !== 'outsider' ? state.role : null;
    },
    async setScope(payload) {
      state.calls.push(['setScope', payload]);
      if (state.scopeResult.status !== 'ok') return state.scopeResult;
      const cleared = Boolean(state.investigation.authorized_at);
      const row = {
        ...state.investigation,
        scope_assets: payload.assets,
        scope_time_from: payload.timeFrom,
        scope_time_to: payload.timeTo,
        scope_exclusions: payload.exclusions,
        scope_defined_at: '2026-01-02T00:00:00.000Z',
        scope_defined_by_user_id: USER,
        authorization_authority: null,
        authorization_reference: null,
        authorized_by_user_id: null,
        authorized_at: null,
      };
      state.investigation = row;
      return { status: 'ok', investigation: row, authorizationCleared: cleared };
    },
    async grantAuthorization(payload) {
      state.calls.push(['grantAuthorization', payload]);
      if (state.grantResult.status !== 'ok') return state.grantResult;
      const row = {
        ...state.investigation,
        authorization_authority: payload.authority,
        authorization_reference: payload.reference,
        authorized_by_user_id: USER,
        authorized_at: '2026-01-02T00:00:00.000Z',
      };
      state.investigation = row;
      return { status: 'ok', investigation: row };
    },
    async revokeAuthorization(payload) {
      state.calls.push(['revokeAuthorization', payload]);
      if (state.revokeResult.status !== 'ok') return state.revokeResult;
      const row = {
        ...state.investigation,
        authorization_authority: null,
        authorization_reference: null,
        authorized_by_user_id: null,
        authorized_at: null,
      };
      state.investigation = row;
      return { status: 'ok', investigation: row };
    },
    async ingestEvidence(payload) {
      state.calls.push(['ingestEvidence', payload]);
      if (state.ingestResult.status !== 'ok') return state.ingestResult;
      const row = evidenceRow({
        filename: payload.evidence.filename,
        kind: payload.evidence.kind,
        source: payload.evidence.source,
        collected_at: payload.evidence.collectedAt,
        sha256: payload.evidence.sha256,
        size_bytes: payload.evidence.sizeBytes,
        correlation_id: payload.evidence.correlationId,
      });
      return { status: 'ok', evidence: row };
    },
    async listEvidence() {
      return state.evidence;
    },
    async getEvidence({ evidenceId }) {
      return evidenceId === EVIDENCE ? state.evidence[0] : null;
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

test('readiness reports blockers for inactive, unscoped, unauthorized and empty investigations', () => {
  assert.deepEqual(evaluateAegisReadiness({ investigation: null, evidenceCount: 0 }), {
    ready: false,
    checks: { investigationActive: false, scopeDefined: false, authorized: false, evidencePresent: false },
    blockers: ['investigation_not_found', 'scope_not_defined', 'authorization_required', 'evidence_required'],
  });
  assert.deepEqual(
    evaluateAegisReadiness({ investigation: { status: 'ACTIVE' }, evidenceCount: 0 }).blockers,
    ['scope_not_defined', 'authorization_required', 'evidence_required'],
  );
  assert.deepEqual(
    evaluateAegisReadiness({
      investigation: { status: 'ACTIVE', scope_defined_at: '2026-01-01T00:00:00Z' },
      evidenceCount: 0,
    }).blockers,
    ['authorization_required', 'evidence_required'],
  );
  const ready = evaluateAegisReadiness({
    investigation: {
      status: 'ACTIVE',
      scope_defined_at: '2026-01-01T00:00:00Z',
      authorized_at: '2026-01-01T01:00:00Z',
    },
    evidenceCount: 1,
  });
  assert.equal(ready.ready, true);
  assert.deepEqual(ready.blockers, []);
  assert.deepEqual(ready.checks, {
    investigationActive: true,
    scopeDefined: true,
    authorized: true,
    evidencePresent: true,
  });
  assert.deepEqual(
    evaluateAegisReadiness({ investigation: { status: 'ARCHIVED' }, evidenceCount: 2 }).blockers[0],
    'investigation_not_active',
  );
});

test('scope and authorization validate input, clear authorization on scope change and audit safely', async () => {
  const store = fakeStore();
  const service = createInvestigationService({ store });

  for (const [body, code] of [
    [{ timeRange: { from: FROM, to: TO } }, 'invalid_assets'],
    [{ assets: [], timeRange: { from: FROM, to: TO } }, 'invalid_assets'],
    [{ assets: 'auth-logs', timeRange: { from: FROM, to: TO } }, 'invalid_assets'],
    [{ assets: ['x'.repeat(301)], timeRange: { from: FROM, to: TO } }, 'invalid_assets'],
    [{ assets: ['a', 'A'], timeRange: { from: FROM, to: TO } }, null],
    [{ assets: ['a'], timeRange: { from: FROM, to: FROM } }, 'invalid_time_range'],
    [{ assets: ['a'], timeRange: { from: TO, to: FROM } }, 'invalid_time_range'],
    [{ assets: ['a'], timeRange: { from: '2026-12-01', to: TO } }, 'invalid_time_range'],
    [{ assets: ['a'], timeRange: { from: FROM, to: TO, extra: 1 } }, 'invalid_time_range'],
    [{ assets: ['a'], timeRange: { from: FROM, to: TO }, exclusions: ['bad\u0000rule'] }, 'invalid_exclusions'],
    [{ assets: ['a'], timeRange: { from: FROM, to: TO }, exclusions: Array.from({ length: 21 }, (_, i) => `rule-${i}`) }, 'invalid_exclusions'],
  ]) {
    if (code) await expectError(() => service.setScope(USER, WS, INV, body), code, 400);
    else assert.equal((await service.setScope(USER, WS, INV, body)).scope.assets.length, 1);
  }

  const scoped = await service.setScope(USER, WS, INV, {
    assets: [' auth-logs ', 'auth-logs', 'vpn.example.test'],
    timeRange: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' },
    exclusions: [' Admin console ', 'admin console'],
  });
  assert.deepEqual(scoped.scope.assets, ['auth-logs', 'vpn.example.test']);
  assert.deepEqual(scoped.scope.exclusions, ['Admin console']);
  assert.equal(scoped.scope.timeRange.from, FROM);
  assert.equal(scoped.authorization, null);
  const scopeCall = store.state.calls.filter((c) => c[0] === 'setScope').at(-1)[1];
  assert.equal(scopeCall.timeFrom, FROM);
  const scopeAudit = store.state.audits.filter((a) => a.action === 'investigation.scope').at(-1);
  assert.equal(scopeAudit.metadata.authorizationCleared, false);
  assert.equal(scopeAudit.metadata.assetCount, 2);
  assert.equal(scopeAudit.metadata.exclusionCount, 1);
  assert.equal(JSON.stringify(scopeAudit).includes('vpn.example.test'), false);
  assert.equal(JSON.stringify(scopeAudit).includes('Admin console'), false);

  for (const [body, code] of [
    [{ authority: 'Security Manager' }, 'invalid_authorization_confirmation'],
    [{ confirmed: false, authority: 'Security Manager' }, 'invalid_authorization_confirmation'],
    [{ confirmed: true }, 'invalid_authority'],
    [{ confirmed: true, authority: '' }, 'invalid_authority'],
    [{ confirmed: true, authority: 'x'.repeat(201) }, 'invalid_authority'],
    [{ confirmed: true, authority: 'Security Manager', reference: 'x'.repeat(201) }, 'invalid_reference'],
    [{ confirmed: true, authority: 'Security Manager', reference: 'bad\u0000ref' }, 'invalid_reference'],
  ]) {
    await expectError(() => service.grantAuthorization(USER, WS, INV, body), code, 400);
  }
  const granted = await service.grantAuthorization(USER, WS, INV, {
    confirmed: true,
    authority: ' Security Manager ',
    reference: ' CASE-42 ',
  });
  assert.equal(granted.authorization.authority, 'Security Manager');
  assert.equal(granted.authorization.reference, 'CASE-42');
  const grantAudit = store.state.audits.filter((a) => a.action === 'investigation.authorize').at(-1);
  assert.deepEqual(grantAudit.metadata, { status: 'ACTIVE', authorizationGranted: true });
  assert.equal(JSON.stringify(grantAudit).includes('Security Manager'), false);
  assert.equal(JSON.stringify(grantAudit).includes('CASE-42'), false);

  const revoked = await service.revokeAuthorization(USER, WS, INV);
  assert.equal(revoked.authorization, null);
  const revokeAudit = store.state.audits.filter((a) => a.action === 'investigation.authorization_revoke').at(-1);
  assert.deepEqual(revokeAudit.metadata, { status: 'ACTIVE', authorizationGranted: false });

  store.state.scopeResult = { status: 'scope_locked' };
  await expectError(
    () => service.setScope(USER, WS, INV, { assets: ['a'], timeRange: { from: FROM, to: TO } }),
    'scope_locked',
    409,
  );
  store.state.scopeResult = { status: 'investigation_archived' };
  await expectError(
    () => service.setScope(USER, WS, INV, { assets: ['a'], timeRange: { from: FROM, to: TO } }),
    'investigation_archived',
    409,
  );
  for (const [field, value, code, status] of [
    ['grantResult', { status: 'scope_not_defined' }, 'scope_not_defined', 409],
    ['grantResult', { status: 'authorization_already_granted' }, 'authorization_already_granted', 409],
    ['grantResult', { status: 'investigation_archived' }, 'investigation_archived', 409],
    ['revokeResult', { status: 'authorization_not_granted' }, 'authorization_not_granted', 409],
    ['revokeResult', { status: 'investigation_not_found' }, 'investigation_not_found', 404],
  ]) {
    store.state[field] = value;
    const call = field === 'grantResult'
      ? () => service.grantAuthorization(USER, WS, INV, { confirmed: true, authority: 'Security Manager' })
      : () => service.revokeAuthorization(USER, WS, INV);
    await expectError(call, code, status);
  }

  store.state.grantResult = { status: 'ok' };
  store.state.role = 'developer';
  await expectError(
    () => service.setScope(USER, WS, INV, { assets: ['a'], timeRange: { from: FROM, to: TO } }),
    'forbidden',
    403,
  );
  assert.equal(store.state.audits.at(-1).metadata.reason, 'division_forbidden');
  store.state.scopeResult = { status: 'ok' };
  store.state.role = 'viewer';
  await expectError(
    () => service.grantAuthorization(USER, WS, INV, { confirmed: true, authority: 'Security Manager' }),
    'forbidden',
    403,
  );
  assert.equal(store.state.audits.at(-1).metadata.reason, 'insufficient_role');
  store.state.role = 'owner';
  await expectError(() => service.setScope(USER, WS, 'bad', { assets: ['a'], timeRange: { from: FROM, to: TO } }), 'investigation_not_found', 404);
});

test('evidence ingestion validates bounded content, hash, scope fields and audit metadata', async () => {
  const store = fakeStore();
  const service = createInvestigationService({ store, newId: () => 'corr-ev' });

  const base = {
    filename: 'auth.log',
    kind: 'log',
    source: 'auth-logs',
    collectedAt: '2026-12-01T10:00:00Z',
    contentBase64: CONTENT_B64,
  };
  for (const [body, code, status] of [
    [{ ...base, filename: '' }, 'invalid_filename', 400],
    [{ ...base, filename: '../etc/passwd' }, 'invalid_filename', 400],
    [{ ...base, filename: 'a/b.log' }, 'invalid_filename', 400],
    [{ ...base, kind: 'malware' }, 'invalid_evidence_kind', 400],
    [{ ...base, source: '' }, 'invalid_evidence_source', 400],
    [{ ...base, collectedAt: '2026-12-01' }, 'invalid_collected_at', 400],
    [{ ...base, contentBase64: '' }, 'invalid_evidence_content', 400],
    [{ ...base, contentBase64: 'not base64!' }, 'invalid_evidence_content', 400],
    [{ ...base, contentBase64: Buffer.alloc(12289).toString('base64') }, 'invalid_evidence_content', 400],
    [{ ...base, sha256: 'abc' }, 'invalid_sha256', 400],
    [{ ...base, sha256: '0'.repeat(64) }, 'evidence_hash_mismatch', 400],
  ]) {
    await expectError(() => service.ingestEvidence(USER, WS, INV, body), code, status);
  }

  const created = await service.ingestEvidence(USER, WS, INV, {
    ...base,
    collectedAt: '2026-12-01T10:00:00Z',
    sha256: CONTENT_SHA,
  });
  assert.equal(created.status, 'created');
  assert.equal(created.evidence.sha256, CONTENT_SHA);
  assert.equal(created.evidence.sizeBytes, CONTENT.length);
  assert.equal(created.evidence.correlationId, 'corr-ev');
  assert.equal('content' in created.evidence, false);
  const call = store.state.calls.find((c) => c[0] === 'ingestEvidence')[1];
  assert.equal(call.evidence.sizeBytes, CONTENT.length);
  assert.equal(call.evidence.content.equals(CONTENT), true);
  assert.equal(call.evidence.collectedAt, '2026-12-01T10:00:00.000Z');
  const audit = store.state.audits.filter((a) => a.action === 'evidence.ingest').at(-1);
  assert.equal(audit.division, 'aegis');
  assert.equal(audit.resourceType, 'evidence');
  assert.equal(audit.metadata.kind, 'log');
  assert.equal(audit.metadata.sizeBytes, CONTENT.length);
  assert.equal(audit.metadata.investigationId, INV);
  assert.equal(JSON.stringify(audit).includes('auth-logs'), false);
  assert.equal(JSON.stringify(audit).includes('auth.log'), false);
  assert.equal(JSON.stringify(audit).includes(CONTENT_B64), false);

  const listed = await service.listEvidence(USER, WS, INV);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, EVIDENCE);
  assert.equal('content' in listed[0], false);
  const got = await service.getEvidence(USER, WS, INV, EVIDENCE);
  assert.equal(got.sha256, CONTENT_SHA);
  await expectError(() => service.getEvidence(USER, WS, INV, 'bad'), 'evidence_not_found', 404);
  await expectError(() => service.getEvidence(USER, WS, INV, '99999999-9999-4999-8999-999999999999'), 'evidence_not_found', 404);

  for (const [status, code, httpStatus] of [
    ['investigation_not_found', 'investigation_not_found', 404],
    ['investigation_archived', 'investigation_archived', 409],
    ['investigation_not_active', 'investigation_not_active', 409],
    ['scope_not_defined', 'scope_not_defined', 409],
    ['authorization_required', 'authorization_required', 409],
    ['evidence_source_outside_scope', 'evidence_source_outside_scope', 400],
    ['evidence_time_outside_scope', 'evidence_time_outside_scope', 400],
    ['evidence_duplicate', 'evidence_duplicate', 409],
    ['evidence_limit_reached', 'evidence_limit_reached', 409],
  ]) {
    store.state.ingestResult = { status };
    await expectError(() => service.ingestEvidence(USER, WS, INV, base), code, httpStatus);
  }

  store.state.ingestResult = { status: 'ok' };
  store.state.role = 'viewer';
  await expectError(() => service.ingestEvidence(USER, WS, INV, base), 'forbidden', 403);
  assert.equal((await service.listEvidence(USER, WS, INV)).length, 1);
  store.state.role = 'developer';
  await expectError(() => service.listEvidence(USER, WS, INV), 'forbidden', 403);
  assert.equal(store.state.audits.at(-1).metadata.reason, 'division_forbidden');
  store.state.role = 'owner';
  store.state.evidence = [];
  store.listEvidence = async () => null;
  await expectError(() => service.listEvidence(USER, WS, INV), 'investigation_not_found', 404);
});

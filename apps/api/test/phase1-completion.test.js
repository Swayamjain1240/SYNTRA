import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createAuthService, AuthError } from '../src/auth/service.js';
import { createWorkspaceService, WorkspaceError } from '../src/workspaces/service.js';
import { createArtifactService } from '../src/artifacts/service.js';
import { createEvidenceOperations } from '../src/aegis/operations-evidence.js';
import { buildInvestigationReport } from '../src/aegis/report.js';

const USER = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'user@example.test',
  display_name: 'Test User',
  status: 'active',
  email_verified_at: null,
  last_login_at: null,
  created_at: '2026-12-31T00:00:00.000Z',
};
const WS = '22222222-2222-4222-8222-222222222222';

function tokens() {
  return {
    accessSeconds: 900,
    refreshSeconds: 604800,
    signAccessToken: async () => 'access',
    signRefreshToken: async () => 'refresh',
    verifyAccessToken: async () => ({ userId: USER.id }),
    verifyRefreshToken: async () => ({ userId: USER.id, sessionId: 's', familyId: 'f' }),
  };
}

function authStore() {
  const tokens = [];
  const audits = [];
  const state = { ...USER, passwordHash: null };
  return {
    tokens,
    audits,
    state,
    async findUserById() { return { ...state }; },
    async findUserByEmail(email) { return email === state.email ? { ...state } : null; },
    async insertAuthToken(row) { tokens.push(row); },
    async consumeAuthToken({ tokenHash, purpose }) {
      const found = tokens.find((t) => t.tokenHash === tokenHash && t.purpose === purpose);
      if (!found) return null;
      found.used = true;
      return state.id;
    },
    async markEmailVerified() { state.email_verified_at = '2026-12-31T00:00:00.000Z'; return { ...state }; },
    async updatePassword(_id, hash) { state.passwordHash = hash; state.revoked = true; },
    async revokeAllUserSessions() { return 1; },
    async updateDisplayName(_id, name) { state.display_name = name; return { ...state }; },
    async getPreferences() { return { compact: Boolean(state.compact), updated_at: null }; },
    async setPreferences(_id, prefs) { state.compact = prefs.compact; return { compact: prefs.compact, updated_at: '2026-12-31T00:00:00.000Z' }; },
    async audit(row) { audits.push(row); },
  };
}

test('email verification stores only a token hash, consumes it once and marks the user verified', async () => {
  const store = authStore();
  const service = createAuthService({ store, tokens: tokens(), now: () => new Date('2026-12-31T00:00:00Z') });
  const requested = await service.requestEmailVerification(USER.id);
  assert.equal(requested.status, 202);
  assert.equal(requested.delivery, 'local');
  assert.match(requested.token, /^[0-9a-f]{64}$/);
  assert.equal(store.tokens.length, 1);
  assert.equal(store.tokens[0].purpose, 'email_verification');
  assert.notEqual(store.tokens[0].tokenHash, requested.token);
  assert.equal(store.tokens[0].tokenHash, createHash('sha256').update(requested.token).digest('hex'));

  const confirmed = await service.confirmEmailVerification(requested.token);
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.user.emailVerified, true);
  assert.equal(store.audits.some((a) => a.action === 'auth.email_verified'), true);

  await assert.rejects(
    () => service.confirmEmailVerification('0'.repeat(64)),
    (err) => err instanceof AuthError && err.code === 'invalid_token',
  );
});

test('password recovery resets the password, revokes sessions and hides unknown email in the response', async () => {
  const store = authStore();
  const service = createAuthService({ store, tokens: tokens(), now: () => new Date('2026-12-31T00:00:00Z') });
  const unknown = await service.requestPasswordReset({ email: 'nobody@example.test' });
  assert.deepEqual(unknown, { status: 202, delivery: 'local', accepted: true });
  const known = await service.requestPasswordReset({ email: USER.email });
  assert.match(known.token, /^[0-9a-f]{64}$/);
  const reset = await service.resetPassword({ token: known.token, password: 'correct-horse-battery-new' });
  assert.equal(reset.reset, true);
  assert.equal(store.state.revoked, true);
  assert.equal(typeof store.state.passwordHash, 'string');
  assert.equal(store.audits.some((a) => a.action === 'auth.password_reset'), true);
});

test('disabled SMTP fails closed and profile/preferences validate input', async () => {
  const store = authStore();
  const locked = createAuthService({
    store,
    tokens: tokens(),
    delivery: { smtpEnabled: true, env: 'local' },
  });
  await assert.rejects(
    () => locked.requestEmailVerification(USER.id),
    (err) => err instanceof AuthError && err.code === 'email_delivery_unconfigured' && err.status === 503,
  );
  const service = createAuthService({ store, tokens: tokens() });
  const profile = await service.updateProfile(USER.id, { displayName: 'New Name' });
  assert.equal(profile.user.displayName, 'New Name');
  await assert.rejects(() => service.updateProfile(USER.id, { displayName: '' }), /invalid_display_name/);
  const pref = await service.updatePreferences(USER.id, { compact: true });
  assert.equal(pref.compact, true);
  assert.equal((await service.getPreferences(USER.id)).compact, true);
});

function workspaceStore() {
  const calls = [];
  return {
    calls,
    async createInvitation(args) {
      calls.push(['createInvitation', args]);
      return {
        status: 'ok',
        invitation: {
          id: '33333333-3333-4333-8333-333333333333',
          workspace_id: args.workspaceId,
          email: args.email,
          role: args.role,
          invited_by_user_id: 'user-1',
          expires_at: args.expiresAt,
          created_at: '2026-12-31T00:00:00.000Z',
        },
      };
    },
    async listInvitations() { return { status: 'ok', rows: [] }; },
    async revokeInvitation() { return { status: 'ok' }; },
    async acceptInvitation({ tokenHash }) {
      calls.push(['acceptInvitation', tokenHash]);
      return {
        status: 'ok',
        alreadyMember: false,
        workspace: { id: WS, name: 'Lab', slug: 'lab', role: 'developer' },
      };
    },
    async audit() {},
  };
}

test('workspace invitations hash the token, return a local token and accept with a matching email', async () => {
  const store = workspaceStore();
  const service = createWorkspaceService({ store });
  const created = await service.createInvitation('user-1', WS, { email: 'New@Example.test', role: 'developer' });
  assert.equal(created.status, 201);
  assert.equal(created.invitation.email, 'new@example.test');
  assert.match(created.token, /^[0-9a-f]{64}$/);
  const stored = store.calls.find((c) => c[0] === 'createInvitation')[1];
  assert.equal(stored.tokenHash, createHash('sha256').update(created.token).digest('hex'));
  assert.notEqual(stored.tokenHash, created.token);
  const accepted = await service.acceptInvitation('user-2', { token: created.token });
  assert.equal(accepted.alreadyMember, false);
  assert.equal(accepted.workspace.role, 'developer');
  await assert.rejects(
    () => service.createInvitation('user-1', WS, { email: 'bad', role: 'developer' }),
    (err) => err instanceof WorkspaceError && err.code === 'invalid_email',
  );
  const locked = createWorkspaceService({ store, delivery: { smtpEnabled: true, env: 'local' } });
  await assert.rejects(
    () => locked.createInvitation('user-1', WS, { email: 'new@example.test', role: 'developer' }),
    (err) => err instanceof WorkspaceError && err.code === 'email_delivery_unconfigured' && err.status === 503,
  );
});

test('artifact delete checks manage permission and audit metadata without content', async () => {
  const audits = [];
  let deleted = false;
  const row = {
    id: '33333333-3333-4333-8333-333333333333',
    workspace_id: WS,
    division: 'genesis',
    kind: 'report',
    title: 'Report',
    filename: 'report.txt',
    media_type: 'text/plain',
    description: '',
    size_bytes: 4,
    sha256: 'a'.repeat(64),
    created_at: '2026-12-31T00:00:00.000Z',
  };
  const store = {
    async getMembership() { return 'owner'; },
    async getArtifact() { return { ...row, content: Buffer.from('data') }; },
    async deleteArtifact() { deleted = true; return true; },
    async audit(event) { audits.push(event); },
  };
  const service = createArtifactService({ store });
  const result = await service.deleteArtifact('user-1', WS, row.id);
  assert.equal(result.deleted, true);
  assert.equal(deleted, true);
  const event = audits.find((a) => a.action === 'artifact.delete');
  assert.equal(event.outcome, 'ok');
  assert.deepEqual(Object.keys(event.metadata).sort(), ['kind', 'sha256', 'sizeBytes']);
});

test('evidence download verifies integrity, audits metadata only and rejects corrupt bytes', async () => {
  const content = Buffer.from('2026-12-01T10:00:00Z ERROR test\n');
  const sha256 = createHash('sha256').update(content).digest('hex');
  const row = {
    id: '44444444-4444-4444-8444-444444444444',
    workspace_id: WS,
    investigation_id: '55555555-5555-4555-8555-555555555555',
    filename: 'auth.log',
    kind: 'log',
    source: 'auth-logs',
    collected_at: '2026-12-01T10:00:00.000Z',
    ingested_at: '2026-12-01T10:00:00.000Z',
    sha256,
    size_bytes: content.length,
    uploaded_by_user_id: 'user-1',
    correlation_id: 'corr-1',
    created_at: '2026-12-01T10:00:00.000Z',
    content,
  };
  const audits = [];
  const errors = [];
  const ctx = {
    async requireRead() { return 'owner'; },
    async deny(_a, _w, _action, reason, code, status) {
      errors.push(code);
      const err = new Error(code);
      err.status = status;
      throw err;
    },
    async audit(event) { audits.push(event); },
  };
  const store = { async getEvidenceContent() { return row; } };
  const ops = createEvidenceOperations({ store, ctx });
  const result = await ops.downloadEvidence('user-1', WS, row.investigation_id, row.id);
  assert.equal(result.content.length, content.length);
  const event = audits.find((a) => a.action === 'evidence.download');
  assert.deepEqual(Object.keys(event.metadata).sort(), ['investigationId', 'kind', 'sha256', 'sizeBytes']);
  assert.equal(JSON.stringify(event).includes(content.toString('utf8')), false);

  store.getEvidenceContent = async () => ({ ...row, content: Buffer.from('corrupt') });
  await assert.rejects(
    () => ops.downloadEvidence('user-1', WS, row.investigation_id, row.id),
    (err) => err.message === 'evidence_integrity_failed',
  );
});

test('aggregate report includes bounded analysis metadata and excludes raw evidence content', () => {
  const investigation = {
    id: '55555555-5555-4555-8555-555555555555',
    workspace_id: WS,
    name: 'Case',
    objective: 'Check login',
    incident_type: 'incident',
    status: 'ACTIVE',
  };
  const report = buildInvestigationReport({
    investigation,
    evidence: [{
      id: rowId('1'), filename: 'auth.log', kind: 'log', source: 'auth-logs',
      collected_at: '2026-12-01T10:00:00Z', sha256: 'a'.repeat(64), size_bytes: 10,
    }],
    workflows: [],
    tasks: [],
    analyses: [{
      id: rowId('2'), evidence_id: rowId('1'), format: 'log', line_count: 3,
      truncated: false, result_sha256: 'b'.repeat(64),
      indicator_count: 2, levels: { info: 1, warn: 1, error: 1, hidden: 99 },
      created_at: '2026-12-01T10:05:00Z',
    }],
  });
  assert.equal(report.counts.analyses, 1);
  assert.equal(report.analyses.length, 1);
  assert.equal(report.analyses[0].indicatorCount, 2);
  assert.deepEqual(report.analyses[0].levels, {
    debug: 0, info: 1, warn: 1, error: 1, critical: 0, other: 0,
  });
  assert.equal('hidden' in report.analyses[0].levels, false);
  assert.equal(JSON.stringify(report).includes('auth.log content'), false);
});

function rowId(last) {
  return `77777777-7777-4777-8777-77777777777${last}`;
}

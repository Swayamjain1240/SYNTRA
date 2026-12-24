// Integration test for workspaces, memberships and roles (CORE-05).
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:workspaces
// Uses a scratch database (syntra_workspaces_test), created and dropped by this test.
// The local syntra database is not changed.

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

const SCRATCH_DB = 'syntra_workspaces_test';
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
  const app = createApp(config, { authService, workspaceService });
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

test('create workspace, validation, listing and migration 0003 role constraint', async () => {
  ctx.owner = await register('c05-owner@example.test', 'Owner User');
  ctx.other = await register('c05-other@example.test', 'Other User');
  ctx.outsider = await register('c05-outsider@example.test', 'Outsider User');
  ctx.admin = await register('c05-admin@example.test', 'Admin User');
  ctx.viewer = await register('c05-viewer@example.test', 'Viewer User');

  const again = await runMigrations(pool, { dir: MIGRATIONS_DIR });
  assert.deepEqual(again.applied, [], 'second migration run must apply nothing');

  const constraint = await pool.query(
    `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
     WHERE conname = 'workspace_members_role_check'`,
  );
  const def = constraint.rows[0].def;
  for (const role of ['owner', 'admin', 'developer', 'security_analyst', 'viewer']) {
    assert.ok(def.includes(`'${role}'`), `role check must include ${role}`);
  }
  assert.equal(def.includes("'member'"), false, 'placeholder role must be removed');

  const noAuth = await api('POST', '/api/workspaces', { body: { name: 'Alpha Team' } });
  assert.equal(noAuth.status, 401);
  assert.deepEqual(await noAuth.json(), { error: 'unauthorized' });

  const created = await api('POST', '/api/workspaces', {
    token: ctx.owner.token,
    body: { name: '  Alpha Team  ' },
  });
  assert.equal(created.status, 201);
  const body = await created.json();
  ctx.ws1 = body.workspace;
  assert.equal(ctx.ws1.name, 'Alpha Team');
  assert.equal(ctx.ws1.slug, 'alpha-team');
  assert.equal(ctx.ws1.role, 'owner');
  assert.equal(JSON.stringify(body).includes('argon2'), false);
  assert.equal(JSON.stringify(body).includes('password'), false);

  const membership = await pool.query(
    'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
    [ctx.ws1.id, ctx.owner.id],
  );
  assert.equal(membership.rows[0].role, 'owner');

  const clash = await api('POST', '/api/workspaces', {
    token: ctx.owner.token,
    body: { name: 'Alpha Team' },
  });
  assert.equal(clash.status, 409);
  assert.deepEqual(await clash.json(), { error: 'slug_taken' });

  const explicit = await api('POST', '/api/workspaces', {
    token: ctx.owner.token,
    body: { name: 'Alpha Two', slug: 'Alpha-Two' },
  });
  assert.equal(explicit.status, 201);
  assert.equal((await explicit.json()).workspace.slug, 'alpha-two');

  for (const bad of [{ name: '' }, { name: 'x'.repeat(121) }, { name: 'Bad', slug: 'Bad Slug!' }]) {
    const res = await api('POST', '/api/workspaces', { token: ctx.owner.token, body: bad });
    assert.equal(res.status, 400);
    const code = bad.slug ? 'invalid_slug' : 'invalid_name';
    assert.deepEqual(await res.json(), { error: code });
  }

  const ownerList = await api('GET', '/api/workspaces', { token: ctx.owner.token });
  assert.equal(ownerList.status, 200);
  const slugs = (await ownerList.json()).workspaces.map((w) => w.slug).sort();
  assert.deepEqual(slugs, ['alpha-team', 'alpha-two']);

  const otherList = await api('GET', '/api/workspaces', { token: ctx.other.token });
  assert.equal(otherList.status, 200);
  assert.deepEqual((await otherList.json()).workspaces, []);

  const notMember = await api('GET', `/api/workspaces/${ctx.ws1.id}`, { token: ctx.other.token });
  assert.equal(notMember.status, 404);
  assert.deepEqual(await notMember.json(), { error: 'workspace_not_found' });

  const notMemberMembers = await api('GET', `/api/workspaces/${ctx.ws1.id}/members`, {
    token: ctx.other.token,
  });
  assert.equal(notMemberMembers.status, 404);

  const badId = await api('GET', '/api/workspaces/not-a-uuid', { token: ctx.owner.token });
  assert.equal(badId.status, 404);
  assert.deepEqual(await badId.json(), { error: 'workspace_not_found' });

  const ownerGet = await api('GET', `/api/workspaces/${ctx.ws1.id}`, { token: ctx.owner.token });
  assert.equal(ownerGet.status, 200);
  assert.equal((await ownerGet.json()).workspace.role, 'owner');
});

test('add members, assign roles and enforce role permissions', async () => {
  const added = await api('POST', `/api/workspaces/${ctx.ws1.id}/members`, {
    token: ctx.owner.token,
    body: { email: ' C05-OTHER@Example.test ', role: 'developer' },
  });
  assert.equal(added.status, 201);
  const addedBody = await added.json();
  assert.equal(addedBody.member.userId, ctx.other.id);
  assert.equal(addedBody.member.email, 'c05-other@example.test');
  assert.equal(addedBody.member.displayName, 'Other User');
  assert.equal(addedBody.member.role, 'developer');
  assert.equal(JSON.stringify(addedBody).includes('password'), false);

  const duplicate = await api('POST', `/api/workspaces/${ctx.ws1.id}/members`, {
    token: ctx.owner.token,
    body: { email: 'c05-other@example.test', role: 'viewer' },
  });
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), { error: 'already_member' });

  const badRole = await api('POST', `/api/workspaces/${ctx.ws1.id}/members`, {
    token: ctx.owner.token,
    body: { email: 'c05-other@example.test', role: 'member' },
  });
  assert.equal(badRole.status, 400);
  assert.deepEqual(await badRole.json(), { error: 'invalid_role' });

  const unknown = await api('POST', `/api/workspaces/${ctx.ws1.id}/members`, {
    token: ctx.owner.token,
    body: { email: 'c05-nobody@example.test', role: 'viewer' },
  });
  assert.equal(unknown.status, 404);
  assert.deepEqual(await unknown.json(), { error: 'user_not_found' });

  const otherList = await api('GET', '/api/workspaces', { token: ctx.other.token });
  const otherWorkspaces = (await otherList.json()).workspaces;
  assert.equal(otherWorkspaces.length, 1);
  assert.equal(otherWorkspaces[0].id, ctx.ws1.id);
  assert.equal(otherWorkspaces[0].role, 'developer');

  const otherGet = await api('GET', `/api/workspaces/${ctx.ws1.id}`, { token: ctx.other.token });
  assert.equal(otherGet.status, 200);
  assert.equal((await otherGet.json()).workspace.role, 'developer');

  const members = await api('GET', `/api/workspaces/${ctx.ws1.id}/members`, {
    token: ctx.other.token,
  });
  assert.equal(members.status, 200);
  const memberRows = (await members.json()).members;
  assert.equal(memberRows.length, 2);
  assert.deepEqual(
    memberRows.map((m) => m.role).sort(),
    ['developer', 'owner'],
  );

  const devAdd = await api('POST', `/api/workspaces/${ctx.ws1.id}/members`, {
    token: ctx.other.token,
    body: { email: 'c05-outsider@example.test', role: 'viewer' },
  });
  assert.equal(devAdd.status, 403);
  assert.deepEqual(await devAdd.json(), { error: 'forbidden' });

  const devUpdate = await api('PATCH', `/api/workspaces/${ctx.ws1.id}`, {
    token: ctx.other.token,
    body: { name: 'Hacked' },
  });
  assert.equal(devUpdate.status, 403);
  assert.deepEqual(await devUpdate.json(), { error: 'forbidden' });

  const devPromoteSelf = await api('PATCH', `/api/workspaces/${ctx.ws1.id}/members/${ctx.other.id}`, {
    token: ctx.other.token,
    body: { role: 'owner' },
  });
  assert.equal(devPromoteSelf.status, 403);

  const devRemoveOwner = await api('DELETE', `/api/workspaces/${ctx.ws1.id}/members/${ctx.owner.id}`, {
    token: ctx.other.token,
  });
  assert.equal(devRemoveOwner.status, 403);

  const roleChange = await api('PATCH', `/api/workspaces/${ctx.ws1.id}/members/${ctx.other.id}`, {
    token: ctx.owner.token,
    body: { role: 'security_analyst' },
  });
  assert.equal(roleChange.status, 200);
  assert.equal((await roleChange.json()).member.role, 'security_analyst');

  const badChange = await api('PATCH', `/api/workspaces/${ctx.ws1.id}/members/${ctx.other.id}`, {
    token: ctx.owner.token,
    body: { role: 'member' },
  });
  assert.equal(badChange.status, 400);
  assert.deepEqual(await badChange.json(), { error: 'invalid_role' });

  const missingMember = await api(
    'PATCH',
    `/api/workspaces/${ctx.ws1.id}/members/99999999-9999-4999-8999-999999999999`,
    { token: ctx.owner.token, body: { role: 'viewer' } },
  );
  assert.equal(missingMember.status, 404);
  assert.deepEqual(await missingMember.json(), { error: 'member_not_found' });

  const badMemberId = await api('PATCH', `/api/workspaces/${ctx.ws1.id}/members/not-a-uuid`, {
    token: ctx.owner.token,
    body: { role: 'viewer' },
  });
  assert.equal(badMemberId.status, 404);

  const addAdmin = await api('POST', `/api/workspaces/${ctx.ws1.id}/members`, {
    token: ctx.owner.token,
    body: { email: 'c05-admin@example.test', role: 'admin' },
  });
  assert.equal(addAdmin.status, 201);
  assert.equal((await addAdmin.json()).member.role, 'admin');

  const adminAddsViewer = await api('POST', `/api/workspaces/${ctx.ws1.id}/members`, {
    token: ctx.admin.token,
    body: { email: 'c05-viewer@example.test', role: 'viewer' },
  });
  assert.equal(adminAddsViewer.status, 201);
  assert.equal((await adminAddsViewer.json()).member.role, 'viewer');

  const adminAddsAdmin = await api('POST', `/api/workspaces/${ctx.ws1.id}/members`, {
    token: ctx.admin.token,
    body: { email: 'c05-outsider@example.test', role: 'admin' },
  });
  assert.equal(adminAddsAdmin.status, 403);

  const adminAddsOwner = await api('POST', `/api/workspaces/${ctx.ws1.id}/members`, {
    token: ctx.admin.token,
    body: { email: 'c05-outsider@example.test', role: 'owner' },
  });
  assert.equal(adminAddsOwner.status, 403);

  const adminChangesViewer = await api('PATCH', `/api/workspaces/${ctx.ws1.id}/members/${ctx.viewer.id}`, {
    token: ctx.admin.token,
    body: { role: 'developer' },
  });
  assert.equal(adminChangesViewer.status, 200);
  assert.equal((await adminChangesViewer.json()).member.role, 'developer');

  const adminChangesOwner = await api('PATCH', `/api/workspaces/${ctx.ws1.id}/members/${ctx.owner.id}`, {
    token: ctx.admin.token,
    body: { role: 'viewer' },
  });
  assert.equal(adminChangesOwner.status, 403);

  const adminRemovesOwner = await api('DELETE', `/api/workspaces/${ctx.ws1.id}/members/${ctx.owner.id}`, {
    token: ctx.admin.token,
  });
  assert.equal(adminRemovesOwner.status, 403);

  const adminDemotesSelf = await api('PATCH', `/api/workspaces/${ctx.ws1.id}/members/${ctx.admin.id}`, {
    token: ctx.admin.token,
    body: { role: 'developer' },
  });
  assert.equal(adminDemotesSelf.status, 403);

  const ownerDemotesAdmin = await api('PATCH', `/api/workspaces/${ctx.ws1.id}/members/${ctx.admin.id}`, {
    token: ctx.owner.token,
    body: { role: 'developer' },
  });
  assert.equal(ownerDemotesAdmin.status, 200);
  assert.equal((await ownerDemotesAdmin.json()).member.role, 'developer');

  const outsiderRows = await pool.query('SELECT count(*)::int AS n FROM workspace_members WHERE user_id = $1', [
    ctx.outsider.id,
  ]);
  assert.equal(outsiderRows.rows[0].n, 0, 'outsider must never get membership');
});

test('last owner protection, leave and member removal', async () => {
  const selfDemote = await api('PATCH', `/api/workspaces/${ctx.ws1.id}/members/${ctx.owner.id}`, {
    token: ctx.owner.token,
    body: { role: 'viewer' },
  });
  assert.equal(selfDemote.status, 409);
  assert.deepEqual(await selfDemote.json(), { error: 'last_owner' });

  const selfRemove = await api('DELETE', `/api/workspaces/${ctx.ws1.id}/members/${ctx.owner.id}`, {
    token: ctx.owner.token,
  });
  assert.equal(selfRemove.status, 409);
  assert.deepEqual(await selfRemove.json(), { error: 'last_owner' });

  const owner2 = await register('c05-owner2@example.test', 'Owner Two');
  const addOwner2 = await api('POST', `/api/workspaces/${ctx.ws1.id}/members`, {
    token: ctx.owner.token,
    body: { email: 'c05-owner2@example.test', role: 'owner' },
  });
  assert.equal(addOwner2.status, 201);
  assert.equal((await addOwner2.json()).member.role, 'owner');

  const leave = await api('DELETE', `/api/workspaces/${ctx.ws1.id}/members/${owner2.id}`, {
    token: owner2.token,
  });
  assert.equal(leave.status, 204);

  const gone = await api('GET', `/api/workspaces/${ctx.ws1.id}`, { token: owner2.token });
  assert.equal(gone.status, 404);

  const removeViewer = await api('DELETE', `/api/workspaces/${ctx.ws1.id}/members/${ctx.viewer.id}`, {
    token: ctx.owner.token,
  });
  assert.equal(removeViewer.status, 204);

  const viewerGone = await api('GET', `/api/workspaces/${ctx.ws1.id}`, { token: ctx.viewer.token });
  assert.equal(viewerGone.status, 404);

  const members = await api('GET', `/api/workspaces/${ctx.ws1.id}/members`, { token: ctx.owner.token });
  const memberIds = (await members.json()).members.map((m) => m.userId);
  assert.equal(memberIds.includes(ctx.viewer.id), false);
  assert.equal(memberIds.includes(ctx.owner.id), true);

  const renamed = await api('PATCH', `/api/workspaces/${ctx.ws1.id}`, {
    token: ctx.owner.token,
    body: { name: 'Alpha Team Renamed' },
  });
  assert.equal(renamed.status, 200);
  assert.equal((await renamed.json()).workspace.name, 'Alpha Team Renamed');

  const otherSees = await api('GET', `/api/workspaces/${ctx.ws1.id}`, { token: ctx.other.token });
  assert.equal((await otherSees.json()).workspace.name, 'Alpha Team Renamed');

  const owners = await pool.query(
    "SELECT count(*)::int AS n FROM workspace_members WHERE workspace_id = $1 AND role = 'owner'",
    [ctx.ws1.id],
  );
  assert.equal(owners.rows[0].n, 1);
});

test('cross-workspace denial and audit trail without PII or secrets', async () => {
  const created = await api('POST', '/api/workspaces', {
    token: ctx.other.token,
    body: { name: 'Beta Workspace' },
  });
  assert.equal(created.status, 201);
  const wsB = (await created.json()).workspace;
  assert.equal(wsB.slug, 'beta-workspace');
  assert.equal(wsB.role, 'owner');
  ctx.wsB = wsB;

  const list = await api('GET', '/api/workspaces', { token: ctx.other.token });
  const listBody = (await list.json()).workspaces;
  assert.equal(listBody.length, 2);
  assert.deepEqual(
    listBody.map((w) => w.slug).sort(),
    ['alpha-team', 'beta-workspace'],
  );

  const checks = [
    ['GET', `/api/workspaces/${wsB.id}`, undefined, ctx.owner.token],
    ['GET', `/api/workspaces/${wsB.id}/members`, undefined, ctx.owner.token],
    ['PATCH', `/api/workspaces/${wsB.id}`, { name: 'Taken' }, ctx.owner.token],
    ['POST', `/api/workspaces/${wsB.id}/members`, { email: 'c05-outsider@example.test', role: 'viewer' }, ctx.owner.token],
    ['PATCH', `/api/workspaces/${wsB.id}/members/${ctx.other.id}`, { role: 'viewer' }, ctx.owner.token],
    ['DELETE', `/api/workspaces/${wsB.id}/members/${ctx.other.id}`, undefined, ctx.owner.token],
    ['GET', `/api/workspaces/${wsB.id}`, undefined, ctx.outsider.token],
    ['GET', `/api/workspaces/${wsB.id}/members`, undefined, ctx.outsider.token],
  ];
  for (const [method, path, body, token] of checks) {
    const res = await api(method, path, { token, body });
    assert.equal(res.status, 404, `${method} ${path} must deny a non-member`);
    assert.deepEqual(await res.json(), { error: 'workspace_not_found' });
  }

  const membersB = await pool.query('SELECT user_id, role FROM workspace_members WHERE workspace_id = $1', [
    wsB.id,
  ]);
  assert.equal(membersB.rowCount, 1);
  assert.equal(membersB.rows[0].user_id, ctx.other.id);
  assert.equal(membersB.rows[0].role, 'owner');

  const wsBRow = await pool.query('SELECT name FROM workspaces WHERE id = $1', [wsB.id]);
  assert.equal(wsBRow.rows[0].name, 'Beta Workspace');

  const ownerList = await api('GET', '/api/workspaces', { token: ctx.owner.token });
  const ownerSlugs = (await ownerList.json()).workspaces.map((w) => w.slug);
  assert.equal(ownerSlugs.includes('beta-workspace'), false);

  const audits = await pool.query(
    `SELECT action, outcome, division, metadata::text AS metadata, workspace_id
     FROM audit_events WHERE action LIKE 'workspace.%' ORDER BY id`,
  );
  const pairs = new Set(audits.rows.map((r) => `${r.action}:${r.outcome}`));
  for (const expected of [
    'workspace.create:ok',
    'workspace.update:ok',
    'workspace.member_add:ok',
    'workspace.member_add:denied',
    'workspace.member_role_change:ok',
    'workspace.member_role_change:denied',
    'workspace.member_remove:ok',
    'workspace.member_remove:denied',
    'workspace.access:denied',
  ]) {
    assert.ok(pairs.has(expected), `missing audit event ${expected}`);
  }
  assert.ok(audits.rows.every((r) => r.division === 'core'));
  const reasons = new Set(audits.rows.map((r) => JSON.parse(r.metadata).reason).filter(Boolean));
  for (const reason of ['not_member', 'insufficient_role', 'last_owner']) {
    assert.ok(reasons.has(reason), `missing denied reason ${reason}`);
  }
  const allMeta = audits.rows.map((r) => r.metadata).join(' ');
  assert.equal(allMeta.includes('@example.test'), false, 'audit metadata must not contain emails');
  assert.equal(/password|argon2|bearer|eyJ|correct-horse/.test(allMeta), false);
});

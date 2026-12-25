import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { NotificationError } from '../src/notifications/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS = '22222222-2222-4222-8222-222222222222';
const NOTE = '33333333-3333-4333-8333-333333333333';
const ITEM = { id: NOTE, kind: 'workflow.completed', title: 'Done', readAt: null };

function fakeAuth() {
  return {
    async authenticate(token) {
      if (token !== 'good-token') throw new AuthError('unauthorized', 401);
      return USER;
    },
  };
}

function fakeService(overrides = {}) {
  const calls = [];
  const base = {
    calls,
    async listNotifications(...args) { calls.push(['listNotifications', ...args]); return { notifications: [ITEM], unreadCount: 1 }; },
    async markRead(...args) { calls.push(['markRead', ...args]); return ITEM; },
    async markAllRead(...args) { calls.push(['markAllRead', ...args]); return { updated: 1 }; },
  };
  return Object.assign(base, overrides);
}

async function withServer(app, fn) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('notification routes are absent without a service, need auth and forward parameters', async () => {
  const path = `/api/workspaces/${WS}/notifications`;
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    assert.equal((await fetch(base + path)).status, 404);
  });
  const service = fakeService();
  await withServer(createApp(CONFIG, { authService: fakeAuth(), notificationService: service }), async (base) => {
    const noAuth = await fetch(base + path);
    assert.equal(noAuth.status, 401);
    assert.deepEqual(await noAuth.json(), { error: 'unauthorized' });
    assert.equal(service.calls.length, 0);
    const headers = { authorization: 'Bearer good-token' };
    const listed = await fetch(`${base}${path}?status=unread&limit=5`, { headers });
    assert.equal(listed.status, 200);
    const body = await listed.json();
    assert.equal(body.unreadCount, 1);
    assert.equal(body.notifications[0].id, NOTE);
    assert.deepEqual(service.calls[0], ['listNotifications', USER.id, WS, { status: 'unread', limit: '5' }]);

    const read = await fetch(`${base}${path}/${NOTE}/read`, { method: 'POST', headers });
    assert.equal(read.status, 200);
    assert.equal((await read.json()).notification.id, NOTE);
    assert.deepEqual(service.calls[1], ['markRead', USER.id, WS, NOTE]);

    const all = await fetch(`${base}${path}/read-all`, { method: 'POST', headers });
    assert.equal(all.status, 200);
    assert.deepEqual(await all.json(), { updated: 1 });
    assert.deepEqual(service.calls[2], ['markAllRead', USER.id, WS]);
  });
});

test('NotificationError maps to stable codes and unexpected errors hide details', async () => {
  const errors = [
    [new NotificationError('invalid_status', 400), 400, 'invalid_status'],
    [new NotificationError('forbidden', 403), 403, 'forbidden'],
    [new NotificationError('notification_not_found', 404), 404, 'notification_not_found'],
    [new Error('postgresql://user:secret-value@localhost/db'), 500, 'internal_error'],
  ];
  let index = 0;
  const service = fakeService({
    async listNotifications() {
      throw errors[index++][0];
    },
  });
  const original = console.error;
  console.error = () => {};
  try {
    await withServer(createApp(CONFIG, { authService: fakeAuth(), notificationService: service }), async (base) => {
      for (const [, status, code] of errors) {
        const res = await fetch(`${base}/api/workspaces/${WS}/notifications`, {
          headers: { authorization: 'Bearer good-token' },
        });
        assert.equal(res.status, status);
        const text = await res.text();
        assert.deepEqual(JSON.parse(text), { error: code });
        assert.equal(text.includes('secret-value'), false);
      }
    });
  } finally {
    console.error = original;
  }
});

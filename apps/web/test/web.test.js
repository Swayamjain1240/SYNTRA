import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi, ApiError } from '../src/lib/http.js';
import { parseHash, workspaceHash } from '../src/lib/routes.js';
import {
  errorMessage,
  formatBytes,
  statusLabel,
  splitList,
  toIsoFromLocal,
  isUuid,
} from '../src/lib/format.js';
import { validateEvidenceFile, MAX_EVIDENCE_BYTES } from '../src/lib/files.js';

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return body === undefined ? '' : JSON.stringify(body);
    },
  };
}

test('API client keeps the token in memory, sends Bearer and refreshes once on 401', async () => {
  const calls = [];
  let tokenNumber = 0;
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (url === '/api/auth/login') {
      tokenNumber += 1;
      return jsonResponse(200, { user: { id: 'u1' }, accessToken: `token-${tokenNumber}` });
    }
    if (url === '/api/auth/refresh') {
      tokenNumber += 1;
      return jsonResponse(200, { user: { id: 'u1' }, accessToken: `token-${tokenNumber}` });
    }
    if (url === '/api/workspaces' && options.headers.Authorization === 'Bearer token-1') {
      return jsonResponse(401, { error: 'unauthorized' });
    }
    if (url === '/api/workspaces' && options.headers.Authorization === 'Bearer token-2') {
      return jsonResponse(200, { workspaces: [{ id: 'w1' }] });
    }
    return jsonResponse(404, { error: 'not_found' });
  };
  const api = createApi({ fetchImpl });
  const login = await api.login({ email: 'a@example.test', password: 'correct-horse-battery' });
  api.setAccessToken(login.accessToken);
  const data = await api.listWorkspaces();
  assert.equal(data.workspaces[0].id, 'w1');
  assert.equal(calls.filter((call) => call.url === '/api/auth/refresh').length, 1);
  assert.equal(calls.at(-1).options.headers.Authorization, 'Bearer token-2');
  assert.equal(calls[0].options.credentials, 'same-origin');
  assert.equal(api.getAccessToken(), 'token-2');
});

test('API client rejects bad errors with stable code and no body details', async () => {
  const api = createApi({
    fetchImpl: async () => jsonResponse(403, { error: 'forbidden', detail: 'hidden' }),
  });
  await assert.rejects(
    () => api.createWorkspace({ name: 'x' }),
    (error) => error instanceof ApiError && error.code === 'forbidden' && error.status === 403,
  );
  const offline = createApi({
    fetchImpl: async () => {
      throw new Error('offline');
    },
  });
  await assert.rejects(() => offline.refresh(), (error) => error.code === 'network_error');
});

test('API client does not loop on refresh failure', async () => {
  let refreshes = 0;
  const api = createApi({
    fetchImpl: async (url) => {
      if (url === '/api/auth/refresh') {
        refreshes += 1;
        return jsonResponse(401, { error: 'refresh_required' });
      }
      return jsonResponse(401, { error: 'unauthorized' });
    },
  });
  api.setAccessToken('old-token');
  await assert.rejects(() => api.me(), (error) => error.code === 'unauthorized');
  assert.equal(refreshes, 1);
});

test('hash routes accept known workspace views and reject bad ids', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.deepEqual(parseHash(`#/w/${id}/aegis`), {
    name: 'workspace',
    workspaceId: id,
    view: 'aegis',
  });
  assert.deepEqual(parseHash(`#/w/${id}/unknown`), {
    name: 'workspace',
    workspaceId: id,
    view: 'dashboard',
  });
  assert.deepEqual(parseHash('#/w/not-a-uuid/commands'), { name: 'notfound' });
  assert.deepEqual(parseHash(''), { name: 'home' });
  assert.deepEqual(parseHash('#/register'), { name: 'auth', mode: 'register' });
  assert.equal(workspaceHash(id, 'usage'), `#/w/${id}/usage`);
});

test('format helpers give safe labels, lists and dates', () => {
  assert.equal(errorMessage('authorization_required'), 'Grant AEGIS authorization first.');
  assert.equal(errorMessage('made_up_code'), 'Request failed: made_up_code.');
  assert.equal(errorMessage(new ApiError('scope_not_defined', 409)), 'Define the AEGIS scope first.');
  assert.equal(statusLabel('AWAITING_APPROVAL'), 'AWAITING APPROVAL');
  assert.deepEqual(splitList('Node.js, PostgreSQL\nnode.js\n  Redis '), ['Node.js', 'PostgreSQL', 'Redis']);
  assert.equal(formatBytes(12288), '12.0 KiB');
  assert.equal(toIsoFromLocal(''), '');
  assert.equal(isUuid('11111111-1111-4111-8111-111111111111'), true);
  assert.equal(isUuid('bad'), false);
});

test('workflow plan gate approval uses the existing workflow routes', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, method: options.method, body: options.body });
    if (url.endsWith('/workflows/wf1')) {
      return jsonResponse(200, {
        workflow: { id: 'wf1', status: 'AWAITING_APPROVAL', approvals: [{ id: 'ap1', gate: 'plan', status: 'PENDING' }] },
      });
    }
    if (url.endsWith('/workflows/wf1/approvals/ap1/decision')) {
      return jsonResponse(200, {
        workflow: { id: 'wf1', status: 'RUNNING', approvals: [{ id: 'ap1', gate: 'plan', status: 'APPROVED' }] },
      });
    }
    return jsonResponse(404, { error: 'not_found' });
  };
  const api = createApi({ fetchImpl });
  api.setAccessToken('token');
  const detail = await api.request('GET', '/workspaces/w1/workflows/wf1');
  assert.equal(detail.workflow.approvals[0].status, 'PENDING');
  const decided = await api.request('POST', '/workspaces/w1/workflows/wf1/approvals/ap1/decision', {
    body: { decision: 'approved' },
  });
  assert.equal(decided.workflow.status, 'RUNNING');
  assert.equal(calls[1].method, 'POST');
  assert.deepEqual(JSON.parse(calls[1].body), { decision: 'approved' });
});

test('artifact view route is registered and workspace hashes include it', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.deepEqual(parseHash(`#/w/${id}/artifacts`), {
    name: 'workspace',
    workspaceId: id,
    view: 'artifacts',
  });
  assert.equal(workspaceHash(id, 'artifacts'), `#/w/${id}/artifacts`);
});

test('Phase 1 auth and management hash routes are registered', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.deepEqual(parseHash('#/forgot'), { name: 'auth', mode: 'forgot' });
  assert.deepEqual(parseHash('#/reset?token=abc'), { name: 'auth', mode: 'reset', token: 'abc' });
  assert.deepEqual(parseHash('#/settings'), { name: 'settings' });
  for (const view of ['members', 'settings', 'agents', 'memory', 'workflows']) {
    assert.deepEqual(parseHash(`#/w/${id}/${view}`), { name: 'workspace', workspaceId: id, view });
    assert.equal(workspaceHash(id, view), `#/w/${id}/${view}`);
  }
});

test('API client downloads bytes with bearer auth and parses the filename', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (calls.length === 1) {
      return { ok: false, status: 401, async text() { return JSON.stringify({ error: 'unauthorized' }); } };
    }
    if (url === '/api/auth/refresh') {
      return jsonResponse(200, { user: { id: 'u1' }, accessToken: 'new-token' });
    }
    return {
      ok: true,
      status: 200,
      headers: {
        get(name) {
          if (name === 'content-disposition') return 'attachment; filename="task-build.json"';
          if (name === 'content-type') return 'application/json';
          return null;
        },
      },
      async blob() {
        return new Blob(['{"type":"task-result"}']);
      },
    };
  };
  const api = createApi({ fetchImpl });
  api.setAccessToken('old-token');
  const result = await api.download('/workspaces/w1/artifacts/a1/download');
  assert.equal(result.filename, 'task-build.json');
  assert.equal(result.contentType, 'application/json');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer old-token');
  assert.equal(calls.filter((call) => call.url === '/api/auth/refresh').length, 1);
  assert.equal(calls.at(-1).options.headers.Authorization, 'Bearer new-token');
  assert.equal(calls.at(-1).options.credentials, 'same-origin');
});

test('evidence file check enforces the bounded upload size', () => {
  assert.equal(MAX_EVIDENCE_BYTES, 12288);
  assert.match(validateEvidenceFile(null), /Choose a file/);
  assert.match(validateEvidenceFile({ size: 0 }), /empty/);
  assert.equal(validateEvidenceFile({ size: 12288 }), null);
  assert.match(validateEvidenceFile({ size: 12289 }), /larger/);
});

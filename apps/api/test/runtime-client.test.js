import test from 'node:test';
import assert from 'node:assert/strict';
import { createRuntimeClient, RuntimeClientError } from '../src/runtime/index.js';

const TOKEN = 'secret-internal-token-value';

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      if (body instanceof Error) throw body;
      return body;
    },
  };
}

test('runtime client sends the task with the internal token and returns the result', async () => {
  let captured = null;
  const client = createRuntimeClient({
    baseUrl: 'http://127.0.0.1:8000',
    token: TOKEN,
    timeoutMs: 5000,
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return response(200, { status: 'SUCCEEDED', taskId: 't1' });
    },
  });
  const policy = { taskClass: 'planning', allowedProviders: ['bansos'], maxTokens: 1000 };
  const result = await client.executeAgentTask({ taskId: 't1' }, { modelPolicy: policy });
  assert.equal(result.status, 'SUCCEEDED');
  assert.equal(captured.url, 'http://127.0.0.1:8000/internal/agent-runs/execute');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers['content-type'], 'application/json');
  assert.equal(captured.init.headers['x-internal-token'], TOKEN);
  assert.equal(captured.init.body, JSON.stringify({ task: { taskId: 't1' }, modelPolicy: policy }));
  await client.executeAgentTask({ taskId: 't2' });
  assert.equal(captured.init.body, JSON.stringify({ task: { taskId: 't2' }, modelPolicy: null }));
});

test('runtime client requires base URL and token', () => {
  assert.throws(() => createRuntimeClient({ baseUrl: '', token: TOKEN }), /base URL/);
  assert.throws(() => createRuntimeClient({ baseUrl: 'http://127.0.0.1:8000', token: '' }), /token/);
});

test('runtime client maps statuses and failures to safe retry decisions', async () => {
  const cases = [
    ['timeout', async () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); }, 'runtime_timeout', true],
    ['network', async () => { throw new Error(`connect failed ${TOKEN}`); }, 'runtime_unavailable', true],
    ['unauthorized', async () => response(401, { error: 'unauthorized' }), 'runtime_unauthorized', false],
    ['bad task', async () => response(400, { error: 'invalid_agent_task' }), 'invalid_agent_task', false],
    ['bad result', async () => response(422, { error: 'invalid_agent_result' }), 'invalid_agent_result', false],
    ['server error', async () => response(500, { error: 'internal_error' }), 'runtime_error', true],
    ['bad json', async () => response(200, new Error('bad json')), 'runtime_invalid_response', false],
    ['array body', async () => response(200, []), 'runtime_invalid_response', false],
    ['null body', async () => response(200, null), 'runtime_invalid_response', false],
  ];
  for (const [name, fetchImpl, code, retryable] of cases) {
    const client = createRuntimeClient({
      baseUrl: 'http://127.0.0.1:8000',
      token: TOKEN,
      timeoutMs: 1000,
      fetchImpl,
    });
    await assert.rejects(
      () => client.executeAgentTask({ taskId: 't1' }),
      (err) => {
        assert.ok(err instanceof RuntimeClientError, name);
        assert.equal(err.code, code, name);
        assert.equal(err.retryable, retryable, name);
        assert.equal(err.message.includes(TOKEN), false, `${name} must not leak the token`);
        return true;
      },
    );
  }
});

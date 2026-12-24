// HTTP client for the Python AI runtime (CORE-07).
// The internal token stays in this process and is never put in errors or logs.

export class RuntimeClientError extends Error {
  constructor(code, retryable = true) {
    super(code);
    this.code = code;
    this.retryable = retryable;
  }
}

const TOKEN_HEADER = 'x-internal-token';

function errorForStatus(status) {
  if (status === 401 || status === 403) return new RuntimeClientError('runtime_unauthorized', false);
  if (status === 400) return new RuntimeClientError('invalid_agent_task', false);
  if (status === 413) return new RuntimeClientError('task_too_large', false);
  if (status === 422) return new RuntimeClientError('invalid_agent_result', false);
  return new RuntimeClientError('runtime_error', true);
}

export function createRuntimeClient({
  baseUrl,
  token,
  timeoutMs = 65000,
  fetchImpl = fetch,
}) {
  if (!baseUrl) throw new Error('Runtime base URL is required');
  if (!token) throw new Error('Runtime internal token is required');
  const url = new URL('/internal/agent-runs/execute', baseUrl).toString();

  async function executeAgentTask(task, { modelPolicy = null } = {}) {
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [TOKEN_HEADER]: token },
        body: JSON.stringify({ task, modelPolicy }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new RuntimeClientError('runtime_timeout', true);
      }
      throw new RuntimeClientError('runtime_unavailable', true);
    }

    if (!res.ok) throw errorForStatus(res.status);

    let body;
    try {
      body = await res.json();
    } catch {
      throw new RuntimeClientError('runtime_invalid_response', false);
    }
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new RuntimeClientError('runtime_invalid_response', false);
    }
    return body;
  }

  return { executeAgentTask };
}

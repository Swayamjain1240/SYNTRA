// Browser API client for the SYNTRA API.
// The access token is kept in memory only. The refresh token stays in the HttpOnly cookie.
// On a 401 the client tries one refresh and repeats the request.

export class ApiError extends Error {
  constructor(code, status, details = {}) {
    super(code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function createApi({ fetchImpl = globalThis.fetch, baseUrl = '/api' } = {}) {
  let accessToken = null;
  let refreshPromise = null;

  function setAccessToken(token) {
    accessToken = token || null;
  }

  function getAccessToken() {
    return accessToken;
  }

  async function send(method, path, { body, auth = true } = {}) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
    let response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method,
        headers,
        credentials: 'same-origin',
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError('network_error', 0);
    }
    if (response.status === 204) return null;
    let data = null;
    const text = await response.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (!response.ok) {
      throw new ApiError(data?.error || `http_${response.status}`, response.status, data ?? {});
    }
    return data;
  }

  async function refresh() {
    if (!refreshPromise) {
      refreshPromise = send('POST', '/auth/refresh', { auth: false })
        .then((data) => {
          setAccessToken(data.accessToken);
          return data;
        })
        .finally(() => {
          refreshPromise = null;
        });
    }
    return refreshPromise;
  }

  async function request(method, path, { body, auth = true, retry = true } = {}) {
    try {
      return await send(method, path, { body, auth });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && auth && retry) {
        try {
          await refresh();
        } catch {
          throw err;
        }
        return send(method, path, { body, auth });
      }
      throw err;
    }
  }

  function wsPath(workspaceId, suffix) {
    return `/workspaces/${encodeURIComponent(workspaceId)}${suffix}`;
  }

  function query(params) {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params || {})) {
      if (value === undefined || value === null || value === '') continue;
      search.set(key, String(value));
    }
    const text = search.toString();
    return text ? `?${text}` : '';
  }

  return {
    ApiError,
    setAccessToken,
    getAccessToken,
    refresh,
    request,
    wsPath,
    query,
    register: (body) => request('POST', '/auth/register', { body, auth: false }),
    login: (body) => request('POST', '/auth/login', { body, auth: false }),
    logout: () => request('POST', '/auth/logout', { auth: false }),
    logoutAll: () => request('POST', '/auth/logout-all'),
    me: () => request('GET', '/auth/me'),
    listWorkspaces: () => request('GET', '/workspaces'),
    createWorkspace: (body) => request('POST', '/workspaces', { body }),
  };
}

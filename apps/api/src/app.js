// Minimal HTTP app skeleton. Business routes are added in later subparts.

import { createServer } from 'node:http';

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-store',
  });
  res.end(payload);
}

export function createApp(config) {
  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');

    if (req.method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, {
        status: 'ok',
        app: config.app.name,
        env: config.app.env,
      });
    }

    if (req.method === 'GET' && url.pathname === '/') {
      return sendJson(res, 200, {
        app: config.app.name,
        message: 'SYNTRA API skeleton is running',
      });
    }

    return sendJson(res, 404, { error: 'not_found' });
  });
}

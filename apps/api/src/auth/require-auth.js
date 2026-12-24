// Shared bearer-token middleware for protected API routes.

import { AuthError } from './service.js';

export function bearerToken(req) {
  const match = /^Bearer\s+(.+)$/i.exec(req.get('authorization') || '');
  return match ? match[1].trim() : null;
}

export function createRequireAuth(authService) {
  return async function requireAuth(req, res, next) {
    try {
      req.user = await authService.authenticate(bearerToken(req));
      next();
    } catch (err) {
      if (err instanceof AuthError) {
        for (const [key, value] of Object.entries(err.headers || {})) res.set(key, value);
        return res.status(err.status).json({ error: err.code });
      }
      console.error('[auth] unexpected error');
      return res.status(500).json({ error: 'internal_error' });
    }
  };
}

// Express routes for /api/auth. The refresh token is stored in an HttpOnly cookie.
// The access token is returned in the JSON body. No secret is ever echoed in errors.

import express from 'express';
import { AuthError } from './service.js';

export const REFRESH_COOKIE = 'syntra_refresh';

function cookieOptions(config, maxAgeSeconds) {
  const options = {
    httpOnly: true,
    secure: Boolean(config.security?.cookieSecure),
    sameSite: config.security?.cookieSameSite || 'lax',
    path: '/api/auth',
  };
  if (typeof maxAgeSeconds === 'number') options.maxAge = maxAgeSeconds * 1000;
  const domain = config.security?.cookieDomain;
  // Browsers reject a Domain attribute of localhost; keep the cookie host-only there.
  if (domain && domain !== 'localhost' && domain !== '127.0.0.1') options.domain = domain;
  return options;
}

function userAgentOf(req) {
  const value = req.get('user-agent');
  return value ? String(value).slice(0, 300) : null;
}

function sendAuthResult(res, config, result) {
  res.cookie(REFRESH_COOKIE, result.refreshToken, cookieOptions(config, result.refreshExpiresIn));
  const { refreshToken, refreshExpiresIn, ...body } = result;
  void refreshToken;
  void refreshExpiresIn;
  res.status(result.status).json(body);
}

function bearerToken(req) {
  const match = /^Bearer\s+(.+)$/i.exec(req.get('authorization') || '');
  return match ? match[1].trim() : null;
}

export function createAuthRouter({ authService, config }) {
  const router = express.Router();

  function fail(res, err) {
    if (err instanceof AuthError) {
      for (const [key, value] of Object.entries(err.headers || {})) res.set(key, value);
      return res.status(err.status).json({ error: err.code });
    }
    console.error('[auth] unexpected error');
    return res.status(500).json({ error: 'internal_error' });
  }

  function handle(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        fail(res, err);
      }
    };
  }

  async function requireAuth(req, res, next) {
    try {
      req.user = await authService.authenticate(bearerToken(req));
      next();
    } catch (err) {
      fail(res, err);
    }
  }

  router.post(
    '/register',
    handle(async (req, res) => {
      const { email, password, displayName } = req.body ?? {};
      const result = await authService.register({
        email,
        password,
        displayName,
        userAgent: userAgentOf(req),
      });
      sendAuthResult(res, config, result);
    }),
  );

  router.post(
    '/login',
    handle(async (req, res) => {
      const { email, password } = req.body ?? {};
      const result = await authService.login({
        email,
        password,
        userAgent: userAgentOf(req),
      });
      sendAuthResult(res, config, result);
    }),
  );

  router.post(
    '/refresh',
    handle(async (req, res) => {
      const result = await authService.refresh({
        refreshToken: req.cookies?.[REFRESH_COOKIE],
        userAgent: userAgentOf(req),
      });
      sendAuthResult(res, config, result);
    }),
  );

  router.post(
    '/logout',
    handle(async (req, res) => {
      await authService.logout({ refreshToken: req.cookies?.[REFRESH_COOKIE] });
      res.clearCookie(REFRESH_COOKIE, cookieOptions(config));
      res.status(204).end();
    }),
  );

  router.get('/me', requireAuth, (req, res) => {
    res.status(200).json({ user: req.user });
  });

  router.post(
    '/logout-all',
    requireAuth,
    handle(async (req, res) => {
      await authService.logoutAll(req.user.id);
      res.clearCookie(REFRESH_COOKIE, cookieOptions(config));
      res.status(204).end();
    }),
  );

  return router;
}

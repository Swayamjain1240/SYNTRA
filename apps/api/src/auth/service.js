// Authentication logic: register, login, refresh rotation, logout, authenticate.
// Depends on a store object (see store.js) and the token service (see tokens.js).

import { randomBytes, randomUUID } from 'node:crypto';
import { hashPassword, verifyPassword, validatePassword } from './passwords.js';
import { TokenError, hashToken } from './tokens.js';

export const MAX_LOGIN_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

export class AuthError extends Error {
  constructor(code, status = 400, headers = {}) {
    super(code);
    this.code = code;
    this.status = status;
    this.headers = headers;
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 320 || !EMAIL_RE.test(email)) return null;
  return email;
}

function publicUser(row) {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    status: row.status,
    emailVerified: Boolean(row.email_verified_at),
    lastLoginAt: row.last_login_at ?? null,
    createdAt: row.created_at,
  };
}

function userAgentOf(value) {
  return value ? String(value).slice(0, 300) : null;
}

function tokenDigest(value) {
  return hashToken(String(value));
}

function newToken() {
  return randomBytes(32).toString('hex');
}

export function createAuthService({
  store,
  tokens,
  now = () => new Date(),
  delivery = { smtpEnabled: false, env: 'local' },
}) {
  // Used to equalise response time when the email does not exist.
  const dummyHashPromise = hashPassword('syntra-dummy-password-for-timing-only');

  async function audit(event) {
    try {
      await store.audit(event);
    } catch {
      console.error('[auth] audit write failed');
    }
  }

  async function startSession(user, userAgent) {
    const sessionId = randomUUID();
    const familyId = randomUUID();
    const refreshToken = await tokens.signRefreshToken({
      userId: user.id,
      sessionId,
      familyId,
    });
    const expiresAt = new Date(now().getTime() + tokens.refreshSeconds * 1000);
    await store.insertSession({
      id: sessionId,
      userId: user.id,
      familyId,
      refreshTokenHash: hashToken(refreshToken),
      userAgent: userAgentOf(userAgent),
      expiresAt,
    });
    const accessToken = await tokens.signAccessToken(user.id);
    return {
      user: publicUser(user),
      accessToken,
      tokenType: 'Bearer',
      expiresIn: tokens.accessSeconds,
      refreshToken,
      refreshExpiresIn: tokens.refreshSeconds,
    };
  }

  async function register({ email, password, displayName = '', userAgent }) {
    const normalized = normalizeEmail(email);
    if (!normalized) throw new AuthError('invalid_email', 400);
    const passwordProblem = validatePassword(password);
    if (passwordProblem) throw new AuthError(passwordProblem, 400);
    const name = typeof displayName === 'string' ? displayName.trim() : '';
    if (name.length > 120) throw new AuthError('invalid_display_name', 400);

    const passwordHash = await hashPassword(password);
    let user;
    try {
      user = await store.insertUser({ email: normalized, displayName: name, passwordHash });
    } catch (err) {
      if (err && err.code === '23505') throw new AuthError('email_taken', 409);
      throw err;
    }
    await audit({ actorUserId: user.id, action: 'auth.register', outcome: 'ok' });
    const result = await startSession(user, userAgent);
    return { status: 201, ...result };
  }

  async function login({ email, password, userAgent }) {
    const invalid = () => new AuthError('invalid_credentials', 401);
    const normalized = normalizeEmail(email);
    if (!normalized || typeof password !== 'string' || password.length === 0) {
      await verifyPassword(await dummyHashPromise, 'x');
      throw invalid();
    }

    const user = await store.findUserByEmail(normalized);
    if (!user) {
      await verifyPassword(await dummyHashPromise, password);
      throw invalid();
    }

    if (user.locked_until && new Date(user.locked_until).getTime() > now().getTime()) {
      const retryAfter = Math.max(
        1,
        Math.ceil((new Date(user.locked_until).getTime() - now().getTime()) / 1000),
      );
      throw new AuthError('account_locked', 429, { 'retry-after': String(retryAfter) });
    }

    const ok = await verifyPassword(user.password_hash, password);
    if (!ok) {
      const state = await store.recordLoginFailure(user.id, {
        maxAttempts: MAX_LOGIN_ATTEMPTS,
        lockMinutes: LOCK_MINUTES,
      });
      await audit({
        actorUserId: user.id,
        action: 'auth.login',
        outcome: 'denied',
        metadata: { reason: 'invalid_credentials' },
      });
      if (state && state.failed_login_count >= MAX_LOGIN_ATTEMPTS) {
        throw new AuthError('account_locked', 429, {
          'retry-after': String(LOCK_MINUTES * 60),
        });
      }
      throw invalid();
    }

    if (user.status !== 'active') {
      await audit({
        actorUserId: user.id,
        action: 'auth.login',
        outcome: 'denied',
        metadata: { reason: 'account_disabled' },
      });
      throw new AuthError('account_disabled', 403);
    }

    await store.recordLoginSuccess(user.id);
    await audit({ actorUserId: user.id, action: 'auth.login', outcome: 'ok' });
    const result = await startSession(user, userAgent);
    return { status: 200, ...result };
  }

  async function refresh({ refreshToken, userAgent }) {
    if (!refreshToken) throw new AuthError('refresh_required', 401);

    let claims;
    try {
      claims = await tokens.verifyRefreshToken(refreshToken);
    } catch (err) {
      if (err instanceof TokenError) throw new AuthError('invalid_token', 401);
      throw err;
    }

    const newSessionId = randomUUID();
    const newRefreshToken = await tokens.signRefreshToken({
      userId: claims.userId,
      sessionId: newSessionId,
      familyId: claims.familyId,
    });
    const expiresAt = new Date(now().getTime() + tokens.refreshSeconds * 1000);

    const rotated = await store.rotateSession({
      sessionId: claims.sessionId,
      presentedHash: hashToken(refreshToken),
      now: now(),
      newSession: {
        id: newSessionId,
        refreshTokenHash: hashToken(newRefreshToken),
        userAgent: userAgentOf(userAgent),
        expiresAt,
      },
    });

    if (rotated.status === 'reuse') {
      await audit({
        actorUserId: rotated.userId,
        action: 'auth.refresh',
        outcome: 'denied',
        metadata: { reason: 'token_reuse' },
      });
      throw new AuthError('invalid_token', 401);
    }
    if (rotated.status !== 'rotated') {
      throw new AuthError(rotated.status === 'expired' ? 'refresh_expired' : 'invalid_token', 401);
    }

    const user = await store.findUserById(rotated.userId);
    if (!user || user.status !== 'active') {
      await store.revokeFamily(rotated.familyId);
      throw new AuthError('account_disabled', 403);
    }

    const accessToken = await tokens.signAccessToken(user.id);
    return {
      status: 200,
      user: publicUser(user),
      accessToken,
      tokenType: 'Bearer',
      expiresIn: tokens.accessSeconds,
      refreshToken: newRefreshToken,
      refreshExpiresIn: tokens.refreshSeconds,
    };
  }

  function deliveryResult(token) {
    if (delivery.smtpEnabled) throw new AuthError('email_delivery_unconfigured', 503);
    return { status: 202, delivery: 'local', token };
  }

  async function requestEmailVerification(userId) {
    const user = await store.findUserById(userId);
    if (!user) throw new AuthError('unauthorized', 401);
    if (user.email_verified_at) return { status: 200, delivery: 'none', alreadyVerified: true };
    if (delivery.smtpEnabled) throw new AuthError('email_delivery_unconfigured', 503);
    const token = newToken();
    const expiresAt = new Date(now().getTime() + 24 * 60 * 60 * 1000);
    await store.insertAuthToken({
      userId,
      purpose: 'email_verification',
      tokenHash: tokenDigest(token),
      expiresAt,
    });
    await audit({ actorUserId: userId, action: 'auth.email_verification_request', outcome: 'ok' });
    return deliveryResult(token);
  }

  async function confirmEmailVerification(tokenValue) {
    if (typeof tokenValue !== 'string' || tokenValue.length < 16 || tokenValue.length > 200) {
      throw new AuthError('invalid_token', 400);
    }
    const userId = await store.consumeAuthToken({
      tokenHash: tokenDigest(tokenValue),
      purpose: 'email_verification',
    });
    if (!userId) throw new AuthError('invalid_token', 400);
    const user = await store.markEmailVerified(userId);
    await audit({ actorUserId: userId, action: 'auth.email_verified', outcome: 'ok' });
    return { status: 200, user: publicUser(user) };
  }

  async function requestPasswordReset({ email }) {
    const normalized = normalizeEmail(email);
    if (!normalized) throw new AuthError('invalid_email', 400);
    if (delivery.smtpEnabled) throw new AuthError('email_delivery_unconfigured', 503);
    const user = await store.findUserByEmail(normalized);
    if (!user) return { status: 202, delivery: 'local', accepted: true };
    const token = newToken();
    const expiresAt = new Date(now().getTime() + 60 * 60 * 1000);
    await store.insertAuthToken({
      userId: user.id,
      purpose: 'password_reset',
      tokenHash: tokenDigest(token),
      expiresAt,
    });
    await audit({ actorUserId: user.id, action: 'auth.password_reset_request', outcome: 'ok' });
    return { status: 202, delivery: 'local', token };
  }

  async function resetPassword({ token, password }) {
    const problem = validatePassword(password);
    if (problem) throw new AuthError(problem, 400);
    if (typeof token !== 'string' || token.length < 16 || token.length > 200) {
      throw new AuthError('invalid_token', 400);
    }
    const userId = await store.consumeAuthToken({
      tokenHash: tokenDigest(token),
      purpose: 'password_reset',
    });
    if (!userId) throw new AuthError('invalid_token', 400);
    const passwordHash = await hashPassword(password);
    await store.updatePassword(userId, passwordHash);
    await store.revokeAllUserSessions(userId);
    await audit({ actorUserId: userId, action: 'auth.password_reset', outcome: 'ok' });
    return { status: 200, reset: true };
  }

  async function updateProfile(userId, input = {}) {
    const name = typeof input.displayName === 'string' ? input.displayName.trim() : '';
    if (name.length < 1 || name.length > 120) throw new AuthError('invalid_display_name', 400);
    const user = await store.updateDisplayName(userId, name);
    if (!user) throw new AuthError('unauthorized', 401);
    await audit({ actorUserId: userId, action: 'auth.profile_update', outcome: 'ok' });
    return { status: 200, user: publicUser(user) };
  }

  async function getPreferences(userId) {
    const row = await store.getPreferences(userId);
    return { compact: Boolean(row.compact), updatedAt: row.updated_at ?? null };
  }

  async function updatePreferences(userId, input = {}) {
    if (typeof input.compact !== 'boolean') throw new AuthError('invalid_preferences', 400);
    const row = await store.setPreferences(userId, { compact: input.compact });
    await audit({ actorUserId: userId, action: 'auth.preferences_update', outcome: 'ok' });
    return { compact: Boolean(row.compact), updatedAt: row.updated_at };
  }

  async function logout({ refreshToken }) {
    if (refreshToken) {
      try {
        const claims = await tokens.verifyRefreshToken(refreshToken);
        const userId = await store.revokeSession({
          sessionId: claims.sessionId,
          presentedHash: hashToken(refreshToken),
        });
        if (userId) await audit({ actorUserId: userId, action: 'auth.logout', outcome: 'ok' });
      } catch (err) {
        if (!(err instanceof TokenError)) throw err;
      }
    }
    return { status: 204 };
  }

  async function logoutAll(userId) {
    const revoked = await store.revokeAllUserSessions(userId);
    await audit({
      actorUserId: userId,
      action: 'auth.logout_all',
      outcome: 'ok',
      metadata: { revoked },
    });
    return { status: 204, revoked };
  }

  async function authenticate(accessToken) {
    if (!accessToken) throw new AuthError('unauthorized', 401);
    let claims;
    try {
      claims = await tokens.verifyAccessToken(accessToken);
    } catch (err) {
      if (err instanceof TokenError) throw new AuthError('unauthorized', 401);
      throw err;
    }
    const user = await store.findUserById(claims.userId);
    if (!user || user.status !== 'active') throw new AuthError('unauthorized', 401);
    return publicUser(user);
  }

  return {
    register,
    login,
    refresh,
    logout,
    logoutAll,
    authenticate,
    requestEmailVerification,
    confirmEmailVerification,
    requestPasswordReset,
    resetPassword,
    updateProfile,
    getPreferences,
    updatePreferences,
  };
}

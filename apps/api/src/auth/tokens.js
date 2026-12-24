// Access and refresh JWT helpers. HS256 with separate secrets for each token type.

import { createHash } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

const ISSUER = 'syntra';
const AUDIENCE = 'syntra-api';

export class TokenError extends Error {}

export function parseDurationSeconds(text) {
  const match = /^(\d+)([smhd])$/.exec(String(text).trim());
  if (!match) throw new TokenError('Invalid duration; use forms like 15m, 12h or 7d');
  const unitSeconds = { s: 1, m: 60, h: 3600, d: 86400 }[match[2]];
  return Number(match[1]) * unitSeconds;
}

/** SHA-256 hex of a token. Only this hash is stored in the database. */
export function hashToken(token) {
  return createHash('sha256').update(String(token), 'utf8').digest('hex');
}

export function createTokenService({
  accessSecret,
  refreshSecret,
  accessTtl = '15m',
  refreshTtl = '7d',
  nowSeconds = () => Math.floor(Date.now() / 1000),
}) {
  if (!accessSecret || !refreshSecret) throw new TokenError('Token secrets are required');

  const accessSeconds = parseDurationSeconds(accessTtl);
  const refreshSeconds = parseDurationSeconds(refreshTtl);
  const accessKey = new TextEncoder().encode(accessSecret);
  const refreshKey = new TextEncoder().encode(refreshSecret);

  async function signAccessToken(userId) {
    const iat = nowSeconds();
    return new SignJWT({ typ: 'access' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(userId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt(iat)
      .setExpirationTime(iat + accessSeconds)
      .sign(accessKey);
  }

  async function signRefreshToken({ userId, sessionId, familyId }) {
    const iat = nowSeconds();
    return new SignJWT({ typ: 'refresh', fam: familyId })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(userId)
      .setJti(sessionId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt(iat)
      .setExpirationTime(iat + refreshSeconds)
      .sign(refreshKey);
  }

  async function verify(token, key, expectedType) {
    try {
      const { payload } = await jwtVerify(token, key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
        currentDate: new Date(nowSeconds() * 1000),
      });
      if (payload.typ !== expectedType) throw new TokenError('invalid_token');
      return payload;
    } catch {
      throw new TokenError('invalid_token');
    }
  }

  async function verifyAccessToken(token) {
    const payload = await verify(token, accessKey, 'access');
    if (typeof payload.sub !== 'string') throw new TokenError('invalid_token');
    return { userId: payload.sub };
  }

  async function verifyRefreshToken(token) {
    const payload = await verify(token, refreshKey, 'refresh');
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.jti !== 'string' ||
      typeof payload.fam !== 'string'
    ) {
      throw new TokenError('invalid_token');
    }
    return { userId: payload.sub, sessionId: payload.jti, familyId: payload.fam };
  }

  return {
    accessSeconds,
    refreshSeconds,
    signAccessToken,
    signRefreshToken,
    verifyAccessToken,
    verifyRefreshToken,
  };
}

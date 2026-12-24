import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTokenService,
  parseDurationSeconds,
  hashToken,
  TokenError,
} from '../src/auth/tokens.js';

const ACCESS = 'test-access-secret-0123456789abcdef0123456789abcdef';
const REFRESH = 'test-refresh-secret-0123456789abcdef0123456789abcdef';

test('parseDurationSeconds accepts s, m, h and d forms only', () => {
  assert.equal(parseDurationSeconds('15m'), 900);
  assert.equal(parseDurationSeconds('7d'), 604800);
  assert.equal(parseDurationSeconds('30s'), 30);
  assert.equal(parseDurationSeconds('12h'), 43200);
  assert.equal(parseDurationSeconds('0s'), 0);
  assert.equal(parseDurationSeconds(' 15m '), 900);
  for (const bad of ['15', 'm', '15w', '-5m', '', null]) {
    assert.throws(() => parseDurationSeconds(bad), TokenError);
  }
});

test('createTokenService requires both secrets', () => {
  assert.throws(() => createTokenService({ accessSecret: '', refreshSecret: REFRESH }), TokenError);
  assert.throws(() => createTokenService({ accessSecret: ACCESS, refreshSecret: '' }), TokenError);
});

test('hashToken is a stable 64-char hex SHA-256 digest', () => {
  const h = hashToken('some-token-value');
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, hashToken('some-token-value'));
  assert.notEqual(h, hashToken('other-token-value'));
  assert.notEqual(h, 'some-token-value');
});

test('access tokens verify, carry the access type and expire', async () => {
  let clock = 1_000_000;
  const tokens = createTokenService({
    accessSecret: ACCESS,
    refreshSecret: REFRESH,
    accessTtl: '15m',
    refreshTtl: '7d',
    nowSeconds: () => clock,
  });
  assert.equal(tokens.accessSeconds, 900);
  assert.equal(tokens.refreshSeconds, 604800);

  const token = await tokens.signAccessToken('user-1');
  assert.deepEqual(await tokens.verifyAccessToken(token), { userId: 'user-1' });

  const [header, payload] = token.split('.').slice(0, 2).map((p) => JSON.parse(Buffer.from(p, 'base64url').toString('utf8')));
  assert.equal(header.alg, 'HS256');
  assert.equal(payload.typ, 'access');
  assert.equal(payload.iss, 'syntra');
  assert.equal(payload.aud, 'syntra-api');
  assert.equal(payload.exp - payload.iat, 900);

  await assert.rejects(() => tokens.verifyRefreshToken(token), TokenError, 'access token must not act as refresh token');

  clock += 901;
  await assert.rejects(() => tokens.verifyAccessToken(token), TokenError, 'expired access token must be rejected');
});

test('refresh tokens carry session and family claims and cannot act as access tokens', async () => {
  const tokens = createTokenService({ accessSecret: ACCESS, refreshSecret: REFRESH });
  const token = await tokens.signRefreshToken({
    userId: 'user-1',
    sessionId: 'session-1',
    familyId: 'family-1',
  });
  assert.deepEqual(await tokens.verifyRefreshToken(token), {
    userId: 'user-1',
    sessionId: 'session-1',
    familyId: 'family-1',
  });
  await assert.rejects(() => tokens.verifyAccessToken(token), TokenError);
});

test('a token from another secret or a tampered token is rejected', async () => {
  const tokens = createTokenService({ accessSecret: ACCESS, refreshSecret: REFRESH });
  const other = createTokenService({
    accessSecret: 'another-access-secret-0123456789abcdef0123456789',
    refreshSecret: 'another-refresh-secret-0123456789abcdef0123456789',
  });
  const token = await tokens.signAccessToken('user-1');
  await assert.rejects(() => other.verifyAccessToken(token), TokenError);
  const tampered = token.slice(0, -2) + (token.endsWith('A') ? 'BB' : 'AA');
  await assert.rejects(() => tokens.verifyAccessToken(tampered), TokenError);
  await assert.rejects(() => tokens.verifyAccessToken('not-a-jwt'), TokenError);
});

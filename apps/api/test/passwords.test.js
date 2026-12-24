import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  verifyPassword,
  validatePassword,
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
} from '../src/auth/passwords.js';

test('validatePassword enforces length and type rules', () => {
  assert.equal(validatePassword('correct-horse-battery'), null);
  assert.equal(validatePassword(''), 'password_required');
  assert.equal(validatePassword(undefined), 'password_required');
  assert.equal(validatePassword('   ' + 'x'), 'password_too_short');
  assert.equal(validatePassword('a'.repeat(MIN_PASSWORD_LENGTH - 1)), 'password_too_short');
  assert.equal(validatePassword('a'.repeat(MAX_PASSWORD_LENGTH + 1)), 'password_too_long');
  assert.equal(validatePassword('            '), 'password_required');
  assert.equal(validatePassword(123456789012), 'password_required');
});

test('hashPassword creates a unique Argon2id hash and verifyPassword checks it', async () => {
  const first = await hashPassword('correct-horse-battery');
  const second = await hashPassword('correct-horse-battery');
  assert.match(first, /^\$argon2id\$/);
  assert.notEqual(first, second, 'salt must make each hash different');
  assert.equal(first.includes('correct-horse-battery'), false);
  assert.equal(await verifyPassword(first, 'correct-horse-battery'), true);
  assert.equal(await verifyPassword(first, 'wrong-password-123'), false);
});

test('verifyPassword returns false for empty or malformed stored hashes', async () => {
  assert.equal(await verifyPassword(null, 'correct-horse-battery'), false);
  assert.equal(await verifyPassword('', 'correct-horse-battery'), false);
  assert.equal(await verifyPassword('not-a-hash', 'correct-horse-battery'), false);
  assert.equal(await verifyPassword('$argon2id$broken', 'correct-horse-battery'), false);
});

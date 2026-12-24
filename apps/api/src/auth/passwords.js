// Password policy and Argon2id hashing for SYNTRA authentication.

import { hash, verify, Algorithm } from '@node-rs/argon2';

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

// OWASP minimum Argon2id profile: 19 MiB memory, 2 passes, 1 lane.
const ARGON_OPTIONS = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

/**
 * Return null when the password is acceptable, else a stable error code.
 * No forced character classes; length is the main control.
 */
export function validatePassword(password) {
  if (typeof password !== 'string' || password.length === 0) return 'password_required';
  if (password.length < MIN_PASSWORD_LENGTH) return 'password_too_short';
  if (password.length > MAX_PASSWORD_LENGTH) return 'password_too_long';
  if (password.trim().length === 0) return 'password_required';
  return null;
}

export async function hashPassword(password) {
  return hash(password, ARGON_OPTIONS);
}

export async function verifyPassword(passwordHash, password) {
  if (typeof passwordHash !== 'string' || passwordHash.length === 0) return false;
  if (typeof password !== 'string' || password.length === 0) return false;
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

// Loads the root .env file into an environment object.

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseEnvFile } from './parse.js';
import { findProjectRoot } from './root.js';

export class EnvFileMissingError extends Error {}

/**
 * Read root .env and copy its keys into `env` (default: process.env).
 * Keys already present in `env` win, so real process settings are not overwritten.
 * Only key names are returned; values are never logged here.
 */
export function loadEnv({ rootDir, file = '.env', env = process.env } = {}) {
  const root = rootDir ? resolve(rootDir) : findProjectRoot();
  const envPath = join(root, file);

  if (!existsSync(envPath)) {
    throw new EnvFileMissingError(
      `Missing ${envPath}. Copy .env.example to .env and fill the values first.`,
    );
  }

  const parsed = parseEnvFile(readFileSync(envPath, 'utf8'));
  const loaded = [];

  for (const [key, value] of Object.entries(parsed)) {
    if (Object.prototype.hasOwnProperty.call(env, key)) continue;
    env[key] = value;
    loaded.push(key);
  }

  return { rootDir: root, envPath, loaded };
}

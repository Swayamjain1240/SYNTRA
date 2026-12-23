// Shared PostgreSQL pool factory. Bounded connections and statement timeout.

import pg from 'pg';
import { resolveDatabaseUrl } from './url.js';

const DEFAULTS = {
  application_name: 'syntra',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  statement_timeout: 15000,
};

export function createPool({ env = process.env, target = 'local', PoolClass = pg.Pool } = {}) {
  const connectionString = resolveDatabaseUrl(env, { target });
  return new PoolClass({ connectionString, ...DEFAULTS });
}

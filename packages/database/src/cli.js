#!/usr/bin/env node
// SYNTRA database CLI: migrate | status | ping. Reads the root .env; never prints secrets.

import { loadEnv } from '@syntra/shared-config';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPool } from './pool.js';
import { getStatus, runMigrations } from './migrations.js';
import { describeDatabaseUrl } from './url.js';

const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../infrastructure/database/migrations',
);

function usage() {
  console.log('Usage: node src/cli.js <migrate|status|ping> [--container]');
}

async function main(argv) {
  const command = argv[0];
  const target = argv.includes('--container') ? 'container' : 'local';
  if (!['migrate', 'status', 'ping'].includes(command)) {
    usage();
    return 2;
  }

  loadEnv();
  const pool = createPool({ env: process.env, target });
  try {
    const info = describeDatabaseUrl(pool.options.connectionString);
    if (info) console.log(`db: ${info.user}@${info.host}:${info.port}/${info.database}`);

    if (command === 'ping') {
      const res = await pool.query('SELECT 1 AS ok');
      const ok = res.rows[0]?.ok === 1;
      console.log(ok ? 'db: ping ok' : 'db: ping failed');
      return ok ? 0 : 1;
    }

    if (command === 'status') {
      const status = await getStatus(pool, { dir: MIGRATIONS_DIR });
      for (const row of status.applied) console.log(`applied ${row.version} ${row.name}`);
      for (const file of status.pending) console.log(`pending ${file.version} ${file.name}`);
      for (const d of status.drift) console.log(`DRIFT ${d.version} ${d.name}`);
      console.log(
        `db: ${status.applied.length} applied, ${status.pending.length} pending, ${status.drift.length} drift`,
      );
      return status.drift.length > 0 ? 1 : 0;
    }

    const result = await runMigrations(pool, {
      dir: MIGRATIONS_DIR,
      log: (line) => console.log(line),
    });
    console.log(`db: ${result.applied.length} applied, ${result.alreadyApplied} already applied`);
    return 0;
  } finally {
    await pool.end();
  }
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code ?? 0;
  })
  .catch((err) => {
    // Print the message only. Never print config objects or URLs here.
    console.error(`db: ${err instanceof Error ? err.message : 'unknown error'}`);
    process.exitCode = 1;
  });

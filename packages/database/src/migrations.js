// Forward-only SQL migration runner for SYNTRA PostgreSQL.
// Applied files are checksummed so a changed history fails closed.

import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export class MigrationError extends Error {}

const FILE_RE = /^(\d{4})_([a-z0-9]+(?:_[a-z0-9]+)*)\.sql$/;
const LOCK_ID = 794001001; // Fixed application lock key for schema migrations.

const CREATE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version text PRIMARY KEY,
  name text NOT NULL,
  checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
)`;

export function parseMigrationName(filename) {
  const match = FILE_RE.exec(filename);
  if (!match) {
    throw new MigrationError(
      `Invalid migration filename: ${filename} (expected NNNN_short_name.sql)`,
    );
  }
  return { version: match[1], name: filename };
}

export function checksumSql(sql) {
  // Normalize CRLF so checksums stay stable on Windows and Linux.
  return createHash('sha256').update(sql.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
}

export async function loadMigrations(dir) {
  const names = (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort();
  if (names.length === 0) throw new MigrationError(`No .sql migrations found in ${dir}`);

  const seen = new Map();
  const files = [];
  for (const name of names) {
    const { version } = parseMigrationName(name);
    if (seen.has(version)) {
      throw new MigrationError(`Duplicate migration version ${version}: ${seen.get(version)} and ${name}`);
    }
    seen.set(version, name);
    const sql = await readFile(join(dir, name), 'utf8');
    if (sql.trim() === '') throw new MigrationError(`Migration ${name} is empty`);
    files.push({ version, name, sql, checksum: checksumSql(sql) });
  }
  return files.sort((a, b) => a.version.localeCompare(b.version));
}

/** Compare files on disk with rows recorded in schema_migrations. */
export function planMigrations(files, applied) {
  const appliedByVersion = new Map(applied.map((row) => [row.version, row]));
  const drift = [];
  const pending = [];
  for (const file of files) {
    const prev = appliedByVersion.get(file.version);
    if (!prev) pending.push(file);
    else if (prev.checksum !== file.checksum) drift.push({ version: file.version, name: file.name });
  }
  return { pending, drift };
}

/** Apply pending migrations in version order, each in one transaction. */
export async function runMigrations(source, { dir, log = () => {} } = {}) {
  if (!source || typeof source.query !== 'function') {
    throw new MigrationError('A database client or pool is required');
  }
  const isPool = typeof source.connect === 'function';
  const client = isPool ? await source.connect() : source;

  try {
    const files = await loadMigrations(dir);
    await client.query('SELECT pg_advisory_lock($1::bigint)', [LOCK_ID]);
    try {
      await client.query(CREATE_TABLE_SQL);
      const rows = await client.query(
        'SELECT version, checksum FROM schema_migrations ORDER BY version',
      );
      const { pending, drift } = planMigrations(files, rows.rows);
      if (drift.length > 0) {
        throw new MigrationError(
          `Applied migration changed on disk: ${drift.map((d) => d.name).join(', ')}. Add a new migration instead.`,
        );
      }

      const applied = [];
      for (const file of pending) {
        await client.query('BEGIN');
        try {
          await client.query(file.sql);
          await client.query(
            'INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)',
            [file.version, file.name, file.checksum],
          );
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK');
          throw new MigrationError(`Migration ${file.name} failed: ${err.message}`);
        }
        applied.push(file.name);
        log(`applied ${file.name}`);
      }
      return { applied, alreadyApplied: files.length - pending.length };
    } finally {
      await client.query('SELECT pg_advisory_unlock($1::bigint)', [LOCK_ID]);
    }
  } finally {
    if (isPool) client.release();
  }
}

/** Read-only migration state for status output. */
export async function getStatus(client, { dir } = {}) {
  const files = await loadMigrations(dir);
  const reg = await client.query("SELECT to_regclass('public.schema_migrations') AS reg");
  const applied = reg.rows[0]?.reg
    ? (await client.query(
        'SELECT version, name, checksum, applied_at FROM schema_migrations ORDER BY version',
      )).rows
    : [];
  const { pending, drift } = planMigrations(files, applied);
  return { files, applied, pending, drift };
}

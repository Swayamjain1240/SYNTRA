import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  checksumSql,
  getStatus,
  loadMigrations,
  parseMigrationName,
  planMigrations,
  runMigrations,
  MigrationError,
} from '../src/migrations.js';

async function withMigrations(files, fn) {
  const dir = await mkdtemp(join(tmpdir(), 'syntra-migrations-'));
  try {
    for (const [name, sql] of Object.entries(files)) await writeFile(join(dir, name), sql);
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function fakeClient({ applied = [], failOn = null } = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.startsWith('SELECT version, checksum FROM schema_migrations')) {
        return { rows: applied };
      }
      if (sql.startsWith('SELECT to_regclass')) return { rows: [{ reg: 'schema_migrations' }] };
      if (sql.startsWith('SELECT version, name, checksum')) return { rows: applied };
      if (failOn && sql.includes(failOn)) throw new Error('simulated failure');
      return { rows: [] };
    },
  };
}

test('parseMigrationName accepts valid names and rejects bad ones', () => {
  assert.deepEqual(parseMigrationName('0001_control_plane_foundation.sql'), {
    version: '0001',
    name: '0001_control_plane_foundation.sql',
  });
  for (const bad of ['1_short.sql', '0001-bad.sql', '0001_UPPER.sql', '0001.sql', 'notes.txt']) {
    assert.throws(() => parseMigrationName(bad), MigrationError);
  }
});

test('checksum is stable across CRLF and LF line endings', () => {
  assert.equal(checksumSql('SELECT 1;\n'), checksumSql('SELECT 1;\r\n'));
  assert.notEqual(checksumSql('SELECT 1;'), checksumSql('SELECT 2;'));
});

test('loadMigrations sorts by version and rejects duplicates, empty and missing files', async () => {
  await withMigrations(
    {
      '0002_second.sql': 'SELECT 2;',
      '0001_first.sql': 'SELECT 1;',
    },
    async (dir) => {
      const files = await loadMigrations(dir);
      assert.deepEqual(files.map((f) => f.version), ['0001', '0002']);
    },
  );
  await withMigrations(
    { '0001_a.sql': 'SELECT 1;', '0001_b.sql': 'SELECT 2;' },
    async (dir) => {
      await assert.rejects(() => loadMigrations(dir), /Duplicate migration version 0001/);
    },
  );
  await withMigrations({ '0001_empty.sql': '   \n' }, async (dir) => {
    await assert.rejects(() => loadMigrations(dir), /is empty/);
  });
  const empty = await mkdtemp(join(tmpdir(), 'syntra-migrations-empty-'));
  try {
    await assert.rejects(() => loadMigrations(empty), /No \.sql migrations found/);
  } finally {
    await rm(empty, { recursive: true, force: true });
  }
});

test('planMigrations reports pending files and checksum drift', async () => {
  await withMigrations(
    { '0001_first.sql': 'SELECT 1;', '0002_second.sql': 'SELECT 2;' },
    async (dir) => {
      const files = await loadMigrations(dir);
      const result = planMigrations(files, [
        { version: '0001', checksum: 'stale-checksum' },
      ]);
      assert.deepEqual(result.pending.map((f) => f.version), ['0002']);
      assert.deepEqual(result.drift.map((d) => d.version), ['0001']);
    },
  );
});

test('runMigrations applies only pending files, in order, with lock and transactions', async () => {
  await withMigrations(
    { '0001_first.sql': 'SELECT 1;', '0002_second.sql': 'SELECT 2;' },
    async (dir) => {
      const files = await loadMigrations(dir);
      const client = fakeClient({ applied: [{ version: '0001', checksum: files[0].checksum }] });
      const result = await runMigrations(client, { dir });
      assert.deepEqual(result, { applied: ['0002_second.sql'], alreadyApplied: 1 });
      const sqls = client.calls.map((c) => c.sql);
      assert.equal(sqls[0], 'SELECT pg_advisory_lock($1::bigint)');
      assert.equal(sqls[sqls.length - 1], 'SELECT pg_advisory_unlock($1::bigint)');
      assert.equal(sqls.includes('SELECT 1;'), false);
      assert.ok(sqls.includes('SELECT 2;'));
      const begin = sqls.indexOf('BEGIN');
      const commit = sqls.indexOf('COMMIT');
      assert.ok(begin > 0 && commit > begin);
    },
  );
});

test('runMigrations rolls back a failing migration, releases the lock and stops', async () => {
  await withMigrations(
    { '0001_first.sql': 'SELECT 1;', '0002_boom.sql': 'SELECT boom;', '0003_later.sql': 'SELECT 3;' },
    async (dir) => {
      const client = fakeClient({ failOn: 'SELECT boom;' });
      await assert.rejects(() => runMigrations(client, { dir }), /Migration 0002_boom.sql failed/);
      const sqls = client.calls.map((c) => c.sql);
      assert.ok(sqls.includes('ROLLBACK'));
      assert.equal(sqls.includes('SELECT 3;'), false);
      assert.equal(sqls[sqls.length - 1], 'SELECT pg_advisory_unlock($1::bigint)');
    },
  );
});

test('runMigrations fails closed when an applied migration changed on disk', async () => {
  await withMigrations({ '0001_first.sql': 'SELECT 1;' }, async (dir) => {
    const client = fakeClient({ applied: [{ version: '0001', checksum: 'different' }] });
    await assert.rejects(() => runMigrations(client, { dir }), /changed on disk/);
    assert.equal(client.calls.some((c) => c.sql === 'BEGIN'), false);
    assert.equal(client.calls[client.calls.length - 1].sql, 'SELECT pg_advisory_unlock($1::bigint)');
  });
});

test('getStatus lists applied and pending migrations', async () => {
  await withMigrations(
    { '0001_first.sql': 'SELECT 1;', '0002_second.sql': 'SELECT 2;' },
    async (dir) => {
      const files = await loadMigrations(dir);
      const client = fakeClient({
        applied: [{ version: '0001', name: files[0].name, checksum: files[0].checksum }],
      });
      const status = await getStatus(client, { dir });
      assert.equal(status.applied.length, 1);
      assert.deepEqual(status.pending.map((f) => f.version), ['0002']);
      assert.equal(status.drift.length, 0);
    },
  );
});

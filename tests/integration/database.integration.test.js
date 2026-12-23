// Integration test for the local PostgreSQL database (CORE-03).
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:db
// Test rows are written in one transaction and rolled back. No data is left behind.

import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from '@syntra/shared-config';
import { createPool, runMigrations } from '@syntra/database';

const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);

test('local database applies migrations and enforces schema rules', async () => {
  loadEnv();
  const pool = createPool({ env: process.env, target: 'local' });
  try {
    const first = await runMigrations(pool, { dir: MIGRATIONS_DIR });
    const second = await runMigrations(pool, { dir: MIGRATIONS_DIR });
    assert.deepEqual(second.applied, [], 'second migration run must apply nothing');

    const tables = await pool.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name`,
    );
    const names = tables.rows.map((r) => r.table_name);
    for (const expected of [
      'audit_events',
      'schema_migrations',
      'users',
      'workspace_members',
      'workspaces',
    ]) {
      assert.ok(names.includes(expected), `missing table ${expected}`);
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ws = await client.query(
        "INSERT INTO workspaces (name, slug) VALUES ('Integration Test', 'integration-test') RETURNING id",
      );
      const workspaceId = ws.rows[0].id;
      const user = await client.query(
        "INSERT INTO users (email) VALUES ('integration@example.test') RETURNING id",
      );
      const userId = user.rows[0].id;
      await client.query(
        "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')",
        [workspaceId, userId],
      );
      const audit = await client.query(
        `INSERT INTO audit_events (workspace_id, actor_user_id, action, division, metadata)
         VALUES ($1, $2, 'integration.test', 'core', '{"source":"test"}'::jsonb) RETURNING id`,
        [workspaceId, userId],
      );

      const joined = await client.query(
        `SELECT w.slug, u.email, m.role FROM workspace_members m
         JOIN workspaces w ON w.id = m.workspace_id
         JOIN users u ON u.id = m.user_id
         WHERE w.id = $1`,
        [workspaceId],
      );
      assert.equal(joined.rows[0].email, 'integration@example.test');

      await client.query('SAVEPOINT before_audit_update');
      await assert.rejects(
        () => client.query("UPDATE audit_events SET action = 'tamper' WHERE id = $1", [audit.rows[0].id]),
        /append-only/,
        'audit_events must reject updates',
      );
      await client.query('ROLLBACK TO SAVEPOINT before_audit_update');
      await client.query('SAVEPOINT before_workspace_delete');
      await assert.rejects(
        () => client.query('DELETE FROM workspaces WHERE id = $1', [workspaceId]),
        (err) => err.code === '23503',
        'workspaces with audit history must not be deleted',
      );
      await client.query('ROLLBACK TO SAVEPOINT before_workspace_delete');
      await client.query('ROLLBACK');

      const leftover = await pool.query(
        'SELECT count(*)::int AS n FROM workspaces WHERE slug = $1',
        ['integration-test'],
      );
      assert.equal(leftover.rows[0].n, 0);
      assert.ok(first.applied.length + first.alreadyApplied > 0);
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
});

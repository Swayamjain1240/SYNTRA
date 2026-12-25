// Transaction for creating a Command Center request with idempotent replay (CORE-10).

import { checkActor, rollback } from './store-utils.js';

export async function createCommandTx(pool, { workspaceId, actorId, command }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkActor(
      client,
      workspaceId,
      actorId,
      'commands.manage',
      command.classification.divisions,
    );
    if (!actor.ok) {
      await rollback(client);
      return { status: actor.status };
    }
    if (command.idempotencyKey) {
      const existing = await client.query(
        'SELECT * FROM command_requests WHERE workspace_id = $1 AND idempotency_key = $2',
        [workspaceId, command.idempotencyKey],
      );
      if (existing.rowCount) {
        await rollback(client);
        return { status: 'replay', command: existing.rows[0] };
      }
    }
    const res = await client.query(
      `INSERT INTO command_requests
         (workspace_id, title, objective, classification, idempotency_key,
          correlation_id, created_by_user_id)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)
       RETURNING *`,
      [
        workspaceId,
        command.title,
        command.objective,
        JSON.stringify(command.classification),
        command.idempotencyKey,
        command.correlationId,
        actorId,
      ],
    );
    await client.query('COMMIT');
    return { status: 'created', command: res.rows[0] };
  } catch (err) {
    await rollback(client);
    if (err && err.code === '23505' && command.idempotencyKey) {
      const existing = await pool.query(
        'SELECT * FROM command_requests WHERE workspace_id = $1 AND idempotency_key = $2',
        [workspaceId, command.idempotencyKey],
      );
      if (existing.rowCount) return { status: 'replay', command: existing.rows[0] };
    }
    throw err;
  } finally {
    client.release();
  }
}

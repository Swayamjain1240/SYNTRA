// PostgreSQL persistence and transactions for Command Center requests, approvals and linked workflows (CORE-10).

import { hasPermission, canManageDivision } from '../workspaces/permissions.js';
import { planWorkflowTasks, PlanError } from '../workflows/planner.js';
import { buildAegisObjective } from './classifier.js';

async function rollback(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback errors; the caller gets the original status or error.
  }
}

async function checkActor(client, workspaceId, actorId, permission, divisions = []) {
  const ws = await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [workspaceId]);
  if (!ws.rowCount) return { ok: false, status: 'workspace_not_found' };
  const actor = await client.query(
    'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
    [workspaceId, actorId],
  );
  if (!actor.rowCount) return { ok: false, status: 'not_member' };
  const role = actor.rows[0].role;
  if (!hasPermission(role, permission)) return { ok: false, status: 'forbidden' };
  if (divisions.some((division) => !canManageDivision(role, division))) {
    return { ok: false, status: 'division_forbidden' };
  }
  return { ok: true, role };
}

function clip(value, max) {
  const text = typeof value === 'string' ? value : '';
  return text.length > max ? text.slice(0, max) : text;
}

async function insertCheckpoint(client, workspaceId, workflowId, label, state) {
  const seq = await client.query(
    'SELECT COALESCE(MAX(sequence), 0) + 1 AS next FROM workflow_checkpoints WHERE workflow_id = $1',
    [workflowId],
  );
  await client.query(
    `INSERT INTO workflow_checkpoints (workspace_id, workflow_id, sequence, label, state)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [workspaceId, workflowId, seq.rows[0].next, label, JSON.stringify(state)],
  );
}

export function createCommandStore(pool) {
  return {
    async getMembership(workspaceId, userId) {
      const res = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, userId],
      );
      return res.rows[0]?.role ?? null;
    },

    async getCommandBase({ workspaceId, commandId }) {
      const res = await pool.query(
        'SELECT * FROM command_requests WHERE workspace_id = $1 AND id = $2',
        [workspaceId, commandId],
      );
      return res.rows[0] ?? null;
    },

    async listCommands({ workspaceId, status = null }) {
      const res = await pool.query(
        `SELECT * FROM command_requests
         WHERE workspace_id = $1 AND ($2::text IS NULL OR status = $2)
         ORDER BY created_at DESC, id DESC LIMIT 100`,
        [workspaceId, status],
      );
      return res.rows;
    },

    async getCommandDetail({ workspaceId, commandId }) {
      const commandRes = await pool.query(
        'SELECT * FROM command_requests WHERE workspace_id = $1 AND id = $2',
        [workspaceId, commandId],
      );
      if (!commandRes.rowCount) return null;
      const [approvals, workflows, tasks] = await Promise.all([
        pool.query(
          `SELECT * FROM command_approvals
           WHERE workspace_id = $1 AND command_id = $2
           ORDER BY CASE gate WHEN 'command_plan' THEN 0 WHEN 'aegis_handoff' THEN 1 ELSE 2 END, created_at, id`,
          [workspaceId, commandId],
        ),
        pool.query(
          `SELECT w.* FROM command_workflows cw
           JOIN workflows w ON w.workspace_id = cw.workspace_id AND w.id = cw.workflow_id
           WHERE cw.workspace_id = $1 AND cw.command_id = $2
           ORDER BY CASE w.division WHEN 'genesis' THEN 0 ELSE 1 END`,
          [workspaceId, commandId],
        ),
        pool.query(
          `SELECT t.id, t.workflow_id, t.task_key, t.position, t.title, t.status,
                  t.result_summary, w.division
           FROM workflow_tasks t
           JOIN workflows w ON w.workspace_id = t.workspace_id AND w.id = t.workflow_id
           JOIN command_workflows cw ON cw.workspace_id = t.workspace_id AND cw.workflow_id = t.workflow_id
           WHERE cw.workspace_id = $1 AND cw.command_id = $2
           ORDER BY CASE w.division WHEN 'genesis' THEN 0 ELSE 1 END, t.position, t.id`,
          [workspaceId, commandId],
        ),
      ]);
      return {
        command: commandRes.rows[0],
        approvals: approvals.rows,
        workflows: workflows.rows,
        tasks: tasks.rows,
      };
    },

    async finishCommand({ workspaceId, commandId, status, errorCode = null, errorMessage = null }) {
      const res = await pool.query(
        `UPDATE command_requests
         SET status = $3, error_code = $4, error_message = $5, finished_at = now()
         WHERE workspace_id = $1 AND id = $2 AND status = 'RUNNING'
         RETURNING *`,
        [workspaceId, commandId, status, errorCode, errorMessage],
      );
      return res.rows[0] ?? null;
    },

    async createCommand({ workspaceId, actorId, command }) {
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
    },

    async planCommand({ workspaceId, commandId, actorId, handoff }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const cmdRes = await client.query(
          'SELECT * FROM command_requests WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
          [workspaceId, commandId],
        );
        if (!cmdRes.rowCount) {
          await rollback(client);
          return { status: 'command_not_found' };
        }
        const command = cmdRes.rows[0];
        const divisions = command.classification?.divisions ?? [];
        const actor = await checkActor(client, workspaceId, actorId, 'commands.manage', divisions);
        if (!actor.ok) {
          await rollback(client);
          return { status: actor.status };
        }
        if (command.status !== 'DRAFT') {
          await rollback(client);
          return { status: 'command_not_plannable' };
        }
        const existing = await client.query(
          'SELECT 1 FROM command_workflows WHERE workspace_id = $1 AND command_id = $2 LIMIT 1',
          [workspaceId, commandId],
        );
        if (existing.rowCount) {
          await rollback(client);
          return { status: 'command_not_plannable' };
        }
        const gates = [];
        const taskCounts = {};
        for (const division of divisions) {
          const objective = division === 'aegis' ? buildAegisObjective(handoff) : command.objective;
          const agentsRes = await client.query(
            `SELECT a.id, a.created_at, v.capabilities
             FROM agents a
             JOIN LATERAL (
               SELECT capabilities FROM agent_versions
               WHERE workspace_id = a.workspace_id AND agent_id = a.id
               ORDER BY created_at DESC, id DESC LIMIT 1
             ) v ON true
             WHERE a.workspace_id = $1 AND a.division = $2 AND a.lifecycle_state = 'active'
             ORDER BY a.created_at, a.id`,
            [workspaceId, division],
          );
          let planned;
          try {
            planned = planWorkflowTasks({}, { division, objective }, agentsRes.rows);
          } catch (err) {
            await rollback(client);
            if (err instanceof PlanError) return { status: err.code };
            throw err;
          }
          const wfRes = await client.query(
            `INSERT INTO workflows
               (workspace_id, division, title, objective, idempotency_key, correlation_id,
                max_parallel_tasks, created_by_user_id)
             VALUES ($1, $2, $3, $4, $5, $6, 4, $7)
             RETURNING id`,
            [
              workspaceId,
              division,
              clip(command.title, 160),
              objective,
              `cmd:${commandId}:${division}`,
              command.correlation_id,
              actorId,
            ],
          );
          const workflowId = wfRes.rows[0].id;
          const idByKey = new Map();
          for (let index = 0; index < planned.tasks.length; index += 1) {
            const task = planned.tasks[index];
            const inserted = await client.query(
              `INSERT INTO workflow_tasks
                 (workspace_id, workflow_id, task_key, position, title, objective,
                  capability, agent_id, max_attempts)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
               RETURNING id`,
              [
                workspaceId,
                workflowId,
                task.key,
                index,
                task.title,
                task.objective,
                task.capability,
                task.agentId,
                task.maxAttempts,
              ],
            );
            idByKey.set(task.key, inserted.rows[0].id);
          }
          for (const task of planned.tasks) {
            for (const depKey of task.dependsOn) {
              await client.query(
                `INSERT INTO workflow_task_dependencies
                   (workspace_id, workflow_id, task_id, depends_on_task_id)
                 VALUES ($1, $2, $3, $4)`,
                [workspaceId, workflowId, idByKey.get(task.key), idByKey.get(depKey)],
              );
            }
          }
          await client.query(
            "UPDATE workflows SET status = 'PLANNED' WHERE workspace_id = $1 AND id = $2",
            [workspaceId, workflowId],
          );
          await client.query(
            `INSERT INTO workflow_checkpoints (workspace_id, workflow_id, sequence, label, state)
             VALUES ($1, $2, 1, 'planned', $3::jsonb)`,
            [
              workspaceId,
              workflowId,
              JSON.stringify({
                workflowStatus: 'PLANNED',
                tasks: planned.tasks.map((task) => ({
                  taskKey: task.key,
                  status: 'PENDING',
                  attempts: 0,
                })),
              }),
            ],
          );
          await client.query(
            `INSERT INTO command_workflows (workspace_id, command_id, division, workflow_id)
             VALUES ($1, $2, $3, $4)`,
            [workspaceId, commandId, division, workflowId],
          );
          taskCounts[division] = planned.tasks.length;
        }
        await client.query(
          `INSERT INTO command_approvals
             (workspace_id, command_id, gate, scope, requested_by_user_id)
           VALUES ($1, $2, 'command_plan', $3::jsonb, $4)`,
          [
            workspaceId,
            commandId,
            JSON.stringify({ divisions, taskCounts, maxParallelTasks: 4 }),
            actorId,
          ],
        );
        gates.push('command_plan');
        if (divisions.includes('aegis')) {
          await client.query(
            `INSERT INTO command_approvals
               (workspace_id, command_id, gate, scope, requested_by_user_id)
             VALUES ($1, $2, 'aegis_handoff', $3::jsonb, $4)`,
            [
              workspaceId,
              commandId,
              JSON.stringify({
                target: handoff.target,
                scope: handoff.scope,
                artifactCount: handoff.artifactRefs.length,
              }),
              actorId,
            ],
          );
          gates.push('aegis_handoff');
        }
        await client.query(
          `UPDATE command_requests
           SET status = 'AWAITING_APPROVAL', handoff = $3::jsonb
           WHERE workspace_id = $1 AND id = $2`,
          [workspaceId, commandId, JSON.stringify(handoff ?? {})],
        );
        await client.query('COMMIT');
        return { status: 'ok', gates, workflowCount: divisions.length };
      } catch (err) {
        await rollback(client);
        if (err && err.code === '23505') return { status: 'command_not_plannable' };
        throw err;
      } finally {
        client.release();
      }
    },

    async decideApproval({ workspaceId, commandId, actorId, approvalId, decision, note }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const cmdRes = await client.query(
          'SELECT * FROM command_requests WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
          [workspaceId, commandId],
        );
        if (!cmdRes.rowCount) {
          await rollback(client);
          return { status: 'command_not_found' };
        }
        const command = cmdRes.rows[0];
        const divisions = command.classification?.divisions ?? [];
        const actor = await checkActor(client, workspaceId, actorId, 'commands.manage', divisions);
        if (!actor.ok) {
          await rollback(client);
          return { status: actor.status };
        }
        if (command.status !== 'AWAITING_APPROVAL') {
          await rollback(client);
          return { status: 'command_not_awaiting_approval' };
        }
        const apprRes = await client.query(
          `SELECT * FROM command_approvals
           WHERE workspace_id = $1 AND command_id = $2 AND id = $3 FOR UPDATE`,
          [workspaceId, commandId, approvalId],
        );
        if (!apprRes.rowCount) {
          await rollback(client);
          return { status: 'approval_not_found' };
        }
        const approval = apprRes.rows[0];
        if (approval.status !== 'PENDING') {
          await rollback(client);
          return { status: 'approval_already_decided' };
        }
        const approvalStatus = decision === 'approved' ? 'APPROVED' : 'REJECTED';
        await client.query(
          `UPDATE command_approvals
           SET status = $4, decided_by_user_id = $5, decided_at = now(), decision_note = $6
           WHERE workspace_id = $1 AND command_id = $2 AND id = $3`,
          [workspaceId, commandId, approvalId, approvalStatus, actorId, note],
        );
        if (decision === 'rejected') {
          await client.query(
            `UPDATE command_approvals
             SET status = 'REJECTED', decided_by_user_id = $3, decided_at = now(),
                 decision_note = 'Command rejected.'
             WHERE workspace_id = $1 AND command_id = $2 AND status = 'PENDING'`,
            [workspaceId, commandId, actorId],
          );
          const wfs = await client.query(
            'SELECT workflow_id FROM command_workflows WHERE workspace_id = $1 AND command_id = $2',
            [workspaceId, commandId],
          );
          for (const row of wfs.rows) {
            await client.query(
              `UPDATE workflow_tasks
               SET status = 'CANCELLED', error_code = COALESCE(error_code, 'approval_rejected'),
                   error_message = COALESCE(error_message, 'Plan rejected by reviewer.'),
                   finished_at = now(), ready_at = NULL
               WHERE workspace_id = $1 AND workflow_id = $2
                 AND status NOT IN ('SUCCEEDED', 'FAILED', 'CANCELLED')`,
              [workspaceId, row.workflow_id],
            );
            await client.query(
              `UPDATE workflows
               SET status = 'CANCELLED', error_code = 'approval_rejected',
                   error_message = 'Plan rejected by reviewer.', finished_at = now()
               WHERE workspace_id = $1 AND id = $2`,
              [workspaceId, row.workflow_id],
            );
            await insertCheckpoint(client, workspaceId, row.workflow_id, 'approval_rejected', {
              workflowStatus: 'CANCELLED',
            });
          }
          await client.query(
            `UPDATE command_requests
             SET status = 'CANCELLED', error_code = 'approval_rejected',
                 error_message = 'Plan rejected by reviewer.', finished_at = now()
             WHERE workspace_id = $1 AND id = $2`,
            [workspaceId, commandId],
          );
          await client.query('COMMIT');
          return {
            status: 'ok',
            gate: approval.gate,
            decision: approvalStatus,
            commandStatus: 'CANCELLED',
            started: false,
            workflowCount: wfs.rowCount,
          };
        }
        const pending = await client.query(
          `SELECT count(*)::int AS n FROM command_approvals
           WHERE workspace_id = $1 AND command_id = $2 AND status = 'PENDING'`,
          [workspaceId, commandId],
        );
        if (pending.rows[0].n > 0) {
          await client.query('COMMIT');
          return {
            status: 'ok',
            gate: approval.gate,
            decision: approvalStatus,
            commandStatus: 'AWAITING_APPROVAL',
            started: false,
            workflowCount: 0,
          };
        }
        const wfs = await client.query(
          'SELECT workflow_id, division FROM command_workflows WHERE workspace_id = $1 AND command_id = $2',
          [workspaceId, commandId],
        );
        for (const row of wfs.rows) {
          await client.query(
            `UPDATE workflows
             SET status = 'RUNNING', started_at = COALESCE(started_at, now())
             WHERE workspace_id = $1 AND id = $2`,
            [workspaceId, row.workflow_id],
          );
          await client.query(
            `UPDATE workflow_tasks t
             SET status = 'READY', ready_at = now()
             WHERE t.workspace_id = $1 AND t.workflow_id = $2 AND t.status = 'PENDING'
               AND NOT EXISTS (
                 SELECT 1 FROM workflow_task_dependencies d
                 WHERE d.workspace_id = t.workspace_id AND d.task_id = t.id
               )`,
            [workspaceId, row.workflow_id],
          );
          const taskRows = await client.query(
            `SELECT task_key, status, attempt_count FROM workflow_tasks
             WHERE workspace_id = $1 AND workflow_id = $2 ORDER BY position, id`,
            [workspaceId, row.workflow_id],
          );
          await insertCheckpoint(client, workspaceId, row.workflow_id, 'started', {
            workflowStatus: 'RUNNING',
            tasks: taskRows.rows.map((task) => ({
              taskKey: task.task_key,
              status: task.status,
              attempts: task.attempt_count,
            })),
          });
          await client.query(
            `INSERT INTO background_jobs
               (workspace_id, queue, job_type, payload, max_attempts, correlation_id)
             VALUES ($1, $2, 'workflow.tick', $3::jsonb, 3, $4)`,
            [
              workspaceId,
              row.division,
              JSON.stringify({ workflowId: row.workflow_id }),
              command.correlation_id,
            ],
          );
        }
        await client.query(
          `UPDATE command_requests
           SET status = 'RUNNING', started_at = COALESCE(started_at, now())
           WHERE workspace_id = $1 AND id = $2`,
          [workspaceId, commandId],
        );
        await client.query('COMMIT');
        return {
          status: 'ok',
          gate: approval.gate,
          decision: approvalStatus,
          commandStatus: 'RUNNING',
          started: true,
          workflowCount: wfs.rowCount,
        };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },

    async audit({
      actorUserId = null,
      workspaceId = null,
      action,
      resourceType = null,
      resourceId = null,
      outcome = 'ok',
      division = 'core',
      metadata = {},
    }) {
      await pool.query(
        `INSERT INTO audit_events
           (workspace_id, actor_user_id, action, resource_type, resource_id, outcome, division, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
        [
          workspaceId,
          actorUserId,
          action,
          resourceType,
          resourceId,
          outcome,
          division,
          JSON.stringify(metadata),
        ],
      );
    },
  };
}

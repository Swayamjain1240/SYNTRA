// PostgreSQL persistence and transactions for workflows, tasks, approvals and checkpoints (CORE-09).

import { hasPermission, canManageDivision } from '../workspaces/permissions.js';
import { loadApprovedGenesis } from './genesis-gate.js';
import { loadAegisGate } from './aegis-gate.js';

async function rollback(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback errors; the caller gets the original status or error.
  }
}

async function checkActor(client, workspaceId, actorId, permission, division = null) {
  const ws = await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [workspaceId]);
  if (!ws.rowCount) return { ok: false, status: 'workspace_not_found' };
  const actor = await client.query(
    'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
    [workspaceId, actorId],
  );
  if (!actor.rowCount) return { ok: false, status: 'not_member' };
  const role = actor.rows[0].role;
  if (!hasPermission(role, permission)) return { ok: false, status: 'forbidden' };
  if (division && !canManageDivision(role, division)) return { ok: false, status: 'division_forbidden' };
  return { ok: true, role };
}

async function insertCheckpoint(client, workflow, label, state) {
  const seq = await client.query(
    'SELECT COALESCE(MAX(sequence), 0) + 1 AS next FROM workflow_checkpoints WHERE workflow_id = $1',
    [workflow.id],
  );
  await client.query(
    `INSERT INTO workflow_checkpoints (workspace_id, workflow_id, sequence, label, state)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [workflow.workspace_id, workflow.id, seq.rows[0].next, label, JSON.stringify(state)],
  );
}

async function enqueueTick(client, workflow, runAt = null) {
  await client.query(
    `INSERT INTO background_jobs
       (workspace_id, queue, job_type, payload, max_attempts, correlation_id, run_at)
     VALUES ($1, $2, 'workflow.tick', $3::jsonb, 3, $4, COALESCE($5::timestamptz, now()))`,
    [
      workflow.workspace_id,
      workflow.division,
      JSON.stringify({ workflowId: workflow.id }),
      workflow.correlation_id,
      runAt,
    ],
  );
}

async function promoteRoots(client, workflow) {
  await client.query(
    `UPDATE workflow_tasks t
     SET status = 'READY', ready_at = now()
     WHERE t.workspace_id = $1 AND t.workflow_id = $2 AND t.status = 'PENDING'
       AND NOT EXISTS (
         SELECT 1 FROM workflow_task_dependencies d
         WHERE d.workspace_id = t.workspace_id AND d.task_id = t.id
       )`,
    [workflow.workspace_id, workflow.id],
  );
}

async function taskState(client, workflow) {
  const res = await client.query(
    `SELECT task_key, status, attempt_count FROM workflow_tasks
     WHERE workspace_id = $1 AND workflow_id = $2 ORDER BY position, id`,
    [workflow.workspace_id, workflow.id],
  );
  return res.rows.map((r) => ({ taskKey: r.task_key, status: r.status, attempts: r.attempt_count }));
}

export function createWorkflowStore(pool) {
  return {
    async getMembership(workspaceId, userId) {
      const res = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, userId],
      );
      return res.rows[0]?.role ?? null;
    },

    async getWorkflowBase({ workspaceId, workflowId }) {
      const res = await pool.query(
        'SELECT * FROM workflows WHERE workspace_id = $1 AND id = $2',
        [workspaceId, workflowId],
      );
      return res.rows[0] ?? null;
    },

    async getGenesisGate({ workspaceId, projectId }) {
      return loadApprovedGenesis({ db: pool, workspaceId, projectId });
    },

    async getAegisGate({ workspaceId, investigationId }) {
      return loadAegisGate({ db: pool, workspaceId, investigationId });
    },

    async listWorkflows({ workspaceId, divisions, status = null }) {
      const res = await pool.query(
        `SELECT * FROM workflows
         WHERE workspace_id = $1 AND division = ANY($2::text[])
           AND ($3::text IS NULL OR status = $3)
         ORDER BY created_at DESC, id DESC LIMIT 100`,
        [workspaceId, divisions, status],
      );
      return res.rows;
    },

    async getWorkflowDetail({ workspaceId, workflowId }) {
      const wf = await pool.query('SELECT * FROM workflows WHERE workspace_id = $1 AND id = $2', [
        workspaceId,
        workflowId,
      ]);
      if (!wf.rowCount) return null;
      const [tasks, deps, approvals, checkpoints] = await Promise.all([
        pool.query(
          `SELECT * FROM workflow_tasks
           WHERE workspace_id = $1 AND workflow_id = $2 ORDER BY position, id`,
          [workspaceId, workflowId],
        ),
        pool.query(
          `SELECT d.task_id, dep.task_key AS depends_on_key
           FROM workflow_task_dependencies d
           JOIN workflow_tasks dep ON dep.id = d.depends_on_task_id
           WHERE d.workspace_id = $1 AND d.workflow_id = $2
           ORDER BY dep.position, dep.id`,
          [workspaceId, workflowId],
        ),
        pool.query(
          `SELECT * FROM workflow_approvals
           WHERE workspace_id = $1 AND workflow_id = $2 ORDER BY created_at, id`,
          [workspaceId, workflowId],
        ),
        pool.query(
          `SELECT * FROM workflow_checkpoints
           WHERE workspace_id = $1 AND workflow_id = $2 ORDER BY sequence LIMIT 100`,
          [workspaceId, workflowId],
        ),
      ]);
      return {
        workflow: wf.rows[0],
        tasks: tasks.rows,
        dependencies: deps.rows,
        approvals: approvals.rows,
        checkpoints: checkpoints.rows,
      };
    },

    async listActiveAgents({ workspaceId, division }) {
      const res = await pool.query(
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
      return res.rows;
    },

    async getTaskByRun({ runId, workspaceId }) {
      const res = await pool.query(
        `SELECT id, workflow_id FROM workflow_tasks
         WHERE workspace_id = $1 AND run_id = $2 LIMIT 1`,
        [workspaceId, runId],
      );
      return res.rows[0] ?? null;
    },

    async createWorkflow({ workspaceId, actorId, workflow }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const actor = await checkActor(client, workspaceId, actorId, 'workflows.manage', workflow.division);
        if (!actor.ok) {
          await rollback(client);
          return { status: actor.status };
        }
        if (workflow.idempotencyKey) {
          const existing = await client.query(
            'SELECT * FROM workflows WHERE workspace_id = $1 AND idempotency_key = $2',
            [workspaceId, workflow.idempotencyKey],
          );
          if (existing.rowCount) {
            await rollback(client);
            return { status: 'replay', workflow: existing.rows[0] };
          }
        }
        if (workflow.projectId) {
          const project = await client.query(
            'SELECT id, status FROM genesis_projects WHERE workspace_id = $1 AND id = $2',
            [workspaceId, workflow.projectId],
          );
          if (!project.rowCount) {
            await rollback(client);
            return { status: 'project_not_found' };
          }
          if (project.rows[0].status !== 'ACTIVE') {
            await rollback(client);
            return { status: 'project_not_active' };
          }
        }
        if (workflow.investigationId) {
          const investigation = await client.query(
            'SELECT id, status FROM aegis_investigations WHERE workspace_id = $1 AND id = $2',
            [workspaceId, workflow.investigationId],
          );
          if (!investigation.rowCount) {
            await rollback(client);
            return { status: 'investigation_not_found' };
          }
          if (investigation.rows[0].status !== 'ACTIVE') {
            await rollback(client);
            return { status: 'investigation_not_active' };
          }
        }
        const res = await client.query(
          `INSERT INTO workflows
             (workspace_id, division, title, objective, idempotency_key, correlation_id,
              max_parallel_tasks, created_by_user_id, project_id, investigation_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           RETURNING *`,
          [
            workspaceId,
            workflow.division,
            workflow.title,
            workflow.objective,
            workflow.idempotencyKey,
            workflow.correlationId,
            workflow.maxParallelTasks,
            actorId,
            workflow.projectId ?? null,
            workflow.investigationId ?? null,
          ],
        );
        await client.query('COMMIT');
        return { status: 'ok', workflow: res.rows[0] };
      } catch (err) {
        await rollback(client);
        if (err && err.code === '23505' && workflow.idempotencyKey) {
          const existing = await pool.query(
            'SELECT * FROM workflows WHERE workspace_id = $1 AND idempotency_key = $2',
            [workspaceId, workflow.idempotencyKey],
          );
          if (existing.rowCount) return { status: 'replay', workflow: existing.rows[0] };
        }
        throw err;
      } finally {
        client.release();
      }
    },

    async planWorkflow({ workspaceId, workflowId, actorId, tasks, requireApproval }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const wfRes = await client.query(
          'SELECT * FROM workflows WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
          [workspaceId, workflowId],
        );
        if (!wfRes.rowCount) {
          await rollback(client);
          return { status: 'workflow_not_found' };
        }
        const workflow = wfRes.rows[0];
        const actor = await checkActor(client, workspaceId, actorId, 'workflows.manage', workflow.division);
        if (!actor.ok) {
          await rollback(client);
          return { status: actor.status };
        }
        if (workflow.status !== 'DRAFT') {
          await rollback(client);
          return { status: 'workflow_not_plannable' };
        }
        const agentIds = [...new Set(tasks.map((task) => task.agentId))];
        const active = await client.query(
          `SELECT id FROM agents
           WHERE workspace_id = $1 AND division = $2 AND lifecycle_state = 'active'
             AND id = ANY($3::uuid[])`,
          [workspaceId, workflow.division, agentIds],
        );
        const activeIds = new Set(active.rows.map((r) => r.id));
        if (agentIds.some((id) => !activeIds.has(id))) {
          await rollback(client);
          return { status: 'agent_not_eligible' };
        }
        const idByKey = new Map();
        for (let index = 0; index < tasks.length; index += 1) {
          const task = tasks[index];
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
        for (const task of tasks) {
          for (const depKey of task.dependsOn) {
            await client.query(
              `INSERT INTO workflow_task_dependencies
                 (workspace_id, workflow_id, task_id, depends_on_task_id)
               VALUES ($1, $2, $3, $4)`,
              [workspaceId, workflowId, idByKey.get(task.key), idByKey.get(depKey)],
            );
          }
        }
        let nextStatus = 'PLANNED';
        if (requireApproval) {
          nextStatus = 'AWAITING_APPROVAL';
          await client.query(
            `INSERT INTO workflow_approvals (workspace_id, workflow_id, gate, scope, requested_by_user_id)
             VALUES ($1, $2, 'plan', $3::jsonb, $4)`,
            [
              workspaceId,
              workflowId,
              JSON.stringify({
                taskCount: tasks.length,
                taskKeys: tasks.map((task) => task.key),
                maxParallelTasks: workflow.max_parallel_tasks,
              }),
              actorId,
            ],
          );
        }
        await client.query('UPDATE workflows SET status = $3 WHERE workspace_id = $1 AND id = $2', [
          workspaceId,
          workflowId,
          nextStatus,
        ]);
        await insertCheckpoint(client, workflow, 'planned', {
          workflowStatus: nextStatus,
          tasks: await taskState(client, workflow),
        });
        await client.query('COMMIT');
        return { status: 'ok', workflowStatus: nextStatus };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },

    async startWorkflow({ workspaceId, workflowId, actorId }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const wfRes = await client.query(
          'SELECT * FROM workflows WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
          [workspaceId, workflowId],
        );
        if (!wfRes.rowCount) {
          await rollback(client);
          return { status: 'workflow_not_found' };
        }
        const workflow = wfRes.rows[0];
        const actor = await checkActor(client, workspaceId, actorId, 'workflows.manage', workflow.division);
        if (!actor.ok) {
          await rollback(client);
          return { status: actor.status };
        }
        if (workflow.status !== 'PLANNED') {
          await rollback(client);
          return { status: 'workflow_not_startable' };
        }
        await client.query(
          `UPDATE workflows SET status = 'RUNNING', started_at = COALESCE(started_at, now())
           WHERE workspace_id = $1 AND id = $2`,
          [workspaceId, workflowId],
        );
        await promoteRoots(client, workflow);
        await insertCheckpoint(client, workflow, 'started', {
          workflowStatus: 'RUNNING',
          tasks: await taskState(client, workflow),
        });
        await enqueueTick(client, workflow);
        await client.query('COMMIT');
        return { status: 'ok', workflowStatus: 'RUNNING' };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },

    async decideApproval({ workspaceId, workflowId, actorId, approvalId, decision, note }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const wfRes = await client.query(
          'SELECT * FROM workflows WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
          [workspaceId, workflowId],
        );
        if (!wfRes.rowCount) {
          await rollback(client);
          return { status: 'workflow_not_found' };
        }
        const workflow = wfRes.rows[0];
        const actor = await checkActor(client, workspaceId, actorId, 'workflows.manage', workflow.division);
        if (!actor.ok) {
          await rollback(client);
          return { status: actor.status };
        }
        if (workflow.status !== 'AWAITING_APPROVAL') {
          await rollback(client);
          return { status: 'workflow_not_awaiting_approval' };
        }
        const appr = await client.query(
          `SELECT * FROM workflow_approvals
           WHERE workspace_id = $1 AND workflow_id = $2 AND id = $3 FOR UPDATE`,
          [workspaceId, workflowId, approvalId],
        );
        if (!appr.rowCount) {
          await rollback(client);
          return { status: 'approval_not_found' };
        }
        if (appr.rows[0].status !== 'PENDING') {
          await rollback(client);
          return { status: 'approval_already_decided' };
        }
        const approvalStatus = decision === 'approved' ? 'APPROVED' : 'REJECTED';
        await client.query(
          `UPDATE workflow_approvals
           SET status = $3, decided_by_user_id = $4, decided_at = now(), decision_note = $5
           WHERE workspace_id = $1 AND id = $2`,
          [workspaceId, approvalId, approvalStatus, actorId, note],
        );
        if (decision === 'approved') {
          await client.query(
            `UPDATE workflows
             SET status = 'RUNNING', started_at = COALESCE(started_at, now()),
                 error_code = NULL, error_message = NULL
             WHERE workspace_id = $1 AND id = $2`,
            [workspaceId, workflowId],
          );
          await promoteRoots(client, workflow);
          await insertCheckpoint(client, workflow, 'approval_approved', {
            workflowStatus: 'RUNNING',
            tasks: await taskState(client, workflow),
          });
          await enqueueTick(client, workflow);
        } else {
          await client.query(
            `UPDATE workflows
             SET status = 'CANCELLED', error_code = 'approval_rejected',
                 error_message = 'Plan rejected by reviewer.', finished_at = now()
             WHERE workspace_id = $1 AND id = $2`,
            [workspaceId, workflowId],
          );
          await client.query(
            `UPDATE workflow_tasks
             SET status = 'CANCELLED', error_code = 'approval_rejected',
                 error_message = 'Plan rejected by reviewer.', finished_at = now()
             WHERE workspace_id = $1 AND workflow_id = $2 AND status = 'PENDING'`,
            [workspaceId, workflowId],
          );
          await insertCheckpoint(client, workflow, 'approval_rejected', {
            workflowStatus: 'CANCELLED',
            tasks: await taskState(client, workflow),
          });
        }
        await client.query('COMMIT');
        return { status: 'ok', decision: approvalStatus };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },

    async pauseWorkflow({ workspaceId, workflowId, actorId }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const wfRes = await client.query(
          'SELECT * FROM workflows WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
          [workspaceId, workflowId],
        );
        if (!wfRes.rowCount) {
          await rollback(client);
          return { status: 'workflow_not_found' };
        }
        const workflow = wfRes.rows[0];
        const actor = await checkActor(client, workspaceId, actorId, 'workflows.manage', workflow.division);
        if (!actor.ok) {
          await rollback(client);
          return { status: actor.status };
        }
        if (workflow.status !== 'RUNNING') {
          await rollback(client);
          return { status: 'workflow_not_pausable' };
        }
        await client.query(
          "UPDATE workflows SET status = 'PAUSED' WHERE workspace_id = $1 AND id = $2",
          [workspaceId, workflowId],
        );
        await insertCheckpoint(client, workflow, 'paused', {
          workflowStatus: 'PAUSED',
          tasks: await taskState(client, workflow),
        });
        await client.query('COMMIT');
        return { status: 'ok', workflowStatus: 'PAUSED' };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },

    async resumeWorkflow({ workspaceId, workflowId, actorId }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const wfRes = await client.query(
          'SELECT * FROM workflows WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
          [workspaceId, workflowId],
        );
        if (!wfRes.rowCount) {
          await rollback(client);
          return { status: 'workflow_not_found' };
        }
        const workflow = wfRes.rows[0];
        const actor = await checkActor(client, workspaceId, actorId, 'workflows.manage', workflow.division);
        if (!actor.ok) {
          await rollback(client);
          return { status: actor.status };
        }
        if (workflow.status !== 'PAUSED') {
          await rollback(client);
          return { status: 'workflow_not_resumable' };
        }
        await client.query(
          "UPDATE workflows SET status = 'RUNNING' WHERE workspace_id = $1 AND id = $2",
          [workspaceId, workflowId],
        );
        await insertCheckpoint(client, workflow, 'resumed', {
          workflowStatus: 'RUNNING',
          tasks: await taskState(client, workflow),
        });
        await enqueueTick(client, workflow);
        await client.query('COMMIT');
        return { status: 'ok', workflowStatus: 'RUNNING' };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },

    async cancelWorkflow({ workspaceId, workflowId, actorId }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const wfRes = await client.query(
          'SELECT * FROM workflows WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
          [workspaceId, workflowId],
        );
        if (!wfRes.rowCount) {
          await rollback(client);
          return { status: 'workflow_not_found' };
        }
        const workflow = wfRes.rows[0];
        const actor = await checkActor(client, workspaceId, actorId, 'workflows.manage', workflow.division);
        if (!actor.ok) {
          await rollback(client);
          return { status: actor.status };
        }
        if (['COMPLETED', 'FAILED', 'CANCELLED'].includes(workflow.status)) {
          await rollback(client);
          return { status: 'workflow_not_cancellable' };
        }
        const runs = await client.query(
          `SELECT DISTINCT run_id FROM workflow_tasks
           WHERE workspace_id = $1 AND workflow_id = $2 AND run_id IS NOT NULL`,
          [workspaceId, workflowId],
        );
        const runIds = runs.rows.map((r) => r.run_id);
        if (runIds.length) {
          await client.query(
            `UPDATE agent_runs
             SET status = 'CANCELLED', finished_at = now()
             WHERE workspace_id = $1 AND id = ANY($2::uuid[]) AND status IN ('CREATED', 'ACTIVE')`,
            [workspaceId, runIds],
          );
          await client.query(
            `UPDATE background_jobs
             SET status = 'cancelled', lease_owner = NULL, lease_expires_at = NULL, finished_at = now()
             WHERE workspace_id = $1 AND job_type = 'agent.run'
               AND payload->>'runId' = ANY($2::text[]) AND status IN ('pending', 'running')`,
            [workspaceId, runIds],
          );
        }
        await client.query(
          `UPDATE background_jobs
           SET status = 'cancelled', finished_at = now()
           WHERE workspace_id = $1 AND job_type = 'workflow.tick'
             AND payload->>'workflowId' = $2 AND status = 'pending'`,
          [workspaceId, workflowId],
        );
        await client.query(
          `UPDATE workflow_approvals
           SET status = 'REJECTED', decided_by_user_id = $3, decided_at = now(),
               decision_note = 'Workflow cancelled.'
           WHERE workspace_id = $1 AND workflow_id = $2 AND status = 'PENDING'`,
          [workspaceId, workflowId, actorId],
        );
        await client.query(
          `UPDATE workflow_tasks
           SET status = 'CANCELLED', error_code = COALESCE(error_code, 'workflow_cancelled'),
               error_message = COALESCE(error_message, 'Workflow cancelled.'),
               finished_at = now(), ready_at = NULL
           WHERE workspace_id = $1 AND workflow_id = $2
             AND status NOT IN ('SUCCEEDED', 'FAILED', 'CANCELLED')`,
          [workspaceId, workflowId],
        );
        await client.query(
          `UPDATE workflows
           SET status = 'CANCELLED', error_code = 'workflow_cancelled',
               error_message = 'Workflow cancelled.', finished_at = now()
           WHERE workspace_id = $1 AND id = $2`,
          [workspaceId, workflowId],
        );
        await insertCheckpoint(client, workflow, 'cancelled', {
          workflowStatus: 'CANCELLED',
          tasks: await taskState(client, workflow),
        });
        await client.query('COMMIT');
        return { status: 'ok', workflowStatus: 'CANCELLED' };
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

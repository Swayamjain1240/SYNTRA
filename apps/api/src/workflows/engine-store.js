// Transactional workflow tick: reconcile runs, promote ready tasks, dispatch safe parallel work, checkpoint (CORE-09).

import { isSupportedContractVersion } from '@syntra/contracts';
import { buildAgentTask } from './task-builder.js';
import { buildTaskArtifact, buildWorkflowArtifact } from './artifact-capture.js';
import { loadApprovedGenesis } from './genesis-gate.js';
import {
  evaluateAegisGate,
  loadAegisGate,
  loadAegisInvestigationMetadata,
} from './aegis-gate.js';

const CODE_RE = /^[a-z][a-z0-9_]{1,60}$/;

async function rollback(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback errors; the caller gets the original error.
  }
}

function clip(value, max) {
  const text = typeof value === 'string' ? value : '';
  return text.length > max ? text.slice(0, max) : text;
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

async function artifactExists(client, workflow, { taskId = null, filename }) {
  const res = await client.query(
    `SELECT 1 FROM artifacts
     WHERE workspace_id = $1 AND workflow_id = $2 AND filename = $3
       AND ($4::uuid IS NULL OR task_id = $4)
     LIMIT 1`,
    [workflow.workspace_id, workflow.id, filename, taskId],
  );
  return res.rowCount > 0;
}

async function insertCapturedArtifact(client, workspaceId, artifact) {
  const res = await client.query(
    `INSERT INTO artifacts
       (workspace_id, division, kind, title, filename, media_type, description,
        size_bytes, sha256, content, workflow_id, task_id, agent_id, run_id,
        created_by_user_id, correlation_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
     RETURNING id`,
    [
      workspaceId,
      artifact.division,
      artifact.kind,
      artifact.title,
      artifact.filename,
      artifact.mediaType,
      artifact.description,
      artifact.sizeBytes,
      artifact.sha256,
      artifact.content,
      artifact.workflowId ?? null,
      artifact.taskId ?? null,
      artifact.agentId ?? null,
      artifact.runId ?? null,
      artifact.createdByUserId ?? null,
      artifact.correlationId,
    ],
  );
  return res.rows[0]?.id ?? null;
}

async function snapshotTasks(client, workflow) {
  const res = await client.query(
    `SELECT task_key, status, attempt_count FROM workflow_tasks
     WHERE workspace_id = $1 AND workflow_id = $2 ORDER BY position, id`,
    [workflow.workspace_id, workflow.id],
  );
  return res.rows.map((r) => ({ taskKey: r.task_key, status: r.status, attempts: r.attempt_count }));
}

function localSnapshot(tasks) {
  return tasks.map((t) => ({ taskKey: t.task_key, status: t.status, attempts: t.attempt_count }));
}

async function cancelJobs(client, workflow, jobType, column, ids) {
  await client.query(
    `UPDATE background_jobs
     SET status = 'cancelled', lease_owner = NULL, lease_expires_at = NULL, finished_at = now()
     WHERE workspace_id = $1 AND job_type = $2 AND payload->>'${column}' = ANY($3::text[])
       AND status IN ('pending', 'running')`,
    [workflow.workspace_id, jobType, ids],
  );
}

async function failWorkflow(client, workflow, failure, events) {
  const running = await client.query(
    `SELECT DISTINCT run_id FROM workflow_tasks
     WHERE workspace_id = $1 AND workflow_id = $2 AND status = 'RUNNING' AND run_id IS NOT NULL`,
    [workflow.workspace_id, workflow.id],
  );
  const runIds = running.rows.map((r) => r.run_id);
  if (runIds.length) {
    await client.query(
      `UPDATE agent_runs
       SET status = 'CANCELLED', finished_at = now()
       WHERE workspace_id = $1 AND id = ANY($2::uuid[]) AND status IN ('CREATED', 'ACTIVE')`,
      [workflow.workspace_id, runIds],
    );
    await cancelJobs(client, workflow, 'agent.run', 'runId', runIds);
  }
  await client.query(
    `UPDATE workflow_tasks
     SET status = 'CANCELLED', error_code = COALESCE(error_code, 'workflow_failed'),
         error_message = COALESCE(error_message, 'Workflow stopped after a task failure.'),
         finished_at = now(), ready_at = NULL
     WHERE workspace_id = $1 AND workflow_id = $2
       AND status NOT IN ('SUCCEEDED', 'FAILED', 'CANCELLED')`,
    [workflow.workspace_id, workflow.id],
  );
  await client.query(
    `UPDATE workflows
     SET status = 'FAILED', error_code = $3, error_message = $4, finished_at = now()
     WHERE workspace_id = $1 AND id = $2`,
    [workflow.workspace_id, workflow.id, clip(failure.errorCode, 120), clip(failure.message, 2000)],
  );
  await client.query(
    `UPDATE background_jobs
     SET status = 'cancelled', finished_at = now()
     WHERE workspace_id = $1 AND job_type = 'workflow.tick'
       AND payload->>'workflowId' = $2 AND status = 'pending'`,
    [workflow.workspace_id, workflow.id],
  );
  await insertCheckpoint(client, workflow, 'workflow_failed', {
    workflowStatus: 'FAILED',
    failedTaskKey: failure.taskKey ?? null,
    tasks: await snapshotTasks(client, workflow),
  });
  events.push({
    action: 'workflow.failed',
    outcome: 'error',
    taskKey: failure.taskKey ?? null,
    errorCode: failure.errorCode,
  });
  return { outcome: 'failed', workflowStatus: 'FAILED', events };
}

export function createWorkflowEngineStore(pool) {
  return {
    async getWorkflowInfo(workflowId) {
      const res = await pool.query(
        'SELECT id, workspace_id, division, status, correlation_id FROM workflows WHERE id = $1',
        [workflowId],
      );
      return res.rows[0] ?? null;
    },

    async tickWorkflow({ workflowId, memoryEntries = [], jobMaxAttempts = 3, retryDelayMs = 1000 }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const wfRes = await client.query('SELECT * FROM workflows WHERE id = $1 FOR UPDATE', [workflowId]);
        const workflow = wfRes.rows[0];
        if (!workflow) {
          await rollback(client);
          return { outcome: 'noop' };
        }
        if (workflow.status !== 'RUNNING') {
          await rollback(client);
          return { outcome: 'noop', workflowStatus: workflow.status };
        }
        const tasksRes = await client.query(
          `SELECT * FROM workflow_tasks
           WHERE workspace_id = $1 AND workflow_id = $2 ORDER BY position, id FOR UPDATE`,
          [workflow.workspace_id, workflow.id],
        );
        const tasks = tasksRes.rows;
        const depsRes = await client.query(
          `SELECT task_id, depends_on_task_id FROM workflow_task_dependencies
           WHERE workspace_id = $1 AND workflow_id = $2`,
          [workflow.workspace_id, workflow.id],
        );
        const depsMap = new Map();
        for (const dep of depsRes.rows) {
          if (!depsMap.has(dep.task_id)) depsMap.set(dep.task_id, []);
          depsMap.get(dep.task_id).push(dep.depends_on_task_id);
        }
        const runIds = tasks.map((t) => t.run_id).filter(Boolean);
        const runs = new Map();
        if (runIds.length) {
          const runRes = await client.query(
            'SELECT * FROM agent_runs WHERE workspace_id = $1 AND id = ANY($2::uuid[])',
            [workflow.workspace_id, runIds],
          );
          for (const run of runRes.rows) runs.set(run.id, run);
        }
        const events = [];
        const retryReadyAt = [];
        let changed = false;
        let failure = null;

        for (const task of tasks) {
          if (task.status !== 'RUNNING') continue;
          const run = task.run_id ? runs.get(task.run_id) : null;
          if (run && run.status === 'SUCCEEDED') {
            const summary = clip(run.result?.summary, 4000) || 'Task completed.';
            const upd = await client.query(
              `UPDATE workflow_tasks
               SET status = 'SUCCEEDED', result_summary = $3, error_code = NULL,
                   error_message = NULL, finished_at = now()
               WHERE workspace_id = $1 AND id = $2 RETURNING *`,
              [workflow.workspace_id, task.id, summary],
            );
            Object.assign(task, upd.rows[0]);
            const taskArtifact = buildTaskArtifact({ workflow, task, run });
            if (!(await artifactExists(client, workflow, { taskId: task.id, filename: taskArtifact.filename }))) {
              await insertCapturedArtifact(client, workflow.workspace_id, taskArtifact);
            }
            events.push({
              action: 'workflow.task_complete',
              outcome: 'ok',
              taskKey: task.task_key,
              attempt: task.attempt_count,
            });
            changed = true;
            continue;
          }
          if (!run || ['FAILED', 'TIMED_OUT', 'CANCELLED'].includes(run.status)) {
            let errorCode = run?.error_code || (run?.status === 'TIMED_OUT' ? 'runtime_timeout' : run ? 'run_failed' : 'run_not_found');
            if (!CODE_RE.test(errorCode)) errorCode = 'run_failed';
            if (task.attempt_count < task.max_attempts) {
              const readyAt = new Date(Date.now() + retryDelayMs);
              const upd = await client.query(
                `UPDATE workflow_tasks
                 SET status = 'RETRY_WAIT', error_code = $3,
                     error_message = 'Task attempt failed. Retry scheduled.', ready_at = $4
                 WHERE workspace_id = $1 AND id = $2 RETURNING *`,
                [workflow.workspace_id, task.id, errorCode, readyAt.toISOString()],
              );
              Object.assign(task, upd.rows[0]);
              retryReadyAt.push(readyAt);
              events.push({
                action: 'workflow.task_retry',
                outcome: 'error',
                taskKey: task.task_key,
                errorCode,
                attempt: task.attempt_count,
              });
              changed = true;
            } else {
              const upd = await client.query(
                `UPDATE workflow_tasks
                 SET status = 'FAILED', error_code = $3,
                     error_message = 'Task failed after bounded attempts.',
                     finished_at = now(), ready_at = NULL
                 WHERE workspace_id = $1 AND id = $2 RETURNING *`,
                [workflow.workspace_id, task.id, errorCode],
              );
              Object.assign(task, upd.rows[0]);
              events.push({
                action: 'workflow.task_complete',
                outcome: 'error',
                taskKey: task.task_key,
                errorCode,
                attempt: task.attempt_count,
              });
              failure = {
                taskKey: task.task_key,
                errorCode,
                message: 'Workflow task failed after bounded attempts.',
              };
              changed = true;
              break;
            }
          }
        }
        if (failure) {
          const result = await failWorkflow(client, workflow, failure, events);
          await client.query('COMMIT');
          return result;
        }

        for (const task of tasks) {
          if (task.status !== 'PENDING' && task.status !== 'RETRY_WAIT') continue;
          const depIds = depsMap.get(task.id) ?? [];
          const statusById = new Map(tasks.map((t) => [t.id, t.status]));
          if (!depIds.every((depId) => statusById.get(depId) === 'SUCCEEDED')) continue;
          if (task.status === 'RETRY_WAIT' && task.ready_at && new Date(task.ready_at).getTime() > Date.now()) {
            retryReadyAt.push(new Date(task.ready_at));
            continue;
          }
          const upd = await client.query(
            `UPDATE workflow_tasks
             SET status = 'READY', ready_at = NULL, error_code = NULL, error_message = NULL
             WHERE workspace_id = $1 AND id = $2 RETURNING *`,
            [workflow.workspace_id, task.id],
          );
          Object.assign(task, upd.rows[0]);
          changed = true;
        }

        // GEN-10: pass the approved requirement and design summaries to every task of a project workflow.
        let projectContext = null;
        if (workflow.division === 'genesis' && workflow.project_id) {
          projectContext = await loadApprovedGenesis({
            db: client,
            workspaceId: workflow.workspace_id,
            projectId: workflow.project_id,
          });
        }

        const tasksById = new Map(tasks.map((t) => [t.id, t]));
        const slots = Math.max(0, workflow.max_parallel_tasks - tasks.filter((t) => t.status === 'RUNNING').length);
        const candidates = tasks.filter((t) => t.status === 'READY').slice(0, slots);

        // AEG-10: re-check AEGIS readiness at dispatch time and load bounded investigation metadata.
        let investigationContext = null;
        if (workflow.division === 'aegis' && workflow.investigation_id) {
          if (candidates.length > 0) {
            const gate = await loadAegisGate({
              db: client,
              workspaceId: workflow.workspace_id,
              investigationId: workflow.investigation_id,
            });
            const failure = evaluateAegisGate(gate);
            if (failure) {
              const result = await failWorkflow(client, workflow, {
                taskKey: candidates[0].task_key,
                errorCode: failure,
                message: 'AEGIS investigation readiness check failed before task dispatch.',
              }, events);
              await client.query('COMMIT');
              return result;
            }
          }
          investigationContext = await loadAegisInvestigationMetadata({
            db: client,
            workspaceId: workflow.workspace_id,
            investigationId: workflow.investigation_id,
          });
        }

        let dispatchFailure = null;
        for (const task of candidates) {
          const agentRes = await client.query(
            `SELECT a.id, a.lifecycle_state, a.division, a.slug, a.role, v.id AS version_id, v.contract_version
             FROM agents a
             JOIN LATERAL (
               SELECT id, contract_version FROM agent_versions
               WHERE workspace_id = a.workspace_id AND agent_id = a.id
               ORDER BY created_at DESC, id DESC LIMIT 1
             ) v ON true
             WHERE a.workspace_id = $1 AND a.id = $2`,
            [workflow.workspace_id, task.agent_id],
          );
          const agent = agentRes.rows[0];
          if (!agent || agent.lifecycle_state !== 'active' || agent.division !== workflow.division) {
            dispatchFailure = {
              taskKey: task.task_key,
              errorCode: 'agent_not_active',
              message: 'Workflow task agent is not active.',
            };
            break;
          }
          if (!isSupportedContractVersion(agent.contract_version)) {
            dispatchFailure = {
              taskKey: task.task_key,
              errorCode: 'contract_version_mismatch',
              message: 'Workflow task agent contract version is not supported.',
            };
            break;
          }
          const dependencies = (depsMap.get(task.id) ?? []).map((id) => tasksById.get(id)).filter(Boolean);
          const built = buildAgentTask({
            workflow,
            task,
            dependencies,
            memoryEntries,
            agent,
            projectContext,
            investigationContext,
          });
          if (!built.valid) {
            dispatchFailure = {
              taskKey: task.task_key,
              errorCode: 'invalid_workflow_task',
              message: 'Workflow task input failed contract validation.',
            };
            break;
          }
          const attempt = task.attempt_count + 1;
          const runRes = await client.query(
            `INSERT INTO agent_runs
               (workspace_id, agent_id, agent_version_id, task_id, workflow_id, division,
                contract_version, status, idempotency_key, correlation_id, task, created_by_user_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'CREATED', $8, $9, $10::jsonb, $11)
             RETURNING id`,
            [
              workflow.workspace_id,
              task.agent_id,
              agent.version_id,
              task.id,
              workflow.id,
              workflow.division,
              agent.contract_version,
              `wf:${workflow.id}:${task.id}:${attempt}`,
              workflow.correlation_id,
              JSON.stringify(built.task),
              workflow.created_by_user_id,
            ],
          );
          const runId = runRes.rows[0].id;
          await client.query(
            `INSERT INTO background_jobs
               (workspace_id, queue, job_type, payload, max_attempts, idempotency_key, correlation_id)
             VALUES ($1, $2, 'agent.run', $3::jsonb, $4, $5, $6)`,
            [
              workflow.workspace_id,
              workflow.division,
              JSON.stringify({ runId }),
              jobMaxAttempts,
              `run:${runId}`,
              workflow.correlation_id,
            ],
          );
          const upd = await client.query(
            `UPDATE workflow_tasks
             SET status = 'RUNNING', run_id = $3, attempt_count = $4,
                 started_at = COALESCE(started_at, now()), ready_at = NULL,
                 error_code = NULL, error_message = NULL
             WHERE workspace_id = $1 AND id = $2 RETURNING *`,
            [workflow.workspace_id, task.id, runId, attempt],
          );
          Object.assign(task, upd.rows[0]);
          events.push({
            action: 'workflow.task_dispatch',
            outcome: 'ok',
            taskKey: task.task_key,
            attempt,
          });
          changed = true;
        }
        if (dispatchFailure) {
          const result = await failWorkflow(client, workflow, dispatchFailure, events);
          await client.query('COMMIT');
          return result;
        }

        const allSucceeded = tasks.length > 0 && tasks.every((t) => t.status === 'SUCCEEDED');
        if (allSucceeded) {
          await client.query(
            "UPDATE workflows SET status = 'VERIFYING' WHERE workspace_id = $1 AND id = $2",
            [workflow.workspace_id, workflow.id],
          );
          await insertCheckpoint(client, workflow, 'verifying', {
            workflowStatus: 'VERIFYING',
            tasks: localSnapshot(tasks),
          });
          const verified = tasks.every(
            (t) => typeof t.result_summary === 'string' && t.result_summary.length > 0,
          );
          if (!verified) {
            const result = await failWorkflow(client, workflow, {
              taskKey: null,
              errorCode: 'verification_failed',
              message: 'Workflow verification failed.',
            }, events);
            await client.query('COMMIT');
            return result;
          }
          await client.query(
            "UPDATE workflows SET status = 'COMPLETED', finished_at = now() WHERE workspace_id = $1 AND id = $2",
            [workflow.workspace_id, workflow.id],
          );
          const workflowArtifact = buildWorkflowArtifact({ workflow, tasks });
          if (!(await artifactExists(client, workflow, { filename: workflowArtifact.filename }))) {
            await insertCapturedArtifact(client, workflow.workspace_id, workflowArtifact);
          }
          await insertCheckpoint(client, workflow, 'completed', {
            workflowStatus: 'COMPLETED',
            tasks: localSnapshot(tasks),
          });
          events.push({ action: 'workflow.complete', outcome: 'ok', taskKey: null });
          await client.query('COMMIT');
          return { outcome: 'completed', workflowStatus: 'COMPLETED', events };
        }

        if (changed) {
          await insertCheckpoint(client, workflow, 'progress', {
            workflowStatus: 'RUNNING',
            tasks: localSnapshot(tasks),
          });
        }
        if (retryReadyAt.length) {
          const earliest = new Date(Math.min(...retryReadyAt.map((d) => d.getTime())));
          await client.query(
            `INSERT INTO background_jobs
               (workspace_id, queue, job_type, payload, max_attempts, correlation_id, run_at)
             VALUES ($1, $2, 'workflow.tick', $3::jsonb, 3, $4, $5)`,
            [
              workflow.workspace_id,
              workflow.division,
              JSON.stringify({ workflowId: workflow.id }),
              workflow.correlation_id,
              earliest.toISOString(),
            ],
          );
        }
        await client.query('COMMIT');
        return {
          outcome: changed ? 'progress' : 'waiting',
          workflowStatus: 'RUNNING',
          events,
        };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

// Worker handler for the 'agent.run' job type (CORE-07).
// Calls the Python runtime, re-validates the result contract, saves run state.

import { validateAgentResult } from '@syntra/contracts';
import { JobError } from './worker.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE_RE = /^[a-z][a-z0-9_]{1,60}$/;
const TERMINAL = ['SUCCEEDED', 'FAILED', 'TIMED_OUT', 'CANCELLED'];

function safeCode(value, fallback) {
  return typeof value === 'string' && CODE_RE.test(value) ? value : fallback;
}

async function notifyRunFinished(onRunFinished, run) {
  if (typeof onRunFinished !== 'function') return;
  try {
    await onRunFinished(run);
  } catch {
    console.error('[runs] workflow tick schedule failed');
  }
}

export function createAgentRunHandler({
  runsStore,
  runtimeClient,
  usageService = null,
  quotaLimits = null,
  onRunFinished = null,
  onUsageRecorded = null,
}) {
  return async function handleAgentRun(job) {
    const runId = job.payload?.runId;
    if (typeof runId !== 'string' || !UUID_RE.test(runId)) {
      throw new JobError('invalid_job_payload', { retryable: false });
    }
    const run = await runsStore.getRunById(runId);
    if (!run || (job.workspace_id && run.workspace_id !== job.workspace_id)) {
      throw new JobError('run_not_found', { retryable: false });
    }
    if (TERMINAL.includes(run.status)) return;

    if (usageService && quotaLimits) {
      const quota = await usageService.checkQuota(run);
      if (!quota.allowed) {
        throw new JobError(quota.code || `${quota.scope}_quota_exceeded`, { retryable: false });
      }
    }

    await runsStore.markActive(runId);

    const policy = typeof runsStore.getRunModelPolicy === 'function'
      ? await runsStore.getRunModelPolicy(run)
      : null;

    let result;
    try {
      result = await runtimeClient.executeAgentTask(
        run.task,
        policy ? { modelPolicy: policy } : undefined,
      );
    } catch (err) {
      throw new JobError(safeCode(err?.code, 'runtime_error'), { retryable: err?.retryable !== false });
    }

    if (!validateAgentResult(result).valid) {
      throw new JobError('invalid_agent_result', { retryable: false });
    }
    if (
      result.taskId !== run.task_id ||
      result.workspaceId !== run.workspace_id ||
      result.agentId !== run.agent_id
    ) {
      throw new JobError('result_mismatch', { retryable: false });
    }

    if (usageService && result.metadata?.llm) {
      let recorded = false;
      try {
        await usageService.recordLlmUsage({ run, llm: result.metadata.llm });
        recorded = true;
      } catch {
        console.error('[runs] usage write failed');
      }
      if (recorded && typeof onUsageRecorded === 'function') {
        try {
          await onUsageRecorded(run);
        } catch {
          console.error('[runs] usage alert failed');
        }
      }
    }

    const current = await runsStore.getRunById(runId);
    if (!current || current.status === 'CANCELLED') return;

    const errorCode = result.error?.code ?? null;
    const errorMessage = result.error?.message ?? null;
    await runsStore.finishRun({ runId, status: result.status, result, errorCode, errorMessage });
    await runsStore.audit({
      actorUserId: null,
      workspaceId: run.workspace_id,
      action: 'agent.run.complete',
      resourceType: 'agent_run',
      resourceId: runId,
      outcome: result.status === 'SUCCEEDED' ? 'ok' : 'error',
      metadata: { status: result.status, errorCode },
    });
    await notifyRunFinished(onRunFinished, run);
  };
}

export function createAgentRunDeadLetterHandler({ runsStore, onRunFinished = null }) {
  return async function handleAgentRunDeadLetter(job) {
    if (job.job_type !== 'agent.run') return;
    const runId = job.payload?.runId;
    if (typeof runId !== 'string' || !UUID_RE.test(runId)) return;
    const run = await runsStore.getRunById(runId);
    if (!run || TERMINAL.includes(run.status)) return;
    const errorCode = safeCode(job.last_error_code, 'execution_failed');
    const status = errorCode === 'runtime_timeout' || errorCode === 'execution_timeout'
      ? 'TIMED_OUT'
      : 'FAILED';
    await runsStore.finishRun({
      runId,
      status,
      result: null,
      errorCode,
      errorMessage: 'Run did not complete after bounded retries.',
    });
    await runsStore.audit({
      actorUserId: null,
      workspaceId: run.workspace_id,
      action: 'agent.run.complete',
      resourceType: 'agent_run',
      resourceId: runId,
      outcome: 'error',
      metadata: { status, errorCode },
    });
    await notifyRunFinished(onRunFinished, run);
  };
}

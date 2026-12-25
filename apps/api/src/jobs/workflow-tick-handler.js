// Worker handler for the 'workflow.tick' job type (CORE-09, CORE-10).
// The engine tick is idempotent under the workflow row lock; DB errors retry with bounded attempts.
// Terminal tick outcomes create one deduplicated workflow notification (CORE-10).

import { JobError } from './worker.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createWorkflowTickHandler({ workflowEngine, notificationService = null }) {
  return async function handleWorkflowTick(job) {
    const workflowId = job.payload?.workflowId;
    if (typeof workflowId !== 'string' || !UUID_RE.test(workflowId)) {
      throw new JobError('invalid_job_payload', { retryable: false });
    }
    let result;
    try {
      result = await workflowEngine.tick(workflowId);
    } catch {
      throw new JobError('workflow_tick_failed', { retryable: true });
    }
    if (!notificationService) return;
    const events = Array.isArray(result?.events) ? result.events : [];
    const outcome = events.some((event) => event.action === 'workflow.failed')
      ? 'failed'
      : events.some((event) => event.action === 'workflow.complete')
        ? 'completed'
        : null;
    if (!outcome) return;
    try {
      await notificationService.notifyWorkflowFinished({
        workspaceId: job.workspace_id ?? null,
        workflowId,
        outcome,
      });
    } catch {
      console.error('[workflows] notification failed');
    }
  };
}

// Worker handler for the 'workflow.tick' job type (CORE-09).
// The engine tick is idempotent under the workflow row lock; DB errors retry with bounded attempts.

import { JobError } from './worker.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createWorkflowTickHandler({ workflowEngine }) {
  return async function handleWorkflowTick(job) {
    const workflowId = job.payload?.workflowId;
    if (typeof workflowId !== 'string' || !UUID_RE.test(workflowId)) {
      throw new JobError('invalid_job_payload', { retryable: false });
    }
    try {
      await workflowEngine.tick(workflowId);
    } catch {
      throw new JobError('workflow_tick_failed', { retryable: true });
    }
  };
}

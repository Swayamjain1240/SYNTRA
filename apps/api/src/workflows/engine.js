// Workflow engine wrapper: loads scoped memory, ticks persisted state and schedules ticks after run completion (CORE-09).

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createWorkflowEngine({
  workflowStore,
  engineStore,
  memoryStore = null,
  jobStore = null,
  jobMaxAttempts = 3,
  retryDelayMs = 1000,
}) {
  async function auditEvent(event, workflowId, workspaceId) {
    try {
      await workflowStore.audit({
        actorUserId: null,
        workspaceId,
        action: event.action,
        resourceType: 'workflow',
        resourceId: workflowId,
        outcome: event.outcome ?? 'ok',
        division: 'core',
        metadata: {
          taskKey: event.taskKey ?? null,
          errorCode: event.errorCode ?? null,
          attempt: event.attempt ?? null,
        },
      });
    } catch {
      console.error('[workflows] audit write failed');
    }
  }

  async function tick(workflowId) {
    if (typeof workflowId !== 'string' || !UUID_RE.test(workflowId)) return { outcome: 'noop' };
    const info = await engineStore.getWorkflowInfo(workflowId);
    if (!info || info.status !== 'RUNNING') {
      return { outcome: 'noop', workflowStatus: info?.status ?? null };
    }
    let memoryEntries = [];
    if (memoryStore && typeof memoryStore.listActive === 'function') {
      try {
        memoryEntries = await memoryStore.listActive({
          workspaceId: info.workspace_id,
          division: info.division,
          workflowId: info.id,
          limit: 5,
        });
      } catch {
        console.error('[workflows] memory load failed');
      }
    }
    const result = await engineStore.tickWorkflow({
      workflowId,
      memoryEntries,
      jobMaxAttempts,
      retryDelayMs,
    });
    for (const event of result.events ?? []) {
      await auditEvent(event, workflowId, info.workspace_id);
    }
    return result;
  }

  async function scheduleForRun(run) {
    if (!jobStore || !run?.id) return false;
    const task = typeof workflowStore.getTaskByRun === 'function'
      ? await workflowStore.getTaskByRun({ runId: run.id, workspaceId: run.workspace_id })
      : null;
    if (!task) return false;
    await jobStore.enqueue({
      workspaceId: run.workspace_id,
      queue: run.division,
      jobType: 'workflow.tick',
      payload: { workflowId: task.workflow_id },
      maxAttempts: 3,
      correlationId: run.correlation_id,
    });
    return true;
  }

  return { tick, scheduleForRun };
}

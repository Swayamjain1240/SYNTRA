// Bounded artifact payload builders for completed workflow tasks and workflows (CORE-13).
// Content is JSON, capped at the artifact service limit of 12,288 bytes.

import { createHash } from 'node:crypto';

export const MAX_CAPTURE_BYTES = 12288;

function byteLength(text) {
  return Buffer.byteLength(text, 'utf8');
}

function sha256(content) {
  return createHash('sha256').update(content).digest('hex');
}

export function safeArtifactFilename(taskKey) {
  const base = String(taskKey || 'task')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '-')
    .replace(/\.{2,}/g, '-')
    .replace(/^[.-]+/, '')
    .slice(0, 80);
  return `task-${base || 'task'}.json`.slice(0, 200);
}

function taskPayload(base, structuredOutput, summary, note) {
  const payload = { ...base, summary };
  if (structuredOutput !== undefined) payload.structuredOutput = structuredOutput;
  if (note) payload.note = note;
  return JSON.stringify(payload, null, 2);
}

export function buildTaskArtifact({ workflow, task, run }) {
  const result = run && typeof run.result === 'object' && run.result !== null ? run.result : {};
  const rawSummary =
    typeof result.summary === 'string' && result.summary.trim().length > 0
      ? result.summary.trim()
      : 'Task completed.';
  const structuredOutput =
    result.metadata && typeof result.metadata === 'object'
      ? result.metadata.structuredOutput
      : undefined;
  const base = {
    type: 'task-result',
    workflowId: workflow.id,
    taskId: task.id,
    taskKey: task.task_key,
    taskTitle: task.title,
    division: workflow.division,
    agentId: task.agent_id,
    runId: task.run_id ?? null,
    status: typeof result.status === 'string' ? result.status : 'SUCCEEDED',
    summary: rawSummary.slice(0, 4000),
  };

  let text = taskPayload(base, structuredOutput, base.summary, null);
  if (byteLength(text) > MAX_CAPTURE_BYTES) {
    text = taskPayload(base, undefined, base.summary, 'Structured output omitted to fit the artifact size limit.');
  }
  if (byteLength(text) > MAX_CAPTURE_BYTES) {
    text = taskPayload(
      base,
      undefined,
      rawSummary.slice(0, 1500),
      'Structured output omitted and summary shortened to fit the artifact size limit.',
    );
  }
  if (byteLength(text) > MAX_CAPTURE_BYTES) {
    text = taskPayload(
      base,
      undefined,
      rawSummary.slice(0, 200),
      'Structured output omitted and summary shortened to fit the artifact size limit.',
    );
  }
  const content = Buffer.from(text, 'utf8');
  return {
    division: workflow.division,
    kind: workflow.division === 'genesis' ? 'document' : 'report',
    title: `${task.title} result`.slice(0, 200),
    filename: safeArtifactFilename(task.task_key),
    mediaType: 'application/json',
    description: `Result of workflow task ${task.task_key}.`.slice(0, 1000),
    sizeBytes: content.length,
    sha256: sha256(content),
    content,
    workflowId: workflow.id,
    taskId: task.id,
    agentId: task.agent_id,
    runId: task.run_id ?? null,
    createdByUserId: workflow.created_by_user_id ?? null,
    correlationId: workflow.correlation_id,
  };
}

export function buildWorkflowArtifact({ workflow, tasks }) {
  const base = {
    type: 'workflow-report',
    workflowId: workflow.id,
    title: workflow.title,
    division: workflow.division,
    status: 'COMPLETED',
    taskCount: tasks.length,
    tasks: tasks.map((task) => ({
      taskKey: task.task_key,
      title: task.title,
      status: task.status,
      summary:
        typeof task.result_summary === 'string' ? task.result_summary.slice(0, 1000) : '',
    })),
  };

  let text = JSON.stringify(base, null, 2);
  if (byteLength(text) > MAX_CAPTURE_BYTES) {
    base.tasks = base.tasks.map((task) => ({
      ...task,
      summary: task.summary.slice(0, 150),
    }));
    base.note = 'Task summaries shortened to fit the artifact size limit.';
    text = JSON.stringify(base, null, 2);
  }
  if (byteLength(text) > MAX_CAPTURE_BYTES) {
    base.tasks = base.tasks.slice(0, 20);
    base.note = 'Task list shortened to fit the artifact size limit.';
    text = JSON.stringify(base, null, 2);
  }
  const content = Buffer.from(text, 'utf8');
  return {
    division: workflow.division,
    kind: 'report',
    title: `${workflow.title} report`.slice(0, 200),
    filename: `workflow-${workflow.id}.json`.slice(0, 200),
    mediaType: 'application/json',
    description: 'Workflow completion report.',
    sizeBytes: content.length,
    sha256: sha256(content),
    content,
    workflowId: workflow.id,
    taskId: null,
    agentId: null,
    runId: null,
    createdByUserId: workflow.created_by_user_id ?? null,
    correlationId: workflow.correlation_id,
  };
}

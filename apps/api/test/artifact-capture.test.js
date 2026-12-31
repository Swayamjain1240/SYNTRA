import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  buildTaskArtifact,
  buildWorkflowArtifact,
  safeArtifactFilename,
  MAX_CAPTURE_BYTES,
} from '../src/workflows/artifact-capture.js';

const WORKFLOW = {
  id: '11111111-1111-4111-8111-111111111111',
  workspace_id: '22222222-2222-4222-8222-222222222222',
  division: 'genesis',
  title: 'Build an app',
  correlation_id: 'corr-1',
  created_by_user_id: '33333333-3333-4333-8333-333333333333',
};

const TASK = {
  id: '44444444-4444-4444-8444-444444444444',
  task_key: 'build-report',
  title: 'Build report',
  agent_id: '55555555-5555-4555-8555-555555555555',
  run_id: '66666666-6666-4666-8666-666666666666',
};

function contentOf(artifact) {
  return JSON.parse(artifact.content.toString('utf8'));
}

test('safeArtifactFilename cleans task keys', () => {
  assert.equal(safeArtifactFilename('build-report'), 'task-build-report.json');
  assert.equal(safeArtifactFilename('../Bad Key!'), 'task-bad-key-.json');
  assert.equal(safeArtifactFilename(''), 'task-task.json');
  assert.ok(safeArtifactFilename('x'.repeat(300)).length <= 200);
});

test('buildTaskArtifact captures summary and structured output with hash and links', () => {
  const run = {
    result: {
      status: 'SUCCEEDED',
      summary: 'Built the report.',
      metadata: { structuredOutput: { plan: ['a', 'b'] } },
    },
  };
  const artifact = buildTaskArtifact({ workflow: WORKFLOW, task: TASK, run });
  assert.equal(artifact.division, 'genesis');
  assert.equal(artifact.kind, 'document');
  assert.equal(artifact.title, 'Build report result');
  assert.equal(artifact.filename, 'task-build-report.json');
  assert.equal(artifact.mediaType, 'application/json');
  assert.equal(artifact.sizeBytes, artifact.content.length);
  assert.equal(artifact.sha256, createHash('sha256').update(artifact.content).digest('hex'));
  assert.equal(artifact.workflowId, WORKFLOW.id);
  assert.equal(artifact.taskId, TASK.id);
  assert.equal(artifact.agentId, TASK.agent_id);
  assert.equal(artifact.runId, TASK.run_id);
  assert.equal(artifact.createdByUserId, WORKFLOW.created_by_user_id);
  assert.equal(artifact.correlationId, 'corr-1');
  const payload = contentOf(artifact);
  assert.equal(payload.summary, 'Built the report.');
  assert.deepEqual(payload.structuredOutput, { plan: ['a', 'b'] });
  assert.equal(payload.division, 'genesis');

  const aegis = buildTaskArtifact({
    workflow: { ...WORKFLOW, division: 'aegis' },
    task: TASK,
    run,
  });
  assert.equal(aegis.kind, 'report');
});

test('buildTaskArtifact drops large structured output and bounds the summary', () => {
  const big = buildTaskArtifact({
    workflow: WORKFLOW,
    task: TASK,
    run: {
      result: {
        status: 'SUCCEEDED',
        summary: 'Short summary.',
        metadata: { structuredOutput: { blob: 'x'.repeat(20000) } },
      },
    },
  });
  assert.ok(big.sizeBytes <= MAX_CAPTURE_BYTES);
  const bigPayload = contentOf(big);
  assert.equal('structuredOutput' in bigPayload, false);
  assert.match(bigPayload.note, /Structured output omitted/);
  assert.equal(big.sha256, createHash('sha256').update(big.content).digest('hex'));

  const hugeSummary = buildTaskArtifact({
    workflow: WORKFLOW,
    task: TASK,
    run: {
      result: {
        status: 'SUCCEEDED',
        summary: 'y'.repeat(20000),
        metadata: { structuredOutput: { blob: 'x'.repeat(20000) } },
      },
    },
  });
  assert.ok(hugeSummary.sizeBytes <= MAX_CAPTURE_BYTES);
  const hugePayload = contentOf(hugeSummary);
  assert.ok(hugePayload.summary.length <= 4000);
  assert.equal('structuredOutput' in hugePayload, false);

  const empty = buildTaskArtifact({
    workflow: WORKFLOW,
    task: TASK,
    run: { result: {} },
  });
  assert.equal(contentOf(empty).summary, 'Task completed.');
  assert.equal(contentOf(empty).status, 'SUCCEEDED');

  const noRun = buildTaskArtifact({ workflow: WORKFLOW, task: TASK, run: null });
  assert.ok(noRun.sizeBytes >= 1 && noRun.sizeBytes <= MAX_CAPTURE_BYTES);
});

test('buildWorkflowArtifact captures a bounded task summary report', () => {
  const tasks = Array.from({ length: 30 }, (_, index) => ({
    task_key: `task-${index}`,
    title: `Task ${index}`,
    status: 'SUCCEEDED',
    result_summary: `Summary ${index} ${'z'.repeat(1500)}`,
  }));
  const artifact = buildWorkflowArtifact({ workflow: WORKFLOW, tasks });
  assert.equal(artifact.kind, 'report');
  assert.equal(artifact.filename, `workflow-${WORKFLOW.id}.json`);
  assert.equal(artifact.title, 'Build an app report');
  assert.equal(artifact.taskId, null);
  assert.ok(artifact.sizeBytes <= MAX_CAPTURE_BYTES);
  assert.equal(artifact.sha256, createHash('sha256').update(artifact.content).digest('hex'));
  const payload = contentOf(artifact);
  assert.equal(payload.taskCount, 30);
  assert.ok(payload.tasks.length <= 30);
  assert.ok(payload.tasks.length >= 1);
  assert.ok(payload.note);
});

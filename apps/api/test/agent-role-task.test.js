import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAgentTask } from '../src/workflows/task-builder.js';

const WF = {
  id: '11111111-1111-4111-8111-111111111111',
  workspace_id: '22222222-2222-4222-8222-222222222222',
  division: 'genesis',
  objective: 'Plan a local-first shop API.',
};
const TASK = {
  id: '33333333-3333-4333-8333-333333333333',
  task_key: 'product',
  objective: 'Analyze the product idea.',
  agent_id: '44444444-4444-4444-8444-444444444444',
  attempt_count: 0,
};

test('buildAgentTask keeps the CORE metadata when no agent is given', () => {
  const built = buildAgentTask({ workflow: WF, task: TASK });
  assert.equal(built.valid, true);
  assert.deepEqual(built.task.metadata, {
    workflowId: WF.id,
    taskKey: 'product',
    attempt: 1,
  });
});

test('buildAgentTask adds the agent role and slug for GEN-02 role agents', () => {
  const built = buildAgentTask({
    workflow: WF,
    task: TASK,
    agent: { role: 'Product Manager', slug: 'product-manager' },
  });
  assert.equal(built.valid, true);
  assert.equal(built.task.metadata.agentRole, 'Product Manager');
  assert.equal(built.task.metadata.agentSlug, 'product-manager');
  assert.equal(built.task.metadata.taskKey, 'product');
  assert.equal(built.task.metadata.attempt, 1);
  assert.equal(built.task.division, 'genesis');
});

test('buildAgentTask omits blank role or slug values and keeps inputs unchanged', () => {
  const withInputs = buildAgentTask({
    workflow: WF,
    task: { ...TASK, attempt_count: 1 },
    dependencies: [{ task_key: 'product', result_summary: 'Product brief: 1 goal.' }],
    agent: { role: '  ', slug: 'business-analyst' },
  });
  assert.equal(withInputs.valid, true);
  assert.equal('agentRole' in withInputs.task.metadata, false);
  assert.equal(withInputs.task.metadata.agentSlug, 'business-analyst');
  assert.equal(withInputs.task.metadata.attempt, 2);
  assert.deepEqual(withInputs.task.inputs[1], {
    name: 'dependency.product',
    description: 'Product brief: 1 goal.',
  });
  assert.deepEqual(inputNames(buildAgentTask({ workflow: WF, task: TASK }).task), [
    'workflow_objective',
  ]);
});

function inputNames(task) {
  return task.inputs.map((item) => item.name);
}

test('buildAgentTask keeps the agent role and slug for AEGIS role agents', () => {
  const aegisWorkflow = { ...WF, division: 'aegis' };
  const built = buildAgentTask({
    workflow: aegisWorkflow,
    task: TASK,
    agent: { role: 'Threat Intelligence Agent', slug: 'threat-intelligence-agent' },
  });
  assert.equal(built.valid, true);
  assert.equal(built.task.division, 'aegis');
  assert.equal(built.task.metadata.agentRole, 'Threat Intelligence Agent');
  assert.equal(built.task.metadata.agentSlug, 'threat-intelligence-agent');
});

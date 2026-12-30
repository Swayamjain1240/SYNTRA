import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PLAN_TASKS,
  PLAN_TEMPLATES,
  AEGIS_INVESTIGATION_PLAN,
  PlanError,
  normalizePlan,
  selectAgents,
  planWorkflowTasks,
} from '../src/workflows/planner.js';
import { buildAgentTask } from '../src/workflows/task-builder.js';
import { validateAgentTask } from '@syntra/contracts';

const WF = { id: '11111111-1111-4111-8111-111111111111', division: 'genesis', objective: 'Build the API.' };
const AGENT = {
  id: '22222222-2222-4222-8222-222222222222',
  created_at: '2026-01-01T00:00:00.000Z',
  capabilities: ['project.planning', 'code.implementation', 'quality.verification'],
};
const AEGIS_AGENT = {
  id: '33333333-3333-4333-8333-333333333333',
  created_at: '2026-01-01T00:00:00.000Z',
  capabilities: ['scope.authorization', 'threat.analysis', 'security.reporting'],
};

function expectPlanError(fn, code, status = 400) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof PlanError);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

test('templates decompose GENESIS and AEGIS work into dependency chains', () => {
  assert.deepEqual(PLAN_TEMPLATES.genesis.map((t) => t.key), ['requirements', 'implementation', 'verification']);
  assert.deepEqual(PLAN_TEMPLATES.aegis.map((t) => t.key), ['scope', 'analysis', 'report']);
  const genesis = normalizePlan({}, WF);
  assert.equal(genesis.requireApproval, true);
  assert.equal(genesis.tasks.length, 3);
  assert.equal(genesis.tasks[0].objective, 'Build the API.');
  assert.equal(genesis.tasks[0].maxAttempts, 2);
  assert.deepEqual(genesis.tasks[2].dependsOn, ['implementation']);

  const aegis = normalizePlan({}, { ...WF, division: 'aegis' });
  assert.deepEqual(aegis.tasks.map((t) => t.capability), [
    'scope.authorization',
    'threat.analysis',
    'security.reporting',
  ]);
  assert.equal(AEGIS_INVESTIGATION_PLAN.length, 15);
  assert.equal(normalizePlan({ tasks: AEGIS_INVESTIGATION_PLAN }, { ...WF, division: 'aegis' }).tasks.length, 15);
});

test('custom plans keep order, dependencies, attempts and approval choice', () => {
  const result = normalizePlan({
    requireApproval: false,
    tasks: [
      { key: 'a', title: 'Task A', capability: 'project.planning', maxAttempts: 3 },
      { key: 'b', title: 'Task B', objective: 'Use A output.', dependsOn: ['a'], agentId: AGENT.id },
    ],
  }, WF);
  assert.equal(result.requireApproval, false);
  assert.equal(result.tasks[0].objective, 'Build the API.');
  assert.equal(result.tasks[0].maxAttempts, 3);
  assert.equal(result.tasks[1].objective, 'Use A output.');
  assert.equal(result.tasks[1].agentId, AGENT.id);
  assert.equal(result.tasks[1].capability, null);
});

test('invalid plans are rejected with stable codes', () => {
  const cases = [
    [{ extra: true }, 'invalid_plan'],
    [{ requireApproval: 'yes' }, 'invalid_plan'],
    [{ tasks: [] }, 'invalid_plan'],
    [{ tasks: Array.from({ length: MAX_PLAN_TASKS + 1 }, (_, i) => ({ key: `k${i}`, title: 'T', capability: 'project.planning' })) }, 'invalid_plan'],
    [{ tasks: [{ key: 'Bad Key', title: 'T', capability: 'project.planning' }] }, 'invalid_plan'],
    [{ tasks: [{ key: 'a', title: '', capability: 'project.planning' }] }, 'invalid_plan'],
    [{ tasks: [{ key: 'a', title: 'T' }] }, 'invalid_plan'],
    [{ tasks: [{ key: 'a', title: 'T', capability: 'bad cap' }] }, 'invalid_plan'],
    [{ tasks: [{ key: 'a', title: 'T', capability: 'project.planning', unknown: 1 }] }, 'invalid_plan'],
    [{ tasks: [{ key: 'a', title: 'T', capability: 'project.planning', maxAttempts: 0 }] }, 'invalid_plan'],
    [{ tasks: [{ key: 'a', title: 'T', capability: 'project.planning', maxAttempts: 11 }] }, 'invalid_plan'],
    [{ tasks: [{ key: 'a', title: 'T', capability: 'project.planning', dependsOn: ['a'] }] }, 'invalid_plan'],
    [{ tasks: [{ key: 'a', title: 'T', capability: 'project.planning', dependsOn: ['missing'] }] }, 'invalid_plan'],
    [{ tasks: [
      { key: 'a', title: 'A', capability: 'project.planning' },
      { key: 'a', title: 'Again', capability: 'project.planning' },
    ] }, 'invalid_plan'],
    [{ tasks: [{ key: 'a', title: 'A', agentId: 'not-a-uuid' }] }, 'invalid_plan'],
  ];
  for (const [input, code] of cases) expectPlanError(() => normalizePlan(input, WF), code);

  expectPlanError(() => normalizePlan({ tasks: [
    { key: 'a', title: 'A', capability: 'project.planning', dependsOn: ['b'] },
    { key: 'b', title: 'B', capability: 'project.planning', dependsOn: ['a'] },
  ] }, WF), 'plan_cycle');
});

test('agent selection matches capability, respects explicit agents and fails closed', () => {
  const second = { ...AGENT, id: '44444444-4444-4444-8444-444444444444', capabilities: ['project.planning'] };
  const tasks = normalizePlan({ tasks: [
    { key: 'a', title: 'A', capability: 'project.planning' },
    { key: 'b', title: 'B', capability: 'quality.verification' },
  ] }, WF).tasks;
  const selected = selectAgents(tasks, [AGENT, second]);
  assert.equal(selected[0].agentId, AGENT.id, 'first eligible agent is chosen deterministically');
  assert.equal(selected[1].agentId, AGENT.id);

  const explicit = normalizePlan({ tasks: [{ key: 'a', title: 'A', capability: 'project.planning', agentId: second.id }] }, WF).tasks;
  assert.equal(selectAgents(explicit, [AGENT, second])[0].agentId, second.id);

  expectPlanError(() => selectAgents(tasks, [second]), 'no_eligible_agent', 409);
  expectPlanError(() => selectAgents(tasks, [AEGIS_AGENT]), 'no_eligible_agent', 409);
  expectPlanError(() => selectAgents([
    { key: 'a', title: 'A', capability: 'threat.analysis', agentId: AGENT.id, dependsOn: [], maxAttempts: 2, objective: 'x' },
  ], [AGENT]), 'agent_not_eligible', 409);
  expectPlanError(() => selectAgents([
    { key: 'a', title: 'A', capability: null, agentId: '99999999-9999-4999-8999-999999999999', dependsOn: [], maxAttempts: 2, objective: 'x' },
  ], [AGENT]), 'agent_not_eligible', 409);

  const planned = planWorkflowTasks({}, WF, [AGENT]);
  assert.equal(planned.tasks.length, 3);
  assert.ok(planned.tasks.every((t) => t.agentId === AGENT.id));
});

test('task builder creates a valid agent task with dependency and memory context', () => {
  const workflow = {
    id: WF.id,
    workspace_id: '55555555-5555-4555-8555-555555555555',
    division: 'genesis',
    objective: 'Build the API.',
  };
  const task = {
    id: '66666666-6666-4666-8666-666666666666',
    task_key: 'implementation',
    objective: 'Implement the API.',
    agent_id: AGENT.id,
    attempt_count: 1,
  };
  const deps = [{ task_key: 'requirements', result_summary: 'Requirements are ready.' }];
  const memory = Array.from({ length: 8 }, (_, i) => ({ key: `note-${i}`, content: `Memory ${i}`.repeat(100) }));
  const built = buildAgentTask({ workflow, task, dependencies: deps, memoryEntries: memory });
  assert.equal(built.valid, true);
  assert.equal(validateAgentTask(built.task).valid, true);
  assert.equal(built.task.taskId, task.id);
  assert.equal(built.task.workflowId, workflow.id);
  assert.equal(built.task.metadata.taskKey, 'implementation');
  assert.equal(built.task.metadata.attempt, 2);
  assert.ok(built.task.inputs.some((i) => i.name === 'workflow_objective'));
  assert.ok(built.task.inputs.some((i) => i.name === 'dependency.requirements'));
  const memoryInputs = built.task.inputs.filter((i) => i.name.startsWith('memory.'));
  assert.equal(memoryInputs.length, 5, 'memory context is capped at five entries');
  assert.ok(memoryInputs.every((i) => i.description.length <= 1000));
  assert.ok(built.task.inputs.length <= 50);
});

test('task builder adds bounded AEGIS investigation metadata when present', () => {
  const workflow = {
    id: WF.id,
    workspace_id: '55555555-5555-4555-8555-555555555555',
    division: 'aegis',
    objective: 'Assess the case.',
  };
  const task = {
    id: '66666666-6666-4666-8666-666666666666',
    task_key: 'logs',
    objective: 'Analyze logs.',
    agent_id: AGENT.id,
    attempt_count: 0,
  };
  const built = buildAgentTask({
    workflow,
    task,
    investigationContext: {
      name: 'Suspicious login',
      objective: 'Investigate repeated failed logins.',
      incidentType: 'incident',
      assets: ['auth-logs'],
      exclusions: [],
      timeFrom: '2026-12-01T00:00:00.000Z',
      timeTo: '2026-12-02T00:00:00.000Z',
    },
  });
  assert.equal(built.valid, true);
  assert.equal(validateAgentTask(built.task).valid, true);
  const names = built.task.inputs.map((input) => input.name);
  for (const expected of [
    'investigation.name',
    'investigation.objective',
    'investigation.incident_type',
    'investigation.assets',
    'investigation.scope',
  ]) {
    assert.ok(names.includes(expected), `missing ${expected}`);
  }
  assert.equal(names.some((name) => name.startsWith('evidence.')), false);
});

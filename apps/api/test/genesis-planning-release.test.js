import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateGenesisGate, gateVersions } from '../src/workflows/genesis-gate.js';
import { buildAgentTask } from '../src/workflows/task-builder.js';
import { createWorkflowService, WorkflowError } from '../src/workflows/service.js';

const WS = '11111111-1111-4111-8111-111111111111';
const WF = '22222222-2222-4222-8222-222222222222';
const PROJECT = '33333333-3333-4333-8333-333333333333';
const AGENT = '44444444-4444-4444-8444-444444444444';
const USER = '66666666-6666-4666-8666-666666666666';

const PROJECT_ROW = { id: PROJECT, status: 'ACTIVE', objective: 'Build a shop API.' };
const REQUIREMENT_ROW = {
  id: 'req-1',
  version: 2,
  status: 'APPROVED',
  summary: 'Approved shop API requirements.',
  functional_requirements: [
    { id: 'FR-01', title: 'List products', description: 'Clients read the catalogue.', priority: 'must' },
  ],
  non_functional_requirements: [{ id: 'NFR-01', category: 'security', statement: 'Inputs are validated.' }],
  constraints: ['No paid APIs'],
  assumptions: ['Local-first runtime.'],
  unresolved_questions: ['Which retention period applies?'],
};
const ARCHITECTURE_ROW = {
  id: 'arch-1',
  kind: 'architecture',
  version: 1,
  status: 'APPROVED',
  summary: 'Architecture proposal with Application and Node.js components.',
  proposal: {
    components: [{ name: 'Application', responsibility: 'Serve the catalogue.', technology: 'Node.js' }],
    decisions: [{ title: 'Technology stack', choice: 'Node.js' }],
  },
};
const DATABASE_ROW = {
  id: 'db-1',
  kind: 'database',
  version: 1,
  status: 'APPROVED',
  summary: 'Database proposal with Product.',
  proposal: {
    entities: [{ name: 'Product', fields: [{ name: 'id', type: 'uuid' }] }],
    relationships: [{ from: 'Order', to: 'Product', cardinality: 'many_to_many', description: 'Orders include products.' }],
    queryPatterns: [{ name: 'List products', description: 'Read the catalogue.' }],
  },
};

test('GENESIS gate requires an active project, approved requirement and both approved designs', () => {
  const full = { project: PROJECT_ROW, requirement: REQUIREMENT_ROW, designs: [ARCHITECTURE_ROW, DATABASE_ROW] };
  assert.equal(evaluateGenesisGate(full), null);
  assert.equal(evaluateGenesisGate({ project: null, requirement: null, designs: [] }), 'project_not_found');
  assert.equal(evaluateGenesisGate({ ...full, project: { ...PROJECT_ROW, status: 'ARCHIVED' } }), 'project_not_active');
  assert.equal(evaluateGenesisGate({ ...full, requirement: null }), 'requirement_not_approved');
  assert.equal(evaluateGenesisGate({ ...full, requirement: { ...REQUIREMENT_ROW, status: 'IN_REVIEW' } }), 'requirement_not_approved');
  assert.equal(evaluateGenesisGate({ ...full, designs: [ARCHITECTURE_ROW] }), 'design_not_approved');
  assert.equal(evaluateGenesisGate({ ...full, designs: [DATABASE_ROW] }), 'design_not_approved');
  assert.equal(
    evaluateGenesisGate({ ...full, designs: [ARCHITECTURE_ROW, { ...DATABASE_ROW, status: 'SUPERSEDED' }] }),
    'design_not_approved',
  );
  assert.equal(evaluateGenesisGate(), 'project_not_found');
  assert.deepEqual(gateVersions(full), { requirementVersion: 2, architectureVersion: 1, databaseVersion: 1 });
});

test('task builder adds approved requirement and design context as bounded inputs', () => {
  const workflow = { id: WF, workspace_id: WS, division: 'genesis', objective: 'Build the shop API.' };
  const task = { id: AGENT, task_key: 'project_plan', objective: 'Plan the work.', agent_id: AGENT, attempt_count: 0 };
  const built = buildAgentTask({
    workflow,
    task,
    projectContext: {
      project: { ...PROJECT_ROW, stack: ['Node.js', 'PostgreSQL'], constraints: ['No paid APIs'] },
      requirement: REQUIREMENT_ROW,
      designs: [ARCHITECTURE_ROW, DATABASE_ROW],
    },
  });
  assert.equal(built.valid, true, JSON.stringify(built.errors));
  const inputs = Object.fromEntries(built.task.inputs.map((i) => [i.name, i.description]));
  assert.equal(inputs['workflow_objective'], 'Build the shop API.');
  assert.equal(inputs['project.objective'], 'Build a shop API.');
  assert.equal(inputs['project.stack'], 'Node.js\nPostgreSQL');
  assert.equal(inputs['project.constraints'], 'No paid APIs');
  assert.equal(inputs['requirements.summary'], 'Approved shop API requirements.');
  assert.equal(inputs['requirements.functional'], 'must: FR-01 List products - Clients read the catalogue.');
  assert.equal(inputs['requirements.non_functional'], 'security: Inputs are validated.');
  assert.equal(inputs['requirements.constraints'], 'No paid APIs');
  assert.equal(inputs['requirements.open_questions'], 'Which retention period applies?');
  assert.ok(inputs['design.architecture'].includes('Application (Node.js)'));
  assert.ok(inputs['design.architecture'].includes('Technology stack: Node.js'));
  assert.ok(inputs['design.database'].includes('Product (id:uuid)'));
  assert.equal(inputs['design.entities'], 'Product: id:uuid');
  assert.ok(inputs['design.relationships'].startsWith('Order -> Product (many_to_many)'));
  assert.equal(inputs['design.queries'], 'List products: Read the catalogue.');
  for (const item of built.task.inputs) assert.ok(item.description.length <= 1000);
});

function gateStore(gate) {
  const state = { audits: [], calls: [] };
  return {
    state,
    async getMembership(workspaceId, userId) {
      return workspaceId === WS && userId === USER ? 'owner' : null;
    },
    async getWorkflowBase() {
      return {
        id: WF,
        workspace_id: WS,
        division: 'genesis',
        status: 'DRAFT',
        project_id: PROJECT,
        objective: 'Build the shop API.',
        max_parallel_tasks: 2,
      };
    },
    async getGenesisGate(payload) {
      state.calls.push(['getGenesisGate', payload]);
      return gate;
    },
    async audit(event) {
      state.audits.push(event);
    },
  };
}

test('workflow start and plan enforce the GENESIS gate and audit the denial', async () => {
  const store = gateStore({ project: PROJECT_ROW, requirement: null, designs: [] });
  const service = createWorkflowService({ store });

  await assert.rejects(
    () => service.planWorkflow(USER, WS, WF, {}),
    (err) => err instanceof WorkflowError && err.code === 'requirement_not_approved' && err.status === 409,
  );
  assert.equal(store.state.audits.at(-1).action, 'workflow.plan');
  assert.equal(store.state.audits.at(-1).outcome, 'denied');
  assert.equal(store.state.audits.at(-1).metadata.reason, 'requirement_not_approved');

  await assert.rejects(
    () => service.startWorkflow(USER, WS, WF),
    (err) => err instanceof WorkflowError && err.code === 'requirement_not_approved' && err.status === 409,
  );
  assert.equal(store.state.audits.at(-1).action, 'workflow.start');
  assert.equal(store.state.audits.at(-1).outcome, 'denied');

  const passing = gateStore({ project: PROJECT_ROW, requirement: REQUIREMENT_ROW, designs: [ARCHITECTURE_ROW, DATABASE_ROW] });
  passing.listActiveAgents = async () => [{
    id: AGENT,
    capabilities: ['project.planning', 'code.implementation', 'quality.verification'],
  }];
  passing.planWorkflow = async () => ({ status: 'ok', workflowStatus: 'AWAITING_APPROVAL' });
  passing.getWorkflowDetail = async () => null;
  const allowed = createWorkflowService({ store: passing });
  await assert.rejects(() => allowed.planWorkflow(USER, WS, WF, { requireApproval: true }), /workflow_not_found/);
  const planAudit = passing.state.audits.find((a) => a.action === 'workflow.plan' && a.outcome === 'ok');
  assert.deepEqual(planAudit.metadata.genesisGate, {
    requirementVersion: 2,
    architectureVersion: 1,
    databaseVersion: 1,
  });
});

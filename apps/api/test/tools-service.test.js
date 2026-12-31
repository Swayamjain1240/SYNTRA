import test from 'node:test';
import assert from 'node:assert/strict';
import { createToolService, ToolError } from '../src/tools/service.js';

const WS = '11111111-1111-4111-8111-111111111111';
const TOOL = '22222222-2222-4222-8222-222222222222';
const EXEC = '33333333-3333-4333-8333-333333333333';
const AGENT = '44444444-4444-4444-8444-444444444444';
const VERSION = '55555555-5555-4555-8555-555555555555';
const USER = '66666666-6666-4666-8666-666666666666';
const WF = '77777777-7777-4777-8777-777777777777';
const APPROVAL = '88888888-8888-4888-8888-888888888888';
const TASK = '99999999-9999-4999-8999-999999999999';
const RUN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MISSING = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function toolRow(overrides = {}) {
  return {
    id: TOOL,
    workspace_id: WS,
    name: 'core.text.keywords',
    description: 'Extract keywords',
    division: 'genesis',
    handler: 'core.text.keywords',
    requires_approval: false,
    max_input_bytes: 4096,
    max_output_bytes: 4096,
    timeout_ms: 1000,
    lifecycle_state: 'active',
    created_at: '2026-12-31T00:00:00.000Z',
    updated_at: '2026-12-31T00:00:00.000Z',
    ...overrides,
  };
}

function agentRow(overrides = {}) {
  return {
    id: AGENT,
    division: 'genesis',
    lifecycle_state: 'active',
    agent_version_id: VERSION,
    tool_permissions: { allow: ['core.text.keywords'], deny: [] },
    ...overrides,
  };
}

function executionRow(overrides = {}) {
  return {
    id: EXEC,
    workspace_id: WS,
    tool_id: TOOL,
    tool_name: 'core.text.keywords',
    division: 'genesis',
    agent_id: AGENT,
    agent_version_id: VERSION,
    actor_user_id: USER,
    workflow_id: null,
    task_id: null,
    run_id: null,
    approval_id: null,
    correlation_id: 'corr-1',
    status: 'SUCCEEDED',
    input_bytes: 10,
    input_keys: ['text'],
    output: { keywords: ['alpha'] },
    output_bytes: 25,
    duration_ms: 3,
    error_code: null,
    created_at: '2026-12-31T00:00:00.000Z',
    ...overrides,
  };
}

function fakeStore(overrides = {}) {
  const state = {
    role: 'developer',
    tool: toolRow(),
    agent: agentRow(),
    workflow: { id: WF, division: 'genesis' },
    task: { id: TASK, workflow_id: WF, agent_id: AGENT },
    run: { id: RUN, workflow_id: WF, task_id: TASK, agent_id: AGENT, division: 'genesis' },
    approval: { id: APPROVAL, status: 'APPROVED', division: 'genesis' },
    tools: [toolRow()],
    executions: [executionRow()],
    registerResult: { status: 'ok', tool: toolRow() },
    statusResult: {
      status: 'ok',
      tool: toolRow({ lifecycle_state: 'active' }),
      previous: 'draft',
    },
    calls: [],
    audits: [],
    records: [],
  };
  const base = {
    state,
    async getMembership(workspaceId, userId) {
      if (workspaceId !== WS || userId === 'outsider') return null;
      return state.role;
    },
    async listTools(payload) {
      state.calls.push(['listTools', payload]);
      return state.tools;
    },
    async getTool({ workspaceId, toolId }) {
      return workspaceId === WS && toolId === TOOL ? state.tool : null;
    },
    async registerTool(payload) {
      state.calls.push(['registerTool', payload]);
      return state.registerResult;
    },
    async updateStatus(payload) {
      state.calls.push(['updateStatus', payload]);
      return state.statusResult;
    },
    async getAgentForExecution({ workspaceId, agentId }) {
      return workspaceId === WS && agentId === AGENT ? state.agent : null;
    },
    async getWorkflow({ workspaceId, workflowId }) {
      return workspaceId === WS && workflowId === WF ? state.workflow : null;
    },
    async getTask({ workspaceId, taskId }) {
      return workspaceId === WS && taskId === TASK ? state.task : null;
    },
    async getRun({ workspaceId, runId }) {
      return workspaceId === WS && runId === RUN ? state.run : null;
    },
    async getApproval({ workspaceId, workflowId, approvalId }) {
      return workspaceId === WS && workflowId === WF && approvalId === APPROVAL
        ? state.approval
        : null;
    },
    async recordExecution(execution) {
      state.records.push(execution);
      return executionRow({
        id: EXEC,
        tool_id: execution.toolId,
        tool_name: execution.toolName,
        division: execution.division,
        agent_id: execution.agentId,
        agent_version_id: execution.agentVersionId,
        actor_user_id: execution.actorId,
        workflow_id: execution.workflowId,
        task_id: execution.taskId,
        run_id: execution.runId,
        approval_id: execution.approvalId,
        correlation_id: execution.correlationId,
        status: execution.status,
        input_bytes: execution.inputBytes,
        input_keys: execution.inputKeys,
        output: execution.output,
        output_bytes: execution.outputBytes,
        duration_ms: execution.durationMs,
        error_code: execution.errorCode,
      });
    },
    async listExecutions(payload) {
      state.calls.push(['listExecutions', payload]);
      return state.executions;
    },
    async getExecution({ workspaceId, executionId }) {
      return workspaceId === WS && executionId === EXEC ? state.executions[0] : null;
    },
    async audit(event) {
      state.audits.push(event);
    },
  };
  return Object.assign(base, overrides);
}

async function expectError(fn, code, status) {
  await assert.rejects(fn, (err) => {
    assert.ok(err instanceof ToolError);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

test('registerTool validates names, divisions, handler allowlist and limits', async () => {
  const store = fakeStore();
  const service = createToolService({ store });
  const valid = {
    name: 'core.text.keywords',
    description: 'Extract keywords',
    division: 'genesis',
    handler: 'core.text.keywords',
  };
  const cases = [
    [{ ...valid, name: 'Bad Name' }, 'invalid_name'],
    [{ ...valid, name: undefined }, 'invalid_name'],
    [{ ...valid, division: 'core' }, 'invalid_division'],
    [{ ...valid, handler: 'core.shell' }, 'invalid_handler'],
    [{ ...valid, handler: 'constructor' }, 'invalid_handler'],
    [{ ...valid, requiresApproval: 'yes' }, 'invalid_requires_approval'],
    [{ ...valid, maxInputBytes: 0 }, 'invalid_max_input_bytes'],
    [{ ...valid, maxInputBytes: 16385 }, 'invalid_max_input_bytes'],
    [{ ...valid, maxInputBytes: 1.5 }, 'invalid_max_input_bytes'],
    [{ ...valid, maxOutputBytes: 16385 }, 'invalid_max_output_bytes'],
    [{ ...valid, timeoutMs: 0 }, 'invalid_timeout_ms'],
    [{ ...valid, timeoutMs: 5001 }, 'invalid_timeout_ms'],
    [{ ...valid, description: 'x'.repeat(1001) }, 'invalid_description'],
  ];
  for (const [input, code] of cases) {
    await expectError(() => service.registerTool(USER, WS, input), code, 400);
  }
  assert.equal(store.state.calls.length, 0);

  const tool = await service.registerTool(USER, WS, valid);
  assert.equal(tool.id, TOOL);
  assert.equal(tool.name, 'core.text.keywords');
  assert.deepEqual(tool.limits, { maxInputBytes: 4096, maxOutputBytes: 4096, timeoutMs: 1000 });
  const payload = store.state.calls[0][1].tool;
  assert.equal(payload.requiresApproval, false);
  assert.equal(payload.handler, 'core.text.keywords');
  const audit = store.state.audits.at(-1);
  assert.equal(audit.action, 'tool.register');
  assert.equal(audit.outcome, 'ok');
  assert.deepEqual(audit.metadata, {
    name: 'core.text.keywords',
    division: 'genesis',
    handler: 'core.text.keywords',
  });
});

test('registerTool maps store failures to stable errors with denied audit rows', async () => {
  const cases = [
    ['workspace_not_found', 'workspace_not_found', 404, 'not_member'],
    ['not_member', 'workspace_not_found', 404, 'not_member'],
    ['forbidden', 'forbidden', 403, 'insufficient_role'],
    ['division_forbidden', 'forbidden', 403, 'division_forbidden'],
    ['name_taken', 'name_taken', 409, 'name_taken'],
  ];
  for (const [storeStatus, code, status, reason] of cases) {
    const store = fakeStore();
    store.state.registerResult = { status: storeStatus };
    const service = createToolService({ store });
    await expectError(
      () =>
        service.registerTool(USER, WS, {
          name: 'core.text.keywords',
          division: 'genesis',
          handler: 'core.text.keywords',
        }),
      code,
      status,
    );
    const audit = store.state.audits.at(-1);
    assert.equal(audit.action, 'tool.register');
    assert.equal(audit.outcome, 'denied');
    assert.deepEqual(audit.metadata, { reason });
  }
});

test('setToolStatus validates lifecycle states and maps store failures', async () => {
  const store = fakeStore();
  const service = createToolService({ store });
  await expectError(() => service.setToolStatus(USER, WS, TOOL, { lifecycleState: 'on' }), 'invalid_lifecycle_state', 400);

  const updated = await service.setToolStatus(USER, WS, TOOL, { lifecycleState: 'active' });
  assert.equal(updated.id, TOOL);
  const okAudit = store.state.audits.at(-1);
  assert.equal(okAudit.action, 'tool.status_change');
  assert.equal(okAudit.outcome, 'ok');
  assert.deepEqual(okAudit.metadata, { name: 'core.text.keywords', from: 'draft', to: 'active' });

  const cases = [
    ['workspace_not_found', 'workspace_not_found', 404, 'not_member'],
    ['not_member', 'workspace_not_found', 404, 'not_member'],
    ['forbidden', 'forbidden', 403, 'insufficient_role'],
    ['division_forbidden', 'forbidden', 403, 'division_forbidden'],
    ['tool_not_found', 'tool_not_found', 404, 'tool_not_found'],
  ];
  for (const [storeStatus, code, status, reason] of cases) {
    const failing = fakeStore();
    failing.state.statusResult = { status: storeStatus };
    const svc = createToolService({ store: failing });
    await expectError(() => svc.setToolStatus(USER, WS, TOOL, { lifecycleState: 'active' }), code, status);
    const audit = failing.state.audits.at(-1);
    assert.equal(audit.action, 'tool.status_change');
    assert.equal(audit.outcome, 'denied');
    assert.deepEqual(audit.metadata, { reason });
  }
});

test('executeTool runs an allowlisted handler and records output without audit content', async () => {
  const store = fakeStore();
  const service = createToolService({ store });
  const execution = await service.executeTool(USER, WS, TOOL, {
    agentId: AGENT,
    input: { text: 'alpha beta alpha gamma' },
    correlationId: 'corr-fixed',
  });
  assert.equal(execution.status, 'SUCCEEDED');
  assert.deepEqual(execution.output, { keywords: ['alpha', 'beta', 'gamma'], wordCount: 4 });
  assert.equal(execution.correlationId, 'corr-fixed');
  assert.equal(execution.agentVersionId, VERSION);
  assert.equal(store.state.records.length, 1);
  const record = store.state.records[0];
  assert.equal(record.status, 'SUCCEEDED');
  assert.equal(record.errorCode, null);
  assert.equal(record.outputBytes, Buffer.byteLength(JSON.stringify(execution.output)));
  assert.deepEqual(record.inputKeys, ['text']);
  const audit = store.state.audits.at(-1);
  assert.equal(audit.action, 'tool.execute');
  assert.equal(audit.outcome, 'ok');
  assert.equal(audit.division, 'genesis');
  assert.deepEqual(audit.metadata, {
    toolName: 'core.text.keywords',
    agentId: AGENT,
    status: 'SUCCEEDED',
    errorCode: null,
  });
  assert.equal(JSON.stringify(audit).includes('alpha'), false, 'audit must not store input or output text');
});

test('executeTool accepts a required approved workflow approval', async () => {
  const store = fakeStore();
  store.state.tool = toolRow({ requires_approval: true });
  store.state.statusResult.tool = store.state.tool;
  const service = createToolService({ store });
  const execution = await service.executeTool(USER, WS, TOOL, {
    agentId: AGENT,
    input: { text: 'alpha beta' },
    workflowId: WF,
    approvalId: APPROVAL,
  });
  assert.equal(execution.status, 'SUCCEEDED');
  const record = store.state.records[0];
  assert.equal(record.approvalId, APPROVAL);
  assert.equal(record.workflowId, WF);
});

test('executeTool denies policy violations, records each denial and hides input text', async () => {
  const cases = [
    {
      name: 'viewer has no execute permission',
      setup: (s) => { s.state.role = 'viewer'; },
      args: {},
      code: 'forbidden',
      status: 403,
    },
    {
      name: 'developer cannot execute an AEGIS tool',
      setup: (s) => { s.state.tool = toolRow({ division: 'aegis' }); },
      args: {},
      code: 'forbidden',
      status: 403,
    },
    {
      name: 'tool must be active',
      setup: (s) => { s.state.tool = toolRow({ lifecycle_state: 'draft' }); },
      args: {},
      code: 'tool_not_active',
      status: 409,
    },
    {
      name: 'agent must exist',
      setup: (s) => { s.state.agent = null; },
      args: {},
      code: 'agent_not_found',
      status: 404,
    },
    {
      name: 'agent must be active',
      setup: (s) => { s.state.agent = agentRow({ lifecycle_state: 'draft' }); },
      args: {},
      code: 'agent_not_active',
      status: 409,
    },
    {
      name: 'agent division must match tool division',
      setup: (s) => { s.state.agent = agentRow({ division: 'aegis' }); },
      args: {},
      code: 'agent_division_mismatch',
      status: 403,
    },
    {
      name: 'tool must be in the agent allowlist',
      setup: (s) => { s.state.agent = agentRow({ tool_permissions: { allow: [], deny: [] } }); },
      args: {},
      code: 'tool_not_allowlisted',
      status: 403,
    },
    {
      name: 'agent deny list wins over allow list',
      setup: (s) => {
        s.state.agent = agentRow({
          tool_permissions: { allow: ['core.text.keywords'], deny: ['core.text.keywords'] },
        });
      },
      args: {},
      code: 'tool_denied_by_policy',
      status: 403,
    },
    {
      name: 'oversized input is rejected',
      setup: () => {},
      args: { input: { text: 'a'.repeat(5000) } },
      code: 'input_too_large',
      status: 413,
    },
    {
      name: 'approval-required tool needs an approval reference',
      setup: (s) => { s.state.tool = toolRow({ requires_approval: true }); },
      args: {},
      code: 'approval_required',
      status: 409,
    },
    {
      name: 'pending approval is rejected',
      setup: (s) => {
        s.state.tool = toolRow({ requires_approval: true });
        s.state.approval = { id: APPROVAL, status: 'PENDING', division: 'genesis' };
      },
      args: { workflowId: WF, approvalId: APPROVAL },
      code: 'approval_not_approved',
      status: 409,
    },
    {
      name: 'approval reference needs a workflow',
      setup: (s) => { s.state.tool = toolRow({ requires_approval: true }); },
      args: { approvalId: APPROVAL },
      code: 'invalid_approval',
      status: 400,
    },
    {
      name: 'workflow context must exist',
      setup: (s) => { s.state.workflow = null; },
      args: { workflowId: WF },
      code: 'invalid_workflow',
      status: 400,
    },
    {
      name: 'task context must match the agent',
      setup: (s) => { s.state.task = { id: TASK, workflow_id: WF, agent_id: MISSING }; },
      args: { workflowId: WF, taskId: TASK },
      code: 'invalid_task',
      status: 400,
    },
    {
      name: 'run context must match the agent',
      setup: (s) => {
        s.state.run = {
          id: RUN,
          workflow_id: WF,
          task_id: TASK,
          agent_id: MISSING,
          division: 'genesis',
        };
      },
      args: { workflowId: WF, taskId: TASK, runId: RUN },
      code: 'invalid_run',
      status: 400,
    },
  ];

  for (const c of cases) {
    const store = fakeStore();
    c.setup(store);
    const service = createToolService({ store });
    const body = {
      agentId: AGENT,
      input: { text: 'alpha secret-marker' },
      ...c.args,
    };
    await expectError(() => service.executeTool(USER, WS, TOOL, body), c.code, c.status);
    assert.equal(store.state.records.length, 1, c.name);
    assert.equal(store.state.records[0].status, 'DENIED', c.name);
    assert.equal(store.state.records[0].errorCode, c.code, c.name);
    const audit = store.state.audits.at(-1);
    assert.equal(audit.action, 'tool.execute', c.name);
    assert.equal(audit.outcome, 'denied', c.name);
    assert.equal(audit.metadata.errorCode, c.code, c.name);
    assert.equal(JSON.stringify(audit.metadata).includes('secret-marker'), false, c.name);
    assert.equal(JSON.stringify(store.state.records[0]).includes('secret-marker'), false, c.name);
  }
});

test('executeTool audits unknown workspaces and tools without an execution row', async () => {
  const outsiderStore = fakeStore();
  const outsiderService = createToolService({ store: outsiderStore });
  await expectError(
    () => outsiderService.executeTool('outsider', WS, TOOL, { agentId: AGENT, input: { text: 'alpha' } }),
    'workspace_not_found',
    404,
  );
  assert.equal(outsiderStore.state.records.length, 0);
  assert.equal(outsiderStore.state.audits.at(-1).outcome, 'denied');
  assert.deepEqual(outsiderStore.state.audits.at(-1).metadata, { reason: 'not_member' });

  const store = fakeStore();
  const service = createToolService({ store });
  await expectError(
    () => service.executeTool(USER, WS, MISSING, { agentId: AGENT, input: { text: 'alpha' } }),
    'tool_not_found',
    404,
  );
  assert.equal(store.state.records.length, 0);
  assert.equal(store.state.audits.at(-1).action, 'tool.execute');
  assert.equal(store.state.audits.at(-1).outcome, 'denied');
  assert.deepEqual(store.state.audits.at(-1).metadata, { reason: 'tool_not_found' });
});

test('executeTool validates the request envelope before policy checks', async () => {
  const store = fakeStore();
  const service = createToolService({ store });
  const cases = [
    [{ agentId: 'bad', input: { text: 'alpha' } }, 'invalid_agent', 400],
    [{ agentId: AGENT, input: ['alpha'] }, 'invalid_input', 400],
    [{ agentId: AGENT, input: { text: 'alpha' }, workflowId: 'bad' }, 'invalid_workflow', 400],
    [{ agentId: AGENT, input: { text: 'alpha' }, taskId: 'bad' }, 'invalid_task', 400],
    [{ agentId: AGENT, input: { text: 'alpha' }, runId: 'bad' }, 'invalid_run', 400],
    [{ agentId: AGENT, input: { text: 'alpha' }, approvalId: 'bad' }, 'invalid_approval', 400],
    [{ agentId: AGENT, input: { text: 'alpha' }, correlationId: 'x'.repeat(121) }, 'invalid_correlation_id', 400],
  ];
  for (const [body, code, status] of cases) {
    await expectError(() => service.executeTool(USER, WS, TOOL, body), code, status);
  }
  assert.equal(store.state.records.length, 0);
  assert.equal(store.state.audits.length, 0);
});

test('executeTool records handler input errors, timeouts and output limit failures', async () => {
  const invalidStore = fakeStore();
  const invalidService = createToolService({ store: invalidStore });
  await expectError(
    () => invalidService.executeTool(USER, WS, TOOL, { agentId: AGENT, input: {} }),
    'invalid_input',
    400,
  );
  assert.equal(invalidStore.state.records[0].status, 'FAILED');
  assert.equal(invalidStore.state.records[0].errorCode, 'invalid_input');
  assert.equal(invalidStore.state.audits.at(-1).outcome, 'error');

  const slowStore = fakeStore();
  slowStore.state.tool = toolRow({ name: 'slow.tool', handler: 'slow.tool', timeout_ms: 5 });
  slowStore.state.agent = agentRow({ tool_permissions: { allow: ['slow.tool'], deny: [] } });
  const slowService = createToolService({
    store: slowStore,
    handlers: {
      'slow.tool': () => new Promise((resolve) => setTimeout(() => resolve({ ok: true }), 50)),
    },
  });
  await expectError(
    () => slowService.executeTool(USER, WS, TOOL, { agentId: AGENT, input: { text: 'alpha' } }),
    'tool_timeout',
    504,
  );
  assert.equal(slowStore.state.records[0].status, 'TIMED_OUT');
  assert.equal(slowStore.state.records[0].errorCode, 'tool_timeout');
  assert.equal(slowStore.state.audits.at(-1).outcome, 'error');

  const bigStore = fakeStore();
  bigStore.state.tool = toolRow({ name: 'big.tool', handler: 'big.tool', max_output_bytes: 50 });
  bigStore.state.agent = agentRow({ tool_permissions: { allow: ['big.tool'], deny: [] } });
  const bigService = createToolService({
    store: bigStore,
    handlers: { 'big.tool': () => ({ blob: 'x'.repeat(500) }) },
  });
  await expectError(
    () => bigService.executeTool(USER, WS, TOOL, { agentId: AGENT, input: { text: 'alpha' } }),
    'output_too_large',
    500,
  );
  assert.equal(bigStore.state.records[0].status, 'FAILED');
  assert.equal(bigStore.state.records[0].errorCode, 'output_too_large');

  const boomStore = fakeStore();
  boomStore.state.tool = toolRow({ name: 'boom.tool', handler: 'boom.tool' });
  boomStore.state.agent = agentRow({ tool_permissions: { allow: ['boom.tool'], deny: [] } });
  const boomService = createToolService({
    store: boomStore,
    handlers: {
      'boom.tool': () => {
        throw new Error('handler secret detail');
      },
    },
  });
  await expectError(
    () => boomService.executeTool(USER, WS, TOOL, { agentId: AGENT, input: { text: 'alpha' } }),
    'tool_failed',
    500,
  );
  assert.equal(boomStore.state.records[0].errorCode, 'tool_failed');
  assert.equal(JSON.stringify(boomStore.state.audits).includes('handler secret detail'), false);

  const missingStore = fakeStore();
  missingStore.state.tool = toolRow({ handler: 'gone.tool' });
  const missingService = createToolService({ store: missingStore });
  await expectError(
    () => missingService.executeTool(USER, WS, TOOL, { agentId: AGENT, input: { text: 'alpha' } }),
    'tool_failed',
    500,
  );
  assert.equal(missingStore.state.records[0].status, 'FAILED');
});

test('reads and lists apply role division visibility and validate filters', async () => {
  const store = fakeStore();
  const service = createToolService({ store });

  await expectError(() => service.listTools(USER, WS, { division: 'aegis' }), 'forbidden', 403);
  const tools = await service.listTools(USER, WS, { division: 'genesis', lifecycleState: 'active' });
  assert.equal(tools[0].id, TOOL);
  assert.deepEqual(store.state.calls.at(-1)[1], {
    workspaceId: WS,
    actorId: USER,
    divisions: ['genesis'],
    division: 'genesis',
    lifecycleState: 'active',
  });

  store.state.tool = toolRow({ division: 'aegis' });
  await expectError(() => service.getTool(USER, WS, TOOL), 'forbidden', 403);
  store.state.tool = null;
  await expectError(() => service.getTool(USER, WS, TOOL), 'tool_not_found', 404);
  assert.equal(store.state.audits.at(-1).action, 'tool.access');
  assert.equal(store.state.audits.at(-1).outcome, 'denied');

  store.state.role = 'owner';
  store.state.tool = toolRow({ division: 'aegis' });
  assert.equal((await service.getTool(USER, WS, TOOL)).division, 'aegis');

  store.state.role = 'developer';
  store.state.executions = [executionRow({ output: { text: 'bounded output' } })];
  const listed = await service.listExecutions(USER, WS, { limit: '10' });
  assert.equal(listed[0].id, EXEC);
  assert.equal('output' in listed[0], false);
  assert.equal(store.state.calls.at(-1)[1].limit, 10);
  const detail = await service.getExecution(USER, WS, EXEC);
  assert.deepEqual(detail.output, { text: 'bounded output' });

  for (const [filters, code] of [
    [{ limit: '0' }, 'invalid_limit'],
    [{ limit: '101' }, 'invalid_limit'],
    [{ status: 'BAD' }, 'invalid_status'],
    [{ toolId: 'bad' }, 'invalid_tool'],
  ]) {
    await expectError(() => service.listExecutions(USER, WS, filters), code, 400);
  }
  await expectError(() => service.getExecution(USER, WS, MISSING), 'execution_not_found', 404);
  assert.equal(store.state.audits.at(-1).metadata.reason, 'execution_not_found');

  store.state.executions = [executionRow({ division: 'aegis' })];
  await expectError(() => service.getExecution(USER, WS, EXEC), 'forbidden', 403);
});

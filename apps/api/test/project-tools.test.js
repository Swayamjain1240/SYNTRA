import test from 'node:test';
import assert from 'node:assert/strict';
import { createToolService, ToolError } from '../src/tools/service.js';
import { createToolHandlers } from '../src/tools/handlers.js';
import { ProjectSandboxError } from '../src/sandbox/project-sandbox.js';

const WS = '11111111-1111-4111-8111-111111111111';
const TOOL = '22222222-2222-4222-8222-222222222222';
const EXEC = '33333333-3333-4333-8333-333333333333';
const AGENT = '44444444-4444-4444-8444-444444444444';
const VERSION = '55555555-5555-4555-8555-555555555555';
const USER = '66666666-6666-4666-8666-666666666666';
const WF = '77777777-7777-4777-8777-777777777777';
const APPROVAL = '88888888-8888-4888-8888-888888888888';
const PROJECT = '99999999-9999-4999-8999-999999999999';

const HANDLER = 'genesis.project.file.write';

function toolRow(overrides = {}) {
  return {
    id: TOOL,
    workspace_id: WS,
    name: HANDLER,
    description: 'Write a project file',
    division: 'genesis',
    handler: HANDLER,
    requires_approval: true,
    max_input_bytes: 16384,
    max_output_bytes: 8192,
    timeout_ms: 1000,
    lifecycle_state: 'active',
    created_at: '2026-12-31T00:00:00.000Z',
    updated_at: '2026-12-31T00:00:00.000Z',
    ...overrides,
  };
}

function fakeStore(overrides = {}) {
  const state = {
    role: 'developer',
    tool: toolRow(),
    agent: {
      id: AGENT,
      division: 'genesis',
      lifecycle_state: 'active',
      agent_version_id: VERSION,
      tool_permissions: { allow: [HANDLER, 'genesis.project.file.read'], deny: [] },
    },
    project: { id: PROJECT, status: 'ACTIVE' },
    approval: { id: APPROVAL, status: 'APPROVED', division: 'genesis' },
    workflow: { id: WF, division: 'genesis' },
    audits: [],
    records: [],
    registerResult: { status: 'ok', tool: toolRow() },
  };
  const base = {
    state,
    async getMembership() {
      return state.role;
    },
    async getTool({ workspaceId, toolId }) {
      return workspaceId === WS && toolId === TOOL ? state.tool : null;
    },
    async registerTool(payload) {
      state.registerResult.tool = toolRow({
        name: payload.tool.name,
        division: payload.tool.division,
        handler: payload.tool.handler,
        requires_approval: payload.tool.requiresApproval,
        max_input_bytes: payload.tool.maxInputBytes,
        max_output_bytes: payload.tool.maxOutputBytes,
        timeout_ms: payload.tool.timeoutMs,
      });
      return state.registerResult;
    },
    async getAgentForExecution({ workspaceId, agentId }) {
      return workspaceId === WS && agentId === AGENT ? state.agent : null;
    },
    async getProject({ workspaceId, projectId }) {
      return workspaceId === WS && projectId === PROJECT ? state.project : null;
    },
    async getWorkflow({ workspaceId, workflowId }) {
      return workspaceId === WS && workflowId === WF ? state.workflow : null;
    },
    async getApproval({ workspaceId, workflowId, approvalId }) {
      return workspaceId === WS && workflowId === WF && approvalId === APPROVAL
        ? state.approval
        : null;
    },
    async recordExecution(execution) {
      state.records.push(execution);
      return {
        id: EXEC,
        workspace_id: execution.workspaceId,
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
        project_id: execution.projectId,
        correlation_id: execution.correlationId,
        status: execution.status,
        input_bytes: execution.inputBytes,
        input_keys: execution.inputKeys,
        output: execution.output,
        output_bytes: execution.outputBytes,
        duration_ms: execution.durationMs,
        error_code: execution.errorCode,
        created_at: '2026-12-31T00:00:00.000Z',
      };
    },
    async audit(event) {
      state.audits.push(event);
    },
  };
  return Object.assign(base, overrides);
}

function handlerFor(tool) {
  return {
    async getTool() {
      return tool;
    },
  };
}

async function expectToolError(fn, code, status) {
  await assert.rejects(fn, (err) => {
    assert.ok(err instanceof ToolError);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

const baseBody = {
  agentId: AGENT,
  projectId: PROJECT,
  workflowId: WF,
  approvalId: APPROVAL,
  input: { path: 'src/app.js', content: 'secret-marker' },
};

test('project tool registration enforces GENESIS division and approval for mutating handlers', async () => {
  const store = fakeStore();
  const sandbox = async () => ({ path: 'x', bytes: 1 });
  const service = createToolService({ store, handlers: createToolHandlers({ projectSandbox: sandbox }) });
  const base = {
    name: HANDLER,
    division: 'genesis',
    handler: HANDLER,
    requiresApproval: true,
  };
  await expectToolError(
    () => service.registerTool(USER, WS, { ...base, division: 'aegis' }),
    'invalid_division',
    400,
  );
  await expectToolError(
    () => service.registerTool(USER, WS, { ...base, requiresApproval: false }),
    'invalid_requires_approval',
    400,
  );
  await expectToolError(
    () => service.registerTool(USER, WS, { ...base, requiresApproval: undefined }),
    'invalid_requires_approval',
    400,
  );
  const created = await service.registerTool(USER, WS, base);
  assert.equal(created.handler, HANDLER);
  assert.equal(created.requiresApproval, true);

  const read = await service.registerTool(USER, WS, {
    name: 'genesis.project.file.read',
    division: 'genesis',
    handler: 'genesis.project.file.read',
  });
  assert.equal(read.requiresApproval, false);
  assert.equal(store.state.audits.filter((a) => a.action === 'tool.register' && a.outcome === 'ok').length, 2);
});

test('project tool execution checks project boundary, approval and sandbox errors safely', async () => {
  const sandboxCalls = [];
  const sandbox = async (payload, context) => {
    sandboxCalls.push({ payload, context });
    if (payload.action === 'file.write' && payload.path === '../escape') {
      throw new ProjectSandboxError('path_outside_project');
    }
    if (payload.action === 'file.list') return { path: '', entries: [], count: 0, truncated: false };
    return { path: payload.path, bytes: Buffer.byteLength(payload.content) };
  };
  const handlers = createToolHandlers({ projectSandbox: sandbox });

  const store = fakeStore();
  const service = createToolService({ store, handlers });
  const execution = await service.executeTool(USER, WS, TOOL, baseBody);
  assert.equal(execution.status, 'SUCCEEDED');
  assert.equal(execution.projectId, PROJECT);
  assert.equal(execution.workflowId, WF);
  assert.equal(execution.approvalId, APPROVAL);
  assert.deepEqual(execution.output, { path: 'src/app.js', bytes: 13 });
  assert.equal(sandboxCalls.length, 1);
  assert.deepEqual(sandboxCalls[0].payload, {
    action: 'file.write',
    path: 'src/app.js',
    content: 'secret-marker',
  });
  assert.equal(sandboxCalls[0].context.workspaceId, WS);
  assert.equal(sandboxCalls[0].context.projectId, PROJECT);
  const audit = store.state.audits.at(-1);
  assert.equal(audit.action, 'tool.execute');
  assert.equal(audit.outcome, 'ok');
  assert.equal(audit.metadata.projectId, PROJECT);
  assert.equal(JSON.stringify(store.state.audits).includes('secret-marker'), false);
  assert.equal(JSON.stringify(store.state.records).includes('secret-marker'), false);

  const writeStore = fakeStore();
  const writeService = createToolService({ store: writeStore, handlers });
  const denied = await (async () => {
    try {
      await writeService.executeTool(USER, WS, TOOL, {
        ...baseBody,
        projectId: undefined,
        input: { path: 'src/app.js', content: 'secret-marker' },
      });
    } catch (err) {
      return err;
    }
    return null;
  })();
  assert.equal(denied.code, 'invalid_project');
  assert.equal(denied.status, 400);
  assert.equal(writeStore.state.records[0].status, 'DENIED');
  assert.equal(writeStore.state.records[0].errorCode, 'invalid_project');
  assert.equal(JSON.stringify(writeStore.state.records[0]).includes('secret-marker'), false);

  for (const [setup, args, code, status] of [
    [(s) => { s.state.project = null; }, baseBody, 'invalid_project', 400],
    [(s) => { s.state.project = { id: PROJECT, status: 'ARCHIVED' }; }, baseBody, 'project_archived', 409],
    [(s) => { s.state.approval = null; }, baseBody, 'approval_not_approved', 409],
  ]) {
    const s = fakeStore();
    setup(s);
    const svc = createToolService({ store: s, handlers });
    await expectToolError(() => svc.executeTool(USER, WS, TOOL, args), code, status);
    assert.equal(s.state.records[0].status, 'DENIED');
  }

  const escapeStore = fakeStore();
  const escapeService = createToolService({ store: escapeStore, handlers });
  await expectToolError(
    () => escapeService.executeTool(USER, WS, TOOL, {
      ...baseBody,
      input: { path: '../escape', content: 'secret-marker' },
    }),
    'path_outside_project',
    403,
  );
  assert.equal(escapeStore.state.records[0].status, 'DENIED');
  assert.equal(escapeStore.state.records[0].errorCode, 'path_outside_project');
  assert.equal(escapeStore.state.audits.at(-1).outcome, 'denied');
  assert.equal(JSON.stringify(escapeStore.state.audits).includes('../escape'), false);

  const unavailableStore = fakeStore();
  const unavailableService = createToolService({
    store: unavailableStore,
    handlers: createToolHandlers({
      projectSandbox: async () => {
        throw new ProjectSandboxError('sandbox_unavailable');
      },
    }),
  });
  await expectToolError(
    () => unavailableService.executeTool(USER, WS, TOOL, baseBody),
    'sandbox_unavailable',
    503,
  );
  assert.equal(unavailableStore.state.records[0].status, 'FAILED');
  assert.equal(unavailableStore.state.audits.at(-1).outcome, 'error');

  const timeoutStore = fakeStore();
  const timeoutService = createToolService({
    store: timeoutStore,
    handlers: createToolHandlers({
      projectSandbox: async () => {
        throw new ProjectSandboxError('sandbox_timeout');
      },
    }),
  });
  await expectToolError(
    () => timeoutService.executeTool(USER, WS, TOOL, baseBody),
    'tool_timeout',
    504,
  );
  assert.equal(timeoutStore.state.records[0].status, 'TIMED_OUT');
  assert.equal(timeoutStore.state.records[0].errorCode, 'tool_timeout');

  const invalidStore = fakeStore();
  const invalidService = createToolService({ store: invalidStore, handlers });
  await expectToolError(
    () => invalidService.executeTool(USER, WS, TOOL, { ...baseBody, input: { path: 'a', content: 'b', extra: 1 } }),
    'invalid_input',
    400,
  );
  assert.equal(invalidStore.state.records[0].status, 'FAILED');
  void handlerFor;
});

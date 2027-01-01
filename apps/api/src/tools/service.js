// Tool registry and controlled execution broker (CORE-11).
// Every call checks workspace role, division scope, tool state, active agent,
// agent tool allowlist, input limits, approval and correlation links.

import { randomUUID } from 'node:crypto';
import {
  hasPermission,
  canReadDivision,
  canManageDivision,
  readDivisionsForRole,
} from '../workspaces/permissions.js';
import {
  TOOL_HANDLERS,
  HandlerError,
  PolicyError,
  PROJECT_HANDLER_POLICIES,
} from './handlers.js';

export class ToolError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export const DIVISIONS = ['genesis', 'aegis'];
export const LIFECYCLE_STATES = ['draft', 'active', 'disabled', 'retired'];
export const EXECUTION_STATUSES = ['SUCCEEDED', 'FAILED', 'TIMED_OUT', 'DENIED'];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOOL_NAME_RE = /^[a-z0-9][a-z0-9._:-]{0,119}$/;
const DEFAULT_MAX_INPUT_BYTES = 4096;
const DEFAULT_MAX_OUTPUT_BYTES = 4096;
const DEFAULT_TIMEOUT_MS = 1000;
const HARD_MAX_BYTES = 16384;
const HARD_MAX_TIMEOUT_MS = 5000;

class HandlerTimeoutError extends Error {
  constructor() {
    super('timeout');
  }
}

function assertWorkspaceId(workspaceId) {
  if (!UUID_RE.test(String(workspaceId))) throw new ToolError('workspace_not_found', 404);
}

function assertToolId(toolId) {
  if (!UUID_RE.test(String(toolId))) throw new ToolError('tool_not_found', 404);
}

function cleanName(value) {
  if (typeof value !== 'string') throw new ToolError('invalid_name', 400);
  const name = value.trim();
  if (!TOOL_NAME_RE.test(name)) throw new ToolError('invalid_name', 400);
  return name;
}

function optionalText(value, max, code) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new ToolError(code, 400);
  const text = value.trim();
  if (text.length > max) throw new ToolError(code, 400);
  return text;
}

function cleanDivision(value) {
  if (!DIVISIONS.includes(value)) throw new ToolError('invalid_division', 400);
  return value;
}

function cleanLifecycle(value) {
  if (!LIFECYCLE_STATES.includes(value)) throw new ToolError('invalid_lifecycle_state', 400);
  return value;
}

function cleanBoolean(value, code) {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') throw new ToolError(code, 400);
  return value;
}

function cleanInteger(value, min, max, fallback, code) {
  if (value === undefined || value === null) return fallback;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ToolError(code, 400);
  }
  return value;
}

function cleanHandler(value, handlers) {
  if (
    typeof value !== 'string' ||
    !Object.prototype.hasOwnProperty.call(handlers, value) ||
    typeof handlers[value] !== 'function'
  ) {
    throw new ToolError('invalid_handler', 400);
  }
  return value;
}

function optionalUuid(value, code) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !UUID_RE.test(value)) throw new ToolError(code, 400);
  return value;
}

function cleanCorrelationId(value) {
  if (value === undefined || value === null || value === '') return randomUUID();
  if (typeof value !== 'string') throw new ToolError('invalid_correlation_id', 400);
  const text = value.trim();
  if (text.length < 1 || text.length > 120) throw new ToolError('invalid_correlation_id', 400);
  return text;
}

export function publicTool(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    division: row.division,
    handler: row.handler,
    requiresApproval: row.requires_approval,
    limits: {
      maxInputBytes: row.max_input_bytes,
      maxOutputBytes: row.max_output_bytes,
      timeoutMs: row.timeout_ms,
    },
    lifecycleState: row.lifecycle_state,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function publicExecution(row, { includeOutput = false } = {}) {
  const execution = {
    id: row.id,
    toolId: row.tool_id,
    toolName: row.tool_name,
    division: row.division,
    status: row.status,
    agentId: row.agent_id,
    agentVersionId: row.agent_version_id ?? null,
    actorUserId: row.actor_user_id ?? null,
    workflowId: row.workflow_id ?? null,
    taskId: row.task_id ?? null,
    runId: row.run_id ?? null,
    approvalId: row.approval_id ?? null,
    projectId: row.project_id ?? null,
    correlationId: row.correlation_id,
    inputBytes: row.input_bytes,
    outputBytes: row.output_bytes ?? null,
    durationMs: row.duration_ms,
    error: row.error_code ? { code: row.error_code } : null,
    createdAt: row.created_at,
  };
  if (includeOutput) execution.output = row.output ?? null;
  return execution;
}

async function runWithTimeout(handler, input, timeoutMs, context) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(() => handler(input, context)),
      new Promise((resolve, reject) => {
        void resolve;
        timer = setTimeout(() => reject(new HandlerTimeoutError()), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function createToolService({ store, handlers = TOOL_HANDLERS }) {
  const handlerMap = handlers ?? {};

  async function audit(event) {
    try {
      await store.audit(event);
    } catch {
      console.error('[tools] audit write failed');
    }
  }

  async function deniedAccess(actorId, workspaceId, action, reason, code, status) {
    await audit({
      actorUserId: actorId,
      workspaceId: code === 'workspace_not_found' ? null : workspaceId,
      action,
      resourceType: 'workspace',
      resourceId: workspaceId,
      outcome: 'denied',
      metadata: { reason },
    });
    throw new ToolError(code, status);
  }

  async function requireRead(actorId, workspaceId) {
    assertWorkspaceId(workspaceId);
    const role = await store.getMembership(workspaceId, actorId);
    if (!role) {
      await deniedAccess(actorId, workspaceId, 'tool.access', 'not_member', 'workspace_not_found', 404);
    }
    if (!hasPermission(role, 'tools.read')) {
      await deniedAccess(actorId, workspaceId, 'tool.access', 'insufficient_role', 'forbidden', 403);
    }
    return role;
  }

  async function registerTool(actorId, workspaceId, input = {}) {
    assertWorkspaceId(workspaceId);
    const name = cleanName(input.name);
    const description = optionalText(input.description, 1000, 'invalid_description');
    const division = cleanDivision(input.division);
    const handler = cleanHandler(input.handler, handlerMap);
    const requiresApproval = cleanBoolean(input.requiresApproval, 'invalid_requires_approval');
    const maxInputBytes = cleanInteger(
      input.maxInputBytes,
      1,
      HARD_MAX_BYTES,
      DEFAULT_MAX_INPUT_BYTES,
      'invalid_max_input_bytes',
    );
    const maxOutputBytes = cleanInteger(
      input.maxOutputBytes,
      1,
      HARD_MAX_BYTES,
      DEFAULT_MAX_OUTPUT_BYTES,
      'invalid_max_output_bytes',
    );
    const timeoutMs = cleanInteger(
      input.timeoutMs,
      1,
      HARD_MAX_TIMEOUT_MS,
      DEFAULT_TIMEOUT_MS,
      'invalid_timeout_ms',
    );
    const handlerPolicy = PROJECT_HANDLER_POLICIES[handler];
    if (handlerPolicy) {
      if (division !== handlerPolicy.division) throw new ToolError('invalid_division', 400);
      if (handlerPolicy.requiresApproval && requiresApproval !== true) {
        throw new ToolError('invalid_requires_approval', 400);
      }
    }

    const result = await store.registerTool({
      workspaceId,
      actorId,
      tool: {
        name,
        description,
        division,
        handler,
        requiresApproval,
        maxInputBytes,
        maxOutputBytes,
        timeoutMs,
      },
    });
    if (result.status !== 'ok') {
      const failures = {
        workspace_not_found: ['workspace_not_found', 404, 'not_member'],
        not_member: ['workspace_not_found', 404, 'not_member'],
        forbidden: ['forbidden', 403, 'insufficient_role'],
        division_forbidden: ['forbidden', 403, 'division_forbidden'],
        name_taken: ['name_taken', 409, 'name_taken'],
      };
      const [code, status, reason] = failures[result.status] ?? ['internal_error', 500, 'unknown'];
      await audit({
        actorUserId: actorId,
        workspaceId: code === 'workspace_not_found' ? null : workspaceId,
        action: 'tool.register',
        resourceType: 'workspace',
        resourceId: workspaceId,
        outcome: 'denied',
        metadata: { reason },
      });
      throw new ToolError(code, status);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'tool.register',
      resourceType: 'tool',
      resourceId: result.tool.id,
      outcome: 'ok',
      division,
      metadata: { name, division, handler },
    });
    return publicTool(result.tool);
  }

  async function listTools(actorId, workspaceId, filters = {}) {
    const role = await requireRead(actorId, workspaceId);
    let division = null;
    if (filters.division !== undefined && filters.division !== '') {
      division = cleanDivision(filters.division);
      if (!canReadDivision(role, division)) {
        await deniedAccess(actorId, workspaceId, 'tool.access', 'division_forbidden', 'forbidden', 403);
      }
    }
    const lifecycleState =
      filters.lifecycleState === undefined || filters.lifecycleState === ''
        ? null
        : cleanLifecycle(filters.lifecycleState);
    const rows = await store.listTools({
      workspaceId,
      actorId,
      divisions: readDivisionsForRole(role),
      division,
      lifecycleState,
    });
    return rows.map(publicTool);
  }

  async function getTool(actorId, workspaceId, toolId) {
    const role = await requireRead(actorId, workspaceId);
    assertToolId(toolId);
    const row = await store.getTool({ workspaceId, toolId });
    if (!row) {
      await audit({
        actorUserId: actorId,
        workspaceId,
        action: 'tool.access',
        resourceType: 'tool',
        resourceId: toolId,
        outcome: 'denied',
        metadata: { reason: 'tool_not_found' },
      });
      throw new ToolError('tool_not_found', 404);
    }
    if (!canReadDivision(role, row.division)) {
      await deniedAccess(actorId, workspaceId, 'tool.access', 'division_forbidden', 'forbidden', 403);
    }
    return publicTool(row);
  }

  async function setToolStatus(actorId, workspaceId, toolId, input = {}) {
    assertWorkspaceId(workspaceId);
    assertToolId(toolId);
    const lifecycleState = cleanLifecycle(input.lifecycleState);
    const result = await store.updateStatus({ workspaceId, actorId, toolId, lifecycleState });
    if (result.status !== 'ok') {
      const failures = {
        workspace_not_found: ['workspace_not_found', 404, 'not_member'],
        not_member: ['workspace_not_found', 404, 'not_member'],
        forbidden: ['forbidden', 403, 'insufficient_role'],
        division_forbidden: ['forbidden', 403, 'division_forbidden'],
        tool_not_found: ['tool_not_found', 404, 'tool_not_found'],
      };
      const [code, status, reason] = failures[result.status] ?? ['internal_error', 500, 'unknown'];
      await audit({
        actorUserId: actorId,
        workspaceId: code === 'workspace_not_found' ? null : workspaceId,
        action: 'tool.status_change',
        resourceType: code === 'tool_not_found' ? 'tool' : 'workspace',
        resourceId: code === 'tool_not_found' ? toolId : workspaceId,
        outcome: 'denied',
        metadata: { reason },
      });
      throw new ToolError(code, status);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'tool.status_change',
      resourceType: 'tool',
      resourceId: toolId,
      outcome: 'ok',
      division: result.tool.division,
      metadata: { name: result.tool.name, from: result.previous, to: lifecycleState },
    });
    return publicTool(result.tool);
  }

  async function recordAndDeny({
    actorId,
    workspaceId,
    tool,
    agentId,
    agentVersionId = null,
    workflowId = null,
    taskId = null,
    runId = null,
    approvalId = null,
    projectId = null,
    correlationId,
    inputBytes = 0,
    inputKeys = [],
    status = 'DENIED',
    code,
    httpStatus,
    durationMs = 0,
    auditOutcome = 'denied',
  }) {
    try {
      await store.recordExecution({
        workspaceId,
        toolId: tool.id,
        toolName: tool.name,
        division: tool.division,
        agentId,
        agentVersionId,
        actorId,
        workflowId,
        taskId,
        runId,
        approvalId,
        projectId,
        correlationId,
        status,
        inputBytes,
        inputKeys,
        output: null,
        outputBytes: null,
        durationMs,
        errorCode: code,
      });
    } catch {
      console.error('[tools] execution record failed');
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'tool.execute',
      resourceType: 'tool',
      resourceId: tool.id,
      outcome: auditOutcome,
      division: tool.division,
      metadata: {
        toolName: tool.name,
        agentId,
        status,
        errorCode: code,
        ...(projectId ? { projectId } : {}),
      },
    });
    throw new ToolError(code, httpStatus);
  }

  async function executeTool(actorId, workspaceId, toolId, raw = {}) {
    assertWorkspaceId(workspaceId);
    assertToolId(toolId);
    const agentId = raw.agentId;
    if (typeof agentId !== 'string' || !UUID_RE.test(agentId)) {
      throw new ToolError('invalid_agent', 400);
    }
    const input = raw.input;
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new ToolError('invalid_input', 400);
    }
    const workflowId = optionalUuid(raw.workflowId, 'invalid_workflow');
    const taskId = optionalUuid(raw.taskId, 'invalid_task');
    const runId = optionalUuid(raw.runId, 'invalid_run');
    const approvalId = optionalUuid(raw.approvalId, 'invalid_approval');
    const projectId = optionalUuid(raw.projectId, 'invalid_project');
    const correlationId = cleanCorrelationId(raw.correlationId);
    const inputBytes = Buffer.byteLength(JSON.stringify(input), 'utf8');
    const inputKeys = Object.keys(input).slice(0, 50);

    const role = await store.getMembership(workspaceId, actorId);
    if (!role) {
      await audit({
        actorUserId: actorId,
        workspaceId,
        action: 'tool.execute',
        resourceType: 'workspace',
        resourceId: workspaceId,
        outcome: 'denied',
        metadata: { reason: 'not_member' },
      });
      throw new ToolError('workspace_not_found', 404);
    }
    const tool = await store.getTool({ workspaceId, toolId });
    if (!tool) {
      await audit({
        actorUserId: actorId,
        workspaceId,
        action: 'tool.execute',
        resourceType: 'tool',
        resourceId: toolId,
        outcome: 'denied',
        metadata: { reason: 'tool_not_found' },
      });
      throw new ToolError('tool_not_found', 404);
    }

    const base = {
      actorId,
      workspaceId,
      tool,
      agentId,
      workflowId,
      taskId,
      runId,
      approvalId,
      projectId,
      correlationId,
      inputBytes,
      inputKeys,
    };

    if (!hasPermission(role, 'tools.execute')) {
      return recordAndDeny({ ...base, code: 'forbidden', httpStatus: 403 });
    }
    if (!canManageDivision(role, tool.division)) {
      return recordAndDeny({ ...base, code: 'forbidden', httpStatus: 403 });
    }
    if (tool.lifecycle_state !== 'active') {
      return recordAndDeny({ ...base, code: 'tool_not_active', httpStatus: 409 });
    }

    const agent = await store.getAgentForExecution({ workspaceId, agentId });
    if (!agent) {
      return recordAndDeny({ ...base, code: 'agent_not_found', httpStatus: 404 });
    }
    base.agentVersionId = agent.agent_version_id ?? null;
    if (agent.division !== tool.division) {
      return recordAndDeny({ ...base, code: 'agent_division_mismatch', httpStatus: 403 });
    }
    if (agent.lifecycle_state !== 'active') {
      return recordAndDeny({ ...base, code: 'agent_not_active', httpStatus: 409 });
    }
    const perms =
      agent.tool_permissions && typeof agent.tool_permissions === 'object'
        ? agent.tool_permissions
        : {};
    const allow = Array.isArray(perms.allow) ? perms.allow : [];
    const deny = Array.isArray(perms.deny) ? perms.deny : [];
    if (deny.includes(tool.name)) {
      return recordAndDeny({ ...base, code: 'tool_denied_by_policy', httpStatus: 403 });
    }
    if (!allow.includes(tool.name)) {
      return recordAndDeny({ ...base, code: 'tool_not_allowlisted', httpStatus: 403 });
    }
    if (inputBytes > tool.max_input_bytes || inputBytes > HARD_MAX_BYTES) {
      return recordAndDeny({ ...base, code: 'input_too_large', httpStatus: 413 });
    }

    const toolPolicy = PROJECT_HANDLER_POLICIES[tool.handler] ?? null;
    if (toolPolicy && !projectId) {
      return recordAndDeny({ ...base, code: 'invalid_project', httpStatus: 400 });
    }
    if (projectId) {
      const project = await store.getProject({ workspaceId, projectId });
      if (!project) {
        return recordAndDeny({ ...base, code: 'invalid_project', httpStatus: 400 });
      }
      if (project.status === 'ARCHIVED') {
        return recordAndDeny({ ...base, code: 'project_archived', httpStatus: 409 });
      }
    }

    if (workflowId) {
      const workflow = await store.getWorkflow({ workspaceId, workflowId });
      if (!workflow || workflow.division !== tool.division) {
        return recordAndDeny({ ...base, code: 'invalid_workflow', httpStatus: 400 });
      }
    }
    if (taskId) {
      const task = await store.getTask({ workspaceId, taskId });
      if (
        !task ||
        task.agent_id !== agentId ||
        (workflowId && task.workflow_id !== workflowId)
      ) {
        return recordAndDeny({ ...base, code: 'invalid_task', httpStatus: 400 });
      }
    }
    if (runId) {
      const run = await store.getRun({ workspaceId, runId });
      if (
        !run ||
        run.agent_id !== agentId ||
        run.division !== tool.division ||
        (workflowId && run.workflow_id !== workflowId) ||
        (taskId && run.task_id !== taskId)
      ) {
        return recordAndDeny({ ...base, code: 'invalid_run', httpStatus: 400 });
      }
    }
    if (approvalId && !workflowId) {
      return recordAndDeny({ ...base, code: 'invalid_approval', httpStatus: 400 });
    }
    if (tool.requires_approval && !approvalId) {
      return recordAndDeny({ ...base, code: 'approval_required', httpStatus: 409 });
    }
    if (approvalId) {
      const approval = await store.getApproval({ workspaceId, workflowId, approvalId });
      if (!approval || approval.status !== 'APPROVED' || approval.division !== tool.division) {
        return recordAndDeny({ ...base, code: 'approval_not_approved', httpStatus: 409 });
      }
    }

    const handler = handlerMap[tool.handler];
    if (typeof handler !== 'function') {
      return recordAndDeny({
        ...base,
        code: 'tool_failed',
        httpStatus: 500,
        status: 'FAILED',
        auditOutcome: 'error',
      });
    }

    const started = performance.now();
    let output;
    try {
      output = await runWithTimeout(handler, input, tool.timeout_ms, {
        workspaceId,
        projectId,
        workflowId,
        taskId,
        runId,
        approvalId,
        correlationId,
        agentId,
        timeoutMs: tool.timeout_ms,
      });
    } catch (err) {
      const durationMs = Math.max(0, Math.round(performance.now() - started));
      if (err instanceof HandlerTimeoutError || (err instanceof HandlerError && err.code === 'tool_timeout')) {
        return recordAndDeny({
          ...base,
          code: 'tool_timeout',
          httpStatus: 504,
          status: 'TIMED_OUT',
          durationMs,
          auditOutcome: 'error',
        });
      }
      if (err instanceof PolicyError) {
        return recordAndDeny({
          ...base,
          code: err.code,
          httpStatus: err.status,
          status: 'DENIED',
          durationMs,
          auditOutcome: 'denied',
        });
      }
      if (err instanceof HandlerError) {
        const failures = {
          sandbox_unavailable: ['sandbox_unavailable', 503],
          file_too_large: ['file_too_large', 413],
          not_found: ['not_found', 404],
          not_a_file: ['invalid_input', 400],
          not_a_directory: ['invalid_input', 400],
          check_unavailable: ['check_unavailable', 409],
          git_failed: ['git_failed', 500],
          invalid_path: ['invalid_input', 400],
        };
        const [code, httpStatus] = failures[err.code] ?? ['invalid_input', 400];
        return recordAndDeny({
          ...base,
          code,
          httpStatus,
          status: 'FAILED',
          durationMs,
          auditOutcome: 'error',
        });
      }
      return recordAndDeny({
        ...base,
        code: 'tool_failed',
        httpStatus: 500,
        status: 'FAILED',
        durationMs,
        auditOutcome: 'error',
      });
    }
    const durationMs = Math.max(0, Math.round(performance.now() - started));
    if (!output || typeof output !== 'object' || Array.isArray(output)) {
      return recordAndDeny({
        ...base,
        code: 'tool_failed',
        httpStatus: 500,
        status: 'FAILED',
        durationMs,
        auditOutcome: 'error',
      });
    }
    let serialized = null;
    try {
      serialized = JSON.stringify(output);
    } catch {
      serialized = null;
    }
    if (serialized === null) {
      return recordAndDeny({
        ...base,
        code: 'tool_failed',
        httpStatus: 500,
        status: 'FAILED',
        durationMs,
        auditOutcome: 'error',
      });
    }
    const outputBytes = Buffer.byteLength(serialized, 'utf8');
    if (outputBytes > tool.max_output_bytes || outputBytes > HARD_MAX_BYTES) {
      return recordAndDeny({
        ...base,
        code: 'output_too_large',
        httpStatus: 500,
        status: 'FAILED',
        durationMs,
        auditOutcome: 'error',
      });
    }

    const execution = await store.recordExecution({
      workspaceId,
      toolId: tool.id,
      toolName: tool.name,
      division: tool.division,
      agentId,
      agentVersionId: base.agentVersionId,
      actorId,
      workflowId,
      taskId,
      runId,
      approvalId,
      projectId,
      correlationId,
      status: 'SUCCEEDED',
      inputBytes,
      inputKeys,
      output,
      outputBytes,
      durationMs,
      errorCode: null,
    });
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'tool.execute',
      resourceType: 'tool',
      resourceId: tool.id,
      outcome: 'ok',
      division: tool.division,
      metadata: {
        toolName: tool.name,
        agentId,
        status: 'SUCCEEDED',
        errorCode: null,
        ...(projectId ? { projectId } : {}),
      },
    });
    return publicExecution(execution, { includeOutput: true });
  }

  async function listExecutions(actorId, workspaceId, filters = {}) {
    const role = await requireRead(actorId, workspaceId);
    let toolId = null;
    if (filters.toolId !== undefined && filters.toolId !== '') {
      if (typeof filters.toolId !== 'string' || !UUID_RE.test(filters.toolId)) {
        throw new ToolError('invalid_tool', 400);
      }
      toolId = filters.toolId;
    }
    let status = null;
    if (filters.status !== undefined && filters.status !== '') {
      if (!EXECUTION_STATUSES.includes(filters.status)) {
        throw new ToolError('invalid_status', 400);
      }
      status = filters.status;
    }
    let limit = 50;
    if (filters.limit !== undefined && filters.limit !== '') {
      const n = Number(filters.limit);
      if (!Number.isInteger(n) || n < 1 || n > 100) throw new ToolError('invalid_limit', 400);
      limit = n;
    }
    const rows = await store.listExecutions({
      workspaceId,
      actorId,
      divisions: readDivisionsForRole(role),
      toolId,
      status,
      limit,
    });
    return rows.map((row) => publicExecution(row));
  }

  async function getExecution(actorId, workspaceId, executionId) {
    const role = await requireRead(actorId, workspaceId);
    if (typeof executionId !== 'string' || !UUID_RE.test(executionId)) {
      throw new ToolError('execution_not_found', 404);
    }
    const row = await store.getExecution({ workspaceId, executionId });
    if (!row) {
      await audit({
        actorUserId: actorId,
        workspaceId,
        action: 'tool.access',
        resourceType: 'tool_execution',
        resourceId: executionId,
        outcome: 'denied',
        metadata: { reason: 'execution_not_found' },
      });
      throw new ToolError('execution_not_found', 404);
    }
    if (!canReadDivision(role, row.division)) {
      await deniedAccess(actorId, workspaceId, 'tool.access', 'division_forbidden', 'forbidden', 403);
    }
    return publicExecution(row, { includeOutput: true });
  }

  return {
    registerTool,
    listTools,
    getTool,
    setToolStatus,
    executeTool,
    listExecutions,
    getExecution,
  };
}

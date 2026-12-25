// Memory rules: scope validation, division authorization, expiry filter and audit (CORE-09).

import { hasPermission, canReadDivision, canManageDivision, DIVISIONS } from '../workspaces/permissions.js';

export class MemoryError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export const MEMORY_KINDS = ['fact', 'note', 'summary', 'reference'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY_RE = /^[a-z0-9][a-z0-9._-]{0,79}$/;

function publicMemory(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    division: row.division,
    workflowId: row.workflow_id,
    scope: row.workflow_id ? 'workflow' : 'division',
    key: row.key,
    kind: row.kind,
    content: row.content,
    metadata: row.metadata,
    createdByUserId: row.created_by_user_id,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

function cleanDivision(value) {
  if (!DIVISIONS.includes(value)) throw new MemoryError('invalid_division', 400);
  return value;
}

export function createMemoryService({ store }) {
  async function audit(event) {
    try {
      await store.audit(event);
    } catch {
      console.error('[memory] audit write failed');
    }
  }

  async function deny(actorId, workspaceId, action, reason, code, status, { resourceType = 'workspace', resourceId = workspaceId } = {}) {
    await audit({
      actorUserId: actorId,
      workspaceId: code === 'workspace_not_found' ? null : workspaceId,
      action,
      resourceType,
      resourceId,
      outcome: 'denied',
      metadata: { reason },
    });
    throw new MemoryError(code, status);
  }

  async function requireRole(actorId, workspaceId) {
    if (!UUID_RE.test(String(workspaceId))) throw new MemoryError('workspace_not_found', 404);
    const role = await store.getMembership(workspaceId, actorId);
    if (!role) {
      await deny(actorId, workspaceId, 'memory.access', 'not_member', 'workspace_not_found', 404);
    }
    return role;
  }

  async function createMemory(actorId, workspaceId, input = {}) {
    const role = await requireRole(actorId, workspaceId);
    if (!hasPermission(role, 'memory.write')) {
      await deny(actorId, workspaceId, 'memory.create', 'insufficient_role', 'forbidden', 403);
    }
    const body = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const division = cleanDivision(body.division);
    if (!canManageDivision(role, division)) {
      await deny(actorId, workspaceId, 'memory.create', 'division_forbidden', 'forbidden', 403);
    }
    const key = typeof body.key === 'string' ? body.key.trim() : '';
    if (!KEY_RE.test(key)) throw new MemoryError('invalid_key', 400);
    const kind = body.kind === undefined || body.kind === null || body.kind === '' ? 'fact' : body.kind;
    if (!MEMORY_KINDS.includes(kind)) throw new MemoryError('invalid_kind', 400);
    if (typeof body.content !== 'string') throw new MemoryError('invalid_content', 400);
    const content = body.content.trim();
    if (content.length < 1 || content.length > 8000) throw new MemoryError('invalid_content', 400);
    let metadata = {};
    if (body.metadata !== undefined && body.metadata !== null) {
      if (typeof body.metadata !== 'object' || Array.isArray(body.metadata)) {
        throw new MemoryError('invalid_metadata', 400);
      }
      if (JSON.stringify(body.metadata).length > 4000) throw new MemoryError('invalid_metadata', 400);
      metadata = body.metadata;
    }
    let workflowId = null;
    if (body.workflowId !== undefined && body.workflowId !== null && body.workflowId !== '') {
      if (typeof body.workflowId !== 'string' || !UUID_RE.test(body.workflowId)) {
        throw new MemoryError('invalid_workflow_id', 400);
      }
      workflowId = body.workflowId;
      const workflow = await store.getWorkflowScope(workspaceId, workflowId);
      if (!workflow || workflow.division !== division) {
        await deny(actorId, workspaceId, 'memory.create', 'workflow_not_found', 'workflow_not_found', 404, {
          resourceType: 'workflow',
          resourceId: workflowId,
        });
      }
    }
    let expiresAt = null;
    if (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== '') {
      const parsed = typeof body.expiresAt === 'string' ? Date.parse(body.expiresAt) : Number.NaN;
      if (!Number.isFinite(parsed) || parsed <= Date.now()) {
        throw new MemoryError('invalid_expires_at', 400);
      }
      expiresAt = new Date(parsed).toISOString();
    }
    let row;
    try {
      row = await store.insert({
        workspaceId,
        division,
        workflowId,
        key,
        kind,
        content,
        metadata,
        createdByUserId: actorId,
        expiresAt,
      });
    } catch (err) {
      if (err && err.code === '23505') throw new MemoryError('memory_key_taken', 409);
      throw err;
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'memory.create',
      resourceType: workflowId ? 'workflow' : 'workspace',
      resourceId: workflowId ?? workspaceId,
      outcome: 'ok',
      metadata: { division, workflowScoped: Boolean(workflowId), kind },
    });
    return publicMemory(row);
  }

  async function listMemory(actorId, workspaceId, filters = {}) {
    const role = await requireRole(actorId, workspaceId);
    if (!hasPermission(role, 'memory.read')) {
      await deny(actorId, workspaceId, 'memory.access', 'insufficient_role', 'forbidden', 403);
    }
    if (filters.division === undefined || filters.division === '') {
      throw new MemoryError('invalid_division', 400);
    }
    const division = cleanDivision(filters.division);
    if (!canReadDivision(role, division)) {
      await deny(actorId, workspaceId, 'memory.access', 'division_forbidden', 'forbidden', 403);
    }
    let workflowId = null;
    if (filters.workflowId !== undefined && filters.workflowId !== '') {
      if (typeof filters.workflowId !== 'string' || !UUID_RE.test(filters.workflowId)) {
        throw new MemoryError('invalid_workflow_id', 400);
      }
      workflowId = filters.workflowId;
      const workflow = await store.getWorkflowScope(workspaceId, workflowId);
      if (!workflow || workflow.division !== division) {
        await deny(actorId, workspaceId, 'memory.access', 'workflow_not_found', 'workflow_not_found', 404, {
          resourceType: 'workflow',
          resourceId: workflowId,
        });
      }
    }
    let kind = null;
    if (filters.kind !== undefined && filters.kind !== '') {
      if (!MEMORY_KINDS.includes(filters.kind)) throw new MemoryError('invalid_kind', 400);
      kind = filters.kind;
    }
    let q = null;
    if (filters.q !== undefined && filters.q !== '') {
      if (typeof filters.q !== 'string') throw new MemoryError('invalid_query', 400);
      q = filters.q.trim();
      if (q.length < 1 || q.length > 120) throw new MemoryError('invalid_query', 400);
    }
    let limit = 50;
    if (filters.limit !== undefined && filters.limit !== '') {
      const n = Number(filters.limit);
      if (!Number.isInteger(n) || n < 1 || n > 100) throw new MemoryError('invalid_limit', 400);
      limit = n;
    }
    const rows = await store.list({ workspaceId, division, workflowId, kind, q, limit });
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'memory.read',
      resourceType: workflowId ? 'workflow' : 'workspace',
      resourceId: workflowId ?? workspaceId,
      outcome: 'ok',
      metadata: { division, workflowScoped: Boolean(workflowId), count: rows.length },
    });
    return rows.map(publicMemory);
  }

  return { createMemory, listMemory };
}

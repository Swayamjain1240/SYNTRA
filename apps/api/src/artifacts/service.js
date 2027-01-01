// Workspace artifact service (CORE-12, FR-14).
// Artifacts hold bounded generated code, reports, documents or evidence references.
// Every read, download and create checks membership, role permission and division scope.
// Content is never written to audit rows.

import { createHash, randomUUID } from 'node:crypto';
import {
  hasPermission,
  canReadDivision,
  canManageDivision,
  readDivisionsForRole,
} from '../workspaces/permissions.js';
import {
  ArtifactError,
  ARTIFACT_KINDS,
  MAX_ARTIFACT_BYTES,
  UUID_RE,
  cleanDivision,
  cleanKind,
  cleanText,
  cleanDescription,
  cleanFilename,
  cleanMediaType,
  decodeContent,
  cleanExpectedSha256,
  optionalUuid,
  cleanCorrelationId,
} from './validation.js';

export { ArtifactError, ARTIFACT_KINDS, MAX_ARTIFACT_BYTES };

function assertWorkspaceId(workspaceId) {
  if (!UUID_RE.test(String(workspaceId))) throw new ArtifactError('workspace_not_found', 404);
}

function assertArtifactId(artifactId) {
  if (!UUID_RE.test(String(artifactId))) throw new ArtifactError('artifact_not_found', 404);
}

export function publicArtifact(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    division: row.division,
    kind: row.kind,
    title: row.title,
    filename: row.filename,
    mediaType: row.media_type,
    description: row.description,
    sizeBytes: row.size_bytes,
    sha256: row.sha256,
    workflowId: row.workflow_id ?? null,
    taskId: row.task_id ?? null,
    agentId: row.agent_id ?? null,
    runId: row.run_id ?? null,
    createdByUserId: row.created_by_user_id ?? null,
    correlationId: row.correlation_id,
    createdAt: row.created_at,
  };
}

export function createArtifactService({ store, newId = randomUUID }) {
  async function audit(event) {
    try {
      await store.audit(event);
    } catch {
      console.error('[artifacts] audit write failed');
    }
  }

  async function deniedAccess(actorId, workspaceId, action, reason, code, status, resourceId = workspaceId) {
    await audit({
      actorUserId: actorId,
      workspaceId: code === 'workspace_not_found' ? null : workspaceId,
      action,
      resourceType: resourceId === workspaceId ? 'workspace' : 'artifact',
      resourceId,
      outcome: 'denied',
      metadata: { reason },
    });
    throw new ArtifactError(code, status);
  }

  async function requireRead(actorId, workspaceId, action = 'artifact.access') {
    assertWorkspaceId(workspaceId);
    const role = await store.getMembership(workspaceId, actorId);
    if (!role) {
      await deniedAccess(actorId, workspaceId, action, 'not_member', 'workspace_not_found', 404);
    }
    if (!hasPermission(role, 'artifacts.read')) {
      await deniedAccess(actorId, workspaceId, action, 'insufficient_role', 'forbidden', 403);
    }
    return role;
  }

  async function validateLinks({ workspaceId, division, workflowId, taskId, agentId, runId }) {
    if (workflowId) {
      const workflow = await store.getWorkflow({ workspaceId, workflowId });
      if (!workflow || workflow.division !== division) return 'invalid_workflow';
    }
    if (taskId) {
      const task = await store.getTask({ workspaceId, taskId });
      if (!task || task.division !== division) return 'invalid_task';
      if (workflowId && task.workflow_id !== workflowId) return 'invalid_task';
      if (agentId && task.agent_id !== agentId) return 'invalid_task';
    }
    if (agentId) {
      const agent = await store.getAgent({ workspaceId, agentId });
      if (!agent || agent.division !== division) return 'invalid_agent';
    }
    if (runId) {
      const run = await store.getRun({ workspaceId, runId });
      if (!run || run.division !== division) return 'invalid_run';
      if (workflowId && run.workflow_id !== workflowId) return 'invalid_run';
      if (taskId && run.task_id !== taskId) return 'invalid_run';
      if (agentId && run.agent_id !== agentId) return 'invalid_run';
    }
    return null;
  }

  async function createArtifact(actorId, workspaceId, raw = {}) {
    assertWorkspaceId(workspaceId);
    const division = cleanDivision(raw.division);
    const kind = cleanKind(raw.kind);
    const title = cleanText(raw.title, 200, 'invalid_title');
    const filename = cleanFilename(raw.filename);
    const mediaType = cleanMediaType(raw.mediaType);
    const description = cleanDescription(raw.description);
    const content = decodeContent(raw.contentBase64);
    const expectedSha256 = cleanExpectedSha256(raw.sha256);
    const workflowId = optionalUuid(raw.workflowId, 'invalid_workflow');
    const taskId = optionalUuid(raw.taskId, 'invalid_task');
    const agentId = optionalUuid(raw.agentId, 'invalid_agent');
    const runId = optionalUuid(raw.runId, 'invalid_run');
    const correlationId = cleanCorrelationId(raw.correlationId) ?? newId();
    const sha256 = createHash('sha256').update(content).digest('hex');
    if (expectedSha256 && expectedSha256 !== sha256) {
      throw new ArtifactError('artifact_hash_mismatch', 400);
    }

    const role = await store.getMembership(workspaceId, actorId);
    if (!role) {
      await deniedAccess(actorId, workspaceId, 'artifact.create', 'not_member', 'workspace_not_found', 404);
    }
    if (!hasPermission(role, 'artifacts.manage')) {
      await deniedAccess(actorId, workspaceId, 'artifact.create', 'insufficient_role', 'forbidden', 403);
    }
    if (!canManageDivision(role, division)) {
      await audit({
        actorUserId: actorId,
        workspaceId,
        action: 'artifact.create',
        resourceType: 'workspace',
        resourceId: workspaceId,
        outcome: 'denied',
        metadata: { reason: 'division_forbidden' },
      });
      throw new ArtifactError('forbidden', 403);
    }

    const linkError = await validateLinks({
      workspaceId,
      division,
      workflowId,
      taskId,
      agentId,
      runId,
    });
    if (linkError) {
      await audit({
        actorUserId: actorId,
        workspaceId,
        action: 'artifact.create',
        resourceType: 'workspace',
        resourceId: workspaceId,
        outcome: 'denied',
        metadata: { reason: linkError },
      });
      throw new ArtifactError(linkError, 400);
    }

    const row = await store.insertArtifact({
      workspaceId,
      actorId,
      artifact: {
        division,
        kind,
        title,
        filename,
        mediaType,
        description,
        sizeBytes: content.length,
        sha256,
        content,
        workflowId,
        taskId,
        agentId,
        runId,
        correlationId,
      },
    });
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'artifact.create',
      resourceType: 'artifact',
      resourceId: row.id,
      outcome: 'ok',
      division,
      metadata: { kind, sizeBytes: row.size_bytes, sha256: row.sha256 },
    });
    return publicArtifact(row);
  }

  async function listArtifacts(actorId, workspaceId, filters = {}) {
    const role = await requireRead(actorId, workspaceId);
    let division = null;
    if (filters.division !== undefined && filters.division !== '') {
      division = cleanDivision(filters.division);
      if (!canReadDivision(role, division)) {
        await deniedAccess(actorId, workspaceId, 'artifact.access', 'division_forbidden', 'forbidden', 403);
      }
    }
    let kind = null;
    if (filters.kind !== undefined && filters.kind !== '') {
      kind = cleanKind(filters.kind);
    }
    let limit = 50;
    if (filters.limit !== undefined && filters.limit !== '') {
      const n = Number(filters.limit);
      if (!Number.isInteger(n) || n < 1 || n > 100) {
        throw new ArtifactError('invalid_limit', 400);
      }
      limit = n;
    }
    const rows = await store.listArtifacts({
      workspaceId,
      actorId,
      divisions: readDivisionsForRole(role),
      division,
      kind,
      limit,
    });
    return rows.map(publicArtifact);
  }

  async function loadReadable(actorId, workspaceId, artifactId, action) {
    const role = await requireRead(actorId, workspaceId, action);
    assertArtifactId(artifactId);
    const row = await store.getArtifact({ workspaceId, artifactId });
    if (!row) {
      await deniedAccess(
        actorId,
        workspaceId,
        action,
        'artifact_not_found',
        'artifact_not_found',
        404,
        artifactId,
      );
    }
    if (!canReadDivision(role, row.division)) {
      await deniedAccess(actorId, workspaceId, action, 'division_forbidden', 'forbidden', 403, artifactId);
    }
    return row;
  }

  async function getArtifact(actorId, workspaceId, artifactId) {
    const row = await loadReadable(actorId, workspaceId, artifactId, 'artifact.access');
    return publicArtifact(row);
  }

  async function downloadArtifact(actorId, workspaceId, artifactId) {
    const row = await loadReadable(actorId, workspaceId, artifactId, 'artifact.download');
    const content = Buffer.isBuffer(row.content) ? row.content : Buffer.from(row.content);
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'artifact.download',
      resourceType: 'artifact',
      resourceId: row.id,
      outcome: 'ok',
      division: row.division,
      metadata: { kind: row.kind, sizeBytes: row.size_bytes, sha256: row.sha256 },
    });
    return { artifact: publicArtifact(row), content };
  }

  async function deleteArtifact(actorId, workspaceId, artifactId) {
    const role = await requireRead(actorId, workspaceId, 'artifact.delete');
    assertArtifactId(artifactId);
    const row = await store.getArtifact({ workspaceId, artifactId });
    if (!row) {
      await deniedAccess(actorId, workspaceId, 'artifact.delete', 'artifact_not_found', 'artifact_not_found', 404, artifactId);
    }
    if (!hasPermission(role, 'artifacts.manage')) {
      await deniedAccess(actorId, workspaceId, 'artifact.delete', 'insufficient_role', 'forbidden', 403, artifactId);
    }
    if (!canManageDivision(role, row.division)) {
      await deniedAccess(actorId, workspaceId, 'artifact.delete', 'division_forbidden', 'forbidden', 403, artifactId);
    }
    await store.deleteArtifact({ workspaceId, artifactId });
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'artifact.delete',
      resourceType: 'artifact',
      resourceId: artifactId,
      outcome: 'ok',
      division: row.division,
      metadata: { kind: row.kind, sizeBytes: row.size_bytes, sha256: row.sha256 },
    });
    return { deleted: true };
  }

  return { createArtifact, listArtifacts, getArtifact, downloadArtifact, deleteArtifact };
}

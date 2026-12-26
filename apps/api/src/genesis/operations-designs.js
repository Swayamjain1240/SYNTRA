// GENESIS design proposal operations: reads and new draft versions (GEN-04).
// Submit and review live in operations-design-flow.js.

import { randomUUID } from 'node:crypto';
import { publicDesign } from './presenters.js';
import {
  cleanCreateDesignInput,
  cleanDesignKind,
  cleanDesignStatus,
} from './designs-validation.js';
import { buildArchitectureBaseline, buildDatabaseBaseline } from './designs-baseline.js';
import { DESIGN_RESOURCE, createDesignAccess } from './designs-access.js';

function proposalCounts(kind, proposal) {
  if (kind === 'architecture') {
    return {
      componentCount: proposal.components.length,
      decisionCount: proposal.decisions.length,
      dependencyCount: proposal.dependencies.length,
    };
  }
  return {
    entityCount: proposal.entities.length,
    relationshipCount: proposal.relationships.length,
    queryPatternCount: proposal.queryPatterns.length,
  };
}

export function createDesignOperations({ store, ctx, newId = randomUUID }) {
  const { requireReadProject, requireManageProject, requireDesignId } = createDesignAccess({
    store,
    ctx,
  });

  async function listDesigns(actorId, workspaceId, projectId, filters = {}) {
    await requireReadProject(actorId, workspaceId, projectId, 'designs.access');
    const kind = cleanDesignKind(filters.kind);
    const status = cleanDesignStatus(filters.status);
    const rows = await store.listDesigns({ workspaceId, projectId, kind, status });
    return rows.map(publicDesign);
  }

  async function getDesign(actorId, workspaceId, projectId, designId) {
    const action = 'designs.access';
    await requireReadProject(actorId, workspaceId, projectId, action);
    await requireDesignId(actorId, workspaceId, designId, action);
    const row = await store.getDesign({ workspaceId, projectId, designId });
    if (!row) {
      await ctx.deny(actorId, workspaceId, action, 'design_not_found', 'design_not_found', 404, null, DESIGN_RESOURCE);
    }
    return publicDesign(row);
  }

  async function getApprovedDesigns(actorId, workspaceId, projectId, filters = {}) {
    await requireReadProject(actorId, workspaceId, projectId, 'designs.access');
    const kind = cleanDesignKind(filters.kind);
    const rows = await store.getApprovedDesigns({ workspaceId, projectId, kind });
    return rows.map(publicDesign);
  }

  async function createDesign(actorId, workspaceId, projectId, input = {}) {
    const action = 'designs.create';
    const project = await requireManageProject(actorId, workspaceId, projectId, action);
    const { kind, proposal: supplied } = cleanCreateDesignInput(input);
    if (project.status === 'ARCHIVED') {
      await ctx.deny(actorId, workspaceId, action, 'project_archived', 'project_archived', 409, projectId, DESIGN_RESOURCE);
    }
    const requirement = await store.getApprovedRequirement({ workspaceId, projectId });
    if (!requirement) {
      await ctx.fail(actorId, workspaceId, action, 'requirement_not_approved', projectId, DESIGN_RESOURCE);
    }
    const proposal =
      supplied ??
      (kind === 'architecture'
        ? buildArchitectureBaseline(project, requirement)
        : buildDatabaseBaseline(project, requirement));
    const analysisMode = proposal.mode === 'llm' ? 'llm' : 'deterministic';
    const result = await store.createDesign({
      workspaceId,
      projectId,
      actorId,
      correlationId: newId(),
      kind,
      requirementId: requirement.id,
      analysisMode,
      summary: proposal.summary,
      proposal,
    });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, action, result.status, projectId, DESIGN_RESOURCE);
    }
    const row = result.design;
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action,
      resourceType: DESIGN_RESOURCE,
      resourceId: row.id,
      outcome: 'ok',
      metadata: {
        projectId,
        requirementId: row.requirement_id,
        requirementVersion: row.requirement_version,
        kind: row.kind,
        version: row.version,
        status: row.status,
        analysisMode: row.analysis_mode,
        ...proposalCounts(kind, proposal),
      },
    });
    return publicDesign(row);
  }

  return { listDesigns, getDesign, getApprovedDesigns, createDesign };
}

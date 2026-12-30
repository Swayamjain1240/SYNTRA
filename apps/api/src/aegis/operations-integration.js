// AEG-10 investigation orchestration and aggregate reporting operations.

import { InvestigationError, UUID_RE, plainObject, cleanIdempotencyKey } from './validation.js';
import { WorkflowError } from '../workflows/service.js';
import { AEGIS_INVESTIGATION_PLAN } from '../workflows/planner.js';
import { buildInvestigationReport } from './report.js';

const ORCHESTRATION_KEYS = ['requireApproval', 'idempotencyKey'];

function clip(value, max) {
  return value.length > max ? value.slice(0, max) : value;
}

export function createIntegrationOperations({
  store,
  ctx,
  workflowService = null,
  now = () => new Date().toISOString(),
}) {
  async function orchestrateInvestigation(actorId, workspaceId, investigationId, input = {}) {
    await ctx.requireManage(actorId, workspaceId, 'investigation.orchestrate', 'orchestration');
    if (!UUID_RE.test(String(investigationId))) {
      await ctx.deny(
        actorId,
        workspaceId,
        'investigation.orchestrate',
        'investigation_not_found',
        'investigation_not_found',
        404,
        null,
        'orchestration',
      );
    }
    const body = plainObject(input);
    for (const key of Object.keys(body)) {
      if (!ORCHESTRATION_KEYS.includes(key)) throw new InvestigationError('invalid_orchestration', 400);
    }
    let requireApproval = true;
    if (body.requireApproval !== undefined) {
      if (typeof body.requireApproval !== 'boolean') throw new InvestigationError('invalid_orchestration', 400);
      requireApproval = body.requireApproval;
    }
    const idempotencyKey = cleanIdempotencyKey(body.idempotencyKey);
    const investigation = await store.getInvestigation({ workspaceId, investigationId });
    if (!investigation) {
      await ctx.deny(
        actorId,
        workspaceId,
        'investigation.orchestrate',
        'investigation_not_found',
        'investigation_not_found',
        404,
        investigationId,
        'orchestration',
      );
    }
    if (!workflowService) {
      await ctx.fail(
        actorId,
        workspaceId,
        'investigation.orchestrate',
        'orchestration_unavailable',
        investigationId,
        'orchestration',
      );
    }
    let created = null;
    try {
      const result = await workflowService.createWorkflow(actorId, workspaceId, {
        division: 'aegis',
        title: clip(`Investigation: ${investigation.name}`, 160),
        objective: investigation.objective,
        investigationId,
        maxParallelTasks: 4,
        idempotencyKey,
      });
      created = result.workflow;
      const workflow = await workflowService.planWorkflow(actorId, workspaceId, created.id, {
        requireApproval,
        tasks: AEGIS_INVESTIGATION_PLAN,
      });
      await ctx.audit({
        actorUserId: actorId,
        workspaceId,
        action: 'investigation.orchestrate',
        resourceType: 'investigation',
        resourceId: investigationId,
        outcome: 'ok',
        metadata: {
          workflowId: created.id,
          taskCount: AEGIS_INVESTIGATION_PLAN.length,
          requireApproval,
          status: workflow.status,
        },
      });
      return workflow;
    } catch (err) {
      if (created) {
        try {
          await workflowService.cancelWorkflow(actorId, workspaceId, created.id);
        } catch {
          // The planning error remains the primary result.
        }
      }
      if (err instanceof InvestigationError) throw err;
      if (err instanceof WorkflowError) {
        await ctx.audit({
          actorUserId: actorId,
          workspaceId,
          action: 'investigation.orchestrate',
          resourceType: 'investigation',
          resourceId: investigationId,
          outcome: 'denied',
          metadata: { reason: err.code },
        });
        throw new InvestigationError(err.code, err.status);
      }
      throw err;
    }
  }

  async function getInvestigationReport(actorId, workspaceId, investigationId) {
    await ctx.requireRead(actorId, workspaceId, 'investigation.report_access', 'report');
    if (!UUID_RE.test(String(investigationId))) {
      await ctx.deny(
        actorId,
        workspaceId,
        'investigation.report_access',
        'investigation_not_found',
        'investigation_not_found',
        404,
        null,
        'report',
      );
    }
    const data = await store.getInvestigationReportData({ workspaceId, investigationId });
    if (!data) {
      await ctx.deny(
        actorId,
        workspaceId,
        'investigation.report_access',
        'investigation_not_found',
        'investigation_not_found',
        404,
        investigationId,
        'report',
      );
    }
    return buildInvestigationReport({ ...data, generatedAt: now() });
  }

  return { orchestrateInvestigation, getInvestigationReport };
}

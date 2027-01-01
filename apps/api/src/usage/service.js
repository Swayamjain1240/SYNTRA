// LLM usage rules: safe recording, quota checks, workspace reports and alerts (CORE-08).

import { hasPermission } from '../workspaces/permissions.js';

export class UsageError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROVIDER_RE = /^[a-z0-9][a-z0-9._-]{0,79}$/;
const STATUSES = ['ok', 'failed', 'denied'];
const DEFAULT_LIMITS = { workspaceDailyRequests: 500, workflowDailyRequests: 100, workflowCostBudgetUsd: 0 };

function text(value, max) {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t.length >= 1 && t.length <= max ? t : null;
}

function tokenText(value, max) {
  const t = text(value, max);
  return t && /^[A-Za-z0-9._:-]+$/.test(t) ? t : null;
}

function intIn(value, min, max, fallback = 0) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) return fallback;
  return Math.min(max, n);
}

function limitOf(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

function budgetOf(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function costBudgetState(usedUsd, limitUsd, alertRatio) {
  if (limitUsd <= 0) return { limitUsd: null, usedUsd, remainingUsd: null, status: 'unlimited' };
  const status = usedUsd >= limitUsd ? 'exceeded' : usedUsd >= limitUsd * alertRatio ? 'warning' : 'ok';
  return {
    limitUsd,
    usedUsd: Math.round(usedUsd * 1e6) / 1e6,
    remainingUsd: Math.round(Math.max(0, limitUsd - usedUsd) * 1e6) / 1e6,
    status,
  };
}

export function publicUsage(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    workflowId: row.workflow_id,
    taskId: row.task_id,
    runId: row.run_id,
    agentId: row.agent_id,
    correlationId: row.correlation_id,
    provider: row.provider,
    model: row.model,
    promptVersion: row.prompt_version ?? null,
    modelVersion: row.model_version ?? row.model,
    fallbackUsed: row.fallback_used === true,
    fallbackProvider: row.fallback_provider ?? null,
    taskClass: row.task_class,
    status: row.status,
    promptTokens: row.prompt_tokens,
    completionTokens: row.completion_tokens,
    totalTokens: row.total_tokens,
    tokensEstimated: row.tokens_estimated,
    latencyMs: row.latency_ms,
    estimatedCostUsd: Number(row.estimated_cost_usd),
    costEstimated: row.cost_estimated,
    attempts: row.attempts,
    requestId: row.request_id,
    errorCode: row.error_code,
    createdAt: row.created_at,
  };
}

function quotaState(used, limit, alertRatio) {
  if (limit <= 0) return { limit: null, used, remaining: null, status: 'unlimited' };
  const status = used >= limit ? 'exceeded' : used >= Math.ceil(limit * alertRatio) ? 'warning' : 'ok';
  return { limit, used, remaining: Math.max(0, limit - used), status };
}

export function createUsageService({ store, limits = {}, alertRatio = 0.8 }) {
  const workspaceLimit = limitOf(limits.workspaceDailyRequests, DEFAULT_LIMITS.workspaceDailyRequests);
  const workflowLimit = limitOf(limits.workflowDailyRequests, DEFAULT_LIMITS.workflowDailyRequests);
  const workflowCostBudgetUsd = budgetOf(limits.workflowCostBudgetUsd, DEFAULT_LIMITS.workflowCostBudgetUsd);

  async function recordLlmUsage({ run, llm }) {
    if (!llm || typeof llm !== 'object' || Array.isArray(llm)) return null;
    const provider = text(llm.provider, 80);
    const model = text(llm.model, 160);
    const taskClass = text(llm.taskClass, 80);
    const promptVersion = tokenText(llm.promptVersion, 80) ?? 'legacy';
    const modelVersion = text(llm.modelVersion, 160) ?? model;
    const fallbackUsed = llm.fallbackUsed === true;
    const fallbackProvider = fallbackUsed ? tokenText(llm.fallbackProvider, 80) : null;
    if (!provider || !model || !taskClass || !STATUSES.includes(llm.status)) return null;
    const promptTokens = intIn(llm.promptTokens, 0, 1_000_000_000);
    const completionTokens = intIn(llm.completionTokens, 0, 1_000_000_000);
    const totalTokens = Math.max(
      promptTokens + completionTokens,
      intIn(llm.totalTokens, 0, 2_000_000_000),
    );
    const cost = Number(llm.estimatedCostUsd);
    const estimatedCostUsd =
      Number.isFinite(cost) && cost >= 0 ? Math.min(1_000_000, Math.round(cost * 1e6) / 1e6) : 0;
    const row = await store.insert({
      workspaceId: run.workspace_id,
      workflowId: run.workflow_id,
      taskId: run.task_id,
      runId: run.id,
      agentId: run.agent_id ?? null,
      correlationId: run.correlation_id,
      provider,
      model,
      promptVersion,
      modelVersion,
      fallbackUsed,
      fallbackProvider,
      taskClass,
      status: llm.status,
      promptTokens,
      completionTokens,
      totalTokens,
      tokensEstimated: llm.tokensEstimated === true,
      latencyMs: intIn(llm.latencyMs, 0, 3_600_000),
      estimatedCostUsd,
      costEstimated: llm.costEstimated !== false,
      attempts: intIn(llm.attempts, 0, 10),
      requestId: tokenText(llm.requestId, 120),
      errorCode: tokenText(llm.errorCode, 120),
    });
    return publicUsage(row);
  }

  async function checkQuota(run) {
    if (workspaceLimit > 0) {
      const used = await store.countToday({ workspaceId: run.workspace_id });
      if (used >= workspaceLimit) {
        return { allowed: false, scope: 'workspace', used, limit: workspaceLimit };
      }
    }
    if (workflowLimit > 0) {
      const used = await store.countToday({
        workspaceId: run.workspace_id,
        workflowId: run.workflow_id,
      });
      if (used >= workflowLimit) {
        return { allowed: false, scope: 'workflow', used, limit: workflowLimit };
      }
    }
    if (workflowCostBudgetUsd > 0 && run.workflow_id) {
      const usedUsd = await store.getWorkflowCost({
        workspaceId: run.workspace_id,
        workflowId: run.workflow_id,
      });
      if (usedUsd >= workflowCostBudgetUsd) {
        return {
          allowed: false,
          scope: 'workflow',
          code: 'workflow_cost_budget_exceeded',
          used: Math.round(usedUsd * 1e6) / 1e6,
          limit: workflowCostBudgetUsd,
        };
      }
    }
    return { allowed: true, scope: null };
  }

  async function getUsage(actorId, workspaceId, filters = {}) {
    if (!UUID_RE.test(String(workspaceId))) throw new UsageError('workspace_not_found', 404);
    const role = await store.getMembership(workspaceId, actorId);
    if (!role) throw new UsageError('workspace_not_found', 404);
    if (!hasPermission(role, 'usage.read')) throw new UsageError('forbidden', 403);

    let workflowId = null;
    if (filters.workflowId !== undefined && filters.workflowId !== '') {
      if (!UUID_RE.test(String(filters.workflowId))) throw new UsageError('invalid_workflow_id', 400);
      workflowId = String(filters.workflowId);
    }
    let provider = null;
    if (filters.provider !== undefined && filters.provider !== '') {
      if (!PROVIDER_RE.test(String(filters.provider))) throw new UsageError('invalid_provider', 400);
      provider = String(filters.provider);
    }
    let limit = 50;
    if (filters.limit !== undefined && filters.limit !== '') {
      const n = Number(filters.limit);
      if (!Number.isInteger(n) || n < 1 || n > 100) throw new UsageError('invalid_limit', 400);
      limit = n;
    }

    const scope = { workspaceId, workflowId, provider };
    const [totals, byModel, byWorkflow, recent, wsUsed, wfUsed, wfCost] = await Promise.all([
      store.getTotals(scope),
      store.getByModel(scope),
      store.getByWorkflow(scope),
      store.list({ ...scope, limit }),
      store.countToday({ workspaceId }),
      workflowId ? store.countToday({ workspaceId, workflowId }) : Promise.resolve(null),
      workflowId && workflowCostBudgetUsd > 0 && typeof store.getWorkflowCost === 'function'
        ? store.getWorkflowCost({ workspaceId, workflowId })
        : Promise.resolve(0),
    ]);
    return {
      summary: {
        requests: totals.requests,
        okRequests: totals.ok_requests,
        failedRequests: totals.failed_requests,
        deniedRequests: totals.denied_requests,
        promptTokens: totals.prompt_tokens,
        completionTokens: totals.completion_tokens,
        totalTokens: totals.total_tokens,
        totalLatencyMs: totals.total_latency_ms,
        estimatedCostUsd: Number(totals.estimated_cost_usd),
      },
      quota: {
        workspace: quotaState(wsUsed, workspaceLimit, alertRatio),
        workflow: workflowId ? quotaState(wfUsed, workflowLimit, alertRatio) : null,
        costBudget: workflowId && workflowCostBudgetUsd > 0
          ? costBudgetState(wfCost, workflowCostBudgetUsd, alertRatio)
          : null,
        window: 'UTC day',
      },
      byModel: byModel.map((r) => ({
        provider: r.provider,
        model: r.model,
        requests: r.requests,
        totalTokens: r.total_tokens,
        estimatedCostUsd: Number(r.estimated_cost_usd),
      })),
      byWorkflow: byWorkflow.map((r) => ({
        workflowId: r.workflow_id,
        requests: r.requests,
        totalTokens: r.total_tokens,
        estimatedCostUsd: Number(r.estimated_cost_usd),
      })),
      recent: recent.map(publicUsage),
      filters: { workflowId, provider, limit },
    };
  }

  return { recordLlmUsage, checkQuota, getUsage };
}

// Worker process entry point (CORE-07). Runs background jobs from PostgreSQL queues.
// Start: npm run worker:start. Use WORKER_QUEUES=genesis or aegis for separate pools.

import { randomUUID } from 'node:crypto';
import { loadEnv, readConfig, getSecret } from '@syntra/shared-config';
import { createPool } from '@syntra/database';
import { createRuntimeClient } from '../runtime/index.js';
import { createRunStore } from '../runs/index.js';
import { createUsageService, createUsageStore } from '../usage/index.js';
import { createMemoryStore } from '../memory/index.js';
import {
  createNotificationService,
  createNotificationStore,
} from '../notifications/index.js';
import {
  createWorkflowStore,
  createWorkflowEngineStore,
  createWorkflowEngine,
} from '../workflows/index.js';
import {
  createJobStore,
  createJobWorker,
  runWorkerLoop,
  createAgentRunHandler,
  createAgentRunDeadLetterHandler,
  createWorkflowTickHandler,
} from './index.js';

function positiveInt(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : fallback;
}

function limitOr(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

function budgetOr(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function parseQueues(value) {
  const allowed = ['core', 'genesis', 'aegis'];
  const list = String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter((q) => allowed.includes(q));
  return list.length ? list : ['genesis', 'aegis'];
}

async function main() {
  const { loaded } = loadEnv();
  const config = readConfig(process.env);

  const pool = createPool({ env: process.env, target: 'local' });
  const runsStore = createRunStore(pool);
  const jobStore = createJobStore(pool);
  const usageStore = createUsageStore(pool);
  const usageLimits = {
    workspaceDailyRequests: limitOr(process.env.LLM_WORKSPACE_DAILY_REQUEST_LIMIT, 500),
    workflowDailyRequests: limitOr(process.env.LLM_WORKFLOW_DAILY_REQUEST_LIMIT, 100),
    workflowCostBudgetUsd: budgetOr(process.env.LLM_WORKFLOW_COST_BUDGET_USD, 0),
  };
  const usageService = createUsageService({ store: usageStore, limits: usageLimits });
  const notificationService = createNotificationService({
    store: createNotificationStore(pool),
    usageStore,
    limits: usageLimits,
  });
  const llmEnabled = String(process.env.LLM_ENABLED || '').toLowerCase() === 'true';

  const baseUrl = process.env.AI_RUNTIME_URL_LOCAL || `http://127.0.0.1:${config.ports.aiRuntime}`;
  const execSeconds = positiveInt(process.env.EXECUTION_TIMEOUT_SECONDS, 120);
  const runtimeClient = createRuntimeClient({
    baseUrl,
    token: getSecret(process.env, 'AI_RUNTIME_INTERNAL_TOKEN'),
    timeoutMs: execSeconds * 1000 + 5000,
  });

  const workflowStore = createWorkflowStore(pool);
  const engineStore = createWorkflowEngineStore(pool);
  const memoryStore = createMemoryStore(pool);
  const jobMaxAttempts = Math.min(10, positiveInt(process.env.JOB_MAX_ATTEMPTS, 3));
  const workflowEngine = createWorkflowEngine({
    workflowStore,
    engineStore,
    memoryStore,
    jobStore,
    jobMaxAttempts,
    retryDelayMs: limitOr(process.env.WORKFLOW_RETRY_DELAY_MS, 1000),
  });
  const notifyRunFinished = (run) => workflowEngine.scheduleForRun(run);

  const workerId = `worker-${process.pid}-${randomUUID().slice(0, 8)}`;
  const queues = parseQueues(process.env.WORKER_QUEUES);
  const worker = createJobWorker({
    store: jobStore,
    handlers: {
      'agent.run': createAgentRunHandler({
        runsStore,
        runtimeClient,
        usageService,
        quotaLimits: llmEnabled ? { enabled: true } : null,
        onRunFinished: notifyRunFinished,
        onUsageRecorded: (run) => notificationService.checkQuotaAlerts(run),
      }),
      'workflow.tick': createWorkflowTickHandler({ workflowEngine, notificationService }),
    },
    queues,
    workerId,
    leaseMs: positiveInt(process.env.JOB_LEASE_SECONDS, 180) * 1000,
    backoff: { baseDelayMs: positiveInt(process.env.JOB_RETRY_BASE_MS, 1000), maxDelayMs: 60000 },
    onDeadLetter: createAgentRunDeadLetterHandler({ runsStore, onRunFinished: notifyRunFinished }),
    logger: console,
  });

  const controller = new AbortController();
  const shutdown = () => controller.abort();
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  console.log(`[worker] started queues=${queues.join(',')} loadedKeys=${loaded.length}`);
  try {
    await runWorkerLoop(worker, {
      signal: controller.signal,
      pollIntervalMs: positiveInt(process.env.JOB_POLL_INTERVAL_MS, 1000),
    });
  } finally {
    await pool.end();
    console.log('[worker] stopped');
  }
}

main().catch(() => {
  console.error('[worker] stopped with an error');
  process.exitCode = 1;
});

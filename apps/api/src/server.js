// API entry point: load root .env, validate config, connect auth deps, listen on localhost.

import { loadEnv, readConfig, getSecret } from '@syntra/shared-config';
import { createPool } from '@syntra/database';
import { createApp } from './app.js';
import { createAuthService } from './auth/service.js';
import { createStore } from './auth/store.js';
import { createTokenService } from './auth/tokens.js';
import { createWorkspaceService, createWorkspaceStore } from './workspaces/index.js';
import { createAgentService, createAgentStore } from './agents/index.js';
import { createToolService, createToolStore, createToolHandlers } from './tools/index.js';
import {
  createProjectSandbox,
  cleanProjectSandboxImage,
  cleanProjectSandboxTimeout,
} from './sandbox/index.js';
import { createArtifactService, createArtifactStore } from './artifacts/index.js';
import { createRunService, createRunStore } from './runs/index.js';
import { createUsageService, createUsageStore } from './usage/index.js';
import { createWorkflowService, createWorkflowStore } from './workflows/index.js';
import { createMemoryService, createMemoryStore } from './memory/index.js';
import { createCommandService, createCommandStore } from './commands/index.js';
import { createProjectService, createProjectStore } from './genesis/index.js';
import {
  createInvestigationService,
  createInvestigationStore,
  createContainerEvidenceSandbox,
  runEvidenceSandbox,
  cleanSandboxImage,
  cleanSandboxTimeout,
} from './aegis/index.js';
import {
  createNotificationService,
  createNotificationStore,
} from './notifications/index.js';
import {
  createObservabilityService,
  createObservabilityStore,
  createRequestMetrics,
} from './observability/index.js';
import { createHttpGuard, parseAllowedOrigins } from './security/http-guard.js';

const HOST = '127.0.0.1';

function envLimit(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

function positiveEnv(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : fallback;
}

function main() {
  const { rootDir, loaded } = loadEnv();
  const config = readConfig(process.env);

  const pool = createPool({ env: process.env, target: 'local' });
  const tokens = createTokenService({
    accessSecret: getSecret(process.env, 'JWT_ACCESS_SECRET'),
    refreshSecret: getSecret(process.env, 'JWT_REFRESH_SECRET'),
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshTtl: process.env.JWT_REFRESH_TTL || '7d',
  });
  const store = createStore(pool);
  const delivery = { smtpEnabled: Boolean(config.features?.smtpEnabled), env: config.app.env };
  const authService = createAuthService({ store, tokens, delivery });
  const workspaceService = createWorkspaceService({ store: createWorkspaceStore(pool), delivery });
  const agentStore = createAgentStore(pool);
  const agentService = createAgentService({ store: agentStore });
  const projectSandbox = createProjectSandbox({
    image: cleanProjectSandboxImage(process.env.GENESIS_SANDBOX_IMAGE),
    timeoutMs: cleanProjectSandboxTimeout(process.env.GENESIS_SANDBOX_TIMEOUT_MS),
  });
  const toolService = createToolService({
    store: createToolStore(pool),
    handlers: createToolHandlers({ projectSandbox }),
  });
  const artifactService = createArtifactService({ store: createArtifactStore(pool) });
  const jobMaxAttempts = Number(process.env.JOB_MAX_ATTEMPTS) || 3;
  const runService = createRunService({
    store: createRunStore(pool),
    jobMaxAttempts: Math.min(10, Math.max(1, Math.trunc(jobMaxAttempts))),
  });
  const usageStore = createUsageStore(pool);
  const usageLimits = {
    workspaceDailyRequests: envLimit(process.env.LLM_WORKSPACE_DAILY_REQUEST_LIMIT, 500),
    workflowDailyRequests: envLimit(process.env.LLM_WORKFLOW_DAILY_REQUEST_LIMIT, 100),
  };
  const usageService = createUsageService({ store: usageStore, limits: usageLimits });
  const notificationService = createNotificationService({
    store: createNotificationStore(pool),
    usageStore,
    limits: usageLimits,
  });
  const workflowService = createWorkflowService({
    store: createWorkflowStore(pool),
    notificationService,
  });
  const memoryService = createMemoryService({ store: createMemoryStore(pool) });
  const commandService = createCommandService({
    store: createCommandStore(pool),
    notificationService,
  });
  const projectService = createProjectService({
    store: createProjectStore(pool),
    agentStore: createAgentStore(pool),
  });
  const sandboxRunner = process.env.AEGIS_SANDBOX_MODE === 'inprocess'
    ? runEvidenceSandbox
    : createContainerEvidenceSandbox({
      image: cleanSandboxImage(process.env.AEGIS_SANDBOX_IMAGE),
      timeoutMs: cleanSandboxTimeout(process.env.AEGIS_SANDBOX_TIMEOUT_MS),
    });
  const investigationService = createInvestigationService({
    store: createInvestigationStore(pool),
    agentStore,
    workflowService,
    sandboxRunner,
  });
  const requestMetrics = createRequestMetrics();
  const httpGuard = createHttpGuard({
    allowedOrigins: parseAllowedOrigins(process.env.CORS_ALLOWED_ORIGINS),
    rateLimit: { windowMs: 60000, max: positiveEnv(process.env.RATE_LIMIT_MAX, 600) },
    authRateLimit: { windowMs: 60000, max: positiveEnv(process.env.AUTH_RATE_LIMIT_MAX, 60) },
  });
  const observabilityService = createObservabilityService({
    store: createObservabilityStore(pool),
    usageService,
    notificationService,
    requestMetrics,
  });
  const app = createApp(config, {
    authService,
    workspaceService,
    agentService,
    runService,
    usageService,
    workflowService,
    memoryService,
    commandService,
    projectService,
    investigationService,
    notificationService,
    observabilityService,
    toolService,
    artifactService,
    requestMetrics,
    httpGuard,
  });

  const server = app.listen(config.ports.api, HOST, () => {
    console.log(
      `[api] ${config.app.name} listening on http://${HOST}:${config.ports.api} ` +
        `(env=${config.app.env}, root=${rootDir}, loadedKeys=${loaded.length})`,
    );
  });

  const shutdown = () => {
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();

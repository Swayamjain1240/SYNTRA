// API entry point: load root .env, validate config, connect auth deps, listen on localhost.

import { loadEnv, readConfig, getSecret } from '@syntra/shared-config';
import { createPool } from '@syntra/database';
import { createApp } from './app.js';
import { createAuthService } from './auth/service.js';
import { createStore } from './auth/store.js';
import { createTokenService } from './auth/tokens.js';
import { createWorkspaceService, createWorkspaceStore } from './workspaces/index.js';
import { createAgentService, createAgentStore } from './agents/index.js';
import { createRunService, createRunStore } from './runs/index.js';
import { createUsageService, createUsageStore } from './usage/index.js';
import { createWorkflowService, createWorkflowStore } from './workflows/index.js';
import { createMemoryService, createMemoryStore } from './memory/index.js';

const HOST = '127.0.0.1';

function envLimit(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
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
  const authService = createAuthService({ store, tokens });
  const workspaceService = createWorkspaceService({ store: createWorkspaceStore(pool) });
  const agentService = createAgentService({ store: createAgentStore(pool) });
  const jobMaxAttempts = Number(process.env.JOB_MAX_ATTEMPTS) || 3;
  const runService = createRunService({
    store: createRunStore(pool),
    jobMaxAttempts: Math.min(10, Math.max(1, Math.trunc(jobMaxAttempts))),
  });
  const usageService = createUsageService({
    store: createUsageStore(pool),
    limits: {
      workspaceDailyRequests: envLimit(process.env.LLM_WORKSPACE_DAILY_REQUEST_LIMIT, 500),
      workflowDailyRequests: envLimit(process.env.LLM_WORKFLOW_DAILY_REQUEST_LIMIT, 100),
    },
  });
  const workflowService = createWorkflowService({ store: createWorkflowStore(pool) });
  const memoryService = createMemoryService({ store: createMemoryStore(pool) });
  const app = createApp(config, {
    authService,
    workspaceService,
    agentService,
    runService,
    usageService,
    workflowService,
    memoryService,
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

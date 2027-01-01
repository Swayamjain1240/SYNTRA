// SYNTRA application API: Express app with health routes and domain routers.

import express from 'express';
import cookieParser from 'cookie-parser';
import { createAuthRouter } from './auth/routes.js';
import { createWorkspaceRouter, createInvitationRouter } from './workspaces/routes.js';
import { createAgentRouter } from './agents/routes.js';
import { createToolRouter } from './tools/routes.js';
import { createArtifactRouter } from './artifacts/routes.js';
import { createRunRouter } from './runs/routes.js';
import { createUsageRouter } from './usage/routes.js';
import { createWorkflowRouter } from './workflows/routes.js';
import { createMemoryRouter } from './memory/routes.js';
import { createCommandRouter } from './commands/routes.js';
import { createProjectRouter, createRosterRouter } from './genesis/routes.js';
import { createRequirementRouter } from './genesis/requirements-routes.js';
import { createDesignRouter } from './genesis/designs-routes.js';
import { createInvestigationRouter, createRosterRouter as createAegisRosterRouter } from './aegis/routes.js';
import { createNotificationRouter } from './notifications/routes.js';
import { createObservabilityRouter } from './observability/routes.js';
import { createRequestMetrics } from './observability/metrics.js';
import { createHttpGuard } from './security/http-guard.js';

export function createApp(
  config,
  {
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
    requestMetrics = createRequestMetrics(),
    httpGuard = createHttpGuard(),
  } = {},
) {
  const app = express();
  app.disable('x-powered-by');
  app.locals.requestMetrics = requestMetrics;

  app.use((req, res, next) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('cache-control', 'no-store');
    res.setHeader('referrer-policy', 'no-referrer');
    next();
  });
  app.use(requestMetrics.middleware);
  app.use(httpGuard);
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());

  app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok', app: config.app.name, env: config.app.env });
  });

  app.get('/', (req, res) => {
    res.status(200).json({ app: config.app.name, message: 'SYNTRA API is running' });
  });

  if (authService) {
    app.use('/api/auth', createAuthRouter({ authService, config }));
  }

  if (authService && runService) {
    app.use(
      '/api/workspaces/:workspaceId/agents/:agentId/runs',
      createRunRouter({ runService, authService }),
    );
  }

  if (authService && agentService) {
    app.use(
      '/api/workspaces/:workspaceId/agents',
      createAgentRouter({ agentService, authService }),
    );
  }

  if (authService && toolService) {
    app.use(
      '/api/workspaces/:workspaceId/tools',
      createToolRouter({ toolService, authService }),
    );
  }

  if (authService && artifactService) {
    app.use(
      '/api/workspaces/:workspaceId/artifacts',
      createArtifactRouter({ artifactService, authService }),
    );
  }

  if (authService && workflowService) {
    app.use(
      '/api/workspaces/:workspaceId/workflows',
      createWorkflowRouter({ workflowService, authService }),
    );
  }

  if (authService && memoryService) {
    app.use(
      '/api/workspaces/:workspaceId/memory',
      createMemoryRouter({ memoryService, authService }),
    );
  }

  if (authService && usageService) {
    app.use(
      '/api/workspaces/:workspaceId/usage',
      createUsageRouter({ usageService, authService }),
    );
  }

  if (authService && commandService) {
    app.use(
      '/api/workspaces/:workspaceId/commands',
      createCommandRouter({ commandService, authService }),
    );
  }

  if (authService && projectService) {
    app.use(
      '/api/workspaces/:workspaceId/genesis/projects/:projectId/requirements',
      createRequirementRouter({ projectService, authService }),
    );
    app.use(
      '/api/workspaces/:workspaceId/genesis/projects/:projectId/designs',
      createDesignRouter({ projectService, authService }),
    );
    app.use(
      '/api/workspaces/:workspaceId/genesis/projects',
      createProjectRouter({ projectService, authService }),
    );
    app.use(
      '/api/workspaces/:workspaceId/genesis/roster',
      createRosterRouter({ projectService, authService }),
    );
  }

  if (authService && investigationService) {
    app.use(
      '/api/workspaces/:workspaceId/aegis/investigations',
      createInvestigationRouter({ investigationService, authService }),
    );
    app.use(
      '/api/workspaces/:workspaceId/aegis/roster',
      createAegisRosterRouter({ investigationService, authService }),
    );
  }

  if (authService && notificationService) {
    app.use(
      '/api/workspaces/:workspaceId/notifications',
      createNotificationRouter({ notificationService, authService }),
    );
  }

  if (authService && observabilityService) {
    app.use(
      '/api/workspaces/:workspaceId/observability',
      createObservabilityRouter({ observabilityService, authService }),
    );
  }

  if (authService && workspaceService) {
    app.use('/api/invitations', createInvitationRouter({ workspaceService, authService }));
    app.use('/api/workspaces', createWorkspaceRouter({ workspaceService, authService }));
  }

  app.use((req, res) => {
    res.status(404).json({ error: 'not_found' });
  });

  app.use((err, req, res, next) => {
    void next;
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'payload_too_large' });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'invalid_json' });
    }
    console.error('[api] unexpected error');
    return res.status(500).json({ error: 'internal_error' });
  });

  return app;
}

// Express routes for /api/workspaces/:workspaceId/tools (CORE-11).
// Every route needs a Bearer access token and workspace membership.

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { ToolError } from './service.js';

export function createToolRouter({ toolService, authService }) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createRequireAuth(authService);

  function handle(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof ToolError) {
          return res.status(err.status).json({ error: err.code });
        }
        console.error('[tools] unexpected error');
        return res.status(500).json({ error: 'internal_error' });
      }
    };
  }

  router.use(requireAuth);

  router.get(
    '/',
    handle(async (req, res) => {
      const tools = await toolService.listTools(req.user.id, req.params.workspaceId, {
        division: req.query.division,
        lifecycleState: req.query.lifecycleState,
      });
      res.status(200).json({ tools });
    }),
  );

  router.post(
    '/',
    handle(async (req, res) => {
      const tool = await toolService.registerTool(req.user.id, req.params.workspaceId, req.body ?? {});
      res.status(201).json({ tool });
    }),
  );

  router.get(
    '/executions',
    handle(async (req, res) => {
      const executions = await toolService.listExecutions(req.user.id, req.params.workspaceId, {
        toolId: req.query.toolId,
        status: req.query.status,
        limit: req.query.limit,
      });
      res.status(200).json({ executions });
    }),
  );

  router.get(
    '/executions/:executionId',
    handle(async (req, res) => {
      const execution = await toolService.getExecution(
        req.user.id,
        req.params.workspaceId,
        req.params.executionId,
      );
      res.status(200).json({ execution });
    }),
  );

  router.get(
    '/:toolId',
    handle(async (req, res) => {
      const tool = await toolService.getTool(req.user.id, req.params.workspaceId, req.params.toolId);
      res.status(200).json({ tool });
    }),
  );

  router.patch(
    '/:toolId/status',
    handle(async (req, res) => {
      const { lifecycleState } = req.body ?? {};
      const tool = await toolService.setToolStatus(
        req.user.id,
        req.params.workspaceId,
        req.params.toolId,
        { lifecycleState },
      );
      res.status(200).json({ tool });
    }),
  );

  router.post(
    '/:toolId/execute',
    handle(async (req, res) => {
      const execution = await toolService.executeTool(
        req.user.id,
        req.params.workspaceId,
        req.params.toolId,
        req.body ?? {},
      );
      res.status(200).json({ execution });
    }),
  );

  return router;
}

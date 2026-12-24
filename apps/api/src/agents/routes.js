// Express routes for /api/workspaces/:workspaceId/agents (CORE-06).
// Every route needs a Bearer access token and workspace membership.

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { AgentError } from './service.js';

export function createAgentRouter({ agentService, authService }) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createRequireAuth(authService);

  function handle(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof AgentError) {
          return res.status(err.status).json({ error: err.code });
        }
        console.error('[agents] unexpected error');
        return res.status(500).json({ error: 'internal_error' });
      }
    };
  }

  router.use(requireAuth);

  router.get(
    '/',
    handle(async (req, res) => {
      const agents = await agentService.listAgents(req.user.id, req.params.workspaceId, {
        division: req.query.division,
        lifecycleState: req.query.lifecycleState,
      });
      res.status(200).json({ agents });
    }),
  );

  router.post(
    '/',
    handle(async (req, res) => {
      const agent = await agentService.createAgent(req.user.id, req.params.workspaceId, req.body ?? {});
      res.status(201).json({ agent });
    }),
  );

  router.get(
    '/:agentId',
    handle(async (req, res) => {
      const agent = await agentService.getAgent(
        req.user.id,
        req.params.workspaceId,
        req.params.agentId,
      );
      res.status(200).json({ agent });
    }),
  );

  router.post(
    '/:agentId/versions',
    handle(async (req, res) => {
      const agent = await agentService.addAgentVersion(
        req.user.id,
        req.params.workspaceId,
        req.params.agentId,
        req.body ?? {},
      );
      res.status(201).json({ agent });
    }),
  );

  router.patch(
    '/:agentId/status',
    handle(async (req, res) => {
      const { lifecycleState } = req.body ?? {};
      const agent = await agentService.setAgentStatus(
        req.user.id,
        req.params.workspaceId,
        req.params.agentId,
        { lifecycleState },
      );
      res.status(200).json({ agent });
    }),
  );

  return router;
}

// Express routes for /api/workspaces/:workspaceId/agents/:agentId/runs (CORE-07).
// Every route needs a Bearer access token and workspace membership.

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { RunError } from './service.js';

export function createRunRouter({ runService, authService }) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createRequireAuth(authService);

  function handle(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof RunError) {
          return res.status(err.status).json({ error: err.code });
        }
        console.error('[runs] unexpected error');
        return res.status(500).json({ error: 'internal_error' });
      }
    };
  }

  router.use(requireAuth);

  router.get(
    '/',
    handle(async (req, res) => {
      const runs = await runService.listRuns(
        req.user.id,
        req.params.workspaceId,
        req.params.agentId,
        { status: req.query.status },
      );
      res.status(200).json({ runs });
    }),
  );

  router.post(
    '/',
    handle(async (req, res) => {
      const result = await runService.createRun(
        req.user.id,
        req.params.workspaceId,
        req.params.agentId,
        req.body ?? {},
      );
      res.status(result.status === 'replay' ? 200 : 201).json({ run: result.run });
    }),
  );

  router.get(
    '/:runId',
    handle(async (req, res) => {
      const run = await runService.getRun(
        req.user.id,
        req.params.workspaceId,
        req.params.agentId,
        req.params.runId,
      );
      res.status(200).json({ run });
    }),
  );

  router.post(
    '/:runId/cancel',
    handle(async (req, res) => {
      const run = await runService.cancelRun(
        req.user.id,
        req.params.workspaceId,
        req.params.agentId,
        req.params.runId,
      );
      res.status(200).json({ run });
    }),
  );

  return router;
}

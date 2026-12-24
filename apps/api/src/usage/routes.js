// Express route for /api/workspaces/:workspaceId/usage (CORE-08).

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { UsageError } from './service.js';

export function createUsageRouter({ usageService, authService }) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createRequireAuth(authService);

  function handle(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof UsageError) {
          return res.status(err.status).json({ error: err.code });
        }
        console.error('[usage] unexpected error');
        return res.status(500).json({ error: 'internal_error' });
      }
    };
  }

  router.use(requireAuth);

  router.get(
    '/',
    handle(async (req, res) => {
      const usage = await usageService.getUsage(req.user.id, req.params.workspaceId, {
        workflowId: req.query.workflowId,
        provider: req.query.provider,
        limit: req.query.limit,
      });
      res.status(200).json({ usage });
    }),
  );

  return router;
}

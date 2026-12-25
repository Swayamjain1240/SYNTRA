// Express routes for /api/workspaces/:workspaceId/observability (CORE-10).

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { ObservabilityError } from './service.js';

export function createObservabilityRouter({ observabilityService, authService }) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createRequireAuth(authService);

  function handle(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof ObservabilityError) {
          return res.status(err.status).json({ error: err.code });
        }
        console.error('[observability] unexpected error');
        return res.status(500).json({ error: 'internal_error' });
      }
    };
  }

  router.use(requireAuth);

  router.get(
    '/overview',
    handle(async (req, res) => {
      const overview = await observabilityService.getOverview(
        req.user.id,
        req.params.workspaceId,
      );
      res.status(200).json({ overview });
    }),
  );

  router.get(
    '/audit',
    handle(async (req, res) => {
      const events = await observabilityService.listAudit(
        req.user.id,
        req.params.workspaceId,
        {
          action: req.query.action,
          outcome: req.query.outcome,
          division: req.query.division,
          resourceType: req.query.resourceType,
          limit: req.query.limit,
        },
      );
      res.status(200).json({ events });
    }),
  );

  router.get(
    '/traces/:correlationId',
    handle(async (req, res) => {
      const trace = await observabilityService.getTrace(
        req.user.id,
        req.params.workspaceId,
        req.params.correlationId,
      );
      res.status(200).json({ trace });
    }),
  );

  return router;
}

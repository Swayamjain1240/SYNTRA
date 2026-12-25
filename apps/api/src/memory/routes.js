// Express routes for /api/workspaces/:workspaceId/memory (CORE-09).

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { MemoryError } from './service.js';

export function createMemoryRouter({ memoryService, authService }) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createRequireAuth(authService);

  function handle(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof MemoryError) {
          return res.status(err.status).json({ error: err.code });
        }
        console.error('[memory] unexpected error');
        return res.status(500).json({ error: 'internal_error' });
      }
    };
  }

  router.use(requireAuth);

  router.get(
    '/',
    handle(async (req, res) => {
      const memory = await memoryService.listMemory(req.user.id, req.params.workspaceId, {
        division: req.query.division,
        workflowId: req.query.workflowId,
        kind: req.query.kind,
        q: req.query.q,
        limit: req.query.limit,
      });
      res.status(200).json({ memory });
    }),
  );

  router.post(
    '/',
    handle(async (req, res) => {
      const record = await memoryService.createMemory(
        req.user.id,
        req.params.workspaceId,
        req.body ?? {},
      );
      res.status(201).json({ memory: record });
    }),
  );

  return router;
}

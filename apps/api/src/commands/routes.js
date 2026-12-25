// Express routes for /api/workspaces/:workspaceId/commands (CORE-10).

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { CommandError } from './service.js';

export function createCommandRouter({ commandService, authService }) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createRequireAuth(authService);

  function handle(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof CommandError) {
          return res.status(err.status).json({ error: err.code });
        }
        console.error('[commands] unexpected error');
        return res.status(500).json({ error: 'internal_error' });
      }
    };
  }

  router.use(requireAuth);

  router.get(
    '/',
    handle(async (req, res) => {
      const commands = await commandService.listCommands(
        req.user.id,
        req.params.workspaceId,
        { status: req.query.status },
      );
      res.status(200).json({ commands });
    }),
  );

  router.post(
    '/',
    handle(async (req, res) => {
      const result = await commandService.createCommand(
        req.user.id,
        req.params.workspaceId,
        req.body ?? {},
      );
      res.status(result.status === 'replay' ? 200 : 201).json({ command: result.command });
    }),
  );

  router.get(
    '/:commandId',
    handle(async (req, res) => {
      const command = await commandService.getCommand(
        req.user.id,
        req.params.workspaceId,
        req.params.commandId,
      );
      res.status(200).json({ command });
    }),
  );

  router.post(
    '/:commandId/plan',
    handle(async (req, res) => {
      const command = await commandService.planCommand(
        req.user.id,
        req.params.workspaceId,
        req.params.commandId,
        req.body ?? {},
      );
      res.status(200).json({ command });
    }),
  );

  router.post(
    '/:commandId/approvals/:approvalId/decision',
    handle(async (req, res) => {
      const command = await commandService.decideApproval(
        req.user.id,
        req.params.workspaceId,
        req.params.commandId,
        req.params.approvalId,
        req.body ?? {},
      );
      res.status(200).json({ command });
    }),
  );

  return router;
}

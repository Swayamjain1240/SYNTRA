// Express routes for /api/workspaces/:workspaceId/notifications (CORE-10).

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { NotificationError } from './service.js';

export function createNotificationRouter({ notificationService, authService }) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createRequireAuth(authService);

  function handle(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof NotificationError) {
          return res.status(err.status).json({ error: err.code });
        }
        console.error('[notifications] unexpected error');
        return res.status(500).json({ error: 'internal_error' });
      }
    };
  }

  router.use(requireAuth);

  router.get(
    '/',
    handle(async (req, res) => {
      const inbox = await notificationService.listNotifications(
        req.user.id,
        req.params.workspaceId,
        { status: req.query.status, limit: req.query.limit },
      );
      res.status(200).json(inbox);
    }),
  );

  router.post(
    '/read-all',
    handle(async (req, res) => {
      const result = await notificationService.markAllRead(req.user.id, req.params.workspaceId);
      res.status(200).json(result);
    }),
  );

  router.post(
    '/:notificationId/read',
    handle(async (req, res) => {
      const notification = await notificationService.markRead(
        req.user.id,
        req.params.workspaceId,
        req.params.notificationId,
      );
      res.status(200).json({ notification });
    }),
  );

  return router;
}

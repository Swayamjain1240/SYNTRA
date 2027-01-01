// Express routes for /api/workspaces. Every route requires a Bearer access token.
// Responses never include password hashes, tokens or SQL details.

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { WorkspaceError } from './service.js';

export function createWorkspaceRouter({ workspaceService, authService }) {
  const router = express.Router();
  const requireAuth = createRequireAuth(authService);

  function handle(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof WorkspaceError) {
          return res.status(err.status).json({ error: err.code });
        }
        console.error('[workspaces] unexpected error');
        return res.status(500).json({ error: 'internal_error' });
      }
    };
  }

  router.use(requireAuth);

  router.post(
    '/',
    handle(async (req, res) => {
      const { name, slug } = req.body ?? {};
      const workspace = await workspaceService.createWorkspace(req.user.id, { name, slug });
      res.status(201).json({ workspace });
    }),
  );

  router.get(
    '/',
    handle(async (req, res) => {
      const workspaces = await workspaceService.listWorkspaces(req.user.id);
      res.status(200).json({ workspaces });
    }),
  );

  router.get(
    '/:workspaceId',
    handle(async (req, res) => {
      const workspace = await workspaceService.getWorkspace(req.user.id, req.params.workspaceId);
      res.status(200).json({ workspace });
    }),
  );

  router.patch(
    '/:workspaceId',
    handle(async (req, res) => {
      const { name } = req.body ?? {};
      const workspace = await workspaceService.updateWorkspace(req.user.id, req.params.workspaceId, {
        name,
      });
      res.status(200).json({ workspace });
    }),
  );

  router.get(
    '/:workspaceId/members',
    handle(async (req, res) => {
      const members = await workspaceService.listMembers(req.user.id, req.params.workspaceId);
      res.status(200).json({ members });
    }),
  );

  router.post(
    '/:workspaceId/members',
    handle(async (req, res) => {
      const { email, role } = req.body ?? {};
      const member = await workspaceService.addMember(req.user.id, req.params.workspaceId, {
        email,
        role,
      });
      res.status(201).json({ member });
    }),
  );

  router.patch(
    '/:workspaceId/members/:userId',
    handle(async (req, res) => {
      const { role } = req.body ?? {};
      const member = await workspaceService.updateMemberRole(
        req.user.id,
        req.params.workspaceId,
        req.params.userId,
        { role },
      );
      res.status(200).json({ member });
    }),
  );

  router.delete(
    '/:workspaceId/members/:userId',
    handle(async (req, res) => {
      await workspaceService.removeMember(req.user.id, req.params.workspaceId, req.params.userId);
      res.status(204).end();
    }),
  );

  router.get(
    '/:workspaceId/invitations',
    handle(async (req, res) => {
      const invitations = await workspaceService.listInvitations(req.user.id, req.params.workspaceId);
      res.status(200).json({ invitations });
    }),
  );

  router.post(
    '/:workspaceId/invitations',
    handle(async (req, res) => {
      const { email, role } = req.body ?? {};
      const result = await workspaceService.createInvitation(req.user.id, req.params.workspaceId, {
        email,
        role,
      });
      res.status(201).json({
        invitation: result.invitation,
        delivery: result.delivery,
        ...(result.token ? { localToken: result.token } : {}),
      });
    }),
  );

  router.delete(
    '/:workspaceId/invitations/:invitationId',
    handle(async (req, res) => {
      await workspaceService.revokeInvitation(
        req.user.id,
        req.params.workspaceId,
        req.params.invitationId,
      );
      res.status(204).end();
    }),
  );

  return router;
}

export function createInvitationRouter({ workspaceService, authService }) {
  const router = express.Router();
  const requireAuth = createRequireAuth(authService);

  router.post('/accept', requireAuth, async (req, res) => {
    try {
      const result = await workspaceService.acceptInvitation(req.user.id, req.body ?? {});
      res.status(200).json({ workspace: result.workspace, alreadyMember: result.alreadyMember });
    } catch (err) {
      if (err instanceof WorkspaceError) {
        return res.status(err.status).json({ error: err.code });
      }
      console.error('[workspaces] unexpected error');
      return res.status(500).json({ error: 'internal_error' });
    }
  });

  return router;
}

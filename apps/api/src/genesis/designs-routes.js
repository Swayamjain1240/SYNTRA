// Express routes for GENESIS design proposals:
// /api/workspaces/:workspaceId/genesis/projects/:projectId/designs (GEN-04).

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { ProjectError } from './service.js';

export function createDesignRouter({ projectService, authService }) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createRequireAuth(authService);

  function handle(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof ProjectError) {
          return res.status(err.status).json({ error: err.code });
        }
        console.error('[genesis] unexpected error');
        return res.status(500).json({ error: 'internal_error' });
      }
    };
  }

  router.use(requireAuth);

  router.get(
    '/',
    handle(async (req, res) => {
      const designs = await projectService.listDesigns(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        { kind: req.query.kind, status: req.query.status },
      );
      res.status(200).json({ designs });
    }),
  );

  router.post(
    '/',
    handle(async (req, res) => {
      const design = await projectService.createDesign(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        req.body ?? {},
      );
      res.status(201).json({ design });
    }),
  );

  router.get(
    '/approved',
    handle(async (req, res) => {
      const designs = await projectService.getApprovedDesigns(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        { kind: req.query.kind },
      );
      res.status(200).json({ designs });
    }),
  );

  router.get(
    '/:designId',
    handle(async (req, res) => {
      const design = await projectService.getDesign(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        req.params.designId,
      );
      res.status(200).json({ design });
    }),
  );

  router.post(
    '/:designId/submit',
    handle(async (req, res) => {
      const design = await projectService.submitDesign(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        req.params.designId,
        req.body ?? {},
      );
      res.status(200).json({ design });
    }),
  );

  router.post(
    '/:designId/review',
    handle(async (req, res) => {
      const design = await projectService.reviewDesign(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        req.params.designId,
        req.body ?? {},
      );
      res.status(200).json({ design });
    }),
  );

  return router;
}

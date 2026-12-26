// Express routes for GENESIS project requirements:
// /api/workspaces/:workspaceId/genesis/projects/:projectId/requirements (GEN-03).

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { ProjectError } from './service.js';

export function createRequirementRouter({ projectService, authService }) {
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
      const requirements = await projectService.listRequirements(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        { status: req.query.status },
      );
      res.status(200).json({ requirements });
    }),
  );

  router.post(
    '/analyze',
    handle(async (req, res) => {
      const requirement = await projectService.analyzeRequirements(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        req.body ?? {},
      );
      res.status(201).json({ requirement });
    }),
  );

  router.get(
    '/approved',
    handle(async (req, res) => {
      const requirement = await projectService.getApprovedRequirement(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
      );
      res.status(200).json({ requirement });
    }),
  );

  router.get(
    '/:requirementId',
    handle(async (req, res) => {
      const requirement = await projectService.getRequirement(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        req.params.requirementId,
      );
      res.status(200).json({ requirement });
    }),
  );

  router.patch(
    '/:requirementId',
    handle(async (req, res) => {
      const requirement = await projectService.updateRequirement(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        req.params.requirementId,
        req.body ?? {},
      );
      res.status(200).json({ requirement });
    }),
  );

  router.post(
    '/:requirementId/submit',
    handle(async (req, res) => {
      const requirement = await projectService.submitRequirement(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        req.params.requirementId,
        req.body ?? {},
      );
      res.status(200).json({ requirement });
    }),
  );

  router.post(
    '/:requirementId/revise',
    handle(async (req, res) => {
      const requirement = await projectService.reviseRequirement(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        req.params.requirementId,
        req.body ?? {},
      );
      res.status(201).json({ requirement });
    }),
  );

  router.post(
    '/:requirementId/review',
    handle(async (req, res) => {
      const requirement = await projectService.reviewRequirement(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        req.params.requirementId,
        req.body ?? {},
      );
      res.status(200).json({ requirement });
    }),
  );

  return router;
}

// Express routes for /api/workspaces/:workspaceId/genesis/projects (GEN-01).

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { ProjectError } from './service.js';

export function createProjectRouter({ projectService, authService }) {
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
      const projects = await projectService.listProjects(req.user.id, req.params.workspaceId, {
        status: req.query.status,
      });
      res.status(200).json({ projects });
    }),
  );

  router.post(
    '/',
    handle(async (req, res) => {
      const result = await projectService.createProject(
        req.user.id,
        req.params.workspaceId,
        req.body ?? {},
      );
      res.status(result.status === 'replay' ? 200 : 201).json({ project: result.project });
    }),
  );

  router.get(
    '/:projectId',
    handle(async (req, res) => {
      const project = await projectService.getProject(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
      );
      res.status(200).json({ project });
    }),
  );

  router.patch(
    '/:projectId',
    handle(async (req, res) => {
      const project = await projectService.updateProject(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        req.body ?? {},
      );
      res.status(200).json({ project });
    }),
  );

  router.put(
    '/:projectId/configuration',
    handle(async (req, res) => {
      const project = await projectService.configureProject(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
        req.body ?? {},
      );
      res.status(200).json({ project });
    }),
  );

  router.post(
    '/:projectId/activate',
    handle(async (req, res) => {
      const project = await projectService.activateProject(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
      );
      res.status(200).json({ project });
    }),
  );

  router.post(
    '/:projectId/archive',
    handle(async (req, res) => {
      const project = await projectService.archiveProject(
        req.user.id,
        req.params.workspaceId,
        req.params.projectId,
      );
      res.status(200).json({ project });
    }),
  );

  return router;
}

export function createRosterRouter({ projectService, authService }) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createRequireAuth(authService);

  router.use(requireAuth);

  router.post('/install', async (req, res) => {
    try {
      const result = await projectService.installRoster(
        req.user.id,
        req.params.workspaceId,
        req.body ?? {},
      );
      res.status(result.status === 'created' ? 201 : 200).json({ roster: result.roster });
    } catch (err) {
      if (err instanceof ProjectError) {
        return res.status(err.status).json({ error: err.code });
      }
      console.error('[genesis] unexpected error');
      return res.status(500).json({ error: 'internal_error' });
    }
  });

  return router;
}

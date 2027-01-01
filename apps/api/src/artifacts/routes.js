// Express routes for /api/workspaces/:workspaceId/artifacts (CORE-12).
// Every route needs a Bearer access token and workspace membership.

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { ArtifactError } from './service.js';

export function createArtifactRouter({ artifactService, authService }) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createRequireAuth(authService);

  function handle(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof ArtifactError) {
          return res.status(err.status).json({ error: err.code });
        }
        console.error('[artifacts] unexpected error');
        return res.status(500).json({ error: 'internal_error' });
      }
    };
  }

  router.use(requireAuth);

  router.get(
    '/',
    handle(async (req, res) => {
      const artifacts = await artifactService.listArtifacts(
        req.user.id,
        req.params.workspaceId,
        {
          division: req.query.division,
          kind: req.query.kind,
          limit: req.query.limit,
        },
      );
      res.status(200).json({ artifacts });
    }),
  );

  router.post(
    '/',
    handle(async (req, res) => {
      const artifact = await artifactService.createArtifact(
        req.user.id,
        req.params.workspaceId,
        req.body ?? {},
      );
      res.status(201).json({ artifact });
    }),
  );

  router.get(
    '/:artifactId/download',
    handle(async (req, res) => {
      const { artifact, content } = await artifactService.downloadArtifact(
        req.user.id,
        req.params.workspaceId,
        req.params.artifactId,
      );
      const safeName = artifact.filename.replace(/["\\\r\n]/g, '_');
      res.setHeader('content-type', artifact.mediaType);
      res.setHeader('content-length', String(content.length));
      res.setHeader('content-disposition', `attachment; filename="${safeName}"`);
      res.status(200).send(content);
    }),
  );

  router.delete(
    '/:artifactId',
    handle(async (req, res) => {
      await artifactService.deleteArtifact(
        req.user.id,
        req.params.workspaceId,
        req.params.artifactId,
      );
      res.status(204).end();
    }),
  );

  router.get(
    '/:artifactId',
    handle(async (req, res) => {
      const artifact = await artifactService.getArtifact(
        req.user.id,
        req.params.workspaceId,
        req.params.artifactId,
      );
      res.status(200).json({ artifact });
    }),
  );

  return router;
}

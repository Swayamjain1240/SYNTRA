// Express routes for /api/workspaces/:workspaceId/aegis/investigations (AEG-01).

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { InvestigationError } from './service.js';

export function createInvestigationRouter({ investigationService, authService }) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createRequireAuth(authService);

  function handle(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof InvestigationError) {
          return res.status(err.status).json({ error: err.code });
        }
        console.error('[aegis] unexpected error');
        return res.status(500).json({ error: 'internal_error' });
      }
    };
  }

  router.use(requireAuth);

  router.get(
    '/',
    handle(async (req, res) => {
      const investigations = await investigationService.listInvestigations(
        req.user.id,
        req.params.workspaceId,
        { status: req.query.status },
      );
      res.status(200).json({ investigations });
    }),
  );

  router.post(
    '/',
    handle(async (req, res) => {
      const result = await investigationService.createInvestigation(
        req.user.id,
        req.params.workspaceId,
        req.body ?? {},
      );
      res.status(result.status === 'replay' ? 200 : 201).json({ investigation: result.investigation });
    }),
  );

  router.get(
    '/:investigationId',
    handle(async (req, res) => {
      const investigation = await investigationService.getInvestigation(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
      );
      res.status(200).json({ investigation });
    }),
  );

  router.patch(
    '/:investigationId',
    handle(async (req, res) => {
      const investigation = await investigationService.updateInvestigation(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
        req.body ?? {},
      );
      res.status(200).json({ investigation });
    }),
  );

  router.put(
    '/:investigationId/configuration',
    handle(async (req, res) => {
      const investigation = await investigationService.configureInvestigation(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
        req.body ?? {},
      );
      res.status(200).json({ investigation });
    }),
  );

  router.post(
    '/:investigationId/activate',
    handle(async (req, res) => {
      const investigation = await investigationService.activateInvestigation(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
      );
      res.status(200).json({ investigation });
    }),
  );

  router.put(
    '/:investigationId/scope',
    handle(async (req, res) => {
      const investigation = await investigationService.setScope(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
        req.body ?? {},
      );
      res.status(200).json({ investigation });
    }),
  );

  router.post(
    '/:investigationId/authorization',
    handle(async (req, res) => {
      const investigation = await investigationService.grantAuthorization(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
        req.body ?? {},
      );
      res.status(200).json({ investigation });
    }),
  );

  router.delete(
    '/:investigationId/authorization',
    handle(async (req, res) => {
      const investigation = await investigationService.revokeAuthorization(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
      );
      res.status(200).json({ investigation });
    }),
  );

  router.get(
    '/:investigationId/evidence',
    handle(async (req, res) => {
      const evidence = await investigationService.listEvidence(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
      );
      res.status(200).json({ evidence });
    }),
  );

  router.post(
    '/:investigationId/evidence',
    handle(async (req, res) => {
      const result = await investigationService.ingestEvidence(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
        req.body ?? {},
      );
      res.status(201).json({ evidence: result.evidence });
    }),
  );

  router.get(
    '/:investigationId/evidence/:evidenceId',
    handle(async (req, res) => {
      const evidence = await investigationService.getEvidence(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
        req.params.evidenceId,
      );
      res.status(200).json({ evidence });
    }),
  );

  router.post(
    '/:investigationId/evidence/:evidenceId/parse',
    handle(async (req, res) => {
      const analysis = await investigationService.parseEvidence(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
        req.params.evidenceId,
        req.body ?? {},
      );
      res.status(201).json({ analysis });
    }),
  );

  router.get(
    '/:investigationId/evidence/:evidenceId/download',
    handle(async (req, res) => {
      const { evidence, content } = await investigationService.downloadEvidence(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
        req.params.evidenceId,
      );
      const safeName = evidence.filename.replace(/["\\\r\n]/g, '_');
      res.setHeader('content-type', 'application/octet-stream');
      res.setHeader('content-length', String(content.length));
      res.setHeader('content-disposition', `attachment; filename="${safeName}"`);
      res.status(200).send(content);
    }),
  );

  router.get(
    '/:investigationId/evidence/:evidenceId/analyses',
    handle(async (req, res) => {
      const analyses = await investigationService.listEvidenceAnalyses(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
        req.params.evidenceId,
      );
      res.status(200).json({ analyses });
    }),
  );

  router.post(
    '/:investigationId/orchestration',
    handle(async (req, res) => {
      const workflow = await investigationService.orchestrateInvestigation(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
        req.body ?? {},
      );
      res.status(201).json({ workflow });
    }),
  );

  router.get(
    '/:investigationId/report',
    handle(async (req, res) => {
      const report = await investigationService.getInvestigationReport(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
      );
      res.status(200).json({ report });
    }),
  );

  router.post(
    '/:investigationId/archive',
    handle(async (req, res) => {
      const investigation = await investigationService.archiveInvestigation(
        req.user.id,
        req.params.workspaceId,
        req.params.investigationId,
      );
      res.status(200).json({ investigation });
    }),
  );

  return router;
}

export function createRosterRouter({ investigationService, authService }) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createRequireAuth(authService);

  router.use(requireAuth);

  router.post('/install', async (req, res) => {
    try {
      const result = await investigationService.installRoster(
        req.user.id,
        req.params.workspaceId,
        req.body ?? {},
      );
      res.status(result.status === 'created' ? 201 : 200).json({ roster: result.roster });
    } catch (err) {
      if (err instanceof InvestigationError) {
        return res.status(err.status).json({ error: err.code });
      }
      console.error('[aegis] unexpected error');
      return res.status(500).json({ error: 'internal_error' });
    }
  });

  return router;
}

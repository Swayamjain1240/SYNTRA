// Express routes for /api/workspaces/:workspaceId/workflows (CORE-09).

import express from 'express';
import { createRequireAuth } from '../auth/require-auth.js';
import { WorkflowError } from './service.js';

export function createWorkflowRouter({ workflowService, authService }) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createRequireAuth(authService);

  function handle(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof WorkflowError) {
          return res.status(err.status).json({ error: err.code });
        }
        console.error('[workflows] unexpected error');
        return res.status(500).json({ error: 'internal_error' });
      }
    };
  }

  router.use(requireAuth);

  router.get(
    '/',
    handle(async (req, res) => {
      const workflows = await workflowService.listWorkflows(req.user.id, req.params.workspaceId, {
        division: req.query.division,
        status: req.query.status,
      });
      res.status(200).json({ workflows });
    }),
  );

  router.post(
    '/',
    handle(async (req, res) => {
      const result = await workflowService.createWorkflow(
        req.user.id,
        req.params.workspaceId,
        req.body ?? {},
      );
      res.status(result.status === 'replay' ? 200 : 201).json({ workflow: result.workflow });
    }),
  );

  router.get(
    '/:workflowId',
    handle(async (req, res) => {
      const workflow = await workflowService.getWorkflow(
        req.user.id,
        req.params.workspaceId,
        req.params.workflowId,
      );
      res.status(200).json({ workflow });
    }),
  );

  router.post(
    '/:workflowId/plan',
    handle(async (req, res) => {
      const workflow = await workflowService.planWorkflow(
        req.user.id,
        req.params.workspaceId,
        req.params.workflowId,
        req.body ?? {},
      );
      res.status(200).json({ workflow });
    }),
  );

  router.post(
    '/:workflowId/start',
    handle(async (req, res) => {
      const workflow = await workflowService.startWorkflow(
        req.user.id,
        req.params.workspaceId,
        req.params.workflowId,
      );
      res.status(200).json({ workflow });
    }),
  );

  router.post(
    '/:workflowId/approvals/:approvalId/decision',
    handle(async (req, res) => {
      const workflow = await workflowService.decideApproval(
        req.user.id,
        req.params.workspaceId,
        req.params.workflowId,
        req.params.approvalId,
        req.body ?? {},
      );
      res.status(200).json({ workflow });
    }),
  );

  router.post(
    '/:workflowId/pause',
    handle(async (req, res) => {
      const workflow = await workflowService.pauseWorkflow(
        req.user.id,
        req.params.workspaceId,
        req.params.workflowId,
      );
      res.status(200).json({ workflow });
    }),
  );

  router.post(
    '/:workflowId/resume',
    handle(async (req, res) => {
      const workflow = await workflowService.resumeWorkflow(
        req.user.id,
        req.params.workspaceId,
        req.params.workflowId,
      );
      res.status(200).json({ workflow });
    }),
  );

  router.post(
    '/:workflowId/cancel',
    handle(async (req, res) => {
      const workflow = await workflowService.cancelWorkflow(
        req.user.id,
        req.params.workspaceId,
        req.params.workflowId,
      );
      res.status(200).json({ workflow });
    }),
  );

  return router;
}

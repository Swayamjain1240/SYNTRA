// AEGIS investigation service entry (AEG-01, AEG-02, AEG-03).

import { randomUUID } from 'node:crypto';
import { createInvestigationContext } from './context.js';
import { createCoreOperations } from './operations-core.js';
import { createConfigOperations } from './operations-config.js';
import { createScopeOperations } from './operations-scope.js';
import { createEvidenceOperations } from './operations-evidence.js';
import { createRosterOperations } from './operations-roster.js';
import { createIntegrationOperations } from './operations-integration.js';
import { createAnalysisOperations } from './operations-analysis.js';
import { createContainerEvidenceSandbox } from './container-sandbox.js';

export { InvestigationError, INVESTIGATION_STATUSES, INCIDENT_TYPES } from './validation.js';
export { EVIDENCE_KINDS } from './scope-validation.js';
export { SANDBOX_LIMITS, runEvidenceSandbox, SandboxError } from './evidence-sandbox.js';
export {
  CONTAINER_LIMITS,
  DEFAULT_SANDBOX_IMAGE,
  createContainerEvidenceSandbox,
  buildDockerArgs,
  cleanSandboxImage,
  cleanSandboxTimeout,
} from './container-sandbox.js';
export {
  publicInvestigation,
  publicInvestigationDetail,
  publicEvidence,
  publicEvidenceAnalysis,
  publicRosterAgent,
} from './presenters.js';
export { AEGIS_ROSTER, AEGIS_ROSTER_ROLES } from './roster.js';

export function createInvestigationService({
  store,
  agentStore = null,
  workflowService = null,
  newId = randomUUID,
  now = () => new Date().toISOString(),
  sandboxRunner = createContainerEvidenceSandbox(),
}) {
  const ctx = createInvestigationContext({ store });
  return {
    ...createCoreOperations({ store, ctx, newId }),
    ...createConfigOperations({ store, ctx }),
    ...createScopeOperations({ store, ctx }),
    ...createEvidenceOperations({ store, ctx, newId }),
    ...createAnalysisOperations({ store, ctx, newId, sandboxRunner }),
    ...createRosterOperations({ store, ctx, agentStore }),
    ...createIntegrationOperations({ store, ctx, workflowService, now }),
  };
}

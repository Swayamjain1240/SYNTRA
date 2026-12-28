// AEGIS investigation service entry (AEG-01, AEG-02).

import { randomUUID } from 'node:crypto';
import { createInvestigationContext } from './context.js';
import { createCoreOperations } from './operations-core.js';
import { createConfigOperations } from './operations-config.js';
import { createScopeOperations } from './operations-scope.js';
import { createEvidenceOperations } from './operations-evidence.js';

export { InvestigationError, INVESTIGATION_STATUSES, INCIDENT_TYPES } from './validation.js';
export { EVIDENCE_KINDS } from './scope-validation.js';
export {
  publicInvestigation,
  publicInvestigationDetail,
  publicEvidence,
} from './presenters.js';

export function createInvestigationService({ store, newId = randomUUID }) {
  const ctx = createInvestigationContext({ store });
  return {
    ...createCoreOperations({ store, ctx, newId }),
    ...createConfigOperations({ store, ctx }),
    ...createScopeOperations({ store, ctx }),
    ...createEvidenceOperations({ store, ctx, newId }),
  };
}

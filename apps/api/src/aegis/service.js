// AEGIS investigation service entry (AEG-01).

import { createInvestigationContext } from './context.js';
import { createCoreOperations } from './operations-core.js';
import { createConfigOperations } from './operations-config.js';

export { InvestigationError, INVESTIGATION_STATUSES, INCIDENT_TYPES } from './validation.js';
export { publicInvestigation, publicInvestigationDetail } from './presenters.js';

export function createInvestigationService({ store }) {
  const ctx = createInvestigationContext({ store });
  return {
    ...createCoreOperations({ store, ctx }),
    ...createConfigOperations({ store, ctx }),
  };
}

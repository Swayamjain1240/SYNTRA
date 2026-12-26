// GENESIS project service entry: composes core, configuration, roster, requirement and design
// operations (GEN-01, GEN-02, GEN-03, GEN-04). Logic lives in validation.js, presenters.js,
// context.js, operations-*.js, roster.js, requirements-validation.js and designs-*.js.

import { randomUUID } from 'node:crypto';
import { createProjectContext } from './context.js';
import { createCoreOperations } from './operations-core.js';
import { createConfigOperations } from './operations-config.js';
import { createRosterOperations } from './operations-roster.js';
import { createRequirementOperations } from './operations-requirements.js';
import { createRequirementFlowOperations } from './operations-requirement-flow.js';
import { createDesignOperations } from './operations-designs.js';
import { createDesignFlowOperations } from './operations-design-flow.js';

export { ProjectError, PROJECT_STATUSES } from './validation.js';
export { REQUIREMENT_STATUSES } from './requirements-validation.js';
export { DESIGN_KINDS, DESIGN_STATUSES } from './designs-validation.js';
export {
  publicProject,
  publicProjectDetail,
  publicRosterAgent,
  publicRequirement,
  publicDesign,
} from './presenters.js';
export { GENESIS_ROSTER, ROSTER_ROLES } from './roster.js';

export function createProjectService({ store, agentStore = null, newId = randomUUID }) {
  const ctx = createProjectContext({ store });
  return {
    ...createCoreOperations({ store, ctx, newId }),
    ...createConfigOperations({ store, ctx }),
    ...createRosterOperations({ store, ctx, agentStore }),
    ...createRequirementOperations({ store, ctx, newId }),
    ...createRequirementFlowOperations({ store, ctx, newId }),
    ...createDesignOperations({ store, ctx, newId }),
    ...createDesignFlowOperations({ store, ctx }),
  };
}

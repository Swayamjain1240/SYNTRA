// GENESIS project service entry: composes core and configuration operations (GEN-01).
// Logic lives in validation.js, presenters.js, context.js, operations-core.js and operations-config.js.

import { randomUUID } from 'node:crypto';
import { createProjectContext } from './context.js';
import { createCoreOperations } from './operations-core.js';
import { createConfigOperations } from './operations-config.js';

export { ProjectError, PROJECT_STATUSES } from './validation.js';
export { publicProject, publicProjectDetail } from './presenters.js';

export function createProjectService({ store, newId = randomUUID }) {
  const ctx = createProjectContext({ store });
  return {
    ...createCoreOperations({ store, ctx, newId }),
    ...createConfigOperations({ store, ctx }),
  };
}

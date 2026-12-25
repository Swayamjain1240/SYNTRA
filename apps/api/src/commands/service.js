// Command Center service entry: composes create, query and approval operations (CORE-10).
// Logic lives in validation.js, presenters.js, context.js, operations-query.js and operations-approval.js.

import { randomUUID } from 'node:crypto';
import { createCommandContext } from './context.js';
import { createQueryOperations } from './operations-query.js';
import { createApprovalOperations } from './operations-approval.js';

export { CommandError, COMMAND_STATUSES } from './validation.js';
export { publicCommand, publicCommandDetail } from './presenters.js';

export function createCommandService({ store, notificationService = null, newId = randomUUID }) {
  const ctx = createCommandContext({ store, notificationService });
  return {
    ...createQueryOperations({ store, ctx, newId }),
    ...createApprovalOperations({ store, ctx, notificationService }),
  };
}

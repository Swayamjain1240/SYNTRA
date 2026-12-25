// Command Center store entry: composes read queries and transactional writes (CORE-10).
// Logic lives in store-reads.js, store-create.js, store-plan.js, store-approval.js and helpers.

import { createCommandReads } from './store-reads.js';
import { createCommandTx } from './store-create.js';
import { planCommandTx } from './store-plan.js';
import { decideApprovalTx } from './store-approval.js';

export function createCommandStore(pool) {
  return {
    ...createCommandReads(pool),
    createCommand: (args) => createCommandTx(pool, args),
    planCommand: (args) => planCommandTx(pool, args),
    decideApproval: (args) => decideApprovalTx(pool, args),
  };
}

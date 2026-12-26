// GENESIS project store entry: composes read queries and transactional writes (GEN-01).
// Logic lives in store-reads.js, store-writes.js and store-lifecycle.js.

import { createProjectReads } from './store-reads.js';
import { createProjectTx, updateProjectTx, configureProjectTx } from './store-writes.js';
import { transitionProjectTx } from './store-lifecycle.js';

export function createProjectStore(pool) {
  return {
    ...createProjectReads(pool),
    createProject: (args) => createProjectTx(pool, args),
    updateProject: (args) => updateProjectTx(pool, args),
    configureProject: (args) => configureProjectTx(pool, args),
    transitionProject: (args) => transitionProjectTx(pool, args),
  };
}

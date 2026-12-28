// AEGIS investigation store entry (AEG-01).

import { createInvestigationReads } from './store-reads.js';
import {
  createInvestigationTx,
  updateInvestigationTx,
  configureInvestigationTx,
} from './store-writes.js';
import { transitionInvestigationTx } from './store-lifecycle.js';

export function createInvestigationStore(pool) {
  return {
    ...createInvestigationReads(pool),
    createInvestigation: (args) => createInvestigationTx(pool, args),
    updateInvestigation: (args) => updateInvestigationTx(pool, args),
    configureInvestigation: (args) => configureInvestigationTx(pool, args),
    transitionInvestigation: (args) => transitionInvestigationTx(pool, args),
  };
}

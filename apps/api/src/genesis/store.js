// GENESIS project store entry: composes project and requirement queries and writes
// (GEN-01, GEN-03). Logic lives in store-*.js.

import { createProjectReads } from './store-reads.js';
import { createProjectTx, updateProjectTx, configureProjectTx } from './store-writes.js';
import { transitionProjectTx } from './store-lifecycle.js';
import { createRequirementReads, createRequirementTx } from './store-requirements.js';
import {
  updateRequirementDraftTx,
  submitRequirementTx,
  reviseRequirementTx,
} from './store-requirement-flow.js';
import { reviewRequirementTx } from './store-requirement-review.js';

export function createProjectStore(pool) {
  return {
    ...createProjectReads(pool),
    ...createRequirementReads(pool),
    createProject: (args) => createProjectTx(pool, args),
    updateProject: (args) => updateProjectTx(pool, args),
    configureProject: (args) => configureProjectTx(pool, args),
    transitionProject: (args) => transitionProjectTx(pool, args),
    createRequirement: (args) => createRequirementTx(pool, args),
    updateRequirementDraft: (args) => updateRequirementDraftTx(pool, args),
    submitRequirement: (args) => submitRequirementTx(pool, args),
    reviseRequirement: (args) => reviseRequirementTx(pool, args),
    reviewRequirement: (args) => reviewRequirementTx(pool, args),
  };
}

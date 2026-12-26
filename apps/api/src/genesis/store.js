// GENESIS project store entry: composes project, requirement and design queries and writes
// (GEN-01, GEN-03, GEN-04). Logic lives in store-*.js.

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
import { createDesignReads, createDesignTx } from './store-designs.js';
import { submitDesignTx, reviewDesignTx } from './store-design-flow.js';

export function createProjectStore(pool) {
  return {
    ...createProjectReads(pool),
    ...createRequirementReads(pool),
    ...createDesignReads(pool),
    createProject: (args) => createProjectTx(pool, args),
    updateProject: (args) => updateProjectTx(pool, args),
    configureProject: (args) => configureProjectTx(pool, args),
    transitionProject: (args) => transitionProjectTx(pool, args),
    createRequirement: (args) => createRequirementTx(pool, args),
    updateRequirementDraft: (args) => updateRequirementDraftTx(pool, args),
    submitRequirement: (args) => submitRequirementTx(pool, args),
    reviseRequirement: (args) => reviseRequirementTx(pool, args),
    reviewRequirement: (args) => reviewRequirementTx(pool, args),
    createDesign: (args) => createDesignTx(pool, args),
    submitDesign: (args) => submitDesignTx(pool, args),
    reviewDesign: (args) => reviewDesignTx(pool, args),
  };
}

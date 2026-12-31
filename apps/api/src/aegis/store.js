// AEGIS investigation store entry (AEG-01, AEG-02).

import { createInvestigationReads } from './store-reads.js';
import {
  createInvestigationTx,
  updateInvestigationTx,
  configureInvestigationTx,
} from './store-writes.js';
import { transitionInvestigationTx } from './store-lifecycle.js';
import {
  setScopeTx,
  grantAuthorizationTx,
  revokeAuthorizationTx,
} from './store-scope.js';
import { createEvidenceReads, ingestEvidenceTx } from './store-evidence.js';
import { createReportReads } from './store-report.js';
import { createAnalysisReads, analyzeEvidenceTx } from './store-analysis.js';

export function createInvestigationStore(pool) {
  return {
    ...createInvestigationReads(pool),
    ...createEvidenceReads(pool),
    ...createReportReads(pool),
    ...createAnalysisReads(pool),
    createInvestigation: (args) => createInvestigationTx(pool, args),
    updateInvestigation: (args) => updateInvestigationTx(pool, args),
    configureInvestigation: (args) => configureInvestigationTx(pool, args),
    transitionInvestigation: (args) => transitionInvestigationTx(pool, args),
    setScope: (args) => setScopeTx(pool, args),
    grantAuthorization: (args) => grantAuthorizationTx(pool, args),
    revokeAuthorization: (args) => revokeAuthorizationTx(pool, args),
    ingestEvidence: (args) => ingestEvidenceTx(pool, args),
    analyzeEvidence: (args) => analyzeEvidenceTx(pool, args),
  };
}

// Validation helpers for GENESIS design proposals (GEN-04).

import { validateArchitectureProposal, validateDatabaseProposal } from '@syntra/contracts';
import { ProjectError, plainObject } from './validation.js';
import { cleanDecision } from './requirements-validation.js';

export const DESIGN_KINDS = ['architecture', 'database'];
export const DESIGN_STATUSES = ['DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'SUPERSEDED'];

function invalidProposal() {
  return new ProjectError('invalid_design_proposal', 400);
}

// Create body: kind plus an optional role output for that kind only. Anything else is rejected.
export function cleanCreateDesignInput(input) {
  const body = plainObject(input);
  for (const key of Object.keys(body)) {
    if (!['kind', 'architectureProposal', 'databaseProposal'].includes(key)) throw invalidProposal();
  }
  if (!DESIGN_KINDS.includes(body.kind)) throw invalidProposal();
  const ownKey = body.kind === 'architecture' ? 'architectureProposal' : 'databaseProposal';
  const otherKey = body.kind === 'architecture' ? 'databaseProposal' : 'architectureProposal';
  if (body[otherKey] !== undefined) throw invalidProposal();
  let proposal = null;
  if (body[ownKey] !== undefined && body[ownKey] !== null) {
    const check =
      body.kind === 'architecture'
        ? validateArchitectureProposal(body[ownKey])
        : validateDatabaseProposal(body[ownKey]);
    if (!check.valid) throw invalidProposal();
    proposal = body[ownKey];
  }
  return { kind: body.kind, proposal };
}

export function cleanDesignKind(value) {
  if (value === undefined || value === '') return null;
  if (!DESIGN_KINDS.includes(value)) throw new ProjectError('invalid_kind', 400);
  return value;
}

export function cleanDesignStatus(value) {
  if (value === undefined || value === '') return null;
  if (!DESIGN_STATUSES.includes(value)) throw new ProjectError('invalid_status', 400);
  return value;
}

export function cleanEmptyDesignBody(input) {
  const body = plainObject(input);
  if (Object.keys(body).length > 0) throw invalidProposal();
}

export { cleanDecision };

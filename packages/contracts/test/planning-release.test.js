import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCHEMAS,
  listContracts,
  validateCoordinationBrief,
  validateProjectPlan,
  validateReleasePlan,
} from '../src/index.js';

const COORDINATION = {
  contractVersion: '1.0',
  role: 'ceo_coordinator',
  mode: 'deterministic',
  summary: 'Coordination brief with one priority.',
  focus: 'High-level prioritization and escalation',
  priorities: [{ name: 'Shop API', priority: 'must', rationale: 'Core business value.' }],
  escalations: [{ title: 'No database design', severity: 'high', recommendation: 'Approve the design.' }],
  decisions: ['Use the approved stack.'],
  assumptions: ['Human review is required.'],
  unresolvedQuestions: ['Which owner closes the escalation?'],
};

const PROJECT_PLAN = {
  contractVersion: '1.0',
  role: 'project_manager',
  mode: 'deterministic',
  summary: 'Project plan with one milestone.',
  planScope: 'Project planning and coordination',
  milestones: [{ name: 'Alpha', purpose: 'Ship the first reviewed slice.' }],
  dependencies: [{ from: 'Alpha', to: 'Beta', description: 'Beta starts after Alpha.' }],
  risks: [{ title: 'Unclear scope', severity: 'medium', recommendation: 'Review requirements first.' }],
  assumptions: ['Project plan is a blueprint for review.'],
  unresolvedQuestions: ['Which milestone is first?'],
};

const RELEASE_PLAN = {
  contractVersion: '1.0',
  role: 'release_manager',
  mode: 'deterministic',
  summary: 'Release plan for version 0.1.0.',
  releaseScope: 'Release readiness and versioning',
  version: '0.1.0',
  readinessChecks: ['Confirm CI checks pass on the release commit.'],
  steps: [{ name: 'Tag release', purpose: 'Create the approved version tag.' }],
  blockers: [{ title: 'Open review', severity: 'low', recommendation: 'Close the review.' }],
  assumptions: ['No release is performed.'],
  unresolvedQuestions: ['Which version is approved?'],
};

test('GEN-10 planning and release contracts are registered', () => {
  const contracts = listContracts();
  for (const key of ['coordination-brief', 'project-plan', 'release-plan']) {
    assert.ok(contracts.includes(key), `missing contract ${key}`);
    assert.equal(SCHEMAS[key].$id, `https://syntra.local/contracts/1.0/${key}.schema.json`);
  }
  assert.equal(contracts.length, 36);
});

test('coordination brief contract accepts a valid brief and rejects invalid fields', () => {
  assert.equal(validateCoordinationBrief(COORDINATION).valid, true);
  const cases = [
    [{ role: 'project_manager' }, 'const'],
    [{ unknown: true }, 'additionalProperties'],
    [{ focus: '' }, 'minLength'],
    [{ priorities: [{ name: 'A', priority: 'urgent', rationale: 'x' }] }, 'enum'],
    [{ escalations: [{ title: 'A', severity: 'critical', recommendation: 'x' }] }, 'enum'],
    [{ priorities: [{ name: 'A', priority: 'must' }] }, 'required'],
    [{ priorities: 'none' }, 'type'],
  ];
  for (const [overrides, rule] of cases) {
    const result = validateCoordinationBrief({ ...COORDINATION, ...overrides });
    assert.equal(result.valid, false, JSON.stringify(overrides));
    assert.ok(result.errors.some((e) => e.rule === rule), `expected ${rule}`);
  }
});

test('project plan contract accepts a valid plan and rejects invalid fields', () => {
  assert.equal(validateProjectPlan(PROJECT_PLAN).valid, true);
  const cases = [
    [{ role: 'release_manager' }, 'const'],
    [{ extra: 1 }, 'additionalProperties'],
    [{ planScope: '' }, 'minLength'],
    [{ milestones: [{ name: 'A' }] }, 'required'],
    [{ dependencies: [{ from: 'A', to: 'B' }] }, 'required'],
    [{ risks: [{ title: 'R', severity: 'urgent', recommendation: 'x' }] }, 'enum'],
    [{ dependencies: 'none' }, 'type'],
  ];
  for (const [overrides, rule] of cases) {
    const result = validateProjectPlan({ ...PROJECT_PLAN, ...overrides });
    assert.equal(result.valid, false, JSON.stringify(overrides));
    assert.ok(result.errors.some((e) => e.rule === rule), `expected ${rule}`);
  }
});

test('release plan contract accepts a valid plan and rejects invalid fields', () => {
  assert.equal(validateReleasePlan(RELEASE_PLAN).valid, true);
  const cases = [
    [{ role: 'ceo_coordinator' }, 'const'],
    [{ extra: 1 }, 'additionalProperties'],
    [{ version: '' }, 'minLength'],
    [{ steps: [{ name: 'A' }] }, 'required'],
    [{ blockers: [{ title: 'B', severity: 'urgent', recommendation: 'x' }] }, 'enum'],
    [{ readinessChecks: [1] }, 'type'],
    [{ steps: 'none' }, 'type'],
  ];
  for (const [overrides, rule] of cases) {
    const result = validateReleasePlan({ ...RELEASE_PLAN, ...overrides });
    assert.equal(result.valid, false, JSON.stringify(overrides));
    assert.ok(result.errors.some((e) => e.rule === rule), `expected ${rule}`);
  }
});

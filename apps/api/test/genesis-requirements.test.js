import test from 'node:test';
import assert from 'node:assert/strict';
import { createProjectService, ProjectError, REQUIREMENT_STATUSES } from '../src/genesis/service.js';

const WS = '11111111-1111-4111-8111-111111111111';
const PRJ = '22222222-2222-4222-8222-222222222222';
const REQ = '33333333-3333-4333-8333-333333333333';
const MISSING = '99999999-9999-4999-8999-999999999999';
const USER = '44444444-4444-4444-8444-444444444444';

function projectRow(overrides = {}) {
  return {
    id: PRJ,
    workspace_id: WS,
    name: 'Shop API',
    objective: 'Build a shop API. Track orders.',
    stack: ['Node.js', 'PostgreSQL'],
    constraints: ['No paid APIs'],
    status: 'CONFIGURED',
    correlation_id: 'corr-proj',
    idempotency_key: null,
    created_by_user_id: USER,
    created_at: '2026-01-01T00:00:00.000Z',
    configured_at: '2026-01-01T00:00:00.000Z',
    archived_at: null,
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function requirementRow(overrides = {}) {
  return {
    id: REQ,
    workspace_id: WS,
    project_id: PRJ,
    version: 1,
    status: 'DRAFT',
    analysis_mode: 'deterministic',
    derived_from_version: null,
    summary: 'Requirements baseline with 2 functional and 0 non-functional requirements.',
    product_brief: null,
    functional_requirements: [],
    non_functional_requirements: [],
    constraints: [],
    assumptions: [],
    unresolved_questions: [],
    correlation_id: 'corr-req',
    created_by_user_id: USER,
    created_at: '2026-01-02T00:00:00.000Z',
    updated_at: '2026-01-02T00:00:00.000Z',
    submitted_at: null,
    reviewed_by_user_id: null,
    reviewed_at: null,
    review_note: null,
    ...overrides,
  };
}

function validBrief(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'product_manager',
    mode: 'deterministic',
    summary: 'Product brief for a shop API.',
    goals: ['Sell products online.'],
    targetUsers: ['Small shop owners'],
    features: [{ name: 'Product list', priority: 'must', value: 'Shows the catalogue.' }],
    successMetrics: [],
    assumptions: ['Stack preference: Node.js, PostgreSQL'],
    openQuestions: ['Which payment provider?'],
    ...overrides,
  };
}

function validBaseline(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'business_analyst',
    mode: 'llm',
    summary: 'Requirements baseline with 1 functional and 1 non-functional requirements.',
    functionalRequirements: [
      {
        id: 'FR-01',
        title: 'List products',
        description: 'Users can list products.',
        priority: 'must',
        acceptanceCriteria: ['Products are listed.'],
      },
    ],
    nonFunctionalRequirements: [{ id: 'NFR-01', category: 'security', statement: 'No secret in logs.' }],
    constraints: ['No paid APIs'],
    assumptions: ['PostgreSQL is available.'],
    unresolvedQuestions: ['Which payment provider?'],
    ...overrides,
  };
}

function fakeStore() {
  const state = {
    role: 'owner',
    project: projectRow(),
    requirements: [],
    audits: [],
    calls: [],
    nextId: 1,
  };
  const find = (id) => state.requirements.find((r) => r.id === id) ?? null;
  const nextId = () => `33333333-3333-4333-8333-${String(state.nextId++).padStart(12, '0')}`;
  const store = {
    state,
    async getMembership(workspaceId, userId) {
      return workspaceId === WS && userId !== 'outsider' ? state.role : null;
    },
    async getProject({ workspaceId, projectId }) {
      return workspaceId === WS && projectId === PRJ && state.project ? state.project : null;
    },
    async listRequirements({ workspaceId, projectId, status }) {
      state.calls.push(['listRequirements', status]);
      return state.requirements
        .filter((r) => r.workspace_id === workspaceId && r.project_id === projectId && (!status || r.status === status))
        .sort((a, b) => b.version - a.version);
    },
    async getRequirement({ workspaceId, projectId, requirementId }) {
      const row = find(requirementId);
      return row && row.workspace_id === workspaceId && row.project_id === projectId ? row : null;
    },
    async getApprovedRequirement({ workspaceId, projectId }) {
      return (
        state.requirements.find(
          (r) => r.workspace_id === workspaceId && r.project_id === projectId && r.status === 'APPROVED',
        ) ?? null
      );
    },
    async createRequirement({ workspaceId, projectId, actorId, correlationId, content, productBrief }) {
      state.calls.push(['createRequirement', content.summary]);
      if (state.project.status === 'ARCHIVED') return { status: 'project_archived' };
      const version = Math.max(0, ...state.requirements.map((r) => r.version)) + 1;
      const row = requirementRow({
        id: nextId(),
        workspace_id: workspaceId,
        project_id: projectId,
        version,
        analysis_mode: content.analysisMode,
        summary: content.summary,
        product_brief: productBrief,
        functional_requirements: content.functionalRequirements,
        non_functional_requirements: content.nonFunctionalRequirements,
        constraints: content.constraints,
        assumptions: content.assumptions,
        unresolved_questions: content.unresolvedQuestions,
        correlation_id: correlationId,
        created_by_user_id: actorId,
      });
      state.requirements.push(row);
      return { status: 'ok', requirement: row };
    },
    async updateRequirementDraft({ requirementId, content }) {
      if (state.project.status === 'ARCHIVED') return { status: 'project_archived' };
      const row = find(requirementId);
      if (!row) return { status: 'requirement_not_found' };
      if (row.status !== 'DRAFT') return { status: 'requirement_not_editable' };
      row.summary = content.summary;
      row.functional_requirements = content.functionalRequirements;
      row.non_functional_requirements = content.nonFunctionalRequirements;
      row.constraints = content.constraints;
      row.assumptions = content.assumptions;
      row.unresolved_questions = content.unresolvedQuestions;
      return { status: 'ok', requirement: row };
    },
    async submitRequirement({ requirementId }) {
      if (state.project.status === 'ARCHIVED') return { status: 'project_archived' };
      const row = find(requirementId);
      if (!row) return { status: 'requirement_not_found' };
      if (row.status !== 'DRAFT') return { status: 'requirement_not_submittable' };
      row.status = 'IN_REVIEW';
      row.submitted_at = '2026-01-03T00:00:00.000Z';
      return { status: 'ok', requirement: row };
    },
    async reviseRequirement({ requirementId, correlationId }) {
      if (state.project.status === 'ARCHIVED') return { status: 'project_archived' };
      const source = find(requirementId);
      if (!source) return { status: 'requirement_not_found' };
      if (!['APPROVED', 'REJECTED'].includes(source.status)) return { status: 'requirement_not_revisable' };
      const version = Math.max(0, ...state.requirements.map((r) => r.version)) + 1;
      const row = {
        ...source,
        id: nextId(),
        version,
        status: 'DRAFT',
        derived_from_version: source.version,
        correlation_id: correlationId,
        submitted_at: null,
        reviewed_by_user_id: null,
        reviewed_at: null,
        review_note: null,
      };
      state.requirements.push(row);
      return { status: 'ok', requirement: row };
    },
    async reviewRequirement({ requirementId, actorId, decision, note }) {
      if (state.project.status === 'ARCHIVED') return { status: 'project_archived' };
      const row = find(requirementId);
      if (!row) return { status: 'requirement_not_found' };
      if (row.status !== 'IN_REVIEW') return { status: 'requirement_not_reviewable' };
      const nextStatus = decision === 'approved' ? 'APPROVED' : 'REJECTED';
      const supersededVersions = [];
      if (nextStatus === 'APPROVED') {
        for (const other of state.requirements) {
          if (other.id !== row.id && other.status === 'APPROVED') {
            other.status = 'SUPERSEDED';
            supersededVersions.push(other.version);
          }
        }
      }
      row.status = nextStatus;
      row.reviewed_by_user_id = actorId;
      row.reviewed_at = '2026-01-04T00:00:00.000Z';
      row.review_note = note;
      return { status: 'ok', requirement: row, supersededVersions };
    },
    async audit(event) {
      state.audits.push(event);
    },
  };
  return store;
}

function serviceWith(store) {
  let n = 0;
  return createProjectService({ store, newId: () => `corr-${++n}` });
}

async function expectError(fn, code, status) {
  await assert.rejects(fn, (err) => {
    assert.ok(err instanceof ProjectError, `expected ProjectError, got ${err}`);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

test('requirements status list is exported', () => {
  assert.deepEqual(REQUIREMENT_STATUSES, ['DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'SUPERSEDED']);
});

test('analyzeRequirements builds a deterministic baseline and audits counts only', async () => {
  const store = fakeStore();
  const service = serviceWith(store);
  const result = await service.analyzeRequirements(USER, WS, PRJ, {});

  assert.equal(result.version, 1);
  assert.equal(result.status, 'DRAFT');
  assert.equal(result.projectId, PRJ);
  assert.equal(result.analysisMode, 'deterministic');
  assert.equal(result.derivedFromVersion, null);
  assert.equal(result.productBrief, null);
  assert.deepEqual(result.functionalRequirements.map((f) => f.id), ['FR-01', 'FR-02']);
  assert.deepEqual(result.functionalRequirements.map((f) => f.title), ['Build a shop API.', 'Track orders.']);
  assert.deepEqual(result.functionalRequirements.map((f) => f.priority), ['must', 'should']);
  assert.equal(result.functionalRequirements[0].acceptanceCriteria.length, 2);
  assert.deepEqual(result.nonFunctionalRequirements, []);
  assert.deepEqual(result.constraints, ['No paid APIs']);
  assert.deepEqual(result.assumptions, ['Stack preference: Node.js, PostgreSQL']);
  assert.deepEqual(result.unresolvedQuestions, [
    'Which non-functional requirements (security, performance, reliability) apply?',
  ]);
  assert.equal(result.submittedAt, null);
  assert.equal(result.reviewedAt, null);
  assert.ok(result.correlationId);

  const audit = store.state.audits.at(-1);
  assert.equal(audit.action, 'requirements.analyze');
  assert.equal(audit.resourceType, 'requirements');
  assert.equal(audit.resourceId, result.id);
  assert.equal(audit.division, 'genesis');
  assert.deepEqual(audit.metadata, {
    projectId: PRJ,
    version: 1,
    status: 'DRAFT',
    analysisMode: 'deterministic',
    functionalCount: 2,
    nonFunctionalCount: 0,
    hasProductBrief: false,
  });
  assert.equal(JSON.stringify(audit.metadata).includes('shop'), false);

  // A project without stack or constraints gets those as open decisions.
  store.state.project = projectRow({ stack: [], constraints: [], objective: 'Single goal.' });
  const bare = await service.analyzeRequirements(USER, WS, PRJ, {});
  assert.equal(bare.version, 2);
  assert.deepEqual(bare.functionalRequirements.map((f) => f.title), ['Single goal.']);
  assert.equal(bare.assumptions[0], 'No technology stack preference was provided.');
  assert.deepEqual(bare.unresolvedQuestions, [
    'Which constraints apply to the project?',
    'Which technology stack is preferred?',
    'Which non-functional requirements (security, performance, reliability) apply?',
  ]);
});

test('analyzeRequirements accepts GEN-02 role outputs and rejects invalid input', async () => {
  const store = fakeStore();
  const svc = serviceWith(store);
  const brief = validBrief();
  const baseline = validBaseline();
  const result = await svc.analyzeRequirements(USER, WS, PRJ, { productBrief: brief, requirementsBaseline: baseline });
  assert.equal(result.status, 'DRAFT');
  assert.equal(result.analysisMode, 'llm');
  assert.deepEqual(result.productBrief, brief);
  assert.equal(result.summary, baseline.summary);
  assert.deepEqual(result.functionalRequirements, baseline.functionalRequirements);
  assert.deepEqual(result.nonFunctionalRequirements, baseline.nonFunctionalRequirements);
  assert.deepEqual(result.constraints, baseline.constraints);
  assert.deepEqual(result.assumptions, baseline.assumptions);
  assert.deepEqual(result.unresolvedQuestions, baseline.unresolvedQuestions);
  const audit = store.state.audits.at(-1);
  assert.equal(audit.metadata.analysisMode, 'llm');
  assert.equal(audit.metadata.hasProductBrief, true);
  assert.equal(audit.metadata.functionalCount, 1);
  assert.equal(audit.metadata.nonFunctionalCount, 1);

  for (const body of [
    { extra: true },
    { productBrief: validBrief({ role: 'business_analyst' }) },
    { productBrief: validBrief({ features: [{ name: 'A', priority: 'wish', value: 'V' }] }) },
    { requirementsBaseline: validBaseline({ functionalRequirements: [{ id: 'REQ-1' }] }) },
    { requirementsBaseline: validBaseline({ role: 'product_manager' }) },
    { requirementsBaseline: 'not-an-object' },
  ]) {
    await expectError(() => svc.analyzeRequirements(USER, WS, PRJ, body), 'invalid_requirements', 400);
  }

  store.state.project = projectRow({ status: 'ARCHIVED' });
  await expectError(() => svc.analyzeRequirements(USER, WS, PRJ, {}), 'project_archived', 409);
  store.state.project = projectRow();

  store.state.role = 'viewer';
  await expectError(() => svc.analyzeRequirements(USER, WS, PRJ, {}), 'forbidden', 403);
  store.state.role = 'security_analyst';
  await expectError(() => svc.analyzeRequirements(USER, WS, PRJ, {}), 'forbidden', 403);
  store.state.role = 'developer';
  assert.equal((await svc.analyzeRequirements(USER, WS, PRJ, {})).status, 'DRAFT');
  store.state.role = 'owner';
  await expectError(() => svc.analyzeRequirements('outsider', WS, PRJ, {}), 'workspace_not_found', 404);
  await expectError(() => svc.analyzeRequirements(USER, WS, 'not-a-uuid', {}), 'project_not_found', 404);
  await expectError(() => svc.analyzeRequirements(USER, WS, MISSING, {}), 'project_not_found', 404);
  assert.ok(store.state.audits.some((a) => a.outcome === 'denied' && a.resourceType === 'requirements'));
});

test('draft edit, submit, review, revise and supersede follow the state machine', async () => {
  const store = fakeStore();
  const svc = serviceWith(store);
  const v1 = await svc.analyzeRequirements(USER, WS, PRJ, {});

  const patched = await svc.updateRequirement(USER, WS, PRJ, v1.id, {
    summary: 'Reviewed summary.',
    functionalRequirements: [{ ...v1.functionalRequirements[0], title: 'List products' }],
  });
  assert.equal(patched.summary, 'Reviewed summary.');
  assert.deepEqual(patched.functionalRequirements.map((f) => f.title), ['List products']);
  assert.equal(patched.functionalRequirements.length, 1);
  const updateAudit = store.state.audits.at(-1);
  assert.equal(updateAudit.action, 'requirements.update');
  assert.deepEqual(updateAudit.metadata, {
    projectId: PRJ,
    version: 1,
    status: 'DRAFT',
    changed: ['functionalRequirements', 'summary'],
  });

  for (const body of [
    {},
    { extra: true },
    { summary: '' },
    { summary: 'x'.repeat(4001) },
    { functionalRequirements: [{ ...v1.functionalRequirements[0], id: 'FR-1' }] },
    { nonFunctionalRequirements: [{ id: 'NFR-01', category: 'speed', statement: 'Fast.' }] },
    { assumptions: ['x'.repeat(301)] },
    { unresolvedQuestions: 'not-an-array' },
  ]) {
    await expectError(() => svc.updateRequirement(USER, WS, PRJ, v1.id, body), 'invalid_requirements', 400);
  }
  await expectError(() => svc.updateRequirement(USER, WS, PRJ, MISSING, { summary: 'X' }), 'requirement_not_found', 404);

  const submitted = await svc.submitRequirement(USER, WS, PRJ, v1.id, {});
  assert.equal(submitted.status, 'IN_REVIEW');
  assert.ok(submitted.submittedAt);
  assert.equal(store.state.audits.at(-1).action, 'requirements.submit');
  await expectError(() => svc.submitRequirement(USER, WS, PRJ, v1.id, {}), 'requirement_not_submittable', 409);
  await expectError(
    () => svc.updateRequirement(USER, WS, PRJ, v1.id, { summary: 'Late edit.' }),
    'requirement_not_editable',
    409,
  );

  for (const body of [
    { decision: 'approve' },
    {},
    { decision: 'approved', extra: 1 },
    { decision: 'approved', note: 'x'.repeat(1001) },
    { decision: 'approved', note: 'line\nbreak' },
    { decision: 'approved', note: 7 },
  ]) {
    await expectError(() => svc.reviewRequirement(USER, WS, PRJ, v1.id, body), 'invalid_review_decision', 400);
  }

  const rejected = await svc.reviewRequirement(USER, WS, PRJ, v1.id, {
    decision: 'rejected',
    note: '  Missing scope.  ',
  });
  assert.equal(rejected.status, 'REJECTED');
  assert.equal(rejected.reviewNote, 'Missing scope.');
  assert.equal(rejected.reviewedByUserId, USER);
  assert.ok(rejected.reviewedAt);
  assert.equal(store.state.audits.at(-1).action, 'requirements.review');
  assert.deepEqual(store.state.audits.at(-1).metadata, {
    projectId: PRJ,
    version: 1,
    decision: 'rejected',
    status: 'REJECTED',
    supersededVersions: [],
  });
  await expectError(
    () => svc.reviewRequirement(USER, WS, PRJ, v1.id, { decision: 'approved' }),
    'requirement_not_reviewable',
    409,
  );

  const v2 = await svc.reviseRequirement(USER, WS, PRJ, v1.id, {});
  assert.equal(v2.version, 2);
  assert.equal(v2.status, 'DRAFT');
  assert.equal(v2.derivedFromVersion, 1);
  assert.equal(v2.summary, 'Reviewed summary.');
  assert.equal(v2.reviewedAt, null);
  assert.equal(store.state.audits.at(-1).action, 'requirements.revise');
  assert.deepEqual(store.state.audits.at(-1).metadata, {
    projectId: PRJ,
    version: 2,
    derivedFromVersion: 1,
    status: 'DRAFT',
  });
  await expectError(() => svc.reviseRequirement(USER, WS, PRJ, v2.id, {}), 'requirement_not_revisable', 409);
  await expectError(() => svc.reviseRequirement(USER, WS, PRJ, v2.id, { note: 'x' }), 'invalid_requirements', 400);

  await svc.submitRequirement(USER, WS, PRJ, v2.id, {});
  const approved = await svc.reviewRequirement(USER, WS, PRJ, v2.id, { decision: 'approved', note: '  ' });
  assert.equal(approved.status, 'APPROVED');
  assert.equal(approved.reviewNote, null);

  const v3 = await svc.analyzeRequirements(USER, WS, PRJ, {});
  assert.equal(v3.version, 3);
  await svc.submitRequirement(USER, WS, PRJ, v3.id, {});
  const approved2 = await svc.reviewRequirement(USER, WS, PRJ, v3.id, { decision: 'approved' });
  assert.equal(approved2.status, 'APPROVED');
  assert.deepEqual(store.state.audits.at(-1).metadata.supersededVersions, [2]);
  const v2Row = store.state.requirements.find((r) => r.id === v2.id);
  assert.equal(v2Row.status, 'SUPERSEDED');
  const current = await svc.getApprovedRequirement(USER, WS, PRJ);
  assert.equal(current.id, v3.id);
  assert.equal((await svc.listRequirements(USER, WS, PRJ, { status: 'APPROVED' })).length, 1);

  const v4 = await svc.reviseRequirement(USER, WS, PRJ, v3.id, {});
  assert.equal(v4.version, 4);
  assert.equal(v4.derivedFromVersion, 3);
  const list = await svc.listRequirements(USER, WS, PRJ, {});
  assert.deepEqual(list.map((r) => r.version), [4, 3, 2, 1]);
  await expectError(() => svc.listRequirements(USER, WS, PRJ, { status: 'PUBLISHED' }), 'invalid_status', 400);

  const metadataText = JSON.stringify(store.state.audits.map((a) => a.metadata));
  assert.equal(metadataText.includes('Reviewed summary'), false);
  assert.equal(metadataText.includes('Missing scope'), false);
  assert.equal(metadataText.includes('List products'), false);
});

test('requirement reads enforce project scope, roles and status filters', async () => {
  const store = fakeStore();
  const svc = serviceWith(store);
  assert.deepEqual(await svc.listRequirements(USER, WS, PRJ, {}), []);
  assert.equal(await svc.getApprovedRequirement(USER, WS, PRJ), null);
  await expectError(
    () => svc.getRequirement(USER, WS, PRJ, MISSING),
    'requirement_not_found',
    404,
  );
  await expectError(
    () => svc.getRequirement(USER, WS, PRJ, 'bad-id'),
    'requirement_not_found',
    404,
  );
  await expectError(() => svc.listRequirements(USER, WS, MISSING, {}), 'project_not_found', 404);
  await expectError(() => svc.listRequirements(USER, WS, 'bad-id', {}), 'project_not_found', 404);

  const created = await svc.analyzeRequirements(USER, WS, PRJ, {});
  const row = await svc.getRequirement(USER, WS, PRJ, created.id);
  assert.equal(row.id, created.id);

  store.state.role = 'viewer';
  assert.equal((await svc.listRequirements(USER, WS, PRJ, {})).length, 1);
  assert.equal((await svc.getRequirement(USER, WS, PRJ, created.id)).id, created.id);
  await expectError(() => svc.submitRequirement(USER, WS, PRJ, created.id, {}), 'forbidden', 403);
  await expectError(() => svc.reviewRequirement(USER, WS, PRJ, created.id, { decision: 'approved' }), 'forbidden', 403);

  store.state.role = 'security_analyst';
  await expectError(() => svc.listRequirements(USER, WS, PRJ, {}), 'forbidden', 403);
  await expectError(() => svc.getApprovedRequirement(USER, WS, PRJ), 'forbidden', 403);
  store.state.role = 'owner';
  await expectError(() => svc.listRequirements('outsider', WS, PRJ, {}), 'workspace_not_found', 404);

  store.state.project = projectRow({ status: 'ARCHIVED' });
  assert.equal((await svc.listRequirements(USER, WS, PRJ, {})).length, 1);
  await expectError(
    () => svc.submitRequirement(USER, WS, PRJ, created.id, {}),
    'project_archived',
    409,
  );
  await expectError(
    () => svc.updateRequirement(USER, WS, PRJ, created.id, { summary: 'Blocked.' }),
    'project_archived',
    409,
  );
});

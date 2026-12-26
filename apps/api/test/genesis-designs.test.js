import test from 'node:test';
import assert from 'node:assert/strict';
import { createProjectService, ProjectError, DESIGN_KINDS, DESIGN_STATUSES } from '../src/genesis/service.js';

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
    version: 2,
    status: 'APPROVED',
    analysis_mode: 'deterministic',
    derived_from_version: null,
    summary: 'Requirements baseline with 1 functional requirement.',
    product_brief: null,
    functional_requirements: [
      {
        id: 'FR-01',
        title: 'List products',
        description: 'Users can list products.',
        priority: 'must',
        acceptanceCriteria: ['Products are listed.'],
      },
    ],
    non_functional_requirements: [],
    constraints: ['No paid APIs'],
    assumptions: ['PostgreSQL is available.'],
    unresolved_questions: ['Which payment provider?'],
    correlation_id: 'corr-req',
    created_by_user_id: USER,
    created_at: '2026-01-02T00:00:00.000Z',
    updated_at: '2026-01-02T00:00:00.000Z',
    submitted_at: '2026-01-02T01:00:00.000Z',
    reviewed_by_user_id: USER,
    reviewed_at: '2026-01-02T02:00:00.000Z',
    review_note: null,
    ...overrides,
  };
}

function designRow(overrides = {}) {
  return {
    id: '55555555-5555-4555-8555-555555555555',
    workspace_id: WS,
    project_id: PRJ,
    requirement_id: REQ,
    requirement_version: 2,
    kind: 'architecture',
    version: 1,
    status: 'DRAFT',
    analysis_mode: 'deterministic',
    summary: 'Architecture proposal.',
    proposal: {},
    correlation_id: 'corr-design',
    created_by_user_id: USER,
    created_at: '2026-01-03T00:00:00.000Z',
    updated_at: '2026-01-03T00:00:00.000Z',
    submitted_at: null,
    reviewed_by_user_id: null,
    reviewed_at: null,
    review_note: null,
    ...overrides,
  };
}

function validArchitecture(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'system_architect',
    mode: 'llm',
    summary: 'Architecture proposal for a shop API.',
    components: [{ name: 'Application', responsibility: 'Serve requests.', technology: 'Node.js' }],
    decisions: [{ title: 'Stack', choice: 'Node.js', rationale: 'Given stack.' }],
    dependencies: [],
    assumptions: ['Node.js is available.'],
    unresolvedQuestions: ['Which queue is allowed?'],
    ...overrides,
  };
}

function validDatabase(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'database_architect',
    mode: 'deterministic',
    summary: 'Database proposal for a shop API.',
    entities: [
      {
        name: 'Product',
        description: 'A product.',
        fields: [{ name: 'id', type: 'uuid', nullable: false }],
      },
    ],
    relationships: [],
    integrityRules: ['Every entity has a stable primary key.'],
    queryPatterns: [{ name: 'List products', description: 'Read products for the catalogue.' }],
    assumptions: ['PostgreSQL is available.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

function fakeStore() {
  const state = {
    role: 'owner',
    project: projectRow(),
    requirement: requirementRow(),
    designs: [],
    audits: [],
    calls: [],
    nextId: 1,
  };
  const find = (id) => state.designs.find((d) => d.id === id) ?? null;
  const nextId = () => `55555555-5555-4555-8555-${String(state.nextId++).padStart(12, '0')}`;
  const store = {
    state,
    async getMembership(workspaceId, userId) {
      return workspaceId === WS && userId !== 'outsider' ? state.role : null;
    },
    async getProject({ workspaceId, projectId }) {
      return workspaceId === WS && projectId === PRJ && state.project ? state.project : null;
    },
    async getApprovedRequirement({ workspaceId, projectId }) {
      const req = state.requirement;
      return req && req.workspace_id === workspaceId && req.project_id === projectId && req.status === 'APPROVED'
        ? req
        : null;
    },
    async listDesigns({ workspaceId, projectId, kind, status }) {
      state.calls.push(['listDesigns', kind, status]);
      return state.designs
        .filter(
          (d) =>
            d.workspace_id === workspaceId &&
            d.project_id === projectId &&
            (!kind || d.kind === kind) &&
            (!status || d.status === status),
        )
        .sort((a, b) => b.version - a.version);
    },
    async getDesign({ workspaceId, projectId, designId }) {
      const row = find(designId);
      return row && row.workspace_id === workspaceId && row.project_id === projectId ? row : null;
    },
    async getApprovedDesigns({ workspaceId, projectId, kind }) {
      return state.designs.filter(
        (d) =>
          d.workspace_id === workspaceId &&
          d.project_id === projectId &&
          d.status === 'APPROVED' &&
          (!kind || d.kind === kind),
      );
    },
    async createDesign({ workspaceId, projectId, actorId, correlationId, kind, requirementId, analysisMode, summary, proposal }) {
      state.calls.push(['createDesign', kind]);
      if (state.project.status === 'ARCHIVED') return { status: 'project_archived' };
      const req = state.requirement;
      if (!req || req.status !== 'APPROVED' || req.id !== requirementId) return { status: 'requirement_not_approved' };
      const version = Math.max(0, ...state.designs.filter((d) => d.kind === kind).map((d) => d.version)) + 1;
      const row = designRow({
        id: nextId(),
        workspace_id: workspaceId,
        project_id: projectId,
        requirement_id: req.id,
        requirement_version: req.version,
        kind,
        version,
        analysis_mode: analysisMode,
        summary,
        proposal,
        correlation_id: correlationId,
        created_by_user_id: actorId,
      });
      state.designs.push(row);
      return { status: 'ok', design: row };
    },
    async submitDesign({ designId }) {
      if (state.project.status === 'ARCHIVED') return { status: 'project_archived' };
      const row = find(designId);
      if (!row) return { status: 'design_not_found' };
      if (row.status !== 'DRAFT') return { status: 'design_not_submittable' };
      row.status = 'IN_REVIEW';
      row.submitted_at = '2026-01-04T00:00:00.000Z';
      return { status: 'ok', design: row };
    },
    async reviewDesign({ designId, actorId, decision, note }) {
      if (state.project.status === 'ARCHIVED') return { status: 'project_archived' };
      const row = find(designId);
      if (!row) return { status: 'design_not_found' };
      if (row.status !== 'IN_REVIEW') return { status: 'design_not_reviewable' };
      const nextStatus = decision === 'approved' ? 'APPROVED' : 'REJECTED';
      const supersededVersions = [];
      if (nextStatus === 'APPROVED') {
        for (const other of state.designs) {
          if (other.id !== row.id && other.kind === row.kind && other.status === 'APPROVED') {
            other.status = 'SUPERSEDED';
            supersededVersions.push(other.version);
          }
        }
      }
      row.status = nextStatus;
      row.reviewed_by_user_id = actorId;
      row.reviewed_at = '2026-01-05T00:00:00.000Z';
      row.review_note = note;
      return { status: 'ok', design: row, supersededVersions };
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

test('design kinds and status lists are exported', () => {
  assert.deepEqual(DESIGN_KINDS, ['architecture', 'database']);
  assert.deepEqual(DESIGN_STATUSES, ['DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'SUPERSEDED']);
});

test('createDesign requires approved requirements and builds deterministic baselines', async () => {
  const store = fakeStore();
  const svc = serviceWith(store);

  store.state.requirement = null;
  await expectError(() => svc.createDesign(USER, WS, PRJ, { kind: 'architecture' }), 'requirement_not_approved', 409);
  assert.equal(store.state.audits.at(-1).outcome, 'denied');
  assert.equal(store.state.audits.at(-1).resourceType, 'designs');
  store.state.requirement = requirementRow();

  const arch = await svc.createDesign(USER, WS, PRJ, { kind: 'architecture' });
  assert.equal(arch.kind, 'architecture');
  assert.equal(arch.version, 1);
  assert.equal(arch.status, 'DRAFT');
  assert.equal(arch.requirementId, REQ);
  assert.equal(arch.requirementVersion, 2);
  assert.equal(arch.analysisMode, 'deterministic');
  assert.equal(arch.proposal.role, 'system_architect');
  assert.equal(arch.proposal.mode, 'deterministic');
  assert.deepEqual(arch.proposal.components.map((c) => c.name), ['Application', 'Node.js', 'PostgreSQL']);
  assert.equal(arch.proposal.components[0].responsibility, 'List products');
  assert.equal(arch.proposal.components[0].technology, 'Node.js, PostgreSQL');
  assert.deepEqual(arch.proposal.dependencies.map((d) => d.to), ['Node.js', 'PostgreSQL']);
  assert.equal(arch.proposal.decisions.length, 2);
  assert.equal(arch.proposal.assumptions[0], 'PostgreSQL is available.');
  assert.ok(arch.proposal.assumptions.includes('Stack preference: Node.js, PostgreSQL'));
  assert.ok(arch.proposal.unresolvedQuestions.includes('Which payment provider?'));
  assert.ok(arch.proposal.unresolvedQuestions.includes('Which interfaces and data flows connect the components?'));
  assert.ok(arch.proposal.unresolvedQuestions.includes('Which non-functional requirements constrain the architecture?'));
  assert.equal(arch.submittedAt, null);
  assert.equal(arch.reviewedAt, null);
  assert.ok(arch.correlationId);

  const audit = store.state.audits.at(-1);
  assert.equal(audit.action, 'designs.create');
  assert.equal(audit.resourceType, 'designs');
  assert.equal(audit.resourceId, arch.id);
  assert.equal(audit.division, 'genesis');
  assert.deepEqual(audit.metadata, {
    projectId: PRJ,
    requirementId: REQ,
    requirementVersion: 2,
    kind: 'architecture',
    version: 1,
    status: 'DRAFT',
    analysisMode: 'deterministic',
    componentCount: 3,
    decisionCount: 2,
    dependencyCount: 2,
  });
  assert.equal(JSON.stringify(audit.metadata).includes('List products'), false);

  const db = await svc.createDesign(USER, WS, PRJ, { kind: 'database' });
  assert.equal(db.kind, 'database');
  assert.equal(db.version, 1);
  assert.equal(db.requirementVersion, 2);
  assert.equal(db.proposal.role, 'database_architect');
  assert.deepEqual(db.proposal.entities, []);
  assert.deepEqual(db.proposal.relationships, []);
  assert.deepEqual(db.proposal.queryPatterns, []);
  assert.equal(db.proposal.integrityRules.length, 2);
  assert.ok(db.proposal.assumptions.includes('Database engine from stack preference: PostgreSQL'));
  assert.ok(db.proposal.unresolvedQuestions.includes('Which entities and fields does the data model need?'));
  assert.equal(store.state.audits.at(-1).metadata.entityCount, 0);
  assert.equal(store.state.audits.at(-1).metadata.queryPatternCount, 0);

  store.state.project = projectRow({ stack: [], constraints: [] });
  store.state.requirement = requirementRow({
    non_functional_requirements: [{ id: 'NFR-01', category: 'security', statement: 'No secrets in logs.' }],
    assumptions: [],
    unresolved_questions: [],
  });
  const bareArch = await svc.createDesign(USER, WS, PRJ, { kind: 'architecture' });
  assert.deepEqual(bareArch.proposal.components.map((c) => c.name), ['Application']);
  assert.equal(bareArch.proposal.components[0].technology, 'Not decided');
  assert.equal(bareArch.proposal.assumptions[0], 'No technology stack preference was provided.');
  assert.ok(bareArch.proposal.unresolvedQuestions.includes('Which technology stack is preferred?'));
  const bareDb = await svc.createDesign(USER, WS, PRJ, { kind: 'database' });
  assert.ok(bareDb.proposal.unresolvedQuestions.includes('Which database engine is preferred?'));
  assert.notEqual(store.state.audits.at(-1).metadata.analysisMode, undefined);
});

test('createDesign accepts role outputs, rejects invalid input and enforces scope and roles', async () => {
  const store = fakeStore();
  const svc = serviceWith(store);

  const arch = await svc.createDesign(USER, WS, PRJ, {
    kind: 'architecture',
    architectureProposal: validArchitecture(),
  });
  assert.equal(arch.analysisMode, 'llm');
  assert.equal(arch.proposal.mode, 'llm');
  assert.equal(arch.proposal.unresolvedQuestions[0], 'Which queue is allowed?');
  assert.equal(store.state.audits.at(-1).metadata.analysisMode, 'llm');

  const db = await svc.createDesign(USER, WS, PRJ, { kind: 'database', databaseProposal: validDatabase() });
  assert.equal(db.kind, 'database');
  assert.equal(db.proposal.entities[0].name, 'Product');
  assert.equal(store.state.audits.at(-1).metadata.entityCount, 1);
  assert.equal(store.state.audits.at(-1).metadata.relationshipCount, 0);
  assert.equal(store.state.audits.at(-1).metadata.queryPatternCount, 1);

  for (const body of [
    {},
    { kind: 'frontend' },
    { kind: 'architecture', extra: true },
    { kind: 'architecture', databaseProposal: validDatabase() },
    { kind: 'database', architectureProposal: validArchitecture() },
    { kind: 'architecture', architectureProposal: validArchitecture({ role: 'database_architect' }) },
    { kind: 'architecture', architectureProposal: validArchitecture({ components: [] }) },
    { kind: 'database', databaseProposal: validDatabase({ role: 'system_architect' }) },
    { kind: 'database', databaseProposal: validDatabase({ relationships: [{ from: 'A', to: 'B' }] }) },
    { kind: 'database', databaseProposal: 'not-an-object' },
  ]) {
    await expectError(() => svc.createDesign(USER, WS, PRJ, body), 'invalid_design_proposal', 400);
  }
  const before = store.state.designs.length;
  assert.equal(before, 2, 'invalid proposals must not create rows');

  store.state.project = projectRow({ status: 'ARCHIVED' });
  await expectError(() => svc.createDesign(USER, WS, PRJ, { kind: 'architecture' }), 'project_archived', 409);
  store.state.project = projectRow();

  store.state.role = 'viewer';
  await expectError(() => svc.createDesign(USER, WS, PRJ, { kind: 'architecture' }), 'forbidden', 403);
  store.state.role = 'security_analyst';
  await expectError(() => svc.createDesign(USER, WS, PRJ, { kind: 'architecture' }), 'forbidden', 403);
  store.state.role = 'developer';
  assert.equal((await svc.createDesign(USER, WS, PRJ, { kind: 'architecture' })).status, 'DRAFT');
  store.state.role = 'owner';
  await expectError(() => svc.createDesign('outsider', WS, PRJ, { kind: 'architecture' }), 'workspace_not_found', 404);
  await expectError(() => svc.createDesign(USER, WS, 'bad-id', { kind: 'architecture' }), 'project_not_found', 404);
  await expectError(() => svc.createDesign(USER, WS, MISSING, { kind: 'architecture' }), 'project_not_found', 404);
  assert.ok(store.state.audits.some((a) => a.outcome === 'denied' && a.resourceType === 'designs'));
});

test('submit, review, approve, reject and supersede follow the state machine per kind', async () => {
  const store = fakeStore();
  const svc = serviceWith(store);

  const a1 = await svc.createDesign(USER, WS, PRJ, { kind: 'architecture' });
  const submitted = await svc.submitDesign(USER, WS, PRJ, a1.id, {});
  assert.equal(submitted.status, 'IN_REVIEW');
  assert.ok(submitted.submittedAt);
  assert.equal(store.state.audits.at(-1).action, 'designs.submit');
  await expectError(() => svc.submitDesign(USER, WS, PRJ, a1.id, {}), 'design_not_submittable', 409);
  await expectError(() => svc.submitDesign(USER, WS, PRJ, a1.id, { note: 'x' }), 'invalid_design_proposal', 400);

  for (const body of [
    {},
    { decision: 'approve' },
    { decision: 'approved', extra: 1 },
    { decision: 'approved', note: 'x'.repeat(1001) },
    { decision: 'approved', note: 'line\nbreak' },
  ]) {
    await expectError(() => svc.reviewDesign(USER, WS, PRJ, a1.id, body), 'invalid_review_decision', 400);
  }

  const rejected = await svc.reviewDesign(USER, WS, PRJ, a1.id, {
    decision: 'rejected',
    note: '  Missing queue decision.  ',
  });
  assert.equal(rejected.status, 'REJECTED');
  assert.equal(rejected.reviewNote, 'Missing queue decision.');
  assert.equal(rejected.reviewedByUserId, USER);
  assert.ok(rejected.reviewedAt);
  assert.equal(store.state.audits.at(-1).action, 'designs.review');
  assert.deepEqual(store.state.audits.at(-1).metadata, {
    projectId: PRJ,
    kind: 'architecture',
    version: 1,
    decision: 'rejected',
    status: 'REJECTED',
    supersededVersions: [],
  });
  await expectError(
    () => svc.reviewDesign(USER, WS, PRJ, a1.id, { decision: 'approved' }),
    'design_not_reviewable',
    409,
  );

  const a2 = await svc.createDesign(USER, WS, PRJ, { kind: 'architecture' });
  assert.equal(a2.version, 2);
  await svc.submitDesign(USER, WS, PRJ, a2.id, {});
  const approvedArch = await svc.reviewDesign(USER, WS, PRJ, a2.id, { decision: 'approved' });
  assert.equal(approvedArch.status, 'APPROVED');
  assert.equal(approvedArch.reviewNote, null);

  const d1 = await svc.createDesign(USER, WS, PRJ, { kind: 'database' });
  await svc.submitDesign(USER, WS, PRJ, d1.id, {});
  const approvedDb = await svc.reviewDesign(USER, WS, PRJ, d1.id, { decision: 'approved' });
  assert.equal(approvedDb.status, 'APPROVED');
  assert.equal(store.state.audits.at(-1).metadata.supersededVersions.length, 0);

  const a3 = await svc.createDesign(USER, WS, PRJ, { kind: 'architecture' });
  assert.equal(a3.version, 3);
  await svc.submitDesign(USER, WS, PRJ, a3.id, {});
  const approvedArch2 = await svc.reviewDesign(USER, WS, PRJ, a3.id, { decision: 'approved' });
  assert.equal(approvedArch2.status, 'APPROVED');
  assert.deepEqual(store.state.audits.at(-1).metadata.supersededVersions, [2]);
  assert.equal(store.state.designs.find((d) => d.id === a2.id).status, 'SUPERSEDED');
  assert.equal(store.state.designs.find((d) => d.id === d1.id).status, 'APPROVED');

  const approved = await svc.getApprovedDesigns(USER, WS, PRJ, {});
  assert.deepEqual(
    approved.map((d) => [d.kind, d.version]).sort(),
    [
      ['architecture', 3],
      ['database', 1],
    ],
  );
  assert.equal((await svc.getApprovedDesigns(USER, WS, PRJ, { kind: 'architecture' })).length, 1);
  assert.deepEqual((await svc.listDesigns(USER, WS, PRJ, { kind: 'architecture' })).map((d) => d.version), [3, 2, 1]);
  assert.deepEqual((await svc.listDesigns(USER, WS, PRJ, { status: 'REJECTED' })).map((d) => d.id), [a1.id]);
  await expectError(() => svc.listDesigns(USER, WS, PRJ, { kind: 'ui' }), 'invalid_kind', 400);
  await expectError(() => svc.listDesigns(USER, WS, PRJ, { status: 'PUBLISHED' }), 'invalid_status', 400);
  await expectError(() => svc.getApprovedDesigns(USER, WS, PRJ, { kind: 'ui' }), 'invalid_kind', 400);

  assert.equal((await svc.getDesign(USER, WS, PRJ, a3.id)).id, a3.id);
  await expectError(() => svc.getDesign(USER, WS, PRJ, MISSING), 'design_not_found', 404);
  await expectError(() => svc.getDesign(USER, WS, PRJ, 'bad-id'), 'design_not_found', 404);

  store.state.role = 'viewer';
  assert.equal((await svc.listDesigns(USER, WS, PRJ, {})).length, 4);
  assert.equal((await svc.getDesign(USER, WS, PRJ, a3.id)).id, a3.id);
  await expectError(() => svc.createDesign(USER, WS, PRJ, { kind: 'architecture' }), 'forbidden', 403);
  await expectError(() => svc.submitDesign(USER, WS, PRJ, a3.id, {}), 'forbidden', 403);
  await expectError(() => svc.reviewDesign(USER, WS, PRJ, a3.id, { decision: 'approved' }), 'forbidden', 403);
  store.state.role = 'security_analyst';
  await expectError(() => svc.listDesigns(USER, WS, PRJ, {}), 'forbidden', 403);
  assert.equal(store.state.audits.at(-1).resourceType, 'designs');
  store.state.role = 'owner';

  store.state.project = projectRow({ status: 'ARCHIVED' });
  const d2 = await svc.createDesign(USER, WS, PRJ, { kind: 'database' }).catch((err) => err);
  assert.equal(d2.code, 'project_archived');
  store.state.project = projectRow();
  const pending = await svc.createDesign(USER, WS, PRJ, { kind: 'database' });
  assert.equal((await svc.submitDesign(USER, WS, PRJ, pending.id, {})).status, 'IN_REVIEW');
  store.state.project = projectRow({ status: 'ARCHIVED' });
  await expectError(() => svc.submitDesign(USER, WS, PRJ, pending.id, {}), 'project_archived', 409);
  await expectError(
    () => svc.reviewDesign(USER, WS, PRJ, pending.id, { decision: 'approved' }),
    'project_archived',
    409,
  );
  assert.equal((await svc.listDesigns(USER, WS, PRJ, {})).length, 5);

  const metadataText = JSON.stringify(store.state.audits.map((a) => a.metadata));
  for (const marker of ['Missing queue decision', 'List products', 'Which queue is allowed', 'Serve requests']) {
    assert.equal(metadataText.includes(marker), false);
  }
});

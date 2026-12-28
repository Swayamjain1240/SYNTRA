import test from 'node:test';
import assert from 'node:assert/strict';
import { createProjectService, ProjectError, GENESIS_ROSTER, ROSTER_ROLES } from '../src/genesis/service.js';

const WS = '11111111-1111-4111-8111-111111111111';
const USER = '44444444-4444-4444-8444-444444444444';

function rosterRow(definition, id) {
  return {
    id,
    workspace_id: WS,
    slug: definition.slug,
    name: definition.name,
    division: 'genesis',
    role: definition.role,
    lifecycle_state: 'draft',
    version: definition.version,
    capabilities: [...definition.capabilities],
    created_at: '2026-01-01T00:00:00.000Z',
  };
}

function fakeStores(overrides = {}) {
  const state = {
    role: 'owner',
    audits: [],
    calls: [],
    agentsBySlug: new Map(),
    registerStatus: 'ok',
    nextId: 1,
  };
  const store = {
    state,
    async getMembership(workspaceId, userId) {
      return workspaceId === WS && userId !== 'outsider' ? state.role : null;
    },
    async getAgentBySlug({ workspaceId, slug }) {
      state.calls.push(['getAgentBySlug', workspaceId, slug]);
      return state.agentsBySlug.get(slug) ?? null;
    },
    async audit(event) {
      state.audits.push(event);
    },
  };
  const agentStore = {
    state,
    async registerAgent(payload) {
      state.calls.push(['registerAgent', payload]);
      if (state.registerStatus !== 'ok') return { status: state.registerStatus };
      const definition = Object.values(GENESIS_ROSTER).find((d) => d.slug === payload.agent.slug);
      const row = rosterRow(definition, `agent-${state.nextId++}`);
      row.workspace_id = payload.workspaceId;
      state.agentsBySlug.set(payload.agent.slug, row);
      return {
        status: 'ok',
        agent: {
          id: row.id,
          workspace_id: row.workspace_id,
          slug: row.slug,
          name: row.name,
          division: row.division,
          role: row.role,
          lifecycle_state: 'draft',
          created_at: row.created_at,
        },
        versions: [
          {
            version: payload.version.version,
            capabilities: payload.version.capabilities,
          },
        ],
      };
    },
  };
  return { store, agentStore, state, ...overrides };
}

async function expectError(fn, code, status) {
  await assert.rejects(fn, (err) => {
    assert.ok(err instanceof ProjectError, `expected ProjectError, got ${err}`);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

const ROLES = ['product_manager', 'business_analyst', 'system_architect', 'database_architect', 'frontend_engineer', 'backend_engineer', 'ai_engineer', 'data_engineer', 'devops_engineer', 'cloud_engineer', 'security_engineer', 'qa_engineer', 'performance_engineer', 'code_reviewer', 'documentation_engineer', 'ceo_coordinator', 'project_manager', 'release_manager'];
const SLUGS = ['product-manager', 'business-analyst', 'system-architect', 'database-architect', 'frontend-engineer', 'backend-engineer', 'ai-engineer', 'data-engineer', 'devops-engineer', 'cloud-engineer', 'security-engineer', 'qa-engineer', 'performance-engineer', 'code-reviewer', 'documentation-engineer', 'ceo-coordinator', 'project-manager', 'release-manager'];

test('roster definitions cover the eighteen GENESIS role agents', () => {
  assert.deepEqual(ROSTER_ROLES, ROLES);
  assert.equal(GENESIS_ROSTER.product_manager.role, 'Product Manager');
  assert.equal(GENESIS_ROSTER.product_manager.capability, 'product.analysis');
  assert.equal(GENESIS_ROSTER.business_analyst.role, 'Business Analyst');
  assert.equal(GENESIS_ROSTER.business_analyst.capability, 'requirements.analysis');
  assert.equal(GENESIS_ROSTER.system_architect.role, 'System Architect');
  assert.equal(GENESIS_ROSTER.system_architect.capability, 'architecture.design');
  assert.equal(GENESIS_ROSTER.system_architect.outputSchema, 'architecture-proposal');
  assert.equal(GENESIS_ROSTER.database_architect.role, 'Database Architect');
  assert.equal(GENESIS_ROSTER.database_architect.capability, 'database.design');
  assert.equal(GENESIS_ROSTER.database_architect.outputSchema, 'database-proposal');
  assert.equal(GENESIS_ROSTER.frontend_engineer.role, 'Frontend Engineer');
  assert.equal(GENESIS_ROSTER.frontend_engineer.slug, 'frontend-engineer');
  assert.equal(GENESIS_ROSTER.frontend_engineer.capability, 'frontend.implementation');
  assert.equal(GENESIS_ROSTER.frontend_engineer.outputSchema, 'frontend-implementation');
  assert.equal(GENESIS_ROSTER.backend_engineer.role, 'Backend Engineer');
  assert.equal(GENESIS_ROSTER.backend_engineer.slug, 'backend-engineer');
  assert.equal(GENESIS_ROSTER.backend_engineer.capability, 'backend.implementation');
  assert.equal(GENESIS_ROSTER.backend_engineer.outputSchema, 'backend-implementation');
  assert.equal(GENESIS_ROSTER.ai_engineer.role, 'AI Engineer');
  assert.equal(GENESIS_ROSTER.ai_engineer.slug, 'ai-engineer');
  assert.equal(GENESIS_ROSTER.ai_engineer.capability, 'ai.integration');
  assert.equal(GENESIS_ROSTER.ai_engineer.outputSchema, 'ai-integration');
  assert.equal(GENESIS_ROSTER.data_engineer.role, 'Data Engineer');
  assert.equal(GENESIS_ROSTER.data_engineer.slug, 'data-engineer');
  assert.equal(GENESIS_ROSTER.data_engineer.capability, 'data.pipeline');
  assert.equal(GENESIS_ROSTER.data_engineer.outputSchema, 'data-pipeline');
  assert.equal(GENESIS_ROSTER.devops_engineer.role, 'DevOps Engineer');
  assert.equal(GENESIS_ROSTER.devops_engineer.slug, 'devops-engineer');
  assert.equal(GENESIS_ROSTER.devops_engineer.capability, 'devops.automation');
  assert.equal(GENESIS_ROSTER.devops_engineer.outputSchema, 'devops-automation');
  assert.equal(GENESIS_ROSTER.cloud_engineer.role, 'Cloud Engineer');
  assert.equal(GENESIS_ROSTER.cloud_engineer.slug, 'cloud-engineer');
  assert.equal(GENESIS_ROSTER.cloud_engineer.capability, 'cloud.deployment');
  assert.equal(GENESIS_ROSTER.cloud_engineer.outputSchema, 'cloud-deployment');
  assert.equal(GENESIS_ROSTER.security_engineer.role, 'Security Engineer');
  assert.equal(GENESIS_ROSTER.security_engineer.slug, 'security-engineer');
  assert.equal(GENESIS_ROSTER.security_engineer.capability, 'security.review');
  assert.equal(GENESIS_ROSTER.security_engineer.outputSchema, 'security-review');
  assert.equal(GENESIS_ROSTER.qa_engineer.role, 'QA Engineer');
  assert.equal(GENESIS_ROSTER.qa_engineer.slug, 'qa-engineer');
  assert.equal(GENESIS_ROSTER.qa_engineer.capability, 'qa.testing');
  assert.equal(GENESIS_ROSTER.qa_engineer.outputSchema, 'qa-test-plan');
  assert.equal(GENESIS_ROSTER.performance_engineer.role, 'Performance Engineer');
  assert.equal(GENESIS_ROSTER.performance_engineer.slug, 'performance-engineer');
  assert.equal(GENESIS_ROSTER.performance_engineer.capability, 'performance.optimization');
  assert.equal(GENESIS_ROSTER.performance_engineer.outputSchema, 'performance-plan');
  assert.equal(GENESIS_ROSTER.code_reviewer.role, 'Code Reviewer');
  assert.equal(GENESIS_ROSTER.code_reviewer.slug, 'code-reviewer');
  assert.equal(GENESIS_ROSTER.code_reviewer.capability, 'code.review');
  assert.equal(GENESIS_ROSTER.code_reviewer.outputSchema, 'code-review');
  assert.equal(GENESIS_ROSTER.documentation_engineer.role, 'Documentation Engineer');
  assert.equal(GENESIS_ROSTER.documentation_engineer.slug, 'documentation-engineer');
  assert.equal(GENESIS_ROSTER.documentation_engineer.capability, 'documentation.authoring');
  assert.equal(GENESIS_ROSTER.documentation_engineer.outputSchema, 'documentation-plan');
  assert.equal(GENESIS_ROSTER.ceo_coordinator.role, 'CEO / Organizational Coordinator');
  assert.equal(GENESIS_ROSTER.ceo_coordinator.slug, 'ceo-coordinator');
  assert.equal(GENESIS_ROSTER.ceo_coordinator.capability, 'coordination.escalation');
  assert.equal(GENESIS_ROSTER.ceo_coordinator.outputSchema, 'coordination-brief');
  assert.equal(GENESIS_ROSTER.project_manager.role, 'Project Manager');
  assert.equal(GENESIS_ROSTER.project_manager.slug, 'project-manager');
  assert.equal(GENESIS_ROSTER.project_manager.capability, 'project.planning');
  assert.equal(GENESIS_ROSTER.project_manager.outputSchema, 'project-plan');
  assert.equal(GENESIS_ROSTER.release_manager.role, 'Release Manager');
  assert.equal(GENESIS_ROSTER.release_manager.slug, 'release-manager');
  assert.equal(GENESIS_ROSTER.release_manager.capability, 'release.management');
  assert.equal(GENESIS_ROSTER.release_manager.outputSchema, 'release-plan');
  for (const key of ROSTER_ROLES) {
    const definition = GENESIS_ROSTER[key];
    assert.equal(definition.version, '1.0.0');
    assert.equal(definition.contractVersion, '1.0');
    assert.equal(definition.modelPolicy.taskClass, 'planning');
    assert.deepEqual(definition.modelPolicy.allowedProviders, []);
    assert.ok(definition.toolPermissions.deny.includes('shell.exec'));
  }
});

test('installRoster registers all role agents once and is idempotent by slug', async () => {
  const { store, agentStore, state } = fakeStores();
  const service = createProjectService({ store, agentStore });

  const first = await service.installRoster(USER, WS, {});
  assert.equal(first.status, 'created');
  assert.deepEqual(first.roster.roles, ROLES);
  assert.deepEqual(first.roster.created, SLUGS);
  assert.deepEqual(first.roster.existing, []);
  assert.equal(first.roster.agents.length, 18);
  const pm = first.roster.agents[0];
  assert.equal(pm.role, 'Product Manager');
  assert.equal(pm.lifecycleState, 'draft');
  assert.equal(pm.division, 'genesis');
  assert.equal(pm.version, '1.0.0');
  assert.deepEqual(pm.capabilities, ['product.analysis']);
  assert.equal(pm.workspaceId, WS);

  const registrations = state.calls.filter((c) => c[0] === 'registerAgent');
  assert.equal(registrations.length, 18);
  const payload = registrations[0][1];
  assert.equal(payload.actorId, USER);
  assert.equal(payload.agent.slug, 'product-manager');
  assert.equal(payload.agent.division, 'genesis');
  assert.deepEqual(payload.version.capabilities, ['product.analysis']);
  assert.deepEqual(payload.version.toolPermissions.allow, ['artifacts.read']);
  assert.equal(payload.version.contractVersion, '1.0');

  const audit = state.audits.find((e) => e.action === 'genesis.roster_install');
  assert.equal(audit.resourceType, 'roster');
  assert.equal(audit.resourceId, WS);
  assert.equal(audit.outcome, 'ok');
  assert.deepEqual(audit.metadata, { roles: ROLES, created: SLUGS, existing: [] });

  const second = await service.installRoster(USER, WS, {});
  assert.equal(second.status, 'existing');
  assert.deepEqual(second.roster.created, []);
  assert.deepEqual(second.roster.existing, SLUGS);
  assert.equal(second.roster.agents.length, 18);
  assert.equal(state.calls.filter((c) => c[0] === 'registerAgent').length, 18);
  const audits = state.audits.filter((e) => e.action === 'genesis.roster_install');
  assert.equal(audits.length, 2);
  assert.deepEqual(audits[1].metadata.created, []);
});

test('installRoster accepts a role subset and a concurrent slug_taken is reported as existing', async () => {
  const { store, agentStore, state } = fakeStores();
  const service = createProjectService({ store, agentStore });
  const subset = await service.installRoster(USER, WS, { roles: ['business_analyst'] });
  assert.equal(subset.status, 'created');
  assert.deepEqual(subset.roster.roles, ['business_analyst']);
  assert.deepEqual(subset.roster.created, ['business-analyst']);
  assert.equal(state.calls.filter((c) => c[0] === 'registerAgent').length, 1);

  // Simulate a race: pre-check misses, registerAgent reports slug_taken, re-read finds the row.
  state.agentsBySlug.clear();
  const original = agentStore.registerAgent;
  let raced = false;
  agentStore.registerAgent = async (payload) => {
    if (!raced) {
      raced = true;
      state.agentsBySlug.set('product-manager', rosterRow(GENESIS_ROSTER.product_manager, 'agent-race'));
      return { status: 'slug_taken' };
    }
    return original(payload);
  };
  const racedResult = await service.installRoster(USER, WS, { roles: ['product_manager'] });
  assert.equal(racedResult.status, 'existing');
  assert.deepEqual(racedResult.roster.existing, ['product-manager']);
  assert.deepEqual(racedResult.roster.created, []);
});

test('installRoster validates roles before any write', async () => {
  const { store, agentStore, state } = fakeStores();
  const service = createProjectService({ store, agentStore });
  for (const body of [
    { roles: [] },
    { roles: ['chief_architect'] },
    { roles: ['product_manager', 'product_manager'] },
    { roles: ['product_manager', 'business_analyst', 'system_architect', 'database_architect', 'product_manager'] },
    { roles: 'product_manager' },
    { roles: [1] },
  ]) {
    await expectError(() => service.installRoster(USER, WS, body), 'invalid_roles', 400);
  }
  assert.equal(state.calls.filter((c) => c[0] === 'registerAgent').length, 0);
  assert.equal(state.audits.length, 0);
});

test('installRoster enforces GENESIS role permissions', async () => {
  const cases = [
    ['developer', 'forbidden', 403],
    ['viewer', 'forbidden', 403],
    ['security_analyst', 'forbidden', 403],
  ];
  for (const [role, code, status] of cases) {
    const { store, agentStore, state } = fakeStores();
    state.role = role;
    const service = createProjectService({ store, agentStore });
    await expectError(() => service.installRoster(USER, WS, {}), code, status);
    assert.equal(state.calls.filter((c) => c[0] === 'registerAgent').length, 0);
    const denied = state.audits.find((e) => e.action === 'genesis.roster_install');
    assert.equal(denied.outcome, 'denied');
    assert.equal(denied.resourceType, 'roster');
  }

  const { store, agentStore } = fakeStores();
  const service = createProjectService({ store, agentStore });
  await expectError(() => service.installRoster('outsider', WS, {}), 'workspace_not_found', 404);
  await expectError(() => service.installRoster(USER, 'not-a-uuid', {}), 'workspace_not_found', 404);

  for (const role of ['admin', 'developer']) {
    const stores = fakeStores();
    stores.state.role = role;
    const svc = createProjectService({ store: stores.store, agentStore: stores.agentStore });
    if (role === 'admin') {
      assert.equal((await svc.installRoster(USER, WS, {})).status, 'created');
    } else {
      await expectError(() => svc.installRoster(USER, WS, {}), 'forbidden', 403);
    }
  }
});

test('installRoster reports a store failure safely', async () => {
  const { store, agentStore, state } = fakeStores();
  state.registerStatus = 'forbidden';
  const service = createProjectService({ store, agentStore });
  await expectError(() => service.installRoster(USER, WS, { roles: ['product_manager'] }), 'forbidden', 403);
  assert.equal(state.audits.at(-1).outcome, 'denied');

  const missing = createProjectService({ store: fakeStores().store });
  await assert.rejects(() => missing.installRoster(USER, WS, {}), /agent store unavailable/);
});

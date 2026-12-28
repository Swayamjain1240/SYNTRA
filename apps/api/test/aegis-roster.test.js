import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInvestigationService,
  InvestigationError,
  AEGIS_ROSTER,
  AEGIS_ROSTER_ROLES,
} from '../src/aegis/service.js';

const WS = '11111111-1111-4111-8111-111111111111';
const USER = '44444444-4444-4444-8444-444444444444';
const ROLES = ['threat_intelligence_agent', 'osint_agent'];
const SLUGS = ['threat-intelligence-agent', 'osint-agent'];

function rosterRow(definition, id) {
  return {
    id,
    workspace_id: WS,
    slug: definition.slug,
    name: definition.name,
    division: 'aegis',
    role: definition.role,
    lifecycle_state: 'draft',
    version: definition.version,
    capabilities: [...definition.capabilities],
    created_at: '2026-01-01T00:00:00.000Z',
  };
}

function fakeStores() {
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
      const definition = Object.values(AEGIS_ROSTER).find((d) => d.slug === payload.agent.slug);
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
  return { store, agentStore, state };
}

async function expectError(fn, code, status) {
  await assert.rejects(fn, (err) => {
    assert.ok(err instanceof InvestigationError, `expected InvestigationError, got ${err}`);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

test('AEGIS roster definitions cover the two AEG-03 role agents', () => {
  assert.deepEqual(AEGIS_ROSTER_ROLES, ROLES);
  const threat = AEGIS_ROSTER.threat_intelligence_agent;
  const osint = AEGIS_ROSTER.osint_agent;
  assert.equal(threat.name, 'Threat Intelligence Agent');
  assert.equal(threat.slug, 'threat-intelligence-agent');
  assert.equal(threat.capability, 'threat.intelligence');
  assert.equal(threat.outputSchema, 'threat-intel-brief');
  assert.equal(threat.description, 'Enriches findings with threat intelligence.');
  assert.equal(osint.name, 'OSINT Agent');
  assert.equal(osint.slug, 'osint-agent');
  assert.equal(osint.capability, 'osint.assessment');
  assert.equal(osint.outputSchema, 'osint-assessment');
  assert.equal(osint.description, 'Collects and assesses permitted public-source information.');
  for (const key of ROLES) {
    const definition = AEGIS_ROSTER[key];
    assert.equal(definition.version, '1.0.0');
    assert.equal(definition.contractVersion, '1.0');
    assert.equal(definition.modelPolicy.taskClass, 'analysis');
    assert.deepEqual(definition.modelPolicy.allowedProviders, []);
    assert.equal(definition.modelPolicy.maxTokens, 4000);
    assert.deepEqual(definition.toolPermissions.allow, ['artifacts.read']);
    assert.ok(definition.toolPermissions.deny.includes('shell.exec'));
    assert.ok(definition.toolPermissions.deny.includes('filesystem.write'));
    assert.ok(definition.toolPermissions.deny.includes('network.request'));
  }
});

test('installRoster registers AEGIS roles once and is idempotent by slug', async () => {
  const { store, agentStore, state } = fakeStores();
  const service = createInvestigationService({ store, agentStore });

  const first = await service.installRoster(USER, WS, {});
  assert.equal(first.status, 'created');
  assert.deepEqual(first.roster.roles, ROLES);
  assert.deepEqual(first.roster.created, SLUGS);
  assert.deepEqual(first.roster.existing, []);
  assert.equal(first.roster.agents.length, 2);
  const threat = first.roster.agents[0];
  const osint = first.roster.agents[1];
  assert.equal(threat.role, 'Threat Intelligence Agent');
  assert.equal(threat.slug, 'threat-intelligence-agent');
  assert.equal(threat.division, 'aegis');
  assert.equal(threat.lifecycleState, 'draft');
  assert.equal(threat.version, '1.0.0');
  assert.deepEqual(threat.capabilities, ['threat.intelligence']);
  assert.equal(osint.role, 'OSINT Agent');
  assert.equal(osint.slug, 'osint-agent');
  assert.equal(osint.division, 'aegis');
  assert.deepEqual(osint.capabilities, ['osint.assessment']);

  const registerCalls = state.calls.filter((c) => c[0] === 'registerAgent');
  assert.equal(registerCalls.length, 2);
  assert.equal(registerCalls[0][1].agent.division, 'aegis');
  assert.equal(registerCalls[0][1].agent.name, 'Threat Intelligence Agent');
  assert.deepEqual(registerCalls[0][1].version.modelPolicy, {
    taskClass: 'analysis',
    allowedProviders: [],
    maxTokens: 4000,
  });
  assert.deepEqual(registerCalls[0][1].version.toolPermissions, {
    allow: ['artifacts.read'],
    deny: ['shell.exec', 'filesystem.write', 'network.request'],
  });
  assert.equal(registerCalls[0][1].version.changelog, 'Initial AEG-03 threat intelligence role.');

  const audit = state.audits.find((e) => e.action === 'aegis.roster_install');
  assert.equal(audit.division, 'aegis');
  assert.equal(audit.resourceType, 'roster');
  assert.equal(audit.resourceId, WS);
  assert.equal(audit.outcome, 'ok');
  assert.deepEqual(audit.metadata, { roles: ROLES, created: SLUGS, existing: [] });

  const second = await service.installRoster(USER, WS, {});
  assert.equal(second.status, 'existing');
  assert.deepEqual(second.roster.created, []);
  assert.deepEqual(second.roster.existing, SLUGS);
  assert.equal(second.roster.agents.length, 2);
  assert.equal(state.calls.filter((c) => c[0] === 'registerAgent').length, 2);
  const audits = state.audits.filter((e) => e.action === 'aegis.roster_install');
  assert.equal(audits.length, 2);
  assert.deepEqual(audits[1].metadata.created, []);
});

test('installRoster accepts a role subset and a concurrent slug_taken is reported as existing', async () => {
  const { store, agentStore, state } = fakeStores();
  const service = createInvestigationService({ store, agentStore });
  const subset = await service.installRoster(USER, WS, { roles: ['osint_agent'] });
  assert.equal(subset.status, 'created');
  assert.deepEqual(subset.roster.roles, ['osint_agent']);
  assert.deepEqual(subset.roster.created, ['osint-agent']);
  assert.equal(state.calls.filter((c) => c[0] === 'registerAgent').length, 1);

  state.agentsBySlug.clear();
  const original = agentStore.registerAgent;
  let raced = false;
  agentStore.registerAgent = async (payload) => {
    if (!raced) {
      raced = true;
      state.agentsBySlug.set(
        'threat-intelligence-agent',
        rosterRow(AEGIS_ROSTER.threat_intelligence_agent, 'agent-race'),
      );
      return { status: 'slug_taken' };
    }
    return original(payload);
  };
  const racedResult = await service.installRoster(USER, WS, { roles: ['threat_intelligence_agent'] });
  assert.equal(racedResult.status, 'existing');
  assert.deepEqual(racedResult.roster.existing, ['threat-intelligence-agent']);
  assert.deepEqual(racedResult.roster.created, []);
});

test('installRoster validates roles before any write', async () => {
  const { store, agentStore, state } = fakeStores();
  const service = createInvestigationService({ store, agentStore });
  for (const body of [
    { roles: [] },
    { roles: ['product_manager'] },
    { roles: ['qa_engineer'] },
    { roles: ['osint_agent', 'osint_agent'] },
    { roles: ['threat_intelligence_agent', 'osint_agent', 'threat_intelligence_agent'] },
    { roles: 'osint_agent' },
    { roles: [1] },
  ]) {
    await expectError(() => service.installRoster(USER, WS, body), 'invalid_roles', 400);
  }
  assert.equal(state.calls.filter((c) => c[0] === 'registerAgent').length, 0);
  assert.equal(state.audits.length, 0);
});

test('installRoster enforces AEGIS roster permissions', async () => {
  for (const role of ['developer', 'viewer', 'security_analyst']) {
    const { store, agentStore, state } = fakeStores();
    state.role = role;
    const service = createInvestigationService({ store, agentStore });
    await expectError(() => service.installRoster(USER, WS, {}), 'forbidden', 403);
    assert.equal(state.calls.filter((c) => c[0] === 'registerAgent').length, 0);
    const denied = state.audits.find((e) => e.action === 'aegis.roster_install');
    assert.equal(denied.outcome, 'denied');
    assert.equal(denied.resourceType, 'roster');
    assert.equal(denied.division, 'aegis');
  }

  const { store, agentStore } = fakeStores();
  const service = createInvestigationService({ store, agentStore });
  await expectError(() => service.installRoster('outsider', WS, {}), 'workspace_not_found', 404);
  await expectError(() => service.installRoster(USER, 'not-a-uuid', {}), 'workspace_not_found', 404);

  const adminStores = fakeStores();
  adminStores.state.role = 'admin';
  const adminService = createInvestigationService({
    store: adminStores.store,
    agentStore: adminStores.agentStore,
  });
  assert.equal((await adminService.installRoster(USER, WS, {})).status, 'created');
});

test('installRoster reports a store failure safely', async () => {
  const { store, agentStore, state } = fakeStores();
  state.registerStatus = 'forbidden';
  const service = createInvestigationService({ store, agentStore });
  await expectError(() => service.installRoster(USER, WS, { roles: ['threat_intelligence_agent'] }), 'forbidden', 403);
  assert.equal(state.audits.at(-1).outcome, 'denied');

  const missing = createInvestigationService({ store: fakeStores().store });
  await assert.rejects(() => missing.installRoster(USER, WS, {}), /agent store unavailable/);
});

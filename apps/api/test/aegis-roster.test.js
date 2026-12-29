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
const ROLES = [
  'threat_intelligence_agent',
  'osint_agent',
  'network_monitoring_agent',
  'log_analysis_agent',
  'anomaly_detection_agent',
  'vulnerability_analysis_agent',
  'incident_investigator',
  'digital_forensics_agent',
  'identity_security_agent',
  'malware_analysis_agent',
  'risk_assessment_agent',
  'compliance_agent',
  'security_director',
  'evidence_verification_agent',
  'security_reporting_agent',
];
const SLUGS = [
  'threat-intelligence-agent',
  'osint-agent',
  'network-monitoring-agent',
  'log-analysis-agent',
  'anomaly-detection-agent',
  'vulnerability-analysis-agent',
  'incident-investigator',
  'digital-forensics-agent',
  'identity-security-agent',
  'malware-analysis-agent',
  'risk-assessment-agent',
  'compliance-agent',
  'security-director',
  'evidence-verification-agent',
  'security-reporting-agent',
];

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

test('AEGIS roster definitions cover the fifteen AEG-03 to AEG-09 role agents', () => {
  assert.deepEqual(AEGIS_ROSTER_ROLES, ROLES);
  const threat = AEGIS_ROSTER.threat_intelligence_agent;
  const osint = AEGIS_ROSTER.osint_agent;
  const network = AEGIS_ROSTER.network_monitoring_agent;
  const logs = AEGIS_ROSTER.log_analysis_agent;
  const anomaly = AEGIS_ROSTER.anomaly_detection_agent;
  const vulnerability = AEGIS_ROSTER.vulnerability_analysis_agent;
  const incident = AEGIS_ROSTER.incident_investigator;
  const forensics = AEGIS_ROSTER.digital_forensics_agent;
  const identity = AEGIS_ROSTER.identity_security_agent;
  const malware = AEGIS_ROSTER.malware_analysis_agent;
  const risk = AEGIS_ROSTER.risk_assessment_agent;
  const compliance = AEGIS_ROSTER.compliance_agent;
  const director = AEGIS_ROSTER.security_director;
  const verification = AEGIS_ROSTER.evidence_verification_agent;
  const reporting = AEGIS_ROSTER.security_reporting_agent;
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
  assert.equal(network.name, 'Network Monitoring Agent');
  assert.equal(network.slug, 'network-monitoring-agent');
  assert.equal(network.capability, 'network.monitoring');
  assert.equal(network.outputSchema, 'network-monitoring-report');
  assert.equal(network.description, 'Analyzes authorized network telemetry.');
  assert.equal(logs.name, 'Log Analysis Agent');
  assert.equal(logs.slug, 'log-analysis-agent');
  assert.equal(logs.capability, 'log.analysis');
  assert.equal(logs.outputSchema, 'log-analysis-report');
  assert.equal(logs.description, 'Parses and correlates system/application logs.');
  assert.equal(anomaly.name, 'Anomaly Detection Agent');
  assert.equal(anomaly.slug, 'anomaly-detection-agent');
  assert.equal(anomaly.capability, 'anomaly.detection');
  assert.equal(anomaly.outputSchema, 'anomaly-detection-report');
  assert.equal(anomaly.description, 'Identifies unusual patterns for investigation.');
  assert.equal(vulnerability.name, 'Vulnerability Analysis Agent');
  assert.equal(vulnerability.slug, 'vulnerability-analysis-agent');
  assert.equal(vulnerability.capability, 'vulnerability.analysis');
  assert.equal(vulnerability.outputSchema, 'vulnerability-analysis-report');
  assert.equal(vulnerability.description, 'Assesses authorized assets and known weaknesses.');
  assert.equal(incident.name, 'Incident Investigator');
  assert.equal(incident.slug, 'incident-investigator');
  assert.equal(incident.capability, 'incident.investigation');
  assert.equal(incident.outputSchema, 'incident-investigation-report');
  assert.equal(incident.description, 'Coordinates incident hypotheses and findings.');
  assert.equal(forensics.name, 'Digital Forensics Agent');
  assert.equal(forensics.slug, 'digital-forensics-agent');
  assert.equal(forensics.capability, 'digital.forensics');
  assert.equal(forensics.outputSchema, 'digital-forensics-report');
  assert.equal(forensics.description, 'Analyzes evidence in controlled environments.');
  assert.equal(identity.name, 'Identity Security Agent');
  assert.equal(identity.slug, 'identity-security-agent');
  assert.equal(identity.capability, 'identity.security');
  assert.equal(identity.outputSchema, 'identity-security-report');
  assert.equal(identity.description, 'Reviews identity and access events.');
  assert.equal(malware.name, 'Malware Analysis Agent');
  assert.equal(malware.slug, 'malware-analysis-agent');
  assert.equal(malware.capability, 'malware.analysis');
  assert.equal(malware.outputSchema, 'malware-analysis-report');
  assert.equal(malware.description, 'Performs safe, isolated malware triage.');
  assert.equal(risk.name, 'Risk Assessment Agent');
  assert.equal(risk.slug, 'risk-assessment-agent');
  assert.equal(risk.capability, 'risk.assessment');
  assert.equal(risk.outputSchema, 'risk-assessment-report');
  assert.equal(risk.description, 'Assesses likelihood, impact and priority.');
  assert.equal(compliance.name, 'Compliance Agent');
  assert.equal(compliance.slug, 'compliance-agent');
  assert.equal(compliance.capability, 'compliance.mapping');
  assert.equal(compliance.outputSchema, 'compliance-report');
  assert.equal(compliance.description, 'Maps evidence to selected control requirements.');
  assert.equal(director.name, 'Security Director');
  assert.equal(director.slug, 'security-director');
  assert.equal(director.capability, 'security.director');
  assert.equal(director.outputSchema, 'security-director-brief');
  assert.equal(director.description, 'Coordinates investigation strategy and escalation.');
  assert.equal(verification.name, 'Evidence Verification Agent');
  assert.equal(verification.slug, 'evidence-verification-agent');
  assert.equal(verification.capability, 'evidence.verification');
  assert.equal(verification.outputSchema, 'evidence-verification-report');
  assert.equal(verification.description, 'Checks provenance, consistency and support.');
  assert.equal(reporting.name, 'Security Reporting Agent');
  assert.equal(reporting.slug, 'security-reporting-agent');
  assert.equal(reporting.capability, 'security.reporting');
  assert.equal(reporting.outputSchema, 'security-report');
  assert.equal(reporting.description, 'Produces findings and remediation reports.');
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
  assert.equal(first.roster.agents.length, 15);
  const threat = first.roster.agents[0];
  const osint = first.roster.agents[1];
  const network = first.roster.agents[2];
  const logs = first.roster.agents[3];
  const anomaly = first.roster.agents[4];
  const vulnerability = first.roster.agents[5];
  const incident = first.roster.agents[6];
  const forensics = first.roster.agents[7];
  const identity = first.roster.agents[8];
  const malware = first.roster.agents[9];
  const risk = first.roster.agents[10];
  const compliance = first.roster.agents[11];
  const director = first.roster.agents[12];
  const verification = first.roster.agents[13];
  const reporting = first.roster.agents[14];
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
  assert.equal(network.role, 'Network Monitoring Agent');
  assert.equal(network.slug, 'network-monitoring-agent');
  assert.equal(network.division, 'aegis');
  assert.equal(network.lifecycleState, 'draft');
  assert.deepEqual(network.capabilities, ['network.monitoring']);
  assert.equal(logs.role, 'Log Analysis Agent');
  assert.equal(logs.slug, 'log-analysis-agent');
  assert.equal(logs.division, 'aegis');
  assert.equal(logs.lifecycleState, 'draft');
  assert.deepEqual(logs.capabilities, ['log.analysis']);
  assert.equal(anomaly.role, 'Anomaly Detection Agent');
  assert.equal(anomaly.slug, 'anomaly-detection-agent');
  assert.equal(anomaly.division, 'aegis');
  assert.equal(anomaly.lifecycleState, 'draft');
  assert.deepEqual(anomaly.capabilities, ['anomaly.detection']);
  assert.equal(vulnerability.role, 'Vulnerability Analysis Agent');
  assert.equal(vulnerability.slug, 'vulnerability-analysis-agent');
  assert.equal(vulnerability.division, 'aegis');
  assert.equal(vulnerability.lifecycleState, 'draft');
  assert.deepEqual(vulnerability.capabilities, ['vulnerability.analysis']);
  assert.equal(incident.role, 'Incident Investigator');
  assert.equal(incident.slug, 'incident-investigator');
  assert.equal(incident.division, 'aegis');
  assert.equal(incident.lifecycleState, 'draft');
  assert.deepEqual(incident.capabilities, ['incident.investigation']);
  assert.equal(forensics.role, 'Digital Forensics Agent');
  assert.equal(forensics.slug, 'digital-forensics-agent');
  assert.equal(forensics.division, 'aegis');
  assert.equal(forensics.lifecycleState, 'draft');
  assert.deepEqual(forensics.capabilities, ['digital.forensics']);
  assert.equal(identity.role, 'Identity Security Agent');
  assert.equal(identity.slug, 'identity-security-agent');
  assert.equal(identity.division, 'aegis');
  assert.equal(identity.lifecycleState, 'draft');
  assert.deepEqual(identity.capabilities, ['identity.security']);
  assert.equal(malware.role, 'Malware Analysis Agent');
  assert.equal(malware.slug, 'malware-analysis-agent');
  assert.equal(malware.division, 'aegis');
  assert.equal(malware.lifecycleState, 'draft');
  assert.deepEqual(malware.capabilities, ['malware.analysis']);
  assert.equal(risk.role, 'Risk Assessment Agent');
  assert.equal(risk.slug, 'risk-assessment-agent');
  assert.equal(risk.division, 'aegis');
  assert.equal(risk.lifecycleState, 'draft');
  assert.deepEqual(risk.capabilities, ['risk.assessment']);
  assert.equal(compliance.role, 'Compliance Agent');
  assert.equal(compliance.slug, 'compliance-agent');
  assert.equal(compliance.division, 'aegis');
  assert.equal(compliance.lifecycleState, 'draft');
  assert.deepEqual(compliance.capabilities, ['compliance.mapping']);
  assert.equal(director.role, 'Security Director');
  assert.equal(director.slug, 'security-director');
  assert.equal(director.division, 'aegis');
  assert.deepEqual(director.capabilities, ['security.director']);
  assert.equal(verification.role, 'Evidence Verification Agent');
  assert.equal(verification.slug, 'evidence-verification-agent');
  assert.equal(verification.division, 'aegis');
  assert.deepEqual(verification.capabilities, ['evidence.verification']);
  assert.equal(reporting.role, 'Security Reporting Agent');
  assert.equal(reporting.slug, 'security-reporting-agent');
  assert.equal(reporting.division, 'aegis');
  assert.deepEqual(reporting.capabilities, ['security.reporting']);

  const registerCalls = state.calls.filter((c) => c[0] === 'registerAgent');
  assert.equal(registerCalls.length, 15);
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
  assert.equal(registerCalls[2][1].version.changelog, 'Initial AEG-04 network monitoring role.');
  assert.equal(registerCalls[3][1].version.changelog, 'Initial AEG-04 log analysis role.');
  assert.equal(registerCalls[4][1].version.changelog, 'Initial AEG-05 anomaly detection role.');
  assert.equal(registerCalls[5][1].version.changelog, 'Initial AEG-05 vulnerability analysis role.');
  assert.equal(registerCalls[6][1].version.changelog, 'Initial AEG-06 incident investigator role.');
  assert.equal(registerCalls[7][1].version.changelog, 'Initial AEG-06 digital forensics role.');
  assert.equal(registerCalls[8][1].version.changelog, 'Initial AEG-07 identity security role.');
  assert.equal(registerCalls[9][1].version.changelog, 'Initial AEG-07 malware analysis role.');
  assert.equal(registerCalls[10][1].version.changelog, 'Initial AEG-08 risk assessment role.');
  assert.equal(registerCalls[11][1].version.changelog, 'Initial AEG-08 compliance role.');
  assert.equal(registerCalls[12][1].version.changelog, 'Initial AEG-09 security director role.');
  assert.equal(registerCalls[13][1].version.changelog, 'Initial AEG-09 evidence verification role.');
  assert.equal(registerCalls[14][1].version.changelog, 'Initial AEG-09 security reporting role.');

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
  assert.equal(second.roster.agents.length, 15);
  assert.equal(state.calls.filter((c) => c[0] === 'registerAgent').length, 15);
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

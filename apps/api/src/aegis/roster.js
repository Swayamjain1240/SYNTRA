// AEGIS agent roster for AEG-03 and AEG-04 role agents: Threat Intelligence, OSINT,
// Network Monitoring and Log Analysis. Role duties follow SYNTRA_02 §4 (AEGIS roles)
// and PDF 03 §5 step 5. These roles use only supplied context in this baseline; no
// external provider, live collection, parsing or network call exists.

function defineRole({ key, name, slug, description, capability, outputSchema, changelog }) {
  return Object.freeze({
    key,
    name,
    slug,
    role: name,
    description,
    capability,
    outputSchema,
    version: '1.0.0',
    contractVersion: '1.0',
    capabilities: Object.freeze([capability]),
    modelPolicy: Object.freeze({
      taskClass: 'analysis',
      allowedProviders: Object.freeze([]),
      maxTokens: 4000,
    }),
    toolPermissions: Object.freeze({
      allow: Object.freeze(['artifacts.read']),
      deny: Object.freeze(['shell.exec', 'filesystem.write', 'network.request']),
    }),
    changelog,
  });
}

export const AEGIS_ROSTER = Object.freeze({
  threat_intelligence_agent: defineRole({
    key: 'threat_intelligence_agent',
    name: 'Threat Intelligence Agent',
    slug: 'threat-intelligence-agent',
    description: 'Enriches findings with threat intelligence.',
    capability: 'threat.intelligence',
    outputSchema: 'threat-intel-brief',
    changelog: 'Initial AEG-03 threat intelligence role.',
  }),
  osint_agent: defineRole({
    key: 'osint_agent',
    name: 'OSINT Agent',
    slug: 'osint-agent',
    description: 'Collects and assesses permitted public-source information.',
    capability: 'osint.assessment',
    outputSchema: 'osint-assessment',
    changelog: 'Initial AEG-03 OSINT role.',
  }),
  network_monitoring_agent: defineRole({
    key: 'network_monitoring_agent',
    name: 'Network Monitoring Agent',
    slug: 'network-monitoring-agent',
    description: 'Analyzes authorized network telemetry.',
    capability: 'network.monitoring',
    outputSchema: 'network-monitoring-report',
    changelog: 'Initial AEG-04 network monitoring role.',
  }),
  log_analysis_agent: defineRole({
    key: 'log_analysis_agent',
    name: 'Log Analysis Agent',
    slug: 'log-analysis-agent',
    description: 'Parses and correlates system/application logs.',
    capability: 'log.analysis',
    outputSchema: 'log-analysis-report',
    changelog: 'Initial AEG-04 log analysis role.',
  }),
});

export const AEGIS_ROSTER_ROLES = Object.freeze(Object.keys(AEGIS_ROSTER));

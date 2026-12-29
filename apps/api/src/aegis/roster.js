// AEGIS agent roster for AEG-03 to AEG-07 role agents: Threat Intelligence,
// OSINT, Network Monitoring, Log Analysis, Anomaly Detection, Vulnerability Analysis,
// Incident Investigator, Digital Forensics Agent, Identity Security Agent and
// Malware Analysis Agent.
// Role duties follow SYNTRA_02 §4 (AEGIS roles) and PDF 03 §5 step 5. These roles use
// only supplied context in this baseline; no external provider, live collection, scanning,
// evidence parsing, sandbox execution, malware execution or network call exists.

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
  anomaly_detection_agent: defineRole({
    key: 'anomaly_detection_agent',
    name: 'Anomaly Detection Agent',
    slug: 'anomaly-detection-agent',
    description: 'Identifies unusual patterns for investigation.',
    capability: 'anomaly.detection',
    outputSchema: 'anomaly-detection-report',
    changelog: 'Initial AEG-05 anomaly detection role.',
  }),
  vulnerability_analysis_agent: defineRole({
    key: 'vulnerability_analysis_agent',
    name: 'Vulnerability Analysis Agent',
    slug: 'vulnerability-analysis-agent',
    description: 'Assesses authorized assets and known weaknesses.',
    capability: 'vulnerability.analysis',
    outputSchema: 'vulnerability-analysis-report',
    changelog: 'Initial AEG-05 vulnerability analysis role.',
  }),
  incident_investigator: defineRole({
    key: 'incident_investigator',
    name: 'Incident Investigator',
    slug: 'incident-investigator',
    description: 'Coordinates incident hypotheses and findings.',
    capability: 'incident.investigation',
    outputSchema: 'incident-investigation-report',
    changelog: 'Initial AEG-06 incident investigator role.',
  }),
  digital_forensics_agent: defineRole({
    key: 'digital_forensics_agent',
    name: 'Digital Forensics Agent',
    slug: 'digital-forensics-agent',
    description: 'Analyzes evidence in controlled environments.',
    capability: 'digital.forensics',
    outputSchema: 'digital-forensics-report',
    changelog: 'Initial AEG-06 digital forensics role.',
  }),
  identity_security_agent: defineRole({
    key: 'identity_security_agent',
    name: 'Identity Security Agent',
    slug: 'identity-security-agent',
    description: 'Reviews identity and access events.',
    capability: 'identity.security',
    outputSchema: 'identity-security-report',
    changelog: 'Initial AEG-07 identity security role.',
  }),
  malware_analysis_agent: defineRole({
    key: 'malware_analysis_agent',
    name: 'Malware Analysis Agent',
    slug: 'malware-analysis-agent',
    description: 'Performs safe, isolated malware triage.',
    capability: 'malware.analysis',
    outputSchema: 'malware-analysis-report',
    changelog: 'Initial AEG-07 malware analysis role.',
  }),
});

export const AEGIS_ROSTER_ROLES = Object.freeze(Object.keys(AEGIS_ROSTER));

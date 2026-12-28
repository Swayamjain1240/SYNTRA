// AEGIS agent roster for the Threat Intelligence Agent and OSINT Agent roles (AEG-03).
// Role duties follow SYNTRA_02 §4 (AEGIS roles) and PDF 03 §5 step 5. These roles
// use only supplied context in this baseline; no external provider or network call exists.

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
});

export const AEGIS_ROSTER_ROLES = Object.freeze(Object.keys(AEGIS_ROSTER));

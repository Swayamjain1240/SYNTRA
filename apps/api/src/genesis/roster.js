// GENESIS agent roster for the Product Manager, Business Analyst, System Architect and
// Database Architect roles (GEN-02, GEN-04). Role duties follow SYNTRA_02 §4 (roles) and the
// GENESIS workflow steps 3-5 (PDF 03 §4).

export const GENESIS_ROSTER = Object.freeze({
  product_manager: Object.freeze({
    key: 'product_manager',
    name: 'Product Manager',
    slug: 'product-manager',
    role: 'Product Manager',
    description: 'Product goals, user value and feature prioritization.',
    capability: 'product.analysis',
    outputSchema: 'product-brief',
    version: '1.0.0',
    contractVersion: '1.0',
    capabilities: Object.freeze(['product.analysis']),
    modelPolicy: Object.freeze({ taskClass: 'planning', allowedProviders: Object.freeze([]), maxTokens: 4000 }),
    toolPermissions: Object.freeze({
      allow: Object.freeze(['artifacts.read']),
      deny: Object.freeze(['shell.exec', 'filesystem.write', 'network.request']),
    }),
    changelog: 'Initial GEN-02 product analysis role.',
  }),
  business_analyst: Object.freeze({
    key: 'business_analyst',
    name: 'Business Analyst',
    slug: 'business-analyst',
    role: 'Business Analyst',
    description: 'Requirements, constraints and acceptance criteria.',
    capability: 'requirements.analysis',
    outputSchema: 'requirements-baseline',
    version: '1.0.0',
    contractVersion: '1.0',
    capabilities: Object.freeze(['requirements.analysis']),
    modelPolicy: Object.freeze({ taskClass: 'planning', allowedProviders: Object.freeze([]), maxTokens: 4000 }),
    toolPermissions: Object.freeze({
      allow: Object.freeze(['artifacts.read']),
      deny: Object.freeze(['shell.exec', 'filesystem.write', 'network.request']),
    }),
    changelog: 'Initial GEN-02 requirements analysis role.',
  }),
  system_architect: Object.freeze({
    key: 'system_architect',
    name: 'System Architect',
    slug: 'system-architect',
    role: 'System Architect',
    description: 'Application architecture and technical decisions.',
    capability: 'architecture.design',
    outputSchema: 'architecture-proposal',
    version: '1.0.0',
    contractVersion: '1.0',
    capabilities: Object.freeze(['architecture.design']),
    modelPolicy: Object.freeze({ taskClass: 'planning', allowedProviders: Object.freeze([]), maxTokens: 4000 }),
    toolPermissions: Object.freeze({
      allow: Object.freeze(['artifacts.read']),
      deny: Object.freeze(['shell.exec', 'filesystem.write', 'network.request']),
    }),
    changelog: 'Initial GEN-04 system architecture role.',
  }),
  database_architect: Object.freeze({
    key: 'database_architect',
    name: 'Database Architect',
    slug: 'database-architect',
    role: 'Database Architect',
    description: 'Data model, integrity and query design.',
    capability: 'database.design',
    outputSchema: 'database-proposal',
    version: '1.0.0',
    contractVersion: '1.0',
    capabilities: Object.freeze(['database.design']),
    modelPolicy: Object.freeze({ taskClass: 'planning', allowedProviders: Object.freeze([]), maxTokens: 4000 }),
    toolPermissions: Object.freeze({
      allow: Object.freeze(['artifacts.read']),
      deny: Object.freeze(['shell.exec', 'filesystem.write', 'network.request']),
    }),
    changelog: 'Initial GEN-04 database architecture role.',
  }),
});

export const ROSTER_ROLES = Object.freeze(Object.keys(GENESIS_ROSTER));

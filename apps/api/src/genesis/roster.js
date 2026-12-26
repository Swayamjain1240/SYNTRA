// GENESIS agent roster for the Product Manager and Business Analyst roles (GEN-02).
// Role duties follow SYNTRA_02 §4 (roles) and the GENESIS workflow steps 3-4 (PDF 03 §4).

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
});

export const ROSTER_ROLES = Object.freeze(Object.keys(GENESIS_ROSTER));

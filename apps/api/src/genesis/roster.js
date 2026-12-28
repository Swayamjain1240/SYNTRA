// GENESIS agent roster for the CEO / Organizational Coordinator, Project Manager,
// Business Analyst, System Architect, Database Architect, Frontend Engineer, Backend
// Engineer, AI Engineer, Data Engineer, DevOps Engineer, Cloud Engineer, Security Engineer,
// QA Engineer, Performance Engineer, Code Reviewer, Documentation Engineer and Release
// Manager roles (GEN-02, GEN-04, GEN-05, GEN-06, GEN-07, GEN-08, GEN-09, GEN-10). Role
// duties follow SYNTRA_02 §4 (roles) and the GENESIS workflow steps (PDF 03 §4).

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
      taskClass: 'planning',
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

export const GENESIS_ROSTER = Object.freeze({
  product_manager: defineRole({
    key: 'product_manager', name: 'Product Manager', slug: 'product-manager',
    description: 'Product goals, user value and feature prioritization.',
    capability: 'product.analysis', outputSchema: 'product-brief',
    changelog: 'Initial GEN-02 product analysis role.',
  }),
  business_analyst: defineRole({
    key: 'business_analyst', name: 'Business Analyst', slug: 'business-analyst',
    description: 'Requirements, constraints and acceptance criteria.',
    capability: 'requirements.analysis', outputSchema: 'requirements-baseline',
    changelog: 'Initial GEN-02 requirements analysis role.',
  }),
  system_architect: defineRole({
    key: 'system_architect', name: 'System Architect', slug: 'system-architect',
    description: 'Application architecture and technical decisions.',
    capability: 'architecture.design', outputSchema: 'architecture-proposal',
    changelog: 'Initial GEN-04 system architecture role.',
  }),
  database_architect: defineRole({
    key: 'database_architect', name: 'Database Architect', slug: 'database-architect',
    description: 'Data model, integrity and query design.',
    capability: 'database.design', outputSchema: 'database-proposal',
    changelog: 'Initial GEN-04 database architecture role.',
  }),
  frontend_engineer: defineRole({
    key: 'frontend_engineer', name: 'Frontend Engineer', slug: 'frontend-engineer',
    description: 'UI implementation and client integration.',
    capability: 'frontend.implementation', outputSchema: 'frontend-implementation',
    changelog: 'Initial GEN-05 frontend engineering role.',
  }),
  backend_engineer: defineRole({
    key: 'backend_engineer', name: 'Backend Engineer', slug: 'backend-engineer',
    description: 'APIs, domain logic and service integration.',
    capability: 'backend.implementation', outputSchema: 'backend-implementation',
    changelog: 'Initial GEN-06 backend engineering role.',
  }),
  ai_engineer: defineRole({
    key: 'ai_engineer', name: 'AI Engineer', slug: 'ai-engineer',
    description: 'Model and AI feature integration.',
    capability: 'ai.integration', outputSchema: 'ai-integration',
    changelog: 'Initial GEN-07 AI engineering role.',
  }),
  data_engineer: defineRole({
    key: 'data_engineer', name: 'Data Engineer', slug: 'data-engineer',
    description: 'Data ingestion and processing pipelines.',
    capability: 'data.pipeline', outputSchema: 'data-pipeline',
    changelog: 'Initial GEN-07 data engineering role.',
  }),
  devops_engineer: defineRole({
    key: 'devops_engineer', name: 'DevOps Engineer', slug: 'devops-engineer',
    description: 'CI/CD, build and runtime automation.',
    capability: 'devops.automation', outputSchema: 'devops-automation',
    changelog: 'Initial GEN-08 DevOps engineering role.',
  }),
  cloud_engineer: defineRole({
    key: 'cloud_engineer', name: 'Cloud Engineer', slug: 'cloud-engineer',
    description: 'Future cloud architecture and deployment.',
    capability: 'cloud.deployment', outputSchema: 'cloud-deployment',
    changelog: 'Initial GEN-08 cloud engineering role.',
  }),
  security_engineer: defineRole({
    key: 'security_engineer', name: 'Security Engineer', slug: 'security-engineer',
    description: 'Application security review.',
    capability: 'security.review', outputSchema: 'security-review',
    changelog: 'Initial GEN-08 security engineering role.',
  }),
  qa_engineer: defineRole({
    key: 'qa_engineer', name: 'QA Engineer', slug: 'qa-engineer',
    description: 'Functional and integration testing.',
    capability: 'qa.testing', outputSchema: 'qa-test-plan',
    changelog: 'Initial GEN-09 QA engineering role.',
  }),
  performance_engineer: defineRole({
    key: 'performance_engineer', name: 'Performance Engineer', slug: 'performance-engineer',
    description: 'Load, latency and resource optimization.',
    capability: 'performance.optimization', outputSchema: 'performance-plan',
    changelog: 'Initial GEN-09 performance engineering role.',
  }),
  code_reviewer: defineRole({
    key: 'code_reviewer', name: 'Code Reviewer', slug: 'code-reviewer',
    description: 'Maintainability and correctness review.',
    capability: 'code.review', outputSchema: 'code-review',
    changelog: 'Initial GEN-09 code review role.',
  }),
  documentation_engineer: defineRole({
    key: 'documentation_engineer', name: 'Documentation Engineer', slug: 'documentation-engineer',
    description: 'Technical and user documentation.',
    capability: 'documentation.authoring', outputSchema: 'documentation-plan',
    changelog: 'Initial GEN-09 documentation engineering role.',
  }),
  ceo_coordinator: defineRole({
    key: 'ceo_coordinator', name: 'CEO / Organizational Coordinator', slug: 'ceo-coordinator',
    description: 'High-level prioritization and escalation; not a substitute for deterministic orchestration.',
    capability: 'coordination.escalation', outputSchema: 'coordination-brief',
    changelog: 'Initial GEN-10 coordination role.',
  }),
  project_manager: defineRole({
    key: 'project_manager', name: 'Project Manager', slug: 'project-manager',
    description: 'Plans, dependencies, progress and coordination.',
    capability: 'project.planning', outputSchema: 'project-plan',
    changelog: 'Initial GEN-10 project planning role.',
  }),
  release_manager: defineRole({
    key: 'release_manager', name: 'Release Manager', slug: 'release-manager',
    description: 'Release readiness and versioning.',
    capability: 'release.management', outputSchema: 'release-plan',
    changelog: 'Initial GEN-10 release management role.',
  }),
});

export const ROSTER_ROLES = Object.freeze(Object.keys(GENESIS_ROSTER));

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTRACT_VERSION,
  SUPPORTED_CONTRACT_VERSIONS,
  SCHEMAS,
  listContracts,
  isSupportedContractVersion,
  validateSchema,
  validateAgentTask,
  validateAgentResult,
  validateProductBrief,
  validateRequirementsBaseline,
  validateArchitectureProposal,
  validateAiIntegration,
  validateBackendImplementation,
  validateCloudDeployment,
  validateDataPipeline,
  validateDatabaseProposal,
  validateDevopsAutomation,
  validateFrontendImplementation,
  validateSecurityReview,
  validateQaTestPlan,
  validatePerformancePlan,
  validateCodeReview,
  validateDocumentationPlan,
  validateThreatIntelBrief,
  validateOsintAssessment,
  validateNetworkMonitoringReport,
  validateLogAnalysisReport,
  validateAnomalyDetectionReport,
  validateVulnerabilityAnalysisReport,
  validateIncidentInvestigationReport,
  validateDigitalForensicsReport,
  validateIdentitySecurityReport,
  validateMalwareAnalysisReport,
  validateRiskAssessmentReport,
  validateComplianceReport,
  validateSecurityDirectorBrief,
  validateEvidenceVerificationReport,
  validateSecurityReport,
  validatePermissionProfile,
  assertValidAgentTask,
  assertValidAgentResult,
  assertValidPermissionProfile,
  ContractValidationError,
} from '../src/index.js';

const ID1 = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const ID3 = '33333333-3333-4333-8333-333333333333';

function validTask(overrides = {}) {
  return {
    contractVersion: '1.0',
    taskId: ID1,
    workspaceId: ID2,
    workflowId: ID3,
    agentId: ID1,
    division: 'genesis',
    objective: 'Plan the backend work.',
    inputs: [{ name: 'requirements', description: 'Approved requirements' }],
    constraints: ['Do not change the public API.'],
    metadata: { source: 'test' },
    ...overrides,
  };
}

function validResult(overrides = {}) {
  return {
    contractVersion: '1.0',
    taskId: ID1,
    workspaceId: ID2,
    agentId: ID3,
    status: 'SUCCEEDED',
    summary: 'The task finished.',
    outputs: [{ name: 'plan', kind: 'json', summary: 'Task plan' }],
    artifacts: [{ ref: 's3://artifacts/plan.json', mediaType: 'application/json' }],
    metadata: {},
    ...overrides,
  };
}

function validProfile(overrides = {}) {
  return {
    contractVersion: '1.0',
    capabilities: ['project.planning', 'task.decomposition'],
    modelPolicy: { taskClass: 'planning', allowedProviders: ['none'], maxTokens: 4000 },
    toolPermissions: { allow: ['artifacts.read'], deny: ['shell.exec'] },
    ...overrides,
  };
}

test('contract registry exposes v1.0 schemas with matching ids and titles', () => {
  assert.equal(CONTRACT_VERSION, '1.0');
  assert.deepEqual([...SUPPORTED_CONTRACT_VERSIONS], ['1.0']);
  assert.equal(isSupportedContractVersion('1.0'), true);
  assert.equal(isSupportedContractVersion('2.0'), false);
  assert.deepEqual(listContracts().sort(), [
    'agent-permission-profile',
    'agent-result',
    'agent-task',
    'ai-integration',
    'anomaly-detection-report',
    'architecture-proposal',
    'backend-implementation',
    'cloud-deployment',
    'code-review',
    'compliance-report',
    'coordination-brief',
    'data-pipeline',
    'database-proposal',
    'devops-automation',
    'digital-forensics-report',
    'documentation-plan',
    'evidence-verification-report',
    'frontend-implementation',
    'identity-security-report',
    'incident-investigation-report',
    'log-analysis-report',
    'malware-analysis-report',
    'network-monitoring-report',
    'osint-assessment',
    'performance-plan',
    'product-brief',
    'project-plan',
    'qa-test-plan',
    'release-plan',
    'requirements-baseline',
    'risk-assessment-report',
    'security-director-brief',
    'security-report',
    'security-review',
    'threat-intel-brief',
    'vulnerability-analysis-report',
  ]);
  for (const schema of Object.values(SCHEMAS)) {
    assert.match(schema.$id, /\/contracts\/1\.0\//);
    assert.match(schema.title, /v1\.0/);
    assert.equal(schema.properties.contractVersion.const, '1.0');
  }
});

test('validateSchema reports an unknown schema without throwing', () => {
  const res = validateSchema('missing-schema', {});
  assert.equal(res.valid, false);
  assert.equal(res.errors[0].rule, 'unknown_schema');
});

test('agent task accepts a valid payload and rejects invalid fields', () => {
  assert.equal(validateAgentTask(validTask()).valid, true);

  const missing = validTask();
  delete missing.objective;
  const missingRes = validateAgentTask(missing);
  assert.equal(missingRes.valid, false);
  assert.ok(missingRes.errors.some((e) => e.path === '$.objective' && e.rule === 'required'));

  const cases = [
    [{ contractVersion: '2.0' }, 'const'],
    [{ taskId: 'not-a-uuid' }, 'format'],
    [{ division: 'core' }, 'enum'],
    [{ objective: '' }, 'minLength'],
    [{ objective: 'x'.repeat(4001) }, 'maxLength'],
    [{ inputs: [{ description: 'missing name' }] }, 'required'],
    [{ extra: true }, 'additionalProperties'],
    [{ constraints: 'not-array' }, 'type'],
    [{ inputs: Array.from({ length: 51 }, (_, i) => ({ name: `in-${i}` })) }, 'maxItems'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateAgentTask(validTask(patch));
    assert.equal(res.valid, false, `expected invalid for ${JSON.stringify(patch).slice(0, 60)}`);
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

test('agent result requires error for FAILED and TIMED_OUT statuses', () => {
  assert.equal(validateAgentResult(validResult()).valid, true);
  assert.equal(validateAgentResult(validResult({ status: 'CANCELLED' })).valid, true);

  for (const status of ['FAILED', 'TIMED_OUT']) {
    const res = validateAgentResult(validResult({ status }));
    assert.equal(res.valid, false);
    assert.equal(res.errors[0].path, '$.error');
    assert.equal(res.errors[0].rule, 'required');

    const withError = validResult({ status, error: { code: 'timeout', message: 'No answer' } });
    assert.equal(validateAgentResult(withError).valid, true);
  }

  const bad = validateAgentResult(validResult({ status: 'RUNNING' }));
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.some((e) => e.rule === 'enum'));

  const badHash = validateAgentResult(
    validResult({ artifacts: [{ ref: 's3://a/b', sha256: 'abc' }] }),
  );
  assert.equal(badHash.valid, false);
  assert.ok(badHash.errors.some((e) => e.rule === 'pattern'));

  const extra = validateAgentResult(validResult({ secret: 'no' }));
  assert.equal(extra.valid, false);
  assert.ok(extra.errors.some((e) => e.rule === 'additionalProperties'));
});

test('permission profile rejects overlap, duplicates and unknown policy keys', () => {
  assert.equal(validatePermissionProfile(validProfile()).valid, true);

  const overlap = validatePermissionProfile(
    validProfile({
      toolPermissions: { allow: ['shell.exec', 'artifacts.read'], deny: ['shell.exec'] },
    }),
  );
  assert.equal(overlap.valid, false);
  assert.equal(overlap.errors[0].rule, 'disjoint');

  const dupCap = validatePermissionProfile(
    validProfile({ capabilities: ['project.planning', 'project.planning'] }),
  );
  assert.equal(dupCap.valid, false);
  assert.ok(dupCap.errors.some((e) => e.rule === 'uniqueItems'));

  const badPattern = validatePermissionProfile(
    validProfile({ capabilities: ['Bad Capability!'] }),
  );
  assert.equal(badPattern.valid, false);
  assert.ok(badPattern.errors.some((e) => e.rule === 'pattern'));

  const token = validatePermissionProfile(
    validProfile({ modelPolicy: { taskClass: 'planning', allowedProviders: ['none'], maxTokens: 0 } }),
  );
  assert.equal(token.valid, false);
  assert.ok(token.errors.some((e) => e.rule === 'minimum'));

  const unknown = validatePermissionProfile(
    validProfile({ modelPolicy: { taskClass: 'planning', allowedProviders: [], key: 'x' } }),
  );
  assert.equal(unknown.valid, false);
  assert.ok(unknown.errors.some((e) => e.rule === 'additionalProperties'));

  const missing = validatePermissionProfile({ contractVersion: '1.0', capabilities: [] });
  assert.equal(missing.valid, false);
  assert.ok(missing.errors.some((e) => e.rule === 'required'));
});

function validProductBrief(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'product_manager',
    mode: 'deterministic',
    summary: 'Product brief: build a shop API.',
    goals: ['Sell products online.'],
    targetUsers: ['Small shop owners'],
    features: [{ name: 'Product list', priority: 'must', value: 'Shows the catalogue.' }],
    successMetrics: [],
    assumptions: ['Technology stack is not fixed yet.'],
    openQuestions: ['Which measurable outcomes define success?'],
    ...overrides,
  };
}

function validRequirementsBaseline(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'business_analyst',
    mode: 'deterministic',
    summary: 'Requirements baseline with 1 functional and 1 non-functional requirements.',
    functionalRequirements: [
      {
        id: 'FR-01',
        title: 'List products',
        description: 'Users can list products.',
        priority: 'must',
        acceptanceCriteria: ['Products are listed.'],
      },
    ],
    nonFunctionalRequirements: [
      { id: 'NFR-01', category: 'security', statement: 'No secrets in logs.' },
    ],
    constraints: ['No paid APIs'],
    assumptions: ['No technology stack preference was provided.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

test('role output contracts accept valid briefs and reject invalid fields', () => {
  assert.equal(validateProductBrief(validProductBrief()).valid, true);
  assert.equal(validateRequirementsBaseline(validRequirementsBaseline()).valid, true);

  const briefCases = [
    [{ role: 'business_analyst' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ features: [{ name: 'A', priority: 'wish', value: 'V' }] }, 'enum'],
    [{ features: [{ name: 'A', priority: 'must' }] }, 'required'],
    [{ goals: ['x'.repeat(301)] }, 'maxLength'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of briefCases) {
    const res = validateProductBrief(validProductBrief(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 60));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }

  const baselineCases = [
    [{ role: 'product_manager' }, 'const'],
    [{ functionalRequirements: [{ id: 'REQ-1', title: 'T', description: 'D', priority: 'must', acceptanceCriteria: ['A'] }] }, 'pattern'],
    [{ functionalRequirements: [{ id: 'FR-01', title: 'T', description: 'D', priority: 'must', acceptanceCriteria: [] }] }, 'minItems'],
    [{ nonFunctionalRequirements: [{ id: 'NFR-01', category: 'speed', statement: 'Fast.' }] }, 'enum'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of baselineCases) {
    const res = validateRequirementsBaseline(validRequirementsBaseline(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 60));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

function validArchitectureProposal(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'system_architect',
    mode: 'deterministic',
    summary: 'Architecture proposal with 2 components and 2 decisions.',
    components: [
      { name: 'Application', responsibility: 'Deliver the approved requirements.', technology: 'Node.js, PostgreSQL' },
      { name: 'PostgreSQL', responsibility: 'Store project data.', technology: 'PostgreSQL' },
    ],
    decisions: [
      { title: 'Technology stack', choice: 'Node.js, PostgreSQL', rationale: 'Based on the project stack preference.' },
    ],
    dependencies: [
      { from: 'Application', to: 'PostgreSQL', description: 'Application uses PostgreSQL.' },
    ],
    assumptions: ['Stack preference: Node.js, PostgreSQL'],
    unresolvedQuestions: ['Which interfaces connect the components?'],
    ...overrides,
  };
}

function validDatabaseProposal(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'database_architect',
    mode: 'deterministic',
    summary: 'Database proposal with 1 entity, 0 relationships and 1 query pattern.',
    entities: [
      {
        name: 'Product',
        description: 'Candidate entity from project data.',
        fields: [{ name: 'id', type: 'uuid', nullable: false }],
      },
    ],
    relationships: [],
    integrityRules: ['Every entity has a stable primary key.'],
    queryPatterns: [{ name: 'List products', description: 'Read all products for the catalogue.' }],
    assumptions: ['Database engine from stack preference: PostgreSQL'],
    unresolvedQuestions: ['Which relationships connect the entities?'],
    ...overrides,
  };
}

test('architecture and database proposal contracts accept valid objects and reject invalid fields', () => {
  assert.equal(validateArchitectureProposal(validArchitectureProposal()).valid, true);
  assert.equal(validateDatabaseProposal(validDatabaseProposal()).valid, true);

  const architectureCases = [
    [{ role: 'database_architect' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ components: [] }, 'minItems'],
    [{ components: [{ name: 'A', responsibility: 'R' }] }, 'required'],
    [{ components: [{ name: 'A', responsibility: 'R', technology: 'T', extra: 1 }] }, 'additionalProperties'],
    [{ decisions: [] }, 'minItems'],
    [{ decisions: [{ title: 'T', choice: 'C' }] }, 'required'],
    [{ dependencies: [{ from: 'A', to: 'B', description: 'x'.repeat(301) }] }, 'maxLength'],
    [{ unresolvedQuestions: ['x'.repeat(301)] }, 'maxLength'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of architectureCases) {
    const res = validateArchitectureProposal(validArchitectureProposal(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }

  const databaseCases = [
    [{ role: 'system_architect' }, 'const'],
    [{ entities: [{ name: 'P', description: 'D', fields: [{ name: 'id', type: 'uuid' }] }] }, 'required'],
    [{ entities: [{ name: 'P', description: 'D', fields: [{ name: 'id', type: 'uuid', nullable: 'no' }] }] }, 'type'],
    [{ relationships: [{ from: 'A', to: 'B', cardinality: 'one_or_more', description: 'D' }] }, 'enum'],
    [{ integrityRules: ['x'.repeat(301)] }, 'maxLength'],
    [{ queryPatterns: [{ name: 'Q' }] }, 'required'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of databaseCases) {
    const res = validateDatabaseProposal(validDatabaseProposal(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

function validFrontendImplementation(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'frontend_engineer',
    mode: 'deterministic',
    summary: 'Frontend implementation plan with 1 route and 1 component.',
    framework: 'React',
    routes: [{ path: '/', name: 'Home', purpose: 'Show the product catalogue.' }],
    components: [{ name: 'App', responsibility: 'Application shell.', file: 'src/App.jsx' }],
    files: [
      { path: 'index.html', purpose: 'HTML entry for the single-page application.' },
      { path: 'src/App.jsx', purpose: 'Component source for App.' },
    ],
    apiCalls: [{ method: 'GET', path: '/products', purpose: 'List products.' }],
    tests: ['Route / renders without errors.'],
    assumptions: ['Stack preference: React'],
    unresolvedQuestions: ['Which backend API endpoints does the frontend call?'],
    ...overrides,
  };
}

test('frontend implementation contract accepts a valid plan and rejects invalid fields', () => {
  assert.equal(validateFrontendImplementation(validFrontendImplementation()).valid, true);
  const cases = [
    [{ role: 'system_architect' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ framework: '' }, 'minLength'],
    [{ routes: [] }, 'minItems'],
    [{ routes: [{ path: 'home', name: 'Home', purpose: 'Home page.' }] }, 'pattern'],
    [{ components: [] }, 'minItems'],
    [{ components: [{ name: 'App', responsibility: 'Shell', file: '/src/App.jsx' }] }, 'pattern'],
    [{ apiCalls: [{ method: 'FETCH', path: '/products', purpose: 'List.' }] }, 'enum'],
    [{ files: [{ path: 'src/App.jsx' }] }, 'required'],
    [{ tests: ['x'.repeat(301)] }, 'maxLength'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateFrontendImplementation(validFrontendImplementation(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
  const traversal = validateFrontendImplementation(
    validFrontendImplementation({ files: [{ path: 'src/../secret.txt', purpose: 'Bad path.' }] }),
  );
  assert.equal(traversal.valid, false);
  assert.equal(traversal.errors[0].rule, 'safe_path');
  const componentTraversal = validateFrontendImplementation(
    validFrontendImplementation({
      components: [{ name: 'App', responsibility: 'Shell', file: 'src/../App.jsx' }],
    }),
  );
  assert.equal(componentTraversal.valid, false);
  assert.equal(componentTraversal.errors[0].rule, 'safe_path');
});

function validBackendImplementation(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'backend_engineer',
    mode: 'deterministic',
    summary: 'Backend implementation plan with 1 endpoint and 1 module.',
    runtime: 'Node.js',
    endpoints: [{ method: 'GET', path: '/products', purpose: 'List products.' }],
    modules: [{ name: 'Product', responsibility: 'Product domain logic.', path: 'src/modules/product.js' }],
    files: [
      { path: 'src/server.js', purpose: 'HTTP server entry and route registration.' },
      { path: 'src/modules/product.js', purpose: 'Module source for Product.' },
    ],
    integrations: ['PostgreSQL'],
    tests: ['GET /products returns a valid response.'],
    assumptions: ['Stack preference: Node.js'],
    unresolvedQuestions: ['Which API endpoints does the backend expose?'],
    ...overrides,
  };
}

test('backend implementation contract accepts a valid plan and rejects invalid fields', () => {
  assert.equal(validateBackendImplementation(validBackendImplementation()).valid, true);
  const cases = [
    [{ role: 'frontend_engineer' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ runtime: '' }, 'minLength'],
    [{ endpoints: [{ method: 'GET', path: 'products', purpose: 'List.' }] }, 'pattern'],
    [{ endpoints: [{ method: 'FETCH', path: '/products', purpose: 'List.' }] }, 'enum'],
    [{ modules: [] }, 'minItems'],
    [{ modules: [{ name: 'Product', responsibility: 'Logic', path: '/abs.js' }] }, 'pattern'],
    [{ integrations: ['x'.repeat(301)] }, 'maxLength'],
    [{ files: [{ path: 'src/server.js' }] }, 'required'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateBackendImplementation(validBackendImplementation(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
  const traversal = validateBackendImplementation(
    validBackendImplementation({ files: [{ path: 'src/../secret.txt', purpose: 'Bad path.' }] }),
  );
  assert.equal(traversal.valid, false);
  assert.equal(traversal.errors[0].rule, 'safe_path');
  const moduleTraversal = validateBackendImplementation(
    validBackendImplementation({
      modules: [{ name: 'Product', responsibility: 'Logic', path: 'src/../product.js' }],
    }),
  );
  assert.equal(moduleTraversal.valid, false);
  assert.equal(moduleTraversal.errors[0].rule, 'safe_path');
});

function validAiIntegration(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'ai_engineer',
    mode: 'deterministic',
    summary: 'AI integration plan with 1 feature and 1 workflow.',
    modelAccess: 'SYNTRA LLM Gateway',
    features: [{ name: 'Product description', purpose: 'Write a short product summary.' }],
    workflows: [{ name: 'Catalogue Q&A', purpose: 'Answer questions about products.' }],
    guardrails: ['All model calls go through the LLM Gateway.'],
    files: [{ path: 'src/ai/gateway-client.js', purpose: 'Client wrapper for the LLM Gateway.' }],
    tests: ['Product description returns a contract-valid response.'],
    assumptions: ['Model access uses the SYNTRA LLM Gateway.'],
    unresolvedQuestions: ['Which model and task class should each AI feature use?'],
    ...overrides,
  };
}

test('AI integration contract accepts a valid plan and rejects invalid fields', () => {
  assert.equal(validateAiIntegration(validAiIntegration()).valid, true);
  const cases = [
    [{ role: 'backend_engineer' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ modelAccess: '' }, 'minLength'],
    [{ features: [{ name: 'Feature' }] }, 'required'],
    [{ features: [{ name: 'F', purpose: 'P', extra: 1 }] }, 'additionalProperties'],
    [{ workflows: [{ name: 'x'.repeat(81), purpose: 'P' }] }, 'maxLength'],
    [{ guardrails: ['x'.repeat(301)] }, 'maxLength'],
    [{ files: [{ path: '/abs.js', purpose: 'Bad path.' }] }, 'pattern'],
    [{ tests: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateAiIntegration(validAiIntegration(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
  const traversal = validateAiIntegration(
    validAiIntegration({ files: [{ path: 'src/../secret.txt', purpose: 'Bad path.' }] }),
  );
  assert.equal(traversal.valid, false);
  assert.equal(traversal.errors[0].rule, 'safe_path');
});

function validDataPipeline(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'data_engineer',
    mode: 'deterministic',
    summary: 'Data pipeline plan with 1 source and 1 destination.',
    schedule: 'Every hour',
    sources: [{ name: 'Orders', type: 'PostgreSQL', purpose: 'Read order events.' }],
    transformations: [{ name: 'Clean orders', purpose: 'Remove test rows and duplicates.' }],
    destinations: [{ name: 'Analytics warehouse', type: 'PostgreSQL', purpose: 'Store cleaned data.' }],
    files: [{ path: 'src/data/pipeline.js', purpose: 'Pipeline entry and orchestration.' }],
    tests: ['Clean orders removes duplicates.'],
    assumptions: ['Pipeline schedule: Every hour'],
    unresolvedQuestions: ['Which retention period is allowed?'],
    ...overrides,
  };
}

test('data pipeline contract accepts a valid plan and rejects invalid fields', () => {
  assert.equal(validateDataPipeline(validDataPipeline()).valid, true);
  const cases = [
    [{ role: 'ai_engineer' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ schedule: '' }, 'minLength'],
    [{ sources: [{ name: 'Orders', purpose: 'Read orders.' }] }, 'required'],
    [{ sources: [{ name: 'Orders', type: 'DB', purpose: 'P', extra: 1 }] }, 'additionalProperties'],
    [{ transformations: Array.from({ length: 31 }, (_, i) => ({ name: `T${i}`, purpose: 'P' })) }, 'maxItems'],
    [{ destinations: [{ name: 'Warehouse', type: 'DB', purpose: 'x'.repeat(301) }] }, 'maxLength'],
    [{ files: [{ path: 'src/data/pipeline.js' }] }, 'required'],
    [{ assumptions: [1] }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateDataPipeline(validDataPipeline(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
  const traversal = validateDataPipeline(
    validDataPipeline({ files: [{ path: 'src/../secret.txt', purpose: 'Bad path.' }] }),
  );
  assert.equal(traversal.valid, false);
  assert.equal(traversal.errors[0].rule, 'safe_path');
});

function validDevopsAutomation(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'devops_engineer',
    mode: 'deterministic',
    summary: 'DevOps automation plan with 1 pipeline and 1 environment.',
    ciSystem: 'GitHub Actions',
    pipelines: [{ name: 'CI', trigger: 'push', purpose: 'Build and test every change.' }],
    environments: [{ name: 'test', purpose: 'Run the automated checks.' }],
    checks: ['Unit tests pass.'],
    files: [{ path: 'ci/pipeline.js', purpose: 'Build, test and release automation entry.' }],
    tests: ['CI pipeline completes on a valid change.'],
    assumptions: ['CI system uses GitHub Actions.'],
    unresolvedQuestions: ['Which pipelines need human approval before production deployment?'],
    ...overrides,
  };
}

test('devops automation contract accepts a valid plan and rejects invalid fields', () => {
  assert.equal(validateDevopsAutomation(validDevopsAutomation()).valid, true);
  const cases = [
    [{ role: 'cloud_engineer' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ ciSystem: '' }, 'minLength'],
    [{ pipelines: [{ name: 'CI', purpose: 'Build.' }] }, 'required'],
    [{ pipelines: [{ name: 'CI', trigger: 'push', purpose: 'P', extra: 1 }] }, 'additionalProperties'],
    [{ environments: [{ name: 'x'.repeat(81), purpose: 'Test.' }] }, 'maxLength'],
    [{ checks: ['x'.repeat(301)] }, 'maxLength'],
    [{ files: [{ path: '/ci/pipeline.yml', purpose: 'Bad path.' }] }, 'pattern'],
    [{ tests: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateDevopsAutomation(validDevopsAutomation(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
  const traversal = validateDevopsAutomation(
    validDevopsAutomation({ files: [{ path: 'ci/../secret.yml', purpose: 'Bad path.' }] }),
  );
  assert.equal(traversal.valid, false);
  assert.equal(traversal.errors[0].rule, 'safe_path');
});

function validCloudDeployment(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'cloud_engineer',
    mode: 'deterministic',
    summary: 'Cloud deployment plan with 1 component and 1 deployment step.',
    provider: 'Not decided',
    components: [{ name: 'API', type: 'Service', purpose: 'Serve requests.' }],
    environments: [{ name: 'test', purpose: 'Test deployments.' }],
    deploymentSteps: [{ name: 'Deploy', purpose: 'Apply the deployment.' }],
    files: [{ path: 'infra/deployment.js', purpose: 'Cloud deployment entry and configuration.' }],
    tests: ['API deploys to a test environment.'],
    assumptions: ['No cloud provider was named; deployment stays local-first.'],
    unresolvedQuestions: ['Which cloud provider and region are approved, if any?'],
    ...overrides,
  };
}

test('cloud deployment contract accepts a valid plan and rejects invalid fields', () => {
  assert.equal(validateCloudDeployment(validCloudDeployment()).valid, true);
  const cases = [
    [{ role: 'devops_engineer' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ provider: '' }, 'minLength'],
    [{ components: [{ name: 'API', purpose: 'Serve requests.' }] }, 'required'],
    [{ components: [{ name: 'API', type: 'Service', purpose: 'P', extra: 1 }] }, 'additionalProperties'],
    [{ environments: [{ name: 'test' }] }, 'required'],
    [{ deploymentSteps: [{ name: 'x'.repeat(81), purpose: 'Deploy.' }] }, 'maxLength'],
    [{ files: [{ path: 'infra/deployment.js' }] }, 'required'],
    [{ assumptions: [1] }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateCloudDeployment(validCloudDeployment(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
  const traversal = validateCloudDeployment(
    validCloudDeployment({ files: [{ path: 'infra/../secret.tf', purpose: 'Bad path.' }] }),
  );
  assert.equal(traversal.valid, false);
  assert.equal(traversal.errors[0].rule, 'safe_path');
});

function validSecurityReview(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'security_engineer',
    mode: 'deterministic',
    summary: 'Security review plan with 1 finding and 1 control.',
    reviewScope: 'Application security review',
    findings: [{ title: 'Missing token check', severity: 'high', recommendation: 'Require a valid token.' }],
    controls: ['Authenticate users and authorize every protected resource.'],
    files: [{ path: 'src/security/policy.js', purpose: 'Security controls and enforcement checks.' }],
    tests: ['Protected routes reject requests without a valid token.'],
    assumptions: ['Security review output is a blueprint for review; no files are written and no scan runs.'],
    unresolvedQuestions: ['Which findings need human approval before remediation?'],
    ...overrides,
  };
}

test('security review contract accepts a valid plan and rejects invalid fields', () => {
  assert.equal(validateSecurityReview(validSecurityReview()).valid, true);
  const cases = [
    [{ role: 'devops_engineer' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ reviewScope: '' }, 'minLength'],
    [{ findings: [{ title: 'Risk', severity: 'critical', recommendation: 'Fix.' }] }, 'enum'],
    [{ findings: [{ title: 'Risk', severity: 'high' }] }, 'required'],
    [{ findings: [{ title: 'x'.repeat(121), severity: 'low', recommendation: 'Fix.' }] }, 'maxLength'],
    [{ controls: ['x'.repeat(301)] }, 'maxLength'],
    [{ files: [{ path: 'src/../policy.js', purpose: 'Bad path.' }] }, 'safe_path'],
    [{ assumptions: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateSecurityReview(validSecurityReview(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
  const traversal = validateSecurityReview(
    validSecurityReview({ files: [{ path: 'src/../secret.js', purpose: 'Bad path.' }] }),
  );
  assert.equal(traversal.valid, false);
  assert.equal(traversal.errors[0].rule, 'safe_path');
});

function validQaTestPlan(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'qa_engineer',
    mode: 'deterministic',
    summary: 'QA test plan with 1 test case and 1 check.',
    testScope: 'Functional and integration testing',
    testCases: [{ name: 'Product list', type: 'integration', purpose: 'List products for the catalogue.' }],
    checks: ['Unit tests pass.'],
    files: [{ path: 'tests/qa-plan.md', purpose: 'Functional and integration test plan for review.' }],
    tests: ['A failed test blocks delivery.'],
    assumptions: ['QA output is a blueprint for review; no files are written and no test runs.'],
    unresolvedQuestions: ['Which checks and exit criteria must each test level meet?'],
    ...overrides,
  };
}

test('qa test plan contract accepts a valid plan and rejects invalid fields', () => {
  assert.equal(validateQaTestPlan(validQaTestPlan()).valid, true);
  const cases = [
    [{ role: 'performance_engineer' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ testScope: '' }, 'minLength'],
    [{ testCases: [{ name: 'Case', purpose: 'Check.' }] }, 'required'],
    [{ testCases: [{ name: 'Case', type: 'unit', purpose: 'P', extra: 1 }] }, 'additionalProperties'],
    [{ checks: ['x'.repeat(301)] }, 'maxLength'],
    [{ files: [{ path: '/tests/qa.md', purpose: 'Bad path.' }] }, 'pattern'],
    [{ tests: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateQaTestPlan(validQaTestPlan(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
  const traversal = validateQaTestPlan(
    validQaTestPlan({ files: [{ path: 'tests/../secret.js', purpose: 'Bad path.' }] }),
  );
  assert.equal(traversal.valid, false);
  assert.equal(traversal.errors[0].rule, 'safe_path');
});

function validPerformancePlan(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'performance_engineer',
    mode: 'deterministic',
    summary: 'Performance plan with 1 target and 1 scenario.',
    workload: 'Load, latency and resource baseline',
    targets: [{ name: 'Product list', metric: 'p95 latency', target: 'Under 300 ms' }],
    scenarios: [{ name: 'Catalogue browse', purpose: 'Many users list products at the same time.' }],
    files: [{ path: 'perf/load-test.js', purpose: 'Load and latency test entry.' }],
    tests: ['Performance results stay within the agreed targets.'],
    assumptions: ['Performance output is a blueprint for review; no load test runs and no files are written.'],
    unresolvedQuestions: ['Which latency, throughput and resource targets apply?'],
    ...overrides,
  };
}

test('performance plan contract accepts a valid plan and rejects invalid fields', () => {
  assert.equal(validatePerformancePlan(validPerformancePlan()).valid, true);
  const cases = [
    [{ role: 'qa_engineer' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ workload: '' }, 'minLength'],
    [{ targets: [{ name: 'T', metric: 'm' }] }, 'required'],
    [{ targets: [{ name: 'T', metric: 'm', target: 'x'.repeat(121) }] }, 'maxLength'],
    [{ scenarios: [{ name: 'S', purpose: 'P', extra: 1 }] }, 'additionalProperties'],
    [{ files: [{ path: 'perf/load-test.js' }] }, 'required'],
    [{ assumptions: [1] }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validatePerformancePlan(validPerformancePlan(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
  const traversal = validatePerformancePlan(
    validPerformancePlan({ files: [{ path: 'perf/../secret.js', purpose: 'Bad path.' }] }),
  );
  assert.equal(traversal.valid, false);
  assert.equal(traversal.errors[0].rule, 'safe_path');
});

function validCodeReview(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'code_reviewer',
    mode: 'deterministic',
    summary: 'Code review plan with 1 finding and 1 checklist item.',
    reviewScope: 'Maintainability and correctness review',
    checklist: ['Functions are small and have a single purpose.'],
    findings: [{ title: 'Duplicate validation', severity: 'medium', recommendation: 'Move validation to one helper.' }],
    files: [{ path: 'docs/code-review-checklist.md', purpose: 'Review checklist.' }],
    tests: ['Changed code passes the existing test suite.'],
    assumptions: ['Code review output is a blueprint for review; no files are written and no code runs.'],
    unresolvedQuestions: ['Which findings need human approval before rework?'],
    ...overrides,
  };
}

test('code review contract accepts a valid plan and rejects invalid fields', () => {
  assert.equal(validateCodeReview(validCodeReview()).valid, true);
  const cases = [
    [{ role: 'documentation_engineer' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ reviewScope: '' }, 'minLength'],
    [{ findings: [{ title: 'Risk', severity: 'critical', recommendation: 'Fix.' }] }, 'enum'],
    [{ findings: [{ title: 'Risk', severity: 'high' }] }, 'required'],
    [{ checklist: ['x'.repeat(301)] }, 'maxLength'],
    [{ files: [{ path: '../review.md', purpose: 'Bad path.' }] }, 'pattern'],
    [{ tests: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateCodeReview(validCodeReview(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
  const traversal = validateCodeReview(
    validCodeReview({ files: [{ path: 'docs/../secret.md', purpose: 'Bad path.' }] }),
  );
  assert.equal(traversal.valid, false);
  assert.equal(traversal.errors[0].rule, 'safe_path');
});

function validDocumentationPlan(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'documentation_engineer',
    mode: 'deterministic',
    summary: 'Documentation plan with 1 document and 2 files.',
    docScope: 'Technical and user documentation',
    documents: [{ name: 'Setup guide', audience: 'developer', purpose: 'Start the app locally.' }],
    files: [
      { path: 'docs/README.md', purpose: 'Documentation index for reviewers and users.' },
      { path: 'docs/user-guide.md', purpose: 'User guide for the main product flows.' },
    ],
    tests: ['Every documented link resolves.'],
    assumptions: ['Documentation output is a blueprint for review; no files are written yet.'],
    unresolvedQuestions: ['Which documents need human approval before publishing?'],
    ...overrides,
  };
}

test('documentation plan contract accepts a valid plan and rejects invalid fields', () => {
  assert.equal(validateDocumentationPlan(validDocumentationPlan()).valid, true);
  const cases = [
    [{ role: 'code_reviewer' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ docScope: '' }, 'minLength'],
    [{ documents: [{ name: 'Guide', purpose: 'Setup.' }] }, 'required'],
    [{ documents: [{ name: 'Guide', audience: 'user', purpose: 'P', extra: 1 }] }, 'additionalProperties'],
    [{ files: [{ path: 'docs/README.md' }] }, 'required'],
    [{ tests: ['x'.repeat(301)] }, 'maxLength'],
    [{ assumptions: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateDocumentationPlan(validDocumentationPlan(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
  const traversal = validateDocumentationPlan(
    validDocumentationPlan({ files: [{ path: 'docs/../secret.md', purpose: 'Bad path.' }] }),
  );
  assert.equal(traversal.valid, false);
  assert.equal(traversal.errors[0].rule, 'safe_path');
});

test('assert helpers throw ContractValidationError with safe path details', () => {
  assert.equal(assertValidAgentTask(validTask()), true);
  assert.equal(assertValidAgentResult(validResult()), true);
  assert.equal(assertValidPermissionProfile(validProfile()), true);

  assert.throws(
    () => assertValidAgentTask(validTask({ objective: '' })),
    (err) => {
      assert.ok(err instanceof ContractValidationError);
      assert.equal(err.contract, 'agent-task');
      assert.equal(err.message, 'Invalid agent-task contract');
      assert.ok(Array.isArray(err.errors));
      assert.equal(JSON.stringify(err.errors).includes('objective'), true);
      return true;
    },
  );
  assert.throws(() => assertValidAgentResult(validResult({ status: 'FAILED' })), ContractValidationError);
  assert.throws(
    () =>
      assertValidPermissionProfile(
        validProfile({ toolPermissions: { allow: ['x'], deny: ['x'] } }),
      ),
    ContractValidationError,
  );
});

function validThreatIntelBrief(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'threat_intelligence_agent',
    mode: 'deterministic',
    summary: 'Threat intelligence brief with 1 indicator.',
    enrichmentScope: 'Suspicious login investigation',
    indicators: [
      {
        value: '203.0.113.5',
        type: 'ip',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
      },
    ],
    enrichments: [
      {
        finding: 'Repeated failed logins',
        assessment: 'Candidate enrichment; no provider was queried.',
        confidence: 'unconfirmed',
        recommendation: 'Check against an approved source.',
      },
    ],
    sources: ['Local case notes'],
    limitations: ['No external provider was queried.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

function validOsintAssessment(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'osint_agent',
    mode: 'deterministic',
    summary: 'OSINT assessment with 1 source and 1 finding.',
    collectionScope: 'Permitted public sources',
    sources: [
      {
        name: 'Company registry',
        type: 'registry',
        reliability: 'unknown',
        purpose: 'Check public registration data.',
      },
    ],
    findings: [
      {
        claim: 'Domain may be related to the case.',
        basis: 'hypothesis',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
        recommendation: 'Corroborate with a permitted public source.',
      },
    ],
    limitations: ['No public-source collection was performed.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

test('AEGIS threat-intel-brief contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateThreatIntelBrief(validThreatIntelBrief()).valid, true);
  const cases = [
    [{ role: 'osint_agent' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ enrichmentScope: '' }, 'minLength'],
    [{ indicators: [{ value: 'x', type: 'ip', confidence: 'unconfirmed' }] }, 'required'],
    [{ indicators: [{ value: 'x', type: 'bogus', confidence: 'unconfirmed', source: 's' }] }, 'enum'],
    [{ indicators: [{ value: 'x', type: 'ip', confidence: 'certain', source: 's' }] }, 'enum'],
    [{ enrichments: [{ finding: 'f', assessment: 'a', confidence: 'low' }] }, 'required'],
    [{ indicators: Array.from({ length: 21 }, () => ({ value: 'x', type: 'other', confidence: 'low', source: 's' })) }, 'maxItems'],
    [{ limitations: ['x'.repeat(301)] }, 'maxLength'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateThreatIntelBrief(validThreatIntelBrief(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

test('AEGIS osint-assessment contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateOsintAssessment(validOsintAssessment()).valid, true);
  const cases = [
    [{ role: 'threat_intelligence_agent' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ collectionScope: '' }, 'minLength'],
    [{ sources: [{ name: 's', type: 'public_web', reliability: 'unknown' }] }, 'required'],
    [{ sources: [{ name: 's', type: 'bogus', reliability: 'unknown', purpose: 'p' }] }, 'enum'],
    [{ findings: [{ claim: 'c', basis: 'rumor', confidence: 'low', source: 's', recommendation: 'r' }] }, 'enum'],
    [{ findings: [{ claim: 'c', basis: 'observed', confidence: 'certain', source: 's', recommendation: 'r' }] }, 'enum'],
    [{ findings: [{ claim: 'c', basis: 'observed', confidence: 'low', source: 's' }] }, 'required'],
    [{ assumptions: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateOsintAssessment(validOsintAssessment(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

function validNetworkMonitoringReport(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'network_monitoring_agent',
    mode: 'deterministic',
    summary: 'Network monitoring report with 1 telemetry item.',
    monitoringScope: 'Authorized network telemetry',
    telemetry: [
      {
        value: 'tcp: 203.0.113.10:443 -> 198.51.100.20:443',
        protocol: 'tcp',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
      },
    ],
    findings: [
      {
        observation: 'Repeated connections to one address.',
        classification: 'hypothesis',
        confidence: 'unconfirmed',
        recommendation: 'Validate against authorized telemetry.',
      },
    ],
    sources: ['Authorized flow summary'],
    limitations: ['No live capture was performed.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

function validLogAnalysisReport(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'log_analysis_agent',
    mode: 'deterministic',
    summary: 'Log analysis report with 1 event.',
    analysisScope: 'System and application log summaries',
    events: [
      {
        value: 'error: Login failed for user demo',
        source: 'Task input (not verified)',
        level: 'error',
        confidence: 'unconfirmed',
      },
    ],
    findings: [
      {
        observation: 'Repeated login failures from one client.',
        classification: 'hypothesis',
        confidence: 'unconfirmed',
        recommendation: 'Correlate against authorized log sources.',
      },
    ],
    sources: ['Auth log summary'],
    limitations: ['No log files were opened or parsed.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

test('AEGIS network-monitoring-report contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateNetworkMonitoringReport(validNetworkMonitoringReport()).valid, true);
  const cases = [
    [{ role: 'log_analysis_agent' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ monitoringScope: '' }, 'minLength'],
    [{ telemetry: [{ value: 'x', protocol: 'tcp', confidence: 'unconfirmed' }] }, 'required'],
    [{ telemetry: [{ value: 'x', protocol: 'bogus', confidence: 'unconfirmed', source: 's' }] }, 'enum'],
    [{ telemetry: [{ value: 'x', protocol: 'tcp', confidence: 'certain', source: 's' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'rumor', confidence: 'low', recommendation: 'r' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'observed', confidence: 'low' }] }, 'required'],
    [{ telemetry: Array.from({ length: 21 }, () => ({ value: 'x', protocol: 'other', confidence: 'low', source: 's' })) }, 'maxItems'],
    [{ limitations: ['x'.repeat(301)] }, 'maxLength'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateNetworkMonitoringReport(validNetworkMonitoringReport(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

test('AEGIS log-analysis-report contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateLogAnalysisReport(validLogAnalysisReport()).valid, true);
  const cases = [
    [{ role: 'network_monitoring_agent' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ analysisScope: '' }, 'minLength'],
    [{ events: [{ value: 'x', source: 's', level: 'error' }] }, 'required'],
    [{ events: [{ value: 'x', source: 's', level: 'fatal', confidence: 'low' }] }, 'enum'],
    [{ events: [{ value: 'x', source: 's', level: 'error', confidence: 'certain' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'rumor', confidence: 'low', recommendation: 'r' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'inferred', confidence: 'low' }] }, 'required'],
    [{ events: Array.from({ length: 21 }, () => ({ value: 'x', source: 's', level: 'unknown', confidence: 'low' })) }, 'maxItems'],
    [{ assumptions: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateLogAnalysisReport(validLogAnalysisReport(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

function validAnomalyDetectionReport(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'anomaly_detection_agent',
    mode: 'deterministic',
    summary: 'Anomaly detection report with 1 anomaly.',
    detectionScope: 'Authentication event patterns',
    anomalies: [
      {
        observation: 'Repeated login attempts from one client.',
        pattern: 'repeated_event',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
      },
    ],
    findings: [
      {
        observation: 'Possible password spray.',
        classification: 'hypothesis',
        confidence: 'unconfirmed',
        recommendation: 'Validate with authorized data.',
      },
    ],
    sources: ['Auth event summary'],
    limitations: ['No statistical baseline was performed.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

function validVulnerabilityAnalysisReport(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'vulnerability_analysis_agent',
    mode: 'deterministic',
    summary: 'Vulnerability analysis report with 1 asset and 1 weakness.',
    assessmentScope: 'Authorized gateway assets',
    assets: ['gateway-01.example.test'],
    weaknesses: [
      {
        weakness: 'Outdated TLS library',
        severity: 'high',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
      },
    ],
    findings: [
      {
        observation: 'Legacy TLS version may be enabled.',
        classification: 'hypothesis',
        confidence: 'unconfirmed',
        recommendation: 'Verify against authorized asset data.',
      },
    ],
    sources: ['Patch inventory summary'],
    limitations: ['No vulnerability scan was performed.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

test('AEGIS anomaly-detection-report contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateAnomalyDetectionReport(validAnomalyDetectionReport()).valid, true);
  const cases = [
    [{ role: 'vulnerability_analysis_agent' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ detectionScope: '' }, 'minLength'],
    [{ anomalies: [{ observation: 'x', pattern: 'spike', confidence: 'unconfirmed' }] }, 'required'],
    [{ anomalies: [{ observation: 'x', pattern: 'bogus', confidence: 'unconfirmed', source: 's' }] }, 'enum'],
    [{ anomalies: [{ observation: 'x', pattern: 'spike', confidence: 'certain', source: 's' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'rumor', confidence: 'low', recommendation: 'r' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'observed', confidence: 'low' }] }, 'required'],
    [{ anomalies: Array.from({ length: 21 }, () => ({ observation: 'x', pattern: 'other', confidence: 'low', source: 's' })) }, 'maxItems'],
    [{ limitations: ['x'.repeat(301)] }, 'maxLength'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateAnomalyDetectionReport(validAnomalyDetectionReport(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

test('AEGIS vulnerability-analysis-report contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateVulnerabilityAnalysisReport(validVulnerabilityAnalysisReport()).valid, true);
  const cases = [
    [{ role: 'anomaly_detection_agent' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ assessmentScope: '' }, 'minLength'],
    [{ assets: ['x'.repeat(161)] }, 'maxLength'],
    [{ weaknesses: [{ weakness: 'w', severity: 'high', confidence: 'unconfirmed' }] }, 'required'],
    [{ weaknesses: [{ weakness: 'w', severity: 'fatal', confidence: 'unconfirmed', source: 's' }] }, 'enum'],
    [{ weaknesses: [{ weakness: 'w', severity: 'high', confidence: 'certain', source: 's' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'rumor', confidence: 'low', recommendation: 'r' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'inferred', confidence: 'low' }] }, 'required'],
    [{ weaknesses: Array.from({ length: 21 }, () => ({ weakness: 'w', severity: 'low', confidence: 'low', source: 's' })) }, 'maxItems'],
    [{ assumptions: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateVulnerabilityAnalysisReport(validVulnerabilityAnalysisReport(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

function validIncidentInvestigationReport(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'incident_investigator',
    mode: 'deterministic',
    summary: 'Incident investigation report with 1 hypothesis.',
    investigationScope: 'Authentication incident',
    hypotheses: [
      {
        hypothesis: 'Possible password spray.',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
      },
    ],
    findings: [
      {
        observation: 'Repeated login failures.',
        classification: 'observed',
        confidence: 'unconfirmed',
        recommendation: 'Validate with authorized case data.',
      },
    ],
    sources: ['Auth event summary'],
    limitations: ['No evidence was parsed or correlated.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

function validDigitalForensicsReport(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'digital_forensics_agent',
    mode: 'deterministic',
    summary: 'Digital forensics report with 1 artifact.',
    forensicsScope: 'Authentication host review',
    artifacts: [
      {
        artifact: 'auth.log',
        type: 'log',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
      },
    ],
    findings: [
      {
        observation: 'Log copy needs review in a controlled environment.',
        classification: 'hypothesis',
        confidence: 'unconfirmed',
        recommendation: 'Verify against preserved originals.',
      },
    ],
    sources: ['Evidence metadata summary'],
    limitations: ['No evidence content was parsed.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

test('AEGIS incident-investigation-report contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateIncidentInvestigationReport(validIncidentInvestigationReport()).valid, true);
  const cases = [
    [{ role: 'digital_forensics_agent' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ investigationScope: '' }, 'minLength'],
    [{ hypotheses: [{ hypothesis: 'x', confidence: 'unconfirmed' }] }, 'required'],
    [{ hypotheses: [{ hypothesis: 'x', confidence: 'certain', source: 's' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'rumor', confidence: 'low', recommendation: 'r' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'observed', confidence: 'low' }] }, 'required'],
    [{ hypotheses: Array.from({ length: 21 }, () => ({ hypothesis: 'x', confidence: 'low', source: 's' })) }, 'maxItems'],
    [{ limitations: ['x'.repeat(301)] }, 'maxLength'],
    [{ sources: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateIncidentInvestigationReport(validIncidentInvestigationReport(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

test('AEGIS digital-forensics-report contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateDigitalForensicsReport(validDigitalForensicsReport()).valid, true);
  const cases = [
    [{ role: 'incident_investigator' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ forensicsScope: '' }, 'minLength'],
    [{ artifacts: [{ artifact: 'x', type: 'log', confidence: 'unconfirmed' }] }, 'required'],
    [{ artifacts: [{ artifact: 'x', type: 'bogus', confidence: 'unconfirmed', source: 's' }] }, 'enum'],
    [{ artifacts: [{ artifact: 'x', type: 'log', confidence: 'certain', source: 's' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'rumor', confidence: 'low', recommendation: 'r' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'observed', confidence: 'low' }] }, 'required'],
    [{ artifacts: Array.from({ length: 21 }, () => ({ artifact: 'x', type: 'other', confidence: 'low', source: 's' })) }, 'maxItems'],
    [{ assumptions: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateDigitalForensicsReport(validDigitalForensicsReport(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

function validIdentitySecurityReport(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'identity_security_agent',
    mode: 'deterministic',
    summary: 'Identity security report with 1 access event.',
    reviewScope: 'Authentication events review',
    accessEvents: [
      {
        event: 'Login failure for account alice',
        outcome: 'failure',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
      },
    ],
    findings: [
      {
        observation: 'Repeated failures may indicate password spray.',
        classification: 'hypothesis',
        confidence: 'unconfirmed',
        recommendation: 'Verify against identity data.',
      },
    ],
    sources: ['Authentication event summary'],
    limitations: ['No identity provider was queried.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

function validMalwareAnalysisReport(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'malware_analysis_agent',
    mode: 'deterministic',
    summary: 'Malware analysis report with 1 sample.',
    triageScope: 'Authentication host triage',
    samples: [
      {
        sample: 'suspicious-upload.bin',
        kind: 'file',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
      },
    ],
    findings: [
      {
        observation: 'Sample needs isolated triage.',
        classification: 'hypothesis',
        confidence: 'unconfirmed',
        recommendation: 'Verify in an isolated analysis environment.',
      },
    ],
    sources: ['Evidence metadata summary'],
    limitations: ['No sample was executed.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

test('AEGIS identity-security-report contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateIdentitySecurityReport(validIdentitySecurityReport()).valid, true);
  const cases = [
    [{ role: 'malware_analysis_agent' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ reviewScope: '' }, 'minLength'],
    [{ accessEvents: [{ event: 'x', outcome: 'failure', confidence: 'unconfirmed' }] }, 'required'],
    [{ accessEvents: [{ event: 'x', outcome: 'maybe', confidence: 'unconfirmed', source: 's' }] }, 'enum'],
    [{ accessEvents: [{ event: 'x', outcome: 'failure', confidence: 'certain', source: 's' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'rumor', confidence: 'low', recommendation: 'r' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'observed', confidence: 'low' }] }, 'required'],
    [{ accessEvents: Array.from({ length: 21 }, () => ({ event: 'x', outcome: 'unknown', confidence: 'low', source: 's' })) }, 'maxItems'],
    [{ limitations: ['x'.repeat(301)] }, 'maxLength'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateIdentitySecurityReport(validIdentitySecurityReport(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

test('AEGIS malware-analysis-report contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateMalwareAnalysisReport(validMalwareAnalysisReport()).valid, true);
  const cases = [
    [{ role: 'identity_security_agent' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ triageScope: '' }, 'minLength'],
    [{ samples: [{ sample: 'x', kind: 'file', confidence: 'unconfirmed' }] }, 'required'],
    [{ samples: [{ sample: 'x', kind: 'bogus', confidence: 'unconfirmed', source: 's' }] }, 'enum'],
    [{ samples: [{ sample: 'x', kind: 'file', confidence: 'certain', source: 's' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'rumor', confidence: 'low', recommendation: 'r' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'observed', confidence: 'low' }] }, 'required'],
    [{ samples: Array.from({ length: 21 }, () => ({ sample: 'x', kind: 'other', confidence: 'low', source: 's' })) }, 'maxItems'],
    [{ assumptions: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateMalwareAnalysisReport(validMalwareAnalysisReport(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

function validRiskAssessmentReport(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'risk_assessment_agent',
    mode: 'deterministic',
    summary: 'Risk assessment report with 1 risk.',
    assessmentScope: 'Suspicious login risk review',
    risks: [
      {
        risk: 'Repeated login failures may continue.',
        likelihood: 'unknown',
        impact: 'unknown',
        priority: 'high',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
      },
    ],
    findings: [
      {
        observation: 'Risk notes need human assessment.',
        classification: 'hypothesis',
        confidence: 'unconfirmed',
        recommendation: 'Review this risk with authorized case data.',
      },
    ],
    sources: ['Local risk notes'],
    limitations: ['No risk scoring was performed.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

function validComplianceReport(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'compliance_agent',
    mode: 'deterministic',
    summary: 'Compliance report with 1 control.',
    mappingScope: 'Selected control requirement mapping',
    controls: [
      {
        control: 'Access review requirement.',
        status: 'unknown',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
      },
    ],
    findings: [
      {
        observation: 'Control notes need human mapping review.',
        classification: 'hypothesis',
        confidence: 'unconfirmed',
        recommendation: 'Verify this control mapping against selected requirements.',
      },
    ],
    sources: ['Local control notes'],
    limitations: ['No evidence was mapped or parsed.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

test('AEGIS risk-assessment-report contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateRiskAssessmentReport(validRiskAssessmentReport()).valid, true);
  const cases = [
    [{ role: 'compliance_agent' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ assessmentScope: '' }, 'minLength'],
    [{ risks: [{ risk: 'x', likelihood: 'unknown', impact: 'unknown', priority: 'high', confidence: 'unconfirmed' }] }, 'required'],
    [{ risks: [{ risk: 'x', likelihood: 'sure', impact: 'unknown', priority: 'high', confidence: 'unconfirmed', source: 's' }] }, 'enum'],
    [{ risks: [{ risk: 'x', likelihood: 'unknown', impact: 'unknown', priority: 'bogus', confidence: 'unconfirmed', source: 's' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'rumor', confidence: 'low', recommendation: 'r' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'observed', confidence: 'low' }] }, 'required'],
    [{ risks: Array.from({ length: 21 }, () => ({ risk: 'x', likelihood: 'unknown', impact: 'unknown', priority: 'unrated', confidence: 'low', source: 's' })) }, 'maxItems'],
    [{ limitations: ['x'.repeat(301)] }, 'maxLength'],
    [{ assumptions: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateRiskAssessmentReport(validRiskAssessmentReport(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

test('AEGIS compliance-report contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateComplianceReport(validComplianceReport()).valid, true);
  const cases = [
    [{ role: 'risk_assessment_agent' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ mappingScope: '' }, 'minLength'],
    [{ controls: [{ control: 'x', status: 'unknown', confidence: 'unconfirmed' }] }, 'required'],
    [{ controls: [{ control: 'x', status: 'passing', confidence: 'unconfirmed', source: 's' }] }, 'enum'],
    [{ controls: [{ control: 'x', status: 'unknown', confidence: 'certain', source: 's' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'rumor', confidence: 'low', recommendation: 'r' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'observed', confidence: 'low' }] }, 'required'],
    [{ controls: Array.from({ length: 21 }, () => ({ control: 'x', status: 'unknown', confidence: 'low', source: 's' })) }, 'maxItems'],
    [{ sources: [1] }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateComplianceReport(validComplianceReport(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

function validSecurityDirectorBrief(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'security_director',
    mode: 'deterministic',
    summary: 'Security Director brief with 1 directive.',
    strategyScope: 'Suspicious login strategy review',
    directives: [
      {
        directive: 'Focus on identity events first.',
        priority: 'high',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
      },
    ],
    escalations: [
      {
        escalation: 'Escalate before account deactivation.',
        severity: 'critical',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
      },
    ],
    findings: [
      {
        observation: 'Strategy notes need human coordination.',
        classification: 'hypothesis',
        confidence: 'unconfirmed',
        recommendation: 'Review this strategy note.',
      },
    ],
    sources: ['Local strategy notes'],
    limitations: ['No escalation was routed.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

function validEvidenceVerificationReport(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'evidence_verification_agent',
    mode: 'deterministic',
    summary: 'Evidence verification report with 1 check.',
    verificationScope: 'Evidence provenance review',
    checks: [
      {
        item: 'auth.log provenance note.',
        aspect: 'provenance',
        status: 'unknown',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
      },
    ],
    findings: [
      {
        observation: 'Verification notes need human review.',
        classification: 'hypothesis',
        confidence: 'unconfirmed',
        recommendation: 'Verify against preserved originals.',
      },
    ],
    sources: ['Local verification notes'],
    limitations: ['No provenance check was performed.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

function validSecurityReport(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'security_reporting_agent',
    mode: 'deterministic',
    summary: 'Security report with 1 finding.',
    reportScope: 'Findings and remediation reporting',
    findings: [
      {
        observation: 'Repeated login failures need reporting.',
        classification: 'hypothesis',
        confidence: 'unconfirmed',
        recommendation: 'Review this finding.',
      },
    ],
    remediations: [
      {
        remediation: 'Review account lockout policy.',
        priority: 'high',
        confidence: 'unconfirmed',
        source: 'Task input (not verified)',
      },
    ],
    sources: ['Local reporting notes'],
    limitations: ['No report was published.'],
    assumptions: ['Supplied context needs review.'],
    unresolvedQuestions: [],
    ...overrides,
  };
}

test('AEGIS security-director-brief contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateSecurityDirectorBrief(validSecurityDirectorBrief()).valid, true);
  const cases = [
    [{ role: 'evidence_verification_agent' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ strategyScope: '' }, 'minLength'],
    [{ directives: [{ directive: 'x', priority: 'high', confidence: 'unconfirmed' }] }, 'required'],
    [{ directives: [{ directive: 'x', priority: 'urgent', confidence: 'low', source: 's' }] }, 'enum'],
    [{ escalations: [{ escalation: 'x', severity: 'bogus', confidence: 'low', source: 's' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'rumor', confidence: 'low', recommendation: 'r' }] }, 'enum'],
    [{ directives: Array.from({ length: 21 }, () => ({ directive: 'x', priority: 'unrated', confidence: 'low', source: 's' })) }, 'maxItems'],
    [{ limitations: ['x'.repeat(301)] }, 'maxLength'],
    [{ assumptions: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateSecurityDirectorBrief(validSecurityDirectorBrief(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

test('AEGIS evidence-verification-report contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateEvidenceVerificationReport(validEvidenceVerificationReport()).valid, true);
  const cases = [
    [{ role: 'security_director' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ verificationScope: '' }, 'minLength'],
    [{ checks: [{ item: 'x', aspect: 'provenance', status: 'unknown', confidence: 'unconfirmed' }] }, 'required'],
    [{ checks: [{ item: 'x', aspect: 'bogus', status: 'unknown', confidence: 'low', source: 's' }] }, 'enum'],
    [{ checks: [{ item: 'x', aspect: 'provenance', status: 'maybe', confidence: 'low', source: 's' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'observed', confidence: 'low' }] }, 'required'],
    [{ checks: Array.from({ length: 21 }, () => ({ item: 'x', aspect: 'unknown', status: 'unknown', confidence: 'low', source: 's' })) }, 'maxItems'],
    [{ sources: [1] }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateEvidenceVerificationReport(validEvidenceVerificationReport(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

test('AEGIS security-report contract accepts valid data and rejects invalid fields', () => {
  assert.equal(validateSecurityReport(validSecurityReport()).valid, true);
  const cases = [
    [{ role: 'evidence_verification_agent' }, 'const'],
    [{ mode: 'manual' }, 'enum'],
    [{ reportScope: '' }, 'minLength'],
    [{ remediations: [{ remediation: 'x', priority: 'high', confidence: 'unconfirmed' }] }, 'required'],
    [{ remediations: [{ remediation: 'x', priority: 'urgent', confidence: 'low', source: 's' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'rumor', confidence: 'low', recommendation: 'r' }] }, 'enum'],
    [{ findings: [{ observation: 'o', classification: 'observed', confidence: 'low' }] }, 'required'],
    [{ remediations: Array.from({ length: 21 }, () => ({ remediation: 'x', priority: 'unrated', confidence: 'low', source: 's' })) }, 'maxItems'],
    [{ limitations: ['x'.repeat(301)] }, 'maxLength'],
    [{ assumptions: 'not-array' }, 'type'],
    [{ extra: true }, 'additionalProperties'],
  ];
  for (const [patch, rule] of cases) {
    const res = validateSecurityReport(validSecurityReport(patch));
    assert.equal(res.valid, false, JSON.stringify(patch).slice(0, 80));
    assert.ok(res.errors.some((e) => e.rule === rule), `expected rule ${rule}`);
  }
});

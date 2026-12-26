// Deterministic GENESIS design baselines from the stored project and approved requirements (GEN-04).
// Architecture mirrors the Python System Architect baseline. The database baseline has no data
// model source in approved requirements, so entities, relationships and queries stay empty and
// become unresolved questions; it lists two generic integrity rules for review.

const MAX_LIST = 20;
const MAX_COMPONENTS = 10;
const DB_KEYWORDS = [
  'postgres',
  'mysql',
  'mariadb',
  'sqlite',
  'oracle',
  'sql server',
  'mongodb',
  'mongo',
  'redis',
  'qdrant',
  'dynamodb',
];
const STACK_COMPONENT_TEXT = 'Stack component from the project stack preference. Define its role at review.';
const INTEGRITY_RULES = [
  'Every entity has a stable primary key.',
  'Relationships are enforced with foreign keys.',
];

function clip(text, limit) {
  const value = typeof text === 'string' ? text.trim() : '';
  return value.slice(0, limit);
}

function list(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

function dedupe(items, maxItems = MAX_LIST, itemMax = 300) {
  const out = [];
  const seen = new Set();
  for (const raw of items) {
    const text = clip(raw, itemMax);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
}

function stackOf(project) {
  return list(project.stack).map((item) => clip(item, 120)).filter(Boolean);
}

function stackLine(project) {
  const stack = list(project.stack);
  if (stack.length === 0) return 'No technology stack preference was provided.';
  return clip(`Stack preference: ${stack.join(', ')}`, 300);
}

export function buildArchitectureBaseline(project, requirement) {
  const rawStack = stackOf(project).slice(0, MAX_COMPONENTS - 1);
  const stack = dedupe(rawStack, MAX_COMPONENTS - 1, 120);
  const requirementsSummary = clip(requirement.summary, 2000);
  const idea = requirementsSummary || clip(project.objective, 2000) || 'Project requirements';
  const functional = Array.isArray(requirement.functional_requirements)
    ? requirement.functional_requirements
    : [];
  const firstFunctional = functional.length > 0 ? functional[0] : null;
  const firstTitle = firstFunctional && typeof firstFunctional.title === 'string' ? firstFunctional.title : '';
  const appResponsibility = clip(firstTitle || idea, 300) || 'Deliver the approved requirements.';
  const stackLabel = stack.length > 0 ? clip(stack.join(', '), 120) : 'Not decided';

  const components = [
    { name: 'Application', responsibility: appResponsibility, technology: stackLabel },
  ];
  const seen = new Set(['application']);
  for (const item of stack) {
    const name = clip(item, 80);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    components.push({
      name,
      responsibility: STACK_COMPONENT_TEXT,
      technology: clip(item, 120),
    });
  }
  const trimmedComponents = components.slice(0, MAX_COMPONENTS);
  const dependencies = trimmedComponents.slice(1).map((component) => ({
    from: 'Application',
    to: component.name,
    description: clip(`Application uses ${component.name}.`, 300),
  }));
  const stackList = list(project.stack).slice(0, 10);
  const decisions = [
    {
      title: 'Technology stack',
      choice: stackList.length > 0 ? clip(stackList.join(', '), 300) : 'Not decided',
      rationale: 'Based on the project stack preference.',
    },
    {
      title: 'Component boundaries',
      choice: `${trimmedComponents.length} candidate components`,
      rationale:
        'Derived from the project stack preference and approved requirements; confirm boundaries at review.',
    },
  ];

  const assumptionsRaw = list(requirement.assumptions).slice(0, 18);
  assumptionsRaw.push(stackLine(project));
  const assumptions = dedupe(assumptionsRaw, MAX_LIST);

  const nonFunctional = Array.isArray(requirement.non_functional_requirements)
    ? requirement.non_functional_requirements
    : [];
  const unresolvedRaw = list(requirement.unresolved_questions).slice(0, 15);
  if (stack.length === 0) unresolvedRaw.push('Which technology stack is preferred?');
  if (nonFunctional.length === 0) {
    unresolvedRaw.push('Which non-functional requirements constrain the architecture?');
  }
  unresolvedRaw.push('Which interfaces and data flows connect the components?');
  unresolvedRaw.push('Confirm the component boundaries and interfaces.');
  const unresolvedQuestions = dedupe(unresolvedRaw, MAX_LIST);

  return {
    contractVersion: '1.0',
    role: 'system_architect',
    mode: 'deterministic',
    summary: clip(
      `Architecture proposal with ${trimmedComponents.length} components, ` +
        `${decisions.length} decisions and ${dependencies.length} dependencies.`,
      4000,
    ),
    components: trimmedComponents,
    decisions,
    dependencies,
    assumptions,
    unresolvedQuestions,
  };
}

export function buildDatabaseBaseline(project, requirement) {
  const stack = list(project.stack);
  const engines = dedupe(
    stack.filter((item) => DB_KEYWORDS.some((keyword) => item.toLowerCase().includes(keyword))),
    5,
    120,
  );
  const assumptionsRaw = list(requirement.assumptions).slice(0, 18);
  assumptionsRaw.push(
    engines.length > 0
      ? `Database engine from stack preference: ${engines.join(', ')}`
      : 'No database engine was named in the stack preference.',
  );
  const assumptions = dedupe(assumptionsRaw, MAX_LIST);

  const nonFunctional = Array.isArray(requirement.non_functional_requirements)
    ? requirement.non_functional_requirements
    : [];
  const unresolvedRaw = list(requirement.unresolved_questions).slice(0, 12);
  if (engines.length === 0) unresolvedRaw.push('Which database engine is preferred?');
  unresolvedRaw.push('Which entities and fields does the data model need?');
  unresolvedRaw.push('Which relationships connect the entities?');
  unresolvedRaw.push('Which query patterns must be supported?');
  if (nonFunctional.length === 0) unresolvedRaw.push('Which integrity and retention rules apply?');
  const unresolvedQuestions = dedupe(unresolvedRaw, MAX_LIST);

  return {
    contractVersion: '1.0',
    role: 'database_architect',
    mode: 'deterministic',
    summary: 'Database proposal with 0 entities, 0 relationships and 0 query patterns.',
    entities: [],
    relationships: [],
    integrityRules: [...INTEGRITY_RULES],
    queryPatterns: [],
    assumptions,
    unresolvedQuestions,
  };
}

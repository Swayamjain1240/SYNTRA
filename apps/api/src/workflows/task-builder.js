// Builds the schema-validated agent task sent to the runtime for a workflow task (CORE-09, GEN-02).

import { CONTRACT_VERSION, validateAgentTask } from '@syntra/contracts';

const MAX_INPUTS = 50;
const MEMORY_LIMIT = 5;

function clip(value, max) {
  const text = typeof value === 'string' ? value : '';
  return text.length > max ? text.slice(0, max) : text;
}

function inputName(prefix, key) {
  return clip(`${prefix}.${key}`, 120);
}

function addInput(inputs, name, value) {
  const text = clip(typeof value === 'string' ? value.trim() : '', 1000);
  if (text) inputs.push({ name, description: text });
}

function textLines(value) {
  return (Array.isArray(value) ? value : []).filter((item) => typeof item === 'string' && item.trim());
}

function architectureText(design) {
  if (!design) return '';
  const proposal = design.proposal && typeof design.proposal === 'object' ? design.proposal : {};
  const parts = [design.summary || ''];
  const components = Array.isArray(proposal.components) ? proposal.components : [];
  if (components.length) {
    parts.push('Components: ' + components.map((c) => `${c.name} (${c.technology}) - ${c.responsibility}`).join('; '));
  }
  const decisions = Array.isArray(proposal.decisions) ? proposal.decisions : [];
  if (decisions.length) {
    parts.push('Decisions: ' + decisions.map((d) => `${d.title}: ${d.choice}`).join('; '));
  }
  return parts.filter(Boolean).join(' ');
}

function databaseText(design) {
  if (!design) return '';
  const proposal = design.proposal && typeof design.proposal === 'object' ? design.proposal : {};
  const parts = [design.summary || ''];
  const entities = Array.isArray(proposal.entities) ? proposal.entities : [];
  if (entities.length) {
    parts.push('Entities: ' + entities.map((e) => {
      const fields = Array.isArray(e.fields) ? e.fields.map((f) => `${f.name}:${f.type}`).join(', ') : '';
      return `${e.name} (${fields})`;
    }).join('; '));
  }
  const relationships = Array.isArray(proposal.relationships) ? proposal.relationships : [];
  if (relationships.length) {
    parts.push('Relationships: ' + relationships.map((r) => `${r.from} -> ${r.to} (${r.cardinality})`).join('; '));
  }
  return parts.filter(Boolean).join(' ');
}

function entityLines(design) {
  const proposal = design?.proposal && typeof design.proposal === 'object' ? design.proposal : {};
  return (Array.isArray(proposal.entities) ? proposal.entities : []).map((e) => {
    const fields = Array.isArray(e.fields) ? e.fields.map((f) => `${f.name}:${f.type}`).join(', ') : '';
    return `${e.name}: ${fields}`;
  });
}

function relationshipLines(design) {
  const proposal = design?.proposal && typeof design.proposal === 'object' ? design.proposal : {};
  return (Array.isArray(proposal.relationships) ? proposal.relationships : []).map(
    (r) => `${r.from} -> ${r.to} (${r.cardinality}): ${r.description}`,
  );
}

function queryLines(design) {
  const proposal = design?.proposal && typeof design.proposal === 'object' ? design.proposal : {};
  return (Array.isArray(proposal.queryPatterns) ? proposal.queryPatterns : []).map(
    (q) => `${q.name}: ${q.description}`,
  );
}

// GEN-10: approved requirement and design context from the project store (safe, bounded inputs).
function addProjectContext(inputs, projectContext) {
  if (!projectContext || typeof projectContext !== 'object') return;
  const { project, requirement, designs } = projectContext;
  const list = Array.isArray(designs) ? designs : [];
  const architecture = list.find((d) => d && d.kind === 'architecture' && d.status === 'APPROVED');
  const database = list.find((d) => d && d.kind === 'database' && d.status === 'APPROVED');
  if (project) {
    addInput(inputs, 'project.objective', project.objective);
    addInput(inputs, 'project.stack', textLines(project.stack).join('\n'));
    addInput(inputs, 'project.constraints', textLines(project.constraints).join('\n'));
  }
  if (requirement) {
    addInput(inputs, 'requirements.summary', requirement.summary);
    const functional = (Array.isArray(requirement.functional_requirements) ? requirement.functional_requirements : []).map(
      (item) => `${item.priority || 'should'}: ${item.id || ''} ${item.title || ''} - ${item.description || ''}`.replace(/\s+/g, ' ').trim(),
    );
    addInput(inputs, 'requirements.functional', functional.join('\n'));
    const nonFunctional = (Array.isArray(requirement.non_functional_requirements) ? requirement.non_functional_requirements : []).map(
      (item) => `${item.category || 'other'}: ${item.statement || ''}`.trim(),
    );
    addInput(inputs, 'requirements.non_functional', nonFunctional.join('\n'));
    addInput(inputs, 'requirements.constraints', textLines(requirement.constraints).join('\n'));
    addInput(inputs, 'requirements.assumptions', textLines(requirement.assumptions).join('\n'));
    addInput(inputs, 'requirements.open_questions', textLines(requirement.unresolved_questions).join('\n'));
  }
  addInput(inputs, 'design.architecture', architectureText(architecture));
  addInput(inputs, 'design.database', databaseText(database));
  addInput(inputs, 'design.entities', entityLines(database).join('\n'));
  addInput(inputs, 'design.relationships', relationshipLines(database).join('\n'));
  addInput(inputs, 'design.queries', queryLines(database).join('\n'));
}

// AEG-10: bounded AEGIS investigation metadata only (name, objective, incident type, scope text).
function addInvestigationContext(inputs, investigationContext) {
  if (!investigationContext || typeof investigationContext !== 'object') return;
  const assets = textLines(investigationContext.assets).join(', ');
  const exclusions = textLines(investigationContext.exclusions).join(', ');
  const scope = [
    assets ? `Assets: ${assets}` : '',
    investigationContext.timeFrom && investigationContext.timeTo
      ? `Time range: ${investigationContext.timeFrom} to ${investigationContext.timeTo}`
      : '',
    exclusions ? `Exclusions: ${exclusions}` : '',
  ].filter(Boolean).join('. ');
  addInput(inputs, 'investigation.name', investigationContext.name);
  addInput(inputs, 'investigation.objective', investigationContext.objective);
  addInput(inputs, 'investigation.incident_type', investigationContext.incidentType);
  addInput(inputs, 'investigation.assets', assets);
  addInput(inputs, 'investigation.exclusions', exclusions);
  addInput(inputs, 'investigation.scope', scope);
}

export function buildAgentTask({
  workflow,
  task,
  dependencies = [],
  memoryEntries = [],
  agent = null,
  projectContext = null,
  investigationContext = null,
}) {
  const inputs = [{ name: 'workflow_objective', description: clip(workflow.objective, 1000) }];
  addProjectContext(inputs, projectContext);
  addInvestigationContext(inputs, investigationContext);
  for (const dep of dependencies) {
    inputs.push({
      name: inputName('dependency', dep.task_key),
      description: clip(dep.result_summary || 'Dependency completed.', 1000),
    });
  }
  for (const memory of memoryEntries.slice(0, MEMORY_LIMIT)) {
    inputs.push({
      name: inputName('memory', memory.key),
      description: clip(memory.content, 1000),
    });
  }
  const metadata = {
    workflowId: workflow.id,
    taskKey: task.task_key,
    attempt: (task.attempt_count ?? 0) + 1,
  };
  // GEN-02 / AEG-03: role agents get their role and slug from the agent record.
  if (agent && typeof agent.role === 'string' && agent.role.trim()) {
    metadata.agentRole = clip(agent.role.trim(), 120);
  }
  if (agent && typeof agent.slug === 'string' && agent.slug.trim()) {
    metadata.agentSlug = clip(agent.slug.trim(), 120);
  }
  const payload = {
    contractVersion: CONTRACT_VERSION,
    taskId: task.id,
    workspaceId: workflow.workspace_id,
    workflowId: workflow.id,
    agentId: task.agent_id,
    division: workflow.division,
    objective: task.objective,
    inputs: inputs.slice(0, MAX_INPUTS),
    constraints: [],
    metadata,
  };
  const check = validateAgentTask(payload);
  return check.valid
    ? { valid: true, task: payload, errors: [] }
    : { valid: false, task: payload, errors: check.errors };
}

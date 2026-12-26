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

export function buildAgentTask({ workflow, task, dependencies = [], memoryEntries = [], agent = null }) {
  const inputs = [{ name: 'workflow_objective', description: clip(workflow.objective, 1000) }];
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
  // GEN-02: role agents (Product Manager, Business Analyst) get their role from the agent record.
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

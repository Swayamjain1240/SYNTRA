// Central orchestrator planner: deterministic decomposition, DAG validation and agent selection (CORE-09).

export const MAX_PLAN_TASKS = 24;
const KEY_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const CAPABILITY_RE = /^[a-z0-9][a-z0-9._-]{0,79}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TASK_KEYS = ['key', 'title', 'objective', 'capability', 'agentId', 'dependsOn', 'maxAttempts'];

export class PlanError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export const AEGIS_INVESTIGATION_PLAN = Object.freeze([
  { key: 'threat', title: 'Threat enrichment', capability: 'threat.intelligence', dependsOn: [] },
  { key: 'osint', title: 'OSINT assessment', capability: 'osint.assessment', dependsOn: ['threat'] },
  { key: 'network', title: 'Network monitoring', capability: 'network.monitoring', dependsOn: ['threat'] },
  { key: 'logs', title: 'Log analysis', capability: 'log.analysis', dependsOn: ['network'] },
  { key: 'anomaly', title: 'Anomaly detection', capability: 'anomaly.detection', dependsOn: ['logs'] },
  { key: 'vulnerability', title: 'Vulnerability analysis', capability: 'vulnerability.analysis', dependsOn: ['logs'] },
  { key: 'incident', title: 'Incident investigation', capability: 'incident.investigation', dependsOn: ['anomaly', 'vulnerability'] },
  { key: 'forensics', title: 'Digital forensics', capability: 'digital.forensics', dependsOn: ['logs'] },
  { key: 'identity', title: 'Identity security', capability: 'identity.security', dependsOn: ['logs'] },
  { key: 'malware', title: 'Malware analysis', capability: 'malware.analysis', dependsOn: ['forensics'] },
  { key: 'risk', title: 'Risk assessment', capability: 'risk.assessment', dependsOn: ['incident', 'identity'] },
  { key: 'compliance', title: 'Compliance mapping', capability: 'compliance.mapping', dependsOn: ['risk'] },
  { key: 'director', title: 'Security direction', capability: 'security.director', dependsOn: ['compliance'] },
  { key: 'verification', title: 'Evidence verification', capability: 'evidence.verification', dependsOn: ['risk'] },
  { key: 'reporting', title: 'Security reporting', capability: 'security.reporting', dependsOn: ['director', 'verification'] },
]);

export const PLAN_TEMPLATES = Object.freeze({
  genesis: [
    { key: 'requirements', title: 'Requirements and plan', capability: 'project.planning', dependsOn: [] },
    { key: 'implementation', title: 'Implementation', capability: 'code.implementation', dependsOn: ['requirements'] },
    { key: 'verification', title: 'Verification', capability: 'quality.verification', dependsOn: ['implementation'] },
  ],
  aegis: [
    { key: 'scope', title: 'Scope and authorization review', capability: 'scope.authorization', dependsOn: [] },
    { key: 'analysis', title: 'Defensive analysis', capability: 'threat.analysis', dependsOn: ['scope'] },
    { key: 'report', title: 'Security report', capability: 'security.reporting', dependsOn: ['analysis'] },
  ],
});

function text(value, max, code) {
  if (typeof value !== 'string') throw new PlanError(code, 400);
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > max) throw new PlanError(code, 400);
  return trimmed;
}

function cleanTask(raw, workflow) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new PlanError('invalid_plan', 400);
  for (const key of Object.keys(raw)) {
    if (!TASK_KEYS.includes(key)) throw new PlanError('invalid_plan', 400);
  }
  const key = typeof raw.key === 'string' ? raw.key.trim() : '';
  if (!KEY_RE.test(key)) throw new PlanError('invalid_plan', 400);
  const title = text(raw.title, 160, 'invalid_plan');
  const objective = raw.objective === undefined || raw.objective === null
    ? workflow.objective
    : text(raw.objective, 4000, 'invalid_plan');
  let capability = null;
  if (raw.capability !== undefined && raw.capability !== null) {
    capability = typeof raw.capability === 'string' ? raw.capability.trim() : '';
    if (!CAPABILITY_RE.test(capability)) throw new PlanError('invalid_plan', 400);
  }
  let agentId = null;
  if (raw.agentId !== undefined && raw.agentId !== null) {
    if (typeof raw.agentId !== 'string' || !UUID_RE.test(raw.agentId)) {
      throw new PlanError('invalid_plan', 400);
    }
    agentId = raw.agentId;
  }
  if (!capability && !agentId) throw new PlanError('invalid_plan', 400);
  let dependsOn = [];
  if (raw.dependsOn !== undefined && raw.dependsOn !== null) {
    if (!Array.isArray(raw.dependsOn) || raw.dependsOn.length > MAX_PLAN_TASKS) {
      throw new PlanError('invalid_plan', 400);
    }
    dependsOn = raw.dependsOn.map((dep) => {
      if (typeof dep !== 'string' || !KEY_RE.test(dep.trim())) throw new PlanError('invalid_plan', 400);
      return dep.trim();
    });
    if (new Set(dependsOn).size !== dependsOn.length) throw new PlanError('invalid_plan', 400);
  }
  let maxAttempts = 2;
  if (raw.maxAttempts !== undefined && raw.maxAttempts !== null) {
    if (!Number.isInteger(raw.maxAttempts) || raw.maxAttempts < 1 || raw.maxAttempts > 10) {
      throw new PlanError('invalid_plan', 400);
    }
    maxAttempts = raw.maxAttempts;
  }
  return { key, title, objective, capability, agentId, dependsOn, maxAttempts };
}

export function normalizePlan(input, workflow) {
  const body = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {};
  for (const key of Object.keys(body)) {
    if (!['tasks', 'requireApproval'].includes(key)) throw new PlanError('invalid_plan', 400);
  }
  const requireApproval = body.requireApproval === undefined ? true : body.requireApproval;
  if (typeof requireApproval !== 'boolean') throw new PlanError('invalid_plan', 400);
  const rawTasks = body.tasks === undefined ? PLAN_TEMPLATES[workflow.division] : body.tasks;
  if (!Array.isArray(rawTasks) || rawTasks.length < 1 || rawTasks.length > MAX_PLAN_TASKS) {
    throw new PlanError('invalid_plan', 400);
  }
  const tasks = rawTasks.map((raw) => cleanTask(raw, workflow));
  const byKey = new Map();
  for (const task of tasks) {
    if (byKey.has(task.key)) throw new PlanError('invalid_plan', 400);
    byKey.set(task.key, task);
  }
  for (const task of tasks) {
    for (const dep of task.dependsOn) {
      if (dep === task.key || !byKey.has(dep)) throw new PlanError('invalid_plan', 400);
    }
  }
  // Kahn topological check: every task must be reachable in a cycle-free order.
  const indegree = new Map(tasks.map((task) => [task.key, task.dependsOn.length]));
  const dependents = new Map(tasks.map((task) => [task.key, []]));
  for (const task of tasks) {
    for (const dep of task.dependsOn) dependents.get(dep).push(task.key);
  }
  const queue = tasks.filter((task) => indegree.get(task.key) === 0).map((task) => task.key);
  let visited = 0;
  while (queue.length) {
    const key = queue.shift();
    visited += 1;
    for (const next of dependents.get(key)) {
      indegree.set(next, indegree.get(next) - 1);
      if (indegree.get(next) === 0) queue.push(next);
    }
  }
  if (visited !== tasks.length) throw new PlanError('plan_cycle', 400);
  return { tasks, requireApproval };
}

export function selectAgents(tasks, agents) {
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  return tasks.map((task) => {
    if (task.agentId) {
      const agent = byId.get(task.agentId);
      if (!agent) throw new PlanError('agent_not_eligible', 409);
      const capabilities = Array.isArray(agent.capabilities) ? agent.capabilities : [];
      if (task.capability && !capabilities.includes(task.capability)) {
        throw new PlanError('agent_not_eligible', 409);
      }
      return { ...task, agentId: agent.id };
    }
    const match = agents.find(
      (agent) => Array.isArray(agent.capabilities) && agent.capabilities.includes(task.capability),
    );
    if (!match) throw new PlanError('no_eligible_agent', 409);
    return { ...task, agentId: match.id };
  });
}

export function planWorkflowTasks(input, workflow, agents) {
  const { tasks, requireApproval } = normalizePlan(input, workflow);
  return { tasks: selectAgents(tasks, agents), requireApproval };
}

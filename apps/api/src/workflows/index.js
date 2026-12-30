// Workflow module exports (CORE-09).

export {
  createWorkflowService,
  WorkflowError,
  WORKFLOW_STATUSES,
  publicWorkflowBase,
  publicWorkflowDetail,
} from './service.js';
export { createWorkflowStore } from './store.js';
export { createWorkflowEngineStore } from './engine-store.js';
export { createWorkflowEngine } from './engine.js';
export { createWorkflowRouter } from './routes.js';
export {
  MAX_PLAN_TASKS,
  PLAN_TEMPLATES,
  AEGIS_INVESTIGATION_PLAN,
  PlanError,
  normalizePlan,
  selectAgents,
  planWorkflowTasks,
} from './planner.js';
export { buildAgentTask } from './task-builder.js';
export {
  REQUIRED_DESIGN_KINDS,
  evaluateGenesisGate,
  gateVersions,
  loadApprovedGenesis,
} from './genesis-gate.js';
export { evaluateAegisGate, loadAegisGate, loadAegisInvestigationMetadata } from './aegis-gate.js';

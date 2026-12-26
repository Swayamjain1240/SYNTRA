// Validation and deterministic analysis helpers for GENESIS requirements (GEN-03).

import { validateProductBrief, validateRequirementsBaseline } from '@syntra/contracts';
import { ProjectError, plainObject } from './validation.js';

export const REQUIREMENT_STATUSES = ['DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'SUPERSEDED'];
export const REQUIREMENT_CONTENT_FIELDS = [
  'summary',
  'functionalRequirements',
  'nonFunctionalRequirements',
  'constraints',
  'assumptions',
  'unresolvedQuestions',
];

const CONTROL_RE = /[\u0000-\u001f\u007f]/;
const SENTENCE_SPLIT_RE = /(?<=[.!?])\s+|[\n;]+/;
const MAX_SENTENCES = 5;
const PRIORITIES = ['must', 'should', 'could'];
const ACCEPTANCE_CRITERIA = [
  'The behaviour described in the requirement is implemented and can be demonstrated.',
  'Invalid or missing input is rejected with a clear error response.',
];

function invalidRequirements() {
  return new ProjectError('invalid_requirements', 400);
}

function splitSentences(text) {
  const raw = typeof text === 'string' ? text.trim() : '';
  if (!raw) return [];
  const out = [];
  const seen = new Set();
  for (const part of raw.split(SENTENCE_SPLIT_RE)) {
    const sentence = part.trim();
    if (sentence.length < 3) continue;
    const cut = sentence.slice(0, 600);
    const key = cut.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cut);
    if (out.length >= MAX_SENTENCES) break;
  }
  return out;
}

// Deterministic baseline from the stored project record: objective sentences become functional
// requirements; stack and constraints become assumptions, constraints and unresolved questions.
export function buildDeterministicBaseline(project) {
  const objective = typeof project.objective === 'string' ? project.objective : '';
  const stack = Array.isArray(project.stack) ? project.stack.slice(0, 20) : [];
  const constraints = Array.isArray(project.constraints) ? project.constraints.slice(0, 20) : [];
  const sentences = splitSentences(objective);
  const statements = sentences.length > 0 ? sentences : [objective.trim().slice(0, 600) || 'Project objective'];
  const functionalRequirements = statements.slice(0, 50).map((text, index) => ({
    id: `FR-${String(index + 1).padStart(2, '0')}`,
    title: text.slice(0, 160),
    description: text.slice(0, 600),
    priority: PRIORITIES[Math.min(index, PRIORITIES.length - 1)],
    acceptanceCriteria: [...ACCEPTANCE_CRITERIA],
  }));
  const assumptions = [
    stack.length > 0
      ? `Stack preference: ${stack.join(', ')}`.slice(0, 300)
      : 'No technology stack preference was provided.',
  ];
  const unresolvedQuestions = [];
  if (constraints.length === 0) unresolvedQuestions.push('Which constraints apply to the project?');
  if (stack.length === 0) unresolvedQuestions.push('Which technology stack is preferred?');
  unresolvedQuestions.push('Which non-functional requirements (security, performance, reliability) apply?');
  return {
    summary: `Requirements baseline with ${functionalRequirements.length} functional and 0 non-functional requirements.`,
    functionalRequirements,
    nonFunctionalRequirements: [],
    constraints,
    assumptions,
    unresolvedQuestions,
    analysisMode: 'deterministic',
  };
}

export function contentFromBaseline(baseline) {
  return {
    summary: baseline.summary,
    functionalRequirements: baseline.functionalRequirements,
    nonFunctionalRequirements: baseline.nonFunctionalRequirements,
    constraints: baseline.constraints,
    assumptions: baseline.assumptions,
    unresolvedQuestions: baseline.unresolvedQuestions,
    analysisMode: baseline.mode === 'llm' ? 'llm' : 'deterministic',
  };
}

// Analyze body: optional GEN-02 role outputs, checked against the same contracts the runtime uses.
export function cleanAnalyzeInput(input) {
  const body = plainObject(input);
  for (const key of Object.keys(body)) {
    if (!['productBrief', 'requirementsBaseline'].includes(key)) throw invalidRequirements();
  }
  let productBrief = null;
  if (body.productBrief !== undefined && body.productBrief !== null) {
    if (!validateProductBrief(body.productBrief).valid) throw invalidRequirements();
    productBrief = body.productBrief;
  }
  let baseline = null;
  if (body.requirementsBaseline !== undefined && body.requirementsBaseline !== null) {
    if (!validateRequirementsBaseline(body.requirementsBaseline).valid) throw invalidRequirements();
    baseline = body.requirementsBaseline;
  }
  return { productBrief, baseline };
}

export function cleanEmptyBody(input) {
  const body = plainObject(input);
  if (Object.keys(body).length > 0) throw invalidRequirements();
}

// Draft edit: merged content must satisfy the requirements-baseline contract limits.
export function cleanRequirementUpdate(input, current) {
  const body = plainObject(input);
  const keys = Object.keys(body);
  if (keys.length === 0) throw invalidRequirements();
  for (const key of keys) {
    if (!REQUIREMENT_CONTENT_FIELDS.includes(key)) throw invalidRequirements();
  }
  const pick = (key, column) => (body[key] !== undefined ? body[key] : current[column]);
  const merged = {
    contractVersion: '1.0',
    role: 'business_analyst',
    mode: current.analysis_mode === 'llm' ? 'llm' : 'deterministic',
    summary: pick('summary', 'summary'),
    functionalRequirements: pick('functionalRequirements', 'functional_requirements'),
    nonFunctionalRequirements: pick('nonFunctionalRequirements', 'non_functional_requirements'),
    constraints: pick('constraints', 'constraints'),
    assumptions: pick('assumptions', 'assumptions'),
    unresolvedQuestions: pick('unresolvedQuestions', 'unresolved_questions'),
  };
  if (!validateRequirementsBaseline(merged).valid) throw invalidRequirements();
  return {
    changed: [...keys].sort(),
    content: {
      summary: merged.summary,
      functionalRequirements: merged.functionalRequirements,
      nonFunctionalRequirements: merged.nonFunctionalRequirements,
      constraints: merged.constraints,
      assumptions: merged.assumptions,
      unresolvedQuestions: merged.unresolvedQuestions,
    },
  };
}

export function cleanDecision(input) {
  const body = plainObject(input);
  for (const key of Object.keys(body)) {
    if (!['decision', 'note'].includes(key)) throw new ProjectError('invalid_review_decision', 400);
  }
  if (body.decision !== 'approved' && body.decision !== 'rejected') {
    throw new ProjectError('invalid_review_decision', 400);
  }
  let note = null;
  if (body.note !== undefined && body.note !== null) {
    if (typeof body.note !== 'string') throw new ProjectError('invalid_review_decision', 400);
    const text = body.note.trim();
    if (text.length > 1000 || CONTROL_RE.test(text)) throw new ProjectError('invalid_review_decision', 400);
    note = text.length > 0 ? text : null;
  }
  return { decision: body.decision, note };
}

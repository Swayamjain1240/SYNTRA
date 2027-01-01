// Deterministic aggregate investigation report builder (AEG-10).
// Collects bounded, structured role outputs and evidence metadata only. It never reads
// evidence bytes, raw task inputs, hidden reasoning or provider prompts.

const MAX_FINDINGS = 100;
const MAX_REMEDIATIONS = 50;
const MAX_LIST_ITEMS = 100;
const MAX_CONTRIBUTIONS = 200;

function clipText(value, max) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text) return null;
  return text.length > max ? text.slice(0, max) : text;
}

function pushUnique(target, value, max) {
  if (target.length >= max) return;
  if (!target.includes(value)) target.push(value);
}

function stringList(value, max, target) {
  if (!Array.isArray(value)) return;
  for (const item of value.slice(0, 20)) {
    const text = clipText(item, max);
    if (text) pushUnique(target, text, MAX_LIST_ITEMS);
  }
}

function structuredOutput(result) {
  const output = result && typeof result === 'object' ? result.metadata?.structuredOutput : null;
  if (!output || typeof output !== 'object' || Array.isArray(output)) return null;
  if (typeof output.schema !== 'string' || !output.data || typeof output.data !== 'object' || Array.isArray(output.data)) {
    return null;
  }
  return output;
}

function finding(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const observation = clipText(value.observation, 600);
  if (!observation) return null;
  return {
    observation,
    classification: clipText(value.classification, 20) ?? 'hypothesis',
    confidence: clipText(value.confidence, 20) ?? 'unconfirmed',
    recommendation: clipText(value.recommendation, 300) ?? '',
  };
}

function remediation(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const text = clipText(value.remediation, 300);
  if (!text) return null;
  return {
    remediation: text,
    priority: clipText(value.priority, 20) ?? 'unrated',
    confidence: clipText(value.confidence, 20) ?? 'unconfirmed',
    source: clipText(value.source, 200) ?? 'Unspecified source',
  };
}

function analysisSummary(row) {
  const levels = row.levels && typeof row.levels === 'object' && !Array.isArray(row.levels) ? row.levels : {};
  const boundedLevels = {};
  for (const key of ['debug', 'info', 'warn', 'error', 'critical', 'other']) {
    const value = Number(levels[key]);
    boundedLevels[key] = Number.isInteger(value) && value >= 0 && value <= 100000 ? value : 0;
  }
  return {
    id: row.id,
    evidenceId: row.evidence_id,
    format: row.format,
    lineCount: row.line_count,
    truncated: Boolean(row.truncated),
    resultSha256: row.result_sha256,
    indicatorCount: Number.isInteger(row.indicator_count) ? row.indicator_count : 0,
    levels: boundedLevels,
    createdAt: row.created_at,
  };
}

export function buildInvestigationReport({
  investigation,
  evidence = [],
  workflows = [],
  tasks = [],
  analyses = [],
  generatedAt = new Date().toISOString(),
}) {
  const workflowById = new Map(workflows.map((workflow) => [workflow.id, workflow]));
  const linkedTasks = tasks.filter((task) => workflowById.has(task.workflow_id));
  const contributions = [];
  const findings = [];
  const remediations = [];
  const limitations = [];
  const assumptions = [];
  const unresolvedQuestions = [];
  const sources = [];

  for (const task of linkedTasks.slice(0, MAX_CONTRIBUTIONS)) {
    const output = structuredOutput(task.result);
    const data = output?.data ?? null;
    const role = clipText(task.agent_role, 120);
    const schema = output ? clipText(output.schema, 80) : null;
    const taskFindings = data && Array.isArray(data.findings) ? data.findings : [];
    contributions.push({
      workflowId: task.workflow_id,
      taskKey: task.task_key,
      title: clipText(task.title, 160) ?? 'Task',
      role,
      agentSlug: clipText(task.agent_slug, 120),
      status: task.status,
      schema,
      mode: data ? clipText(data.mode, 20) : null,
      summary: clipText(task.result_summary, 600) ?? '',
      findingCount: Math.min(taskFindings.length, 20),
    });
    if (!data) continue;
    for (const item of taskFindings.slice(0, 20)) {
      if (findings.length >= MAX_FINDINGS) break;
      const normalized = finding(item);
      if (!normalized) continue;
      findings.push({
        role,
        workflowId: task.workflow_id,
        taskKey: task.task_key,
        schema,
        ...normalized,
      });
    }
    if (Array.isArray(data.remediations)) {
      for (const item of data.remediations.slice(0, 20)) {
        if (remediations.length >= MAX_REMEDIATIONS) break;
        const normalized = remediation(item);
        if (!normalized) continue;
        remediations.push({
          role,
          workflowId: task.workflow_id,
          taskKey: task.task_key,
          schema,
          ...normalized,
        });
      }
    }
    stringList(data.limitations, 300, limitations);
    stringList(data.assumptions, 300, assumptions);
    stringList(data.unresolvedQuestions, 300, unresolvedQuestions);
    stringList(data.sources, 300, sources);
  }

  const boundedWorkflows = workflows.slice(0, 50).map((workflow) => ({
    id: workflow.id,
    title: clipText(workflow.title, 160) ?? 'Workflow',
    status: workflow.status,
    startedAt: workflow.started_at ?? null,
    finishedAt: workflow.finished_at ?? null,
  }));
  const boundedEvidence = evidence.slice(0, 100).map((row) => ({
    id: row.id,
    filename: row.filename,
    kind: row.kind,
    source: row.source,
    collectedAt: row.collected_at,
    sha256: row.sha256,
    sizeBytes: row.size_bytes,
  }));
  const boundedAnalyses = analyses.slice(0, 100).map(analysisSummary);

  const failed = workflows.some((workflow) => ['FAILED', 'CANCELLED'].includes(workflow.status))
    || linkedTasks.some((task) => ['FAILED', 'CANCELLED'].includes(task.status));
  let status = 'IN_PROGRESS';
  if (workflows.length === 0 || linkedTasks.length === 0) status = 'EMPTY';
  else if (failed) status = 'INCOMPLETE';
  else if (
    workflows.every((workflow) => workflow.status === 'COMPLETED')
    && linkedTasks.every((task) => task.status === 'SUCCEEDED')
  ) status = 'COMPLETE';

  return {
    investigationId: investigation.id,
    workspaceId: investigation.workspace_id,
    generatedAt,
    status,
    investigation: {
      id: investigation.id,
      name: investigation.name,
      objective: investigation.objective,
      incidentType: investigation.incident_type ?? null,
      status: investigation.status,
    },
    counts: {
      workflows: workflows.length,
      tasks: linkedTasks.length,
      succeededTasks: linkedTasks.filter((task) => task.status === 'SUCCEEDED').length,
      contributions: contributions.length,
      findings: findings.length,
      remediations: remediations.length,
      evidence: evidence.length,
      analyses: analyses.length,
    },
    workflows: boundedWorkflows,
    contributions,
    findings,
    remediations,
    limitations,
    assumptions,
    unresolvedQuestions,
    sources,
    evidence: boundedEvidence,
    analyses: boundedAnalyses,
    disclaimers: [
      'This aggregate report is built from bounded role outputs, evidence metadata and bounded analysis metadata only.',
      'Findings, remediations, analysis indicators and confidence values are not independently verified; review them before any decision.',
      'Evidence content is not included in this report. No active action was taken and no external provider was called.',
    ],
  };
}

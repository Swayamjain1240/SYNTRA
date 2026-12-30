// Small presentation helpers with no secrets or HTML injection.

const ERROR_TEXT = {
  unauthorized: 'Your session is not valid. Sign in again.',
  refresh_required: 'Your session has ended. Sign in again.',
  refresh_expired: 'Your session has expired. Sign in again.',
  invalid_token: 'Your session is not valid. Sign in again.',
  invalid_credentials: 'The email or password is not correct.',
  account_locked: 'This account is locked for a short time.',
  account_disabled: 'This account is disabled.',
  email_taken: 'An account with this email already exists.',
  password_too_short: 'The password must have at least 12 characters.',
  password_too_long: 'The password is too long.',
  invalid_email: 'Enter a valid email address.',
  invalid_display_name: 'The display name is not valid.',
  invalid_name: 'The name is not valid.',
  invalid_slug: 'The workspace key is not valid.',
  slug_taken: 'This workspace key is already used.',
  workspace_not_found: 'The workspace was not found or you are not a member.',
  forbidden: 'Your role cannot do this action.',
  division_forbidden: 'Your role cannot use this division.',
  invalid_json: 'The request body is not valid JSON.',
  internal_error: 'The server found an error. Check the API log.',
  not_found: 'The requested item was not found.',
  invalid_title: 'The title is not valid.',
  invalid_objective: 'The objective is not valid.',
  invalid_divisions: 'Select at least one valid division.',
  invalid_handoff: 'The handoff is not valid. Check target, scope, refs and investigation id.',
  command_not_plannable: 'This command cannot be planned in its current state.',
  no_eligible_agent: 'No active agent has the needed capability.',
  agent_not_eligible: 'The selected agent cannot run this task.',
  investigation_not_found: 'The investigation was not found.',
  investigation_not_active: 'Activate the investigation first.',
  scope_not_defined: 'Define the AEGIS scope first.',
  authorization_required: 'Grant AEGIS authorization first.',
  evidence_required: 'Add at least one evidence item first.',
  approval_already_decided: 'This approval already has a final decision.',
  command_not_awaiting_approval: 'The command is not waiting for approval.',
  invalid_decision: 'Choose approve or reject.',
  invalid_decision_note: 'The decision note is not valid.',
  project_not_found: 'The project was not found.',
  project_name_taken: 'An active project already uses this name.',
  project_not_editable: 'This project can no longer be edited.',
  project_not_configurable: 'This project can no longer be configured.',
  project_not_activatable: 'Configure the project before you activate it.',
  project_already_archived: 'The project is already archived.',
  invalid_stack: 'Add at least one stack item.',
  invalid_constraints: 'Check the constraints list.',
  project_archived: 'This project is archived and read-only.',
  invalid_requirements: 'The requirements content is not valid.',
  requirement_not_editable: 'This requirements draft cannot be edited.',
  requirement_not_submittable: 'Submit a draft version first.',
  requirement_not_reviewable: 'Only a version in review can be decided.',
  requirement_not_revisable: 'Revise an approved or rejected version.',
  invalid_review_decision: 'Check the review decision and note.',
  requirement_not_found: 'The requirements version was not found.',
  invalid_design: 'The design request is not valid.',
  design_not_found: 'The design version was not found.',
  invalid_incident_type: 'Select a valid incident type.',
  investigation_not_editable: 'This investigation can no longer be edited.',
  investigation_not_configurable: 'This investigation can no longer be configured.',
  investigation_not_activatable: 'Configure the investigation before you activate it.',
  investigation_already_archived: 'The investigation is already archived.',
  investigation_archived: 'This investigation is archived and read-only.',
  invalid_assets: 'Add at least one valid asset.',
  invalid_time_range: 'Check the start and end time.',
  invalid_exclusions: 'Check the exclusions list.',
  scope_locked: 'The scope is locked after activation.',
  invalid_authorization_confirmation: 'Confirm that you have authority for this scope.',
  invalid_authority: 'Enter the authority name.',
  invalid_reference: 'Check the authorization reference.',
  authorization_already_granted: 'Authorization is already granted.',
  authorization_not_granted: 'Authorization is not granted.',
  invalid_filename: 'The file name is not valid.',
  invalid_evidence_kind: 'Select a valid evidence kind.',
  invalid_evidence_source: 'Enter the evidence source.',
  invalid_collected_at: 'Enter a valid collection time with a time zone.',
  invalid_evidence_content: 'The file is empty or larger than 12,288 bytes.',
  invalid_sha256: 'The SHA-256 value is not valid.',
  evidence_hash_mismatch: 'The SHA-256 value does not match the file.',
  evidence_source_outside_scope: 'The source must match an asset in the scope.',
  evidence_time_outside_scope: 'The collection time must be inside the scope time range.',
  evidence_duplicate: 'This evidence already exists in the investigation.',
  evidence_limit_reached: 'The investigation has 100 evidence items.',
  evidence_not_found: 'The evidence item was not found.',
  notification_not_found: 'The notification was not found.',
  invalid_orchestration: 'The orchestration request is not valid.',
  invalid_idempotency_key: 'The idempotency key is not valid.',
  trace_not_found: 'No trace exists for this correlation id.',
  invalid_correlation_id: 'The correlation id is not valid.',
  invalid_action: 'The audit action filter is not valid.',
  invalid_outcome: 'The audit outcome filter is not valid.',
  invalid_division: 'The division filter is not valid.',
  invalid_resource_type: 'The resource type filter is not valid.',
  invalid_limit: 'The limit is not valid.',
  invalid_status: 'The status filter is not valid.',
  invalid_workflow_id: 'The workflow id is not valid.',
  invalid_provider: 'The provider filter is not valid.',
  network_error: 'The API is not reachable. Check that the local API is running.',
};

export function errorMessage(error) {
  if (!error) return '';
  const code = typeof error === 'string' ? error : error.code;
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code];
  if (code) return `Request failed: ${code}.`;
  return 'Request failed.';
}

export function statusLabel(value) {
  if (!value) return 'UNKNOWN';
  return String(value).replaceAll('_', ' ').toUpperCase();
}

export function statusTone(value) {
  const status = String(value || '').toUpperCase();
  if (['COMPLETED', 'SUCCEEDED', 'APPROVED', 'ACTIVE', 'OK', 'READY'].includes(status)) {
    return 'bg-emerald-100 text-emerald-900 border-emerald-300';
  }
  if (['FAILED', 'REJECTED', 'CANCELLED', 'DEAD_LETTER', 'EXCEEDED', 'CRITICAL', 'DENIED'].includes(status)) {
    return 'bg-rose-100 text-rose-900 border-rose-300';
  }
  if (['AWAITING_APPROVAL', 'PENDING', 'WARNING', 'IN_REVIEW', 'DRAFT', 'CONFIGURED', 'PLANNED', 'INCOMPLETE'].includes(status)) {
    return 'bg-amber-100 text-amber-950 border-amber-300';
  }
  return 'bg-slate-100 text-slate-800 border-slate-300';
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString();
}

export function formatBytes(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${n} B`;
  return `${(n / 1024).toFixed(1)} KiB`;
}

export function formatNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString();
}

export function formatUsd(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '$0.000000';
  return `$${n.toFixed(6)}`;
}

export function splitList(text) {
  const seen = new Set();
  const out = [];
  for (const part of String(text || '').split(/[\n,]+/)) {
    const item = part.trim();
    if (!item) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function toIsoFromLocal(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString();
}

export function toLocalInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function shortId(value) {
  const text = String(value || '');
  return text.length > 10 ? `${text.slice(0, 8)}…` : text || '—';
}

export function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ''));
}

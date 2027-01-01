// Agent registry business rules: validation, permissions, mapping and audit.
// Membership and role checks run inside the store queries and transactions.

import {
  CONTRACT_VERSION,
  SUPPORTED_CONTRACT_VERSIONS,
  validatePermissionProfile,
} from '@syntra/contracts';
import { hasPermission } from '../workspaces/permissions.js';

export class AgentError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export const DIVISIONS = ['genesis', 'aegis'];
export const LIFECYCLE_STATES = ['draft', 'active', 'disabled', 'retired'];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function assertWorkspaceId(workspaceId) {
  if (!UUID_RE.test(String(workspaceId))) throw new AgentError('workspace_not_found', 404);
}

function assertAgentId(agentId) {
  if (!UUID_RE.test(String(agentId))) throw new AgentError('agent_not_found', 404);
}

function requiredText(value, max, code) {
  if (typeof value !== 'string') throw new AgentError(code, 400);
  const text = value.trim();
  if (text.length < 1 || text.length > max) throw new AgentError(code, 400);
  return text;
}

function optionalText(value, max, code) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new AgentError(code, 400);
  const text = value.trim();
  if (text.length > max) throw new AgentError(code, 400);
  return text;
}

function cleanSlug(value) {
  if (typeof value !== 'string') throw new AgentError('invalid_slug', 400);
  const slug = value.trim().toLowerCase();
  if (!SLUG_RE.test(slug)) throw new AgentError('invalid_slug', 400);
  return slug;
}

function cleanDivision(value) {
  if (!DIVISIONS.includes(value)) throw new AgentError('invalid_division', 400);
  return value;
}

function cleanLifecycle(value) {
  if (!LIFECYCLE_STATES.includes(value)) throw new AgentError('invalid_lifecycle_state', 400);
  return value;
}

function cleanVersion(value) {
  if (typeof value !== 'string' || !SEMVER_RE.test(value)) {
    throw new AgentError('invalid_version', 400);
  }
  return value;
}

function cleanProfile(input) {
  const raw = input.contractVersion;
  const contractVersion =
    raw === undefined || raw === null || raw === '' ? CONTRACT_VERSION : raw;
  if (typeof contractVersion !== 'string' || !SUPPORTED_CONTRACT_VERSIONS.includes(contractVersion)) {
    throw new AgentError('unsupported_contract_version', 400);
  }
  const payload = {
    contractVersion,
    capabilities: input.capabilities,
    modelPolicy: input.modelPolicy ?? {
      taskClass: 'planning',
      allowedProviders: [],
      maxTokens: 4000,
    },
    toolPermissions: input.toolPermissions ?? {
      allow: ['artifacts.read'],
      deny: ['shell.exec', 'filesystem.write', 'network.request'],
    },
  };
  if (!validatePermissionProfile(payload).valid) {
    throw new AgentError('invalid_permission_profile', 400);
  }
  return {
    contractVersion,
    capabilities: payload.capabilities,
    modelPolicy: payload.modelPolicy,
    toolPermissions: payload.toolPermissions,
  };
}

function publicVersion(row) {
  return {
    id: row.id,
    version: row.version,
    contractVersion: row.contract_version,
    capabilities: row.capabilities,
    modelPolicy: row.model_policy,
    toolPermissions: row.tool_permissions,
    changelog: row.changelog,
    createdAt: row.created_at,
  };
}

function sorted(versions) {
  return [...versions].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function agentBase(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    division: row.division,
    role: row.role,
    description: row.description,
    lifecycleState: row.lifecycle_state,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toDetail(agentRow, versions) {
  const mapped = sorted(versions).map(publicVersion);
  return { ...agentBase(agentRow), currentVersion: mapped[0] ?? null, versions: mapped };
}

function toSummary(agentRow, versions) {
  const latest = sorted(versions)[0];
  return { ...agentBase(agentRow), currentVersion: latest ? publicVersion(latest) : null };
}

const MUTATION_FAILURES = {
  workspace_not_found: ['workspace_not_found', 404, 'not_member'],
  not_member: ['workspace_not_found', 404, 'not_member'],
  forbidden: ['forbidden', 403, 'insufficient_role'],
  agent_not_found: ['agent_not_found', 404, 'agent_not_found'],
};

export function createAgentService({ store }) {
  async function audit(event) {
    try {
      await store.audit(event);
    } catch {
      console.error('[agents] audit write failed');
    }
  }

  async function denied(actorId, workspaceId, action, reason, code, status, resourceId = workspaceId) {
    const isAgentError = code === 'agent_not_found';
    await audit({
      actorUserId: actorId,
      workspaceId: code === 'workspace_not_found' ? null : workspaceId,
      action,
      resourceType: isAgentError ? 'agent' : 'workspace',
      resourceId: isAgentError ? resourceId : workspaceId,
      outcome: 'denied',
      metadata: { reason },
    });
    throw new AgentError(code, status);
  }

  async function requireRead(actorId, workspaceId) {
    assertWorkspaceId(workspaceId);
    const role = await store.getMembership(workspaceId, actorId);
    if (!role) {
      await denied(actorId, workspaceId, 'agent.access', 'not_member', 'workspace_not_found', 404);
    }
    if (!hasPermission(role, 'agents.read')) {
      await denied(actorId, workspaceId, 'agent.access', 'insufficient_role', 'forbidden', 403);
    }
    return role;
  }

  async function createAgent(actorId, workspaceId, input = {}) {
    assertWorkspaceId(workspaceId);
    const name = requiredText(input.name, 120, 'invalid_name');
    const slug = cleanSlug(input.slug);
    const division = cleanDivision(input.division);
    const role = requiredText(input.role, 120, 'invalid_role');
    const description = optionalText(input.description, 1000, 'invalid_description');
    const version = cleanVersion(input.version);
    const profile = cleanProfile(input);
    const changelog = optionalText(input.changelog, 1000, 'invalid_changelog');

    const result = await store.registerAgent({
      workspaceId,
      actorId,
      agent: { name, slug, division, role, description },
      version: { version, ...profile, changelog },
    });
    const failures = { ...MUTATION_FAILURES, slug_taken: ['slug_taken', 409, 'slug_taken'] };
    if (result.status !== 'ok') {
      const [code, status, reason] = failures[result.status] ?? ['internal_error', 500, 'unknown'];
      await denied(actorId, workspaceId, 'agent.register', reason, code, status);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'agent.register',
      resourceType: 'agent',
      resourceId: result.agent.id,
      outcome: 'ok',
      metadata: { division, version },
    });
    return toDetail(result.agent, result.versions);
  }

  async function listAgents(actorId, workspaceId, filters = {}) {
    await requireRead(actorId, workspaceId);
    const division =
      filters.division === undefined || filters.division === ''
        ? null
        : cleanDivision(filters.division);
    const lifecycleState =
      filters.lifecycleState === undefined || filters.lifecycleState === ''
        ? null
        : cleanLifecycle(filters.lifecycleState);
    const rows = await store.listAgents({ workspaceId, actorId, division, lifecycleState });
    return rows.map(({ agent, versions }) => toSummary(agent, versions));
  }

  async function getAgent(actorId, workspaceId, agentId) {
    await requireRead(actorId, workspaceId);
    assertAgentId(agentId);
    const detail = await store.getAgentDetail({ workspaceId, agentId, actorId });
    if (!detail) {
      await denied(
        actorId,
        workspaceId,
        'agent.access',
        'agent_not_found',
        'agent_not_found',
        404,
        agentId,
      );
    }
    return toDetail(detail.agent, detail.versions);
  }

  async function addAgentVersion(actorId, workspaceId, agentId, input = {}) {
    assertWorkspaceId(workspaceId);
    assertAgentId(agentId);
    const version = cleanVersion(input.version);
    const profile = cleanProfile(input);
    const changelog = optionalText(input.changelog, 1000, 'invalid_changelog');

    const result = await store.addVersion({
      workspaceId,
      actorId,
      agentId,
      version: { version, ...profile, changelog },
    });
    const failures = { ...MUTATION_FAILURES, version_taken: ['version_taken', 409, 'version_taken'] };
    if (result.status !== 'ok') {
      const [code, status, reason] = failures[result.status] ?? ['internal_error', 500, 'unknown'];
      await denied(actorId, workspaceId, 'agent.version_add', reason, code, status, agentId);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'agent.version_add',
      resourceType: 'agent',
      resourceId: agentId,
      outcome: 'ok',
      metadata: { version, contractVersion: profile.contractVersion },
    });
    return toDetail(result.agent, result.versions);
  }

  async function setAgentStatus(actorId, workspaceId, agentId, input = {}) {
    assertWorkspaceId(workspaceId);
    assertAgentId(agentId);
    const lifecycleState = cleanLifecycle(input.lifecycleState);

    const result = await store.updateStatus({ workspaceId, actorId, agentId, lifecycleState });
    if (result.status !== 'ok') {
      const [code, status, reason] =
        MUTATION_FAILURES[result.status] ?? ['internal_error', 500, 'unknown'];
      await denied(actorId, workspaceId, 'agent.status_change', reason, code, status, agentId);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'agent.status_change',
      resourceType: 'agent',
      resourceId: agentId,
      outcome: 'ok',
      metadata: { from: result.previous, to: lifecycleState },
    });
    return toDetail(result.agent, result.versions);
  }

  return { createAgent, listAgents, getAgent, addAgentVersion, setAgentStatus };
}

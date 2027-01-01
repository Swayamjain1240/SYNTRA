// Workspace business rules: input validation, authorization errors and audit.
// Membership and role checks run inside the store queries and transactions.

import { randomBytes } from 'node:crypto';
import { isRole } from './permissions.js';
import { normalizeEmail } from '../auth/service.js';
import { hashToken } from '../auth/tokens.js';

export class WorkspaceError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

function normalizeName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  if (name.length < 1 || name.length > 120) return null;
  return name;
}

function normalizeSlug(value) {
  if (typeof value !== 'string') return null;
  const slug = value.trim().toLowerCase();
  return SLUG_RE.test(slug) ? slug : null;
}

function slugFromName(name) {
  let slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
    .replace(/-+$/g, '');
  if (slug.length < 2) slug = `ws-${randomBytes(3).toString('hex')}`;
  return slug;
}

function publicWorkspace(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function publicMember(row) {
  return {
    userId: row.user_id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function assertWorkspaceId(workspaceId) {
  if (!UUID_RE.test(String(workspaceId))) throw new WorkspaceError('workspace_not_found', 404);
}

function assertUserId(userId) {
  if (!UUID_RE.test(String(userId))) throw new WorkspaceError('member_not_found', 404);
}

export function createWorkspaceService({
  store,
  delivery = { smtpEnabled: false, env: 'local' },
}) {
  async function audit(event) {
    try {
      await store.audit(event);
    } catch {
      console.error('[workspaces] audit write failed');
    }
  }

  async function denied(actorId, workspaceId, action, reason, code, status) {
    await audit({
      actorUserId: actorId,
      workspaceId: status === 404 && code === 'workspace_not_found' ? null : workspaceId,
      action,
      resourceType: 'workspace',
      resourceId: workspaceId,
      outcome: 'denied',
      metadata: { reason },
    });
    throw new WorkspaceError(code, status);
  }

  async function createWorkspace(actorId, { name, slug } = {}) {
    const cleanName = normalizeName(name);
    if (!cleanName) throw new WorkspaceError('invalid_name', 400);
    let cleanSlug;
    if (slug === undefined || slug === null || slug === '') {
      cleanSlug = slugFromName(cleanName);
    } else {
      cleanSlug = normalizeSlug(slug);
      if (!cleanSlug) throw new WorkspaceError('invalid_slug', 400);
    }
    let row;
    try {
      row = await store.createWorkspace({ name: cleanName, slug: cleanSlug, ownerId: actorId });
    } catch (err) {
      if (err && err.code === '23505') throw new WorkspaceError('slug_taken', 409);
      throw err;
    }
    await audit({
      actorUserId: actorId,
      workspaceId: row.id,
      action: 'workspace.create',
      resourceType: 'workspace',
      resourceId: row.id,
      outcome: 'ok',
    });
    return publicWorkspace(row);
  }

  async function listWorkspaces(actorId) {
    const rows = await store.listForUser(actorId);
    return rows.map(publicWorkspace);
  }

  async function getWorkspace(actorId, workspaceId) {
    assertWorkspaceId(workspaceId);
    const row = await store.getForUser(workspaceId, actorId);
    if (!row) {
      await denied(actorId, workspaceId, 'workspace.access', 'not_member', 'workspace_not_found', 404);
    }
    return publicWorkspace(row);
  }

  async function updateWorkspace(actorId, workspaceId, { name } = {}) {
    assertWorkspaceId(workspaceId);
    const cleanName = normalizeName(name);
    if (!cleanName) throw new WorkspaceError('invalid_name', 400);
    const result = await store.updateName({ workspaceId, actorId, name: cleanName });
    if (result.status === 'not_member') {
      await denied(actorId, workspaceId, 'workspace.access', 'not_member', 'workspace_not_found', 404);
    }
    if (result.status === 'forbidden') {
      await denied(actorId, workspaceId, 'workspace.update', 'insufficient_role', 'forbidden', 403);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'workspace.update',
      resourceType: 'workspace',
      resourceId: workspaceId,
      outcome: 'ok',
    });
    return publicWorkspace(result.workspace);
  }

  async function listMembers(actorId, workspaceId) {
    assertWorkspaceId(workspaceId);
    const rows = await store.listMembers({ workspaceId, actorId });
    if (rows.length === 0) {
      await denied(actorId, workspaceId, 'workspace.access', 'not_member', 'workspace_not_found', 404);
    }
    return rows.map(publicMember);
  }

  async function addMember(actorId, workspaceId, { email, role } = {}) {
    assertWorkspaceId(workspaceId);
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) throw new WorkspaceError('invalid_email', 400);
    if (!isRole(role)) throw new WorkspaceError('invalid_role', 400);
    const result = await store.addMember({ workspaceId, actorId, email: cleanEmail, role });
    const failures = {
      workspace_not_found: ['workspace_not_found', 404, 'not_member'],
      not_member: ['workspace_not_found', 404, 'not_member'],
      forbidden: ['forbidden', 403, 'insufficient_role'],
      user_not_found: ['user_not_found', 404, 'user_not_found'],
      already_member: ['already_member', 409, 'already_member'],
    };
    if (result.status !== 'ok') {
      const [code, status, reason] = failures[result.status] ?? ['internal_error', 500, 'unknown'];
      await denied(actorId, workspaceId, 'workspace.member_add', reason, code, status);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'workspace.member_add',
      resourceType: 'workspace',
      resourceId: workspaceId,
      outcome: 'ok',
      metadata: { role },
    });
    return publicMember(result.member);
  }

  async function updateMemberRole(actorId, workspaceId, targetUserId, { role } = {}) {
    assertWorkspaceId(workspaceId);
    assertUserId(targetUserId);
    if (!isRole(role)) throw new WorkspaceError('invalid_role', 400);
    const result = await store.updateMemberRole({ workspaceId, actorId, targetUserId, role });
    const failures = {
      workspace_not_found: ['workspace_not_found', 404, 'not_member'],
      not_member: ['workspace_not_found', 404, 'not_member'],
      forbidden: ['forbidden', 403, 'insufficient_role'],
      member_not_found: ['member_not_found', 404, 'member_not_found'],
      last_owner: ['last_owner', 409, 'last_owner'],
    };
    if (result.status !== 'ok') {
      const [code, status, reason] = failures[result.status] ?? ['internal_error', 500, 'unknown'];
      await denied(actorId, workspaceId, 'workspace.member_role_change', reason, code, status);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'workspace.member_role_change',
      resourceType: 'workspace',
      resourceId: workspaceId,
      outcome: 'ok',
      metadata: { role },
    });
    return publicMember(result.member);
  }

  async function removeMember(actorId, workspaceId, targetUserId) {
    assertWorkspaceId(workspaceId);
    assertUserId(targetUserId);
    const result = await store.removeMember({ workspaceId, actorId, targetUserId });
    const failures = {
      workspace_not_found: ['workspace_not_found', 404, 'not_member'],
      not_member: ['workspace_not_found', 404, 'not_member'],
      forbidden: ['forbidden', 403, 'insufficient_role'],
      member_not_found: ['member_not_found', 404, 'member_not_found'],
      last_owner: ['last_owner', 409, 'last_owner'],
    };
    if (result.status !== 'ok') {
      const [code, status, reason] = failures[result.status] ?? ['internal_error', 500, 'unknown'];
      await denied(actorId, workspaceId, 'workspace.member_remove', reason, code, status);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'workspace.member_remove',
      resourceType: 'workspace',
      resourceId: workspaceId,
      outcome: 'ok',
      metadata: { self: result.self, role: result.role },
    });
    return { removed: true };
  }

  function publicInvitation(row) {
    return {
      id: row.id,
      workspaceId: row.workspace_id,
      email: row.email,
      role: row.role,
      invitedByUserId: row.invited_by_user_id ?? null,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    };
  }

  async function createInvitation(actorId, workspaceId, { email, role } = {}) {
    assertWorkspaceId(workspaceId);
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) throw new WorkspaceError('invalid_email', 400);
    if (!isRole(role)) throw new WorkspaceError('invalid_role', 400);
    if (delivery.smtpEnabled) throw new WorkspaceError('email_delivery_unconfigured', 503);
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const result = await store.createInvitation({
      workspaceId,
      actorId,
      email: cleanEmail,
      role,
      tokenHash: hashToken(token),
      expiresAt,
    });
    const failures = {
      workspace_not_found: ['workspace_not_found', 404, 'not_member'],
      not_member: ['workspace_not_found', 404, 'not_member'],
      forbidden: ['forbidden', 403, 'insufficient_role'],
      already_member: ['already_member', 409, 'already_member'],
      invitation_exists: ['invitation_exists', 409, 'invitation_exists'],
    };
    if (result.status !== 'ok') {
      const [code, status, reason] = failures[result.status] ?? ['internal_error', 500, 'unknown'];
      await denied(actorId, workspaceId, 'workspace.invite_create', reason, code, status);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'workspace.invite_create',
      resourceType: 'invitation',
      resourceId: result.invitation.id,
      outcome: 'ok',
      metadata: { role },
    });
    return { status: 201, invitation: publicInvitation(result.invitation), delivery: 'local', token };
  }

  async function listInvitations(actorId, workspaceId) {
    assertWorkspaceId(workspaceId);
    const result = await store.listInvitations({ workspaceId, actorId });
    if (result.status !== 'ok') {
      const failures = {
        not_member: ['workspace_not_found', 404, 'not_member'],
        forbidden: ['forbidden', 403, 'insufficient_role'],
      };
      const [code, status, reason] = failures[result.status] ?? ['internal_error', 500, 'unknown'];
      await denied(actorId, workspaceId, 'workspace.invite_access', reason, code, status);
    }
    return result.rows.map(publicInvitation);
  }

  async function revokeInvitation(actorId, workspaceId, invitationId) {
    assertWorkspaceId(workspaceId);
    if (!UUID_RE.test(String(invitationId))) throw new WorkspaceError('invitation_not_found', 404);
    const result = await store.revokeInvitation({ workspaceId, actorId, invitationId });
    if (result.status !== 'ok') {
      const failures = {
        not_member: ['workspace_not_found', 404, 'not_member'],
        forbidden: ['forbidden', 403, 'insufficient_role'],
        invitation_not_found: ['invitation_not_found', 404, 'invitation_not_found'],
      };
      const [code, status, reason] = failures[result.status] ?? ['internal_error', 500, 'unknown'];
      await denied(actorId, workspaceId, 'workspace.invite_revoke', reason, code, status);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'workspace.invite_revoke',
      resourceType: 'invitation',
      resourceId: invitationId,
      outcome: 'ok',
    });
    return { revoked: true };
  }

  async function acceptInvitation(actorId, { token } = {}) {
    if (typeof token !== 'string' || token.length < 32 || token.length > 200) {
      throw new WorkspaceError('invitation_not_found', 404);
    }
    const result = await store.acceptInvitation({ tokenHash: hashToken(token), userId: actorId });
    if (result.status !== 'ok') {
      const failures = {
        invitation_not_found: ['invitation_not_found', 404, 'invitation_not_found'],
        invitation_email_mismatch: ['invitation_email_mismatch', 403, 'invitation_email_mismatch'],
        not_member: ['forbidden', 403, 'account_inactive'],
      };
      const [code, status] = failures[result.status] ?? ['internal_error', 500];
      throw new WorkspaceError(code, status);
    }
    if (result.workspace) {
      await audit({
        actorUserId: actorId,
        workspaceId: result.workspace.id,
        action: 'workspace.invite_accept',
        resourceType: 'workspace',
        resourceId: result.workspace.id,
        outcome: 'ok',
        metadata: { role: result.workspace.role },
      });
    }
    return { status: 200, alreadyMember: result.alreadyMember, workspace: result.workspace };
  }

  return {
    createWorkspace,
    listWorkspaces,
    getWorkspace,
    updateWorkspace,
    listMembers,
    addMember,
    updateMemberRole,
    removeMember,
    createInvitation,
    listInvitations,
    revokeInvitation,
    acceptInvitation,
  };
}

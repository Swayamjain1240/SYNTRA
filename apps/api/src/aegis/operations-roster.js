// AEGIS roster install operation: register the AEG-03 role agents in a workspace (AEG-03).

import { InvestigationError, plainObject } from './validation.js';
import { AEGIS_ROSTER, AEGIS_ROSTER_ROLES } from './roster.js';
import { publicRosterAgent } from './presenters.js';

export function createRosterOperations({ store, ctx, agentStore = null }) {
  function cleanRoles(body) {
    if (body.roles === undefined || body.roles === null) return [...AEGIS_ROSTER_ROLES];
    if (!Array.isArray(body.roles) || body.roles.length < 1 || body.roles.length > AEGIS_ROSTER_ROLES.length) {
      throw new InvestigationError('invalid_roles', 400);
    }
    const roles = [];
    for (const value of body.roles) {
      if (typeof value !== 'string' || !AEGIS_ROSTER_ROLES.includes(value) || roles.includes(value)) {
        throw new InvestigationError('invalid_roles', 400);
      }
      roles.push(value);
    }
    return roles;
  }

  function agentInput(definition) {
    return {
      agent: {
        name: definition.name,
        slug: definition.slug,
        division: 'aegis',
        role: definition.role,
        description: definition.description,
      },
      version: {
        version: definition.version,
        contractVersion: definition.contractVersion,
        capabilities: [...definition.capabilities],
        modelPolicy: {
          taskClass: definition.modelPolicy.taskClass,
          allowedProviders: [...definition.modelPolicy.allowedProviders],
          maxTokens: definition.modelPolicy.maxTokens,
        },
        toolPermissions: {
          allow: [...definition.toolPermissions.allow],
          deny: [...definition.toolPermissions.deny],
        },
        changelog: definition.changelog,
      },
    };
  }

  // Idempotent by slug: existing AEGIS role agents are reported, not duplicated or changed.
  async function installRoster(actorId, workspaceId, input = {}) {
    await ctx.requireRoster(actorId, workspaceId, 'aegis.roster_install');
    const roles = cleanRoles(plainObject(input));
    if (!agentStore) throw new Error('agent store unavailable');

    const created = [];
    const existing = [];
    for (const roleKey of roles) {
      const definition = AEGIS_ROSTER[roleKey];
      const found = await store.getAgentBySlug({ workspaceId, slug: definition.slug });
      if (found) {
        existing.push(publicRosterAgent(found));
        continue;
      }
      const payload = agentInput(definition);
      const result = await agentStore.registerAgent({
        workspaceId,
        actorId,
        agent: payload.agent,
        version: payload.version,
      });
      if (result.status === 'ok') {
        const version = result.versions?.[0] ?? {};
        created.push(
          publicRosterAgent({
            ...result.agent,
            version: version.version,
            capabilities: version.capabilities,
          }),
        );
        continue;
      }
      if (result.status === 'slug_taken') {
        const again = await store.getAgentBySlug({ workspaceId, slug: definition.slug });
        if (again) {
          existing.push(publicRosterAgent(again));
          continue;
        }
      }
      await ctx.fail(actorId, workspaceId, 'aegis.roster_install', result.status, workspaceId, 'roster');
    }

    const createdSlugs = created.map((agent) => agent.slug);
    const existingSlugs = existing.map((agent) => agent.slug);
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action: 'aegis.roster_install',
      resourceType: 'roster',
      resourceId: workspaceId,
      outcome: 'ok',
      metadata: { roles, created: createdSlugs, existing: existingSlugs },
    });
    return {
      status: created.length > 0 ? 'created' : 'existing',
      roster: {
        roles,
        created: createdSlugs,
        existing: existingSlugs,
        agents: [...created, ...existing],
      },
    };
  }

  return { installRoster };
}

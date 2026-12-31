import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROLES,
  DIVISIONS,
  PERMISSIONS,
  isRole,
  hasPermission,
  canAssignRole,
  canManageTarget,
  canReadDivision,
  canManageDivision,
  readDivisionsForRole,
} from '../src/workspaces/permissions.js';

test('role list matches the SRS role model', () => {
  assert.deepEqual(ROLES, ['owner', 'admin', 'developer', 'security_analyst', 'viewer']);
  assert.equal(isRole('member'), false, 'old placeholder role must be rejected');
  assert.equal(isRole('OWNER'), false);
  assert.equal(isRole(null), false);
});

test('every role can read workspace data; only owner and admin can update', () => {
  for (const role of ROLES) {
    assert.equal(hasPermission(role, 'workspace.read'), true);
    assert.equal(hasPermission(role, 'members.read'), true);
    assert.equal(hasPermission(role, 'agents.read'), true);
    assert.equal(hasPermission(role, 'workspace.update'), role === 'owner' || role === 'admin');
    assert.equal(hasPermission(role, 'members.manage'), role === 'owner' || role === 'admin');
    assert.equal(hasPermission(role, 'agents.manage'), role === 'owner' || role === 'admin');
    assert.equal(hasPermission(role, 'agents.run'), role !== 'viewer');
    assert.equal(hasPermission(role, 'tools.read'), true);
    assert.equal(hasPermission(role, 'tools.manage'), role === 'owner' || role === 'admin');
    assert.equal(hasPermission(role, 'tools.execute'), role !== 'viewer');
    assert.equal(hasPermission(role, 'artifacts.read'), true);
    assert.equal(hasPermission(role, 'artifacts.manage'), role !== 'viewer');
    assert.equal(hasPermission(role, 'usage.read'), true);
    assert.equal(hasPermission(role, 'workflows.read'), true);
    assert.equal(hasPermission(role, 'memory.read'), true);
    assert.equal(hasPermission(role, 'workflows.manage'), role !== 'viewer');
    assert.equal(hasPermission(role, 'memory.write'), role !== 'viewer');
    assert.equal(hasPermission(role, 'commands.read'), true);
    assert.equal(hasPermission(role, 'commands.manage'), role !== 'viewer');
    assert.equal(hasPermission(role, 'projects.read'), true);
    assert.equal(hasPermission(role, 'projects.manage'), role !== 'viewer');
    assert.equal(hasPermission(role, 'investigations.read'), true);
    assert.equal(hasPermission(role, 'investigations.manage'), role !== 'viewer');
    assert.equal(hasPermission(role, 'observability.read'), true);
    assert.equal(hasPermission(role, 'audit.read'), true);
    assert.equal(hasPermission(role, 'notifications.read'), true);
    assert.equal(hasPermission(role, 'notifications.manage'), true);
  }
  assert.deepEqual(Object.keys(PERMISSIONS).sort(), [
    'agents.manage',
    'agents.read',
    'agents.run',
    'artifacts.manage',
    'artifacts.read',
    'audit.read',
    'commands.manage',
    'commands.read',
    'investigations.manage',
    'investigations.read',
    'members.manage',
    'members.read',
    'memory.read',
    'memory.write',
    'notifications.manage',
    'notifications.read',
    'observability.read',
    'projects.manage',
    'projects.read',
    'tools.execute',
    'tools.manage',
    'tools.read',
    'usage.read',
    'workflows.manage',
    'workflows.read',
    'workspace.read',
    'workspace.update',
  ]);
  assert.equal(hasPermission('owner', 'unknown.permission'), false);
});

test('only an owner can grant owner or admin; non-managers cannot grant roles', () => {
  for (const role of ROLES) {
    assert.equal(canAssignRole('owner', role), true);
    assert.equal(canAssignRole('admin', role), role !== 'owner' && role !== 'admin');
    assert.equal(canAssignRole('developer', role), false);
    assert.equal(canAssignRole('security_analyst', role), false);
    assert.equal(canAssignRole('viewer', role), false);
  }
  assert.equal(canAssignRole('owner', 'member'), false);
});

test('admins manage only non-admin members; owners manage everyone', () => {
  for (const target of ROLES) {
    assert.equal(canManageTarget('owner', target), true);
    assert.equal(canManageTarget('admin', target), target !== 'owner' && target !== 'admin');
    assert.equal(canManageTarget('developer', target), false);
    assert.equal(canManageTarget('viewer', target), false);
  }
});

test('division scope limits developer to GENESIS and security_analyst to AEGIS', () => {
  assert.deepEqual(DIVISIONS, ['genesis', 'aegis']);
  for (const role of ['owner', 'admin']) {
    for (const division of DIVISIONS) {
      assert.equal(canReadDivision(role, division), true);
      assert.equal(canManageDivision(role, division), true);
    }
    assert.equal(canReadDivision(role, 'core'), false);
  }
  assert.equal(canReadDivision('viewer', 'genesis'), true);
  assert.equal(canReadDivision('viewer', 'aegis'), true);
  assert.equal(canManageDivision('viewer', 'genesis'), false);
  assert.equal(canReadDivision('developer', 'genesis'), true);
  assert.equal(canReadDivision('developer', 'aegis'), false);
  assert.equal(canManageDivision('developer', 'genesis'), true);
  assert.equal(canManageDivision('developer', 'aegis'), false);
  assert.equal(canReadDivision('security_analyst', 'aegis'), true);
  assert.equal(canReadDivision('security_analyst', 'genesis'), false);
  assert.equal(canManageDivision('security_analyst', 'aegis'), true);
  assert.equal(canManageDivision('security_analyst', 'genesis'), false);
  assert.deepEqual(readDivisionsForRole('owner'), ['genesis', 'aegis']);
  assert.deepEqual(readDivisionsForRole('developer'), ['genesis']);
  assert.deepEqual(readDivisionsForRole('security_analyst'), ['aegis']);
  assert.deepEqual(readDivisionsForRole('unknown'), []);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROLES,
  PERMISSIONS,
  isRole,
  hasPermission,
  canAssignRole,
  canManageTarget,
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
    assert.equal(hasPermission(role, 'usage.read'), true);
  }
  assert.deepEqual(Object.keys(PERMISSIONS).sort(), [
    'agents.manage',
    'agents.read',
    'agents.run',
    'members.manage',
    'members.read',
    'usage.read',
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

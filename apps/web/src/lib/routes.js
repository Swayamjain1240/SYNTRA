// Minimal hash router helpers for the SYNTRA web client.
// Hash routing keeps local preview simple and needs no server rewrite rule.

export const WORKSPACE_VIEWS = [
  'dashboard',
  'commands',
  'genesis',
  'aegis',
  'artifacts',
  'monitoring',
  'notifications',
  'usage',
  'members',
  'settings',
  'agents',
  'memory',
  'workflows',
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseHash(hash) {
  const raw = String(hash || '').replace(/^#/, '');
  const path = raw.split('?')[0];
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 0) return { name: 'home' };
  if (parts[0] === 'login') return { name: 'auth', mode: 'login' };
  if (parts[0] === 'register') return { name: 'auth', mode: 'register' };
  if (parts[0] === 'forgot') return { name: 'auth', mode: 'forgot' };
  if (parts[0] === 'reset') {
    const params = new URLSearchParams(raw.includes('?') ? raw.slice(raw.indexOf('?') + 1) : '');
    return { name: 'auth', mode: 'reset', token: params.get('token') || '' };
  }
  if (parts[0] === 'workspaces') return { name: 'workspaces' };
  if (parts[0] === 'settings') return { name: 'settings' };
  if (parts[0] === 'w' && UUID_RE.test(parts[1] || '')) {
    const view = WORKSPACE_VIEWS.includes(parts[2]) ? parts[2] : 'dashboard';
    return { name: 'workspace', workspaceId: parts[1], view };
  }
  return { name: 'notfound' };
}

export function workspaceHash(workspaceId, view = 'dashboard') {
  const safeView = WORKSPACE_VIEWS.includes(view) ? view : 'dashboard';
  return `#/w/${encodeURIComponent(workspaceId)}/${safeView}`;
}

export function navigate(hash) {
  if (typeof window !== 'undefined') {
    window.location.hash = hash;
  }
}

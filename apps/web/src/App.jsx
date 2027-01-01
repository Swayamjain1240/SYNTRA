import { useEffect, useMemo, useState } from 'react';
import { createApi } from './lib/http.js';
import { parseHash, workspaceHash, navigate } from './lib/routes.js';
import { AuthPage, LandingPage, WorkspacesPage } from './pages/LandingAuth.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import CommandCenterPage from './pages/CommandCenterPage.jsx';
import GenesisPage from './pages/GenesisPage.jsx';
import AegisPage from './pages/AegisPage.jsx';
import ArtifactsPage from './pages/ArtifactsPage.jsx';
import MonitoringPage from './pages/MonitoringPage.jsx';
import NotificationsPage from './pages/NotificationsPage.jsx';
import UsagePage from './pages/UsagePage.jsx';
import MembersPage from './pages/MembersPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import AgentsPage from './pages/AgentsPage.jsx';
import MemoryPage from './pages/MemoryPage.jsx';
import WorkflowsPage from './pages/WorkflowsPage.jsx';
import { Alert, Loading } from './components/ui.jsx';

const NAV = [
  ['dashboard', 'Dashboard'],
  ['commands', 'Command Center'],
  ['genesis', 'GENESIS'],
  ['aegis', 'AEGIS'],
  ['artifacts', 'Artifacts'],
  ['monitoring', 'Monitoring'],
  ['notifications', 'Inbox'],
  ['usage', 'Usage'],
  ['workflows', 'Workflows'],
  ['agents', 'Agents'],
  ['memory', 'Memory'],
  ['members', 'Members'],
];

export default function App() {
  const api = useMemo(() => createApi(), []);
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  const [session, setSession] = useState({ status: 'loading', user: null });
  const [workspaces, setWorkspaces] = useState([]);
  const [workspacesLoading, setWorkspacesLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState(null);

  useEffect(() => {
    const onHash = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  async function loadWorkspaces() {
    setWorkspacesLoading(true);
    setWorkspaceError(null);
    try {
      const res = await api.listWorkspaces();
      setWorkspaces(res.workspaces || []);
    } catch (err) {
      setWorkspaceError(err);
    } finally {
      setWorkspacesLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.refresh();
        if (!active) return;
        api.setAccessToken(res.accessToken);
        setSession({ status: 'authed', user: res.user });
      } catch {
        if (active) setSession({ status: 'anon', user: null });
      }
    })();
    return () => {
      active = false;
    };
  }, [api]);

  useEffect(() => {
    if (session.status === 'authed') loadWorkspaces();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.status]);

  function onAuth(user) {
    setSession({ status: 'authed', user });
    navigate('#/workspaces');
  }

  async function logout() {
    try {
      await api.logout();
    } catch {
      // Local logout still clears the in-memory token when the API is not reachable.
    }
    api.setAccessToken(null);
    setSession({ status: 'anon', user: null });
    setWorkspaces([]);
    navigate('#/login');
  }

  if (session.status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loading label="Restoring session…" />
      </div>
    );
  }

  if (session.status === 'anon') {
    if (route.name === 'auth') {
      return <AuthPage api={api} mode={route.mode} token={route.token || ''} onAuth={onAuth} onBack={() => navigate('#/')} />;
    }
    return <LandingPage authed={false} onEnter={() => navigate('#/workspaces')} />;
  }

  const workspace = route.name === 'workspace'
    ? workspaces.find((item) => item.id === route.workspaceId) || null
    : null;

  function renderWorkspaceView() {
    if (!workspace) {
      if (workspacesLoading) return <Loading label="Loading workspace…" />;
      return (
        <div className="mx-auto max-w-5xl px-4 py-8">
          <Alert error={workspaceError} notice={workspaceError ? null : 'Select one of your workspaces.'} />
          <WorkspacesPage api={api} workspaces={workspaces} loading={workspacesLoading} onReload={loadWorkspaces} />
        </div>
      );
    }
    const props = { api, workspace };
    switch (route.view) {
      case 'commands':
        return <CommandCenterPage {...props} />;
      case 'genesis':
        return <GenesisPage {...props} />;
      case 'aegis':
        return <AegisPage {...props} />;
      case 'artifacts':
        return <ArtifactsPage {...props} />;
      case 'monitoring':
        return <MonitoringPage {...props} />;
      case 'notifications':
        return <NotificationsPage {...props} />;
      case 'usage':
        return <UsagePage {...props} />;
      case 'members':
        return <MembersPage {...props} />;
      case 'settings':
        return <SettingsPage {...props} />;
      case 'agents':
        return <AgentsPage {...props} />;
      case 'memory':
        return <MemoryPage {...props} />;
      case 'workflows':
        return <WorkflowsPage {...props} />;
      default:
        return <DashboardPage {...props} />;
    }
  }

  const showWorkspaceNav = Boolean(workspace);

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <a href="#/workspaces" className="text-lg font-black tracking-tight text-slate-950">SYNTRA</a>
              {workspace && (
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                  {workspace.name} · {workspace.role}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="text-slate-600">{session.user?.displayName || session.user?.email}</span>
              <a href="#/workspaces" className="font-semibold text-slate-700 underline">Workspaces</a>
              <a href="#/settings" className="font-semibold text-slate-700 underline">Settings</a>
              <button type="button" className="font-semibold text-slate-700 underline" onClick={logout}>Log out</button>
            </div>
          </div>
          {showWorkspaceNav && (
            <nav className="mt-3 flex flex-wrap gap-1" aria-label="Workspace views">
              {NAV.map(([view, label]) => {
                const active = route.view === view;
                return (
                  <a
                    key={view}
                    href={workspaceHash(workspace.id, view)}
                    className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
                      active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </a>
                );
              })}
            </nav>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">
        {route.name === 'settings' ? (
          <SettingsPage api={api} workspace={null} />
        ) : workspace ? renderWorkspaceView() : (
          <div className="mx-auto max-w-5xl">
            {workspaceError && <Alert error={workspaceError} />}
            <WorkspacesPage
              api={api}
              workspaces={workspaces}
              loading={workspacesLoading}
              onReload={loadWorkspaces}
              notice={route.name === 'workspace' ? 'Workspace not found. Choose one of your workspaces.' : ''}
            />
          </div>
        )}
      </main>
      <footer className="mx-auto max-w-7xl px-4 pb-8 pt-2 text-xs text-slate-500">
        Local-first baseline. Data views refresh every 5 seconds. No secret or provider key is included in this browser bundle. No active scanning, containment or remediation action runs.
      </footer>
    </div>
  );
}

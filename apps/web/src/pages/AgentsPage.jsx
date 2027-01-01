import { useEffect, useState } from 'react';
import { useAsyncData } from '../lib/useAsyncData.js';
import { formatDate, splitList } from '../lib/format.js';
import { Alert, Button, Card, Empty, Field, Loading, PageHeader, StatusBadge, inputClass } from '../components/ui.jsx';

const STATES = ['draft', 'active', 'disabled', 'retired'];

function AgentRow({ agent, api, base, busy, run }) {
  const [version, setVersion] = useState('1.0.0');
  return (
    <li className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-slate-900">{agent.name}</p>
          <p className="text-xs text-slate-500">{agent.slug} · {agent.division} · {agent.role}</p>
        </div>
        <StatusBadge value={agent.lifecycleState} />
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Current version {agent.currentVersion?.version || '—'} · capabilities {(agent.currentVersion?.capabilities || []).join(', ') || 'none'} · created {formatDate(agent.createdAt)}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {STATES.filter((state) => state !== agent.lifecycleState).map((state) => (
          <Button
            key={state}
            variant={state === 'retired' ? 'danger' : 'secondary'}
            disabled={busy}
            onClick={() => run(() => api.request('PATCH', `${base}/agents/${agent.id}/status`, { body: { lifecycleState: state } }), `Agent set to ${state}.`)}
          >
            Set {state}
          </Button>
        ))}
        <input className={`${inputClass} max-w-32`} value={version} onChange={(event) => setVersion(event.target.value)} placeholder="1.1.0" />
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => run(
            () => api.request('POST', `${base}/agents/${agent.id}/versions`, {
              body: {
                version: version.trim(),
                capabilities: agent.currentVersion?.capabilities || ['planning'],
                modelPolicy: agent.currentVersion?.modelPolicy,
                toolPermissions: agent.currentVersion?.toolPermissions,
              },
            }),
            'Agent version added.',
          )}
        >
          Add version
        </Button>
      </div>
    </li>
  );
}

export default function AgentsPage({ api, workspace }) {
  const base = api.wsPath(workspace.id, '');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [division, setDivision] = useState('genesis');
  const [role, setRole] = useState('');
  const [capabilitiesText, setCapabilitiesText] = useState('planning');

  const state = useAsyncData(async () => {
    const res = await api.request('GET', `${base}/agents`);
    return res.agents;
  }, [api, workspace.id]);

  useEffect(() => {
    if (!role && name) setRole(name);
  }, [name, role]);

  async function run(fn, message) {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      await fn();
      setNotice(message);
      await state.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  function createAgent(event) {
    event.preventDefault();
    if (!name.trim() || !slug.trim() || !role.trim()) {
      setError('Enter a name, slug and role.');
      return;
    }
    const capabilities = splitList(capabilitiesText);
    if (capabilities.length === 0) {
      setError('Add at least one capability.');
      return;
    }
    run(async () => {
      await api.request('POST', `${base}/agents`, {
        body: {
          name: name.trim(),
          slug: slug.trim().toLowerCase(),
          division,
          role: role.trim(),
          version: '1.0.0',
          capabilities,
        },
      });
      setName('');
      setSlug('');
      setRole('');
    }, 'Agent registered in draft.');
  }

  const agents = state.data || [];

  return (
    <div>
      <PageHeader title="Agents" description="Inspect, register and manage agent lifecycle and immutable versions. Permissions are enforced by the API.">
        <Button variant="secondary" onClick={state.reload} disabled={state.loading}>Refresh</Button>
      </PageHeader>
      <Alert error={state.error || error} notice={notice} onClose={() => { setError(null); setNotice(''); }} />
      <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
        <Card title="Register agent">
          <form className="space-y-3" onSubmit={createAgent}>
            <Field label="Name"><input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={120} /></Field>
            <Field label="Slug" hint="Lower-case letters, numbers and hyphens."><input className={inputClass} value={slug} onChange={(event) => setSlug(event.target.value)} maxLength={63} /></Field>
            <Field label="Division">
              <select className={inputClass} value={division} onChange={(event) => setDivision(event.target.value)}>
                <option value="genesis">genesis</option>
                <option value="aegis">aegis</option>
              </select>
            </Field>
            <Field label="Role"><input className={inputClass} value={role} onChange={(event) => setRole(event.target.value)} maxLength={120} /></Field>
            <Field label="Capabilities" hint="One per line or comma separated."><textarea className={`${inputClass} min-h-20`} value={capabilitiesText} onChange={(event) => setCapabilitiesText(event.target.value)} /></Field>
            <Button type="submit" disabled={busy} className="w-full">Register agent</Button>
          </form>
        </Card>
        <Card title="Workspace agents">
          {state.loading && !state.data ? <Loading /> : agents.length === 0 ? <Empty>No agents registered.</Empty> : (
            <ul className="space-y-3">
              {agents.map((agent) => (
                <AgentRow key={agent.id} agent={agent} api={api} base={base} busy={busy} run={run} />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

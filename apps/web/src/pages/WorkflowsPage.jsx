import { useEffect, useState } from 'react';
import { useAsyncData } from '../lib/useAsyncData.js';
import { formatDate } from '../lib/format.js';
import { Alert, Button, Card, Empty, Field, Loading, PageHeader, StatusBadge, inputClass } from '../components/ui.jsx';

export default function WorkflowsPage({ api, workspace }) {
  const base = api.wsPath(workspace.id, '');
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [division, setDivision] = useState('genesis');
  const [planByWorkflow, setPlanByWorkflow] = useState({});

  const listState = useAsyncData(async () => {
    const res = await api.request('GET', `${base}/workflows`);
    return res.workflows;
  }, [api, workspace.id]);

  const detailState = useAsyncData(async () => {
    if (!selectedId) return null;
    const res = await api.request('GET', `${base}/workflows/${selectedId}`);
    return res.workflow;
  }, [api, workspace.id, selectedId]);

  const workflows = listState.data || [];
  const detail = detailState.data;

  useEffect(() => {
    if (!selectedId && workflows.length > 0) setSelectedId(workflows[0].id);
  }, [workflows, selectedId]);

  async function run(fn, message) {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      await fn();
      setNotice(message);
      await Promise.all([listState.reload(), detailState.reload()]);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  function createWorkflow(event) {
    event.preventDefault();
    if (!title.trim() || !objective.trim()) {
      setError('Enter a title and objective.');
      return;
    }
    run(async () => {
      const res = await api.request('POST', `${base}/workflows`, {
        body: { title: title.trim(), objective: objective.trim(), division },
      });
      setTitle('');
      setObjective('');
      setSelectedId(res.workflow.id);
    }, 'Workflow draft created.');
  }

  function planWorkflow(event) {
    event.preventDefault();
    const raw = (planByWorkflow[selectedId] || '').trim();
    const body = { requireApproval: true };
    if (raw) {
      const tasks = raw.split('\n').map((line) => line.trim()).filter(Boolean).map((line, index) => {
        const [key, capability, ...titleParts] = line.split('|').map((part) => part.trim());
        if (!key || !capability) throw new Error('Use key|capability|title for each custom task line.');
        return {
          key,
          capability,
          title: titleParts.join('|') || title || key,
          objective,
          dependsOn: index === 0 ? [] : [raw.split('\n')[0].split('|')[0].trim()],
        };
      });
      body.tasks = tasks;
    }
    run(async () => {
      await api.request('POST', `${base}/workflows/${selectedId}/plan`, { body });
    }, 'Workflow planned. Review and approve its plan gate in the list or workflow detail.');
  }

  const pending = (detail?.approvals || []).filter((approval) => approval.status === 'PENDING');

  return (
    <div>
      <PageHeader title="Workflows" description="Create workflows, use the division template or add custom tasks, inspect tasks and decide plan gates.">
        <Button variant="secondary" onClick={() => { listState.reload(); detailState.reload(); }} disabled={busy}>Refresh</Button>
      </PageHeader>
      <Alert error={listState.error || detailState.error || error} notice={notice} onClose={() => { setError(null); setNotice(''); }} />
      <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
        <div className="space-y-6">
          <Card title="New workflow">
            <form className="space-y-3" onSubmit={createWorkflow}>
              <Field label="Title"><input className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} /></Field>
              <Field label="Objective"><textarea className={`${inputClass} min-h-24`} value={objective} onChange={(event) => setObjective(event.target.value)} maxLength={4000} /></Field>
              <Field label="Division">
                <select className={inputClass} value={division} onChange={(event) => setDivision(event.target.value)}>
                  <option value="genesis">genesis</option>
                  <option value="aegis">aegis</option>
                </select>
              </Field>
              <Button type="submit" disabled={busy} className="w-full">Create workflow draft</Button>
            </form>
          </Card>
          <Card title="Workflow list">
            {listState.loading && workflows.length === 0 ? <Loading /> : workflows.length === 0 ? <Empty>No workflows yet.</Empty> : (
              <ul className="space-y-2">
                {workflows.map((workflow) => (
                  <li key={workflow.id}>
                    <button
                      type="button"
                      className={`w-full rounded-xl border p-3 text-left text-sm ${selectedId === workflow.id ? 'border-slate-900 bg-slate-50' : 'border-slate-200 bg-white hover:border-slate-400'}`}
                      onClick={() => { setSelectedId(workflow.id); setError(null); setNotice(''); }}
                    >
                      <span className="block font-semibold text-slate-900">{workflow.title}</span>
                      <span className="mt-1 block text-xs text-slate-500">{workflow.division} · <StatusBadge value={workflow.status} /></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          {!detail ? <Empty>Select a workflow or create one.</Empty> : (
            <>
              <Card title={detail.title} subtitle={`${detail.division} · ${detail.objective}`} actions={<StatusBadge value={detail.status} />}>
                <dl className="grid gap-3 text-sm sm:grid-cols-3">
                  <div><dt className="text-slate-500">Created</dt><dd>{formatDate(detail.createdAt)}</dd></div>
                  <div><dt className="text-slate-500">Tasks</dt><dd>{(detail.tasks || []).length}</dd></div>
                  <div><dt className="text-slate-500">Correlation id</dt><dd className="break-all font-mono text-xs">{detail.correlationId}</dd></div>
                </dl>
                {detail.error && <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2 text-sm text-rose-900">{detail.error.code}</p>}
                {!['CANCELLED', 'COMPLETED', 'FAILED'].includes(detail.status) && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {detail.status === 'DRAFT' && <Button disabled={busy} onClick={() => run(() => api.request('POST', `${base}/workflows/${selectedId}/plan`, { body: {} }), 'Template plan created.')}>Plan template</Button>}
                    {detail.status === 'PLANNED' && <Button disabled={busy} onClick={() => run(() => api.request('POST', `${base}/workflows/${selectedId}/start`, { body: {} }), 'Workflow started.')}>Start</Button>}
                    {detail.status === 'RUNNING' && <Button variant="secondary" disabled={busy} onClick={() => run(() => api.request('POST', `${base}/workflows/${selectedId}/pause`, { body: {} }), 'Workflow paused.')}>Pause</Button>}
                    {detail.status === 'PAUSED' && <Button disabled={busy} onClick={() => run(() => api.request('POST', `${base}/workflows/${selectedId}/resume`, { body: {} }), 'Workflow resumed.')}>Resume</Button>}
                    <Button variant="danger" disabled={busy} onClick={() => run(() => api.request('POST', `${base}/workflows/${selectedId}/cancel`, { body: {} }), 'Workflow cancelled.')}>Cancel</Button>
                  </div>
                )}
              </Card>
              {detail.status === 'DRAFT' && (
                <Card title="Custom plan" subtitle="Optional. Leave empty to use the division template. One task per line: key|capability|title">
                  <form className="space-y-3" onSubmit={planWorkflow}>
                    <textarea
                      className={`${inputClass} min-h-28 font-mono text-xs`}
                      value={planByWorkflow[selectedId] || ''}
                      onChange={(event) => setPlanByWorkflow((current) => ({ ...current, [selectedId]: event.target.value }))}
                      placeholder="requirements|project.planning|Requirements and plan"
                    />
                    <Button type="submit" disabled={busy}>Plan custom tasks</Button>
                  </form>
                </Card>
              )}
              {detail.approvals?.length > 0 && (
                <Card title="Approval gates">
                  <div className="space-y-2">
                    {detail.approvals.map((approval) => (
                      <div key={approval.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                        <div>
                          <p className="font-semibold">{approval.gate}</p>
                          <p className="text-xs text-slate-500">{approval.status}</p>
                        </div>
                        {approval.status === 'PENDING' && (
                          <div className="flex gap-2">
                            <Button disabled={busy} onClick={() => run(() => api.request('POST', `${base}/workflows/${selectedId}/approvals/${approval.id}/decision`, { body: { decision: 'approved' } }), 'Plan approved.')}>Approve</Button>
                            <Button variant="danger" disabled={busy} onClick={() => run(() => api.request('POST', `${base}/workflows/${selectedId}/approvals/${approval.id}/decision`, { body: { decision: 'rejected' } }), 'Plan rejected.')}>Reject</Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {pending.length === 0 && <p className="mt-2 text-xs text-slate-500">No pending gates.</p>}
                </Card>
              )}
              <Card title="Tasks">
                {(detail.tasks || []).length === 0 ? <Empty>No tasks yet.</Empty> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="text-xs uppercase text-slate-500">
                        <tr><th className="py-2 pr-3">Key</th><th className="py-2 pr-3">Title</th><th className="py-2 pr-3">Capability</th><th className="py-2 pr-3">Status</th><th className="py-2">Depends on</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detail.tasks.map((task) => (
                          <tr key={task.id}>
                            <td className="py-2 pr-3 font-mono text-xs">{task.taskKey}</td>
                            <td className="py-2 pr-3">{task.title}</td>
                            <td className="py-2 pr-3 text-xs text-slate-500">{task.capability}</td>
                            <td className="py-2 pr-3"><StatusBadge value={task.status} /></td>
                            <td className="py-2 text-xs text-slate-500">{(task.dependsOn || []).join(', ') || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

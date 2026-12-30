import { useEffect, useState } from 'react';
import { useAsyncData } from '../lib/useAsyncData.js';
import { formatDate, splitList } from '../lib/format.js';
import { Alert, Button, Card, Empty, Field, Loading, PageHeader, StatusBadge, inputClass } from '../components/ui.jsx';

function ApprovalCard({ approval, onDecision, busy }) {
  const [note, setNote] = useState('');
  const pending = approval.status === 'PENDING';
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-slate-900">{approval.gate}</p>
          <p className="text-xs text-slate-500">Requested {formatDate(approval.createdAt)}</p>
        </div>
        <StatusBadge value={approval.status} />
      </div>
      {approval.scope && Object.keys(approval.scope).length > 0 && (
        <pre className="mt-3 max-h-40 overflow-auto rounded-lg bg-white p-2 text-xs text-slate-600">
          {JSON.stringify(approval.scope, null, 2)}
        </pre>
      )}
      {approval.decisionNote && <p className="mt-2 text-sm text-slate-700">Note: {approval.decisionNote}</p>}
      {pending && (
        <div className="mt-3 space-y-2">
          <input
            className={inputClass}
            placeholder="Optional decision note"
            maxLength={1000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => onDecision(approval.id, 'approved', note)}>Approve</Button>
            <Button variant="danger" disabled={busy} onClick={() => onDecision(approval.id, 'rejected', note)}>Reject</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CommandCenterPage({ api, workspace }) {
  const base = api.wsPath(workspace.id, '');
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [divisionMode, setDivisionMode] = useState('auto');
  const [handoffTarget, setHandoffTarget] = useState('');
  const [handoffScope, setHandoffScope] = useState('');
  const [artifactRefs, setArtifactRefs] = useState('');
  const [investigationId, setInvestigationId] = useState('');

  const commandsState = useAsyncData(async () => {
    const res = await api.request('GET', `${base}/commands`);
    return res.commands;
  }, [api, workspace.id]);

  const detailState = useAsyncData(async () => {
    if (!selectedId) return null;
    const res = await api.request('GET', `${base}/commands/${selectedId}`);
    return res.command;
  }, [api, workspace.id, selectedId]);

  const commands = commandsState.data || [];
  const detail = detailState.data;

  useEffect(() => {
    if (!selectedId && commands.length > 0) setSelectedId(commands[0].id);
  }, [commands, selectedId]);

  function flash(message) {
    setNotice(message);
    setError(null);
  }

  async function refreshAll() {
    await Promise.all([commandsState.reload(), detailState.reload()]);
  }

  async function createCommand(event) {
    event.preventDefault();
    setError(null);
    setNotice('');
    if (!title.trim() || !objective.trim()) {
      setError('Enter a title and an objective.');
      return;
    }
    const body = { title: title.trim(), objective: objective.trim() };
    if (divisionMode === 'genesis') body.divisions = ['genesis'];
    if (divisionMode === 'aegis') body.divisions = ['aegis'];
    if (divisionMode === 'both') body.divisions = ['genesis', 'aegis'];
    setBusy(true);
    try {
      const res = await api.request('POST', `${base}/commands`, { body });
      setTitle('');
      setObjective('');
      setSelectedId(res.command.id);
      flash('Command created. Review the classified divisions, then plan it.');
      await commandsState.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function planCommand(event) {
    event.preventDefault();
    setError(null);
    setNotice('');
    const divisions = detail?.classification?.divisions || [];
    const body = {};
    if (divisions.includes('aegis')) {
      if (!handoffTarget.trim() || !handoffScope.trim()) {
        setError('AEGIS commands need a handoff target and scope.');
        return;
      }
      body.handoff = {
        target: handoffTarget.trim(),
        scope: handoffScope.trim(),
        artifactRefs: splitList(artifactRefs),
      };
      if (investigationId.trim()) body.handoff.investigationId = investigationId.trim();
    }
    setBusy(true);
    try {
      await api.request('POST', `${base}/commands/${selectedId}/plan`, { body });
      flash('Plan created. Approve every gate before any workflow starts.');
      await refreshAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function decide(approvalId, decision, note) {
    setError(null);
    setNotice('');
    setBusy(true);
    try {
      const body = { decision };
      if (note.trim()) body.note = note.trim();
      await api.request('POST', `${base}/commands/${selectedId}/approvals/${approvalId}/decision`, { body });
      flash(decision === 'approved' ? 'Approval recorded.' : 'Rejection recorded. The command is cancelled.');
      await refreshAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const divisions = detail?.classification?.divisions || [];

  return (
    <div>
      <PageHeader title="Command Center" description="Classify an objective, plan division workflows, approve every gate and follow the consolidated result.">
        <Button variant="secondary" onClick={refreshAll} disabled={busy || commandsState.loading || detailState.loading}>Refresh</Button>
      </PageHeader>
      <Alert error={error} notice={notice} onClose={() => { setError(null); setNotice(''); }} />

      <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
        <div className="space-y-6">
          <Card title="New command" subtitle="Leave divisions on Auto to let the classifier decide.">
            <form className="space-y-3" onSubmit={createCommand}>
              <Field label="Title">
                <input className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} />
              </Field>
              <Field label="Objective">
                <textarea className={`${inputClass} min-h-24`} value={objective} onChange={(event) => setObjective(event.target.value)} maxLength={4000} />
              </Field>
              <Field label="Divisions">
                <select className={inputClass} value={divisionMode} onChange={(event) => setDivisionMode(event.target.value)}>
                  <option value="auto">Auto classify</option>
                  <option value="genesis">GENESIS only</option>
                  <option value="aegis">AEGIS only</option>
                  <option value="both">GENESIS + AEGIS</option>
                </select>
              </Field>
              <Button type="submit" disabled={busy} className="w-full">{busy ? 'Working…' : 'Create command'}</Button>
            </form>
          </Card>

          <Card title="Commands" subtitle="Only commands your role can read.">
            {commandsState.loading && commands.length === 0 ? (
              <Loading />
            ) : commands.length === 0 ? (
              <Empty>No commands yet.</Empty>
            ) : (
              <ul className="space-y-2">
                {commands.map((command) => (
                  <li key={command.id}>
                    <button
                      type="button"
                      onClick={() => { setSelectedId(command.id); setError(null); setNotice(''); }}
                      className={`w-full rounded-xl border p-3 text-left text-sm ${selectedId === command.id ? 'border-slate-900 bg-slate-50' : 'border-slate-200 bg-white hover:border-slate-400'}`}
                    >
                      <span className="block font-semibold text-slate-900">{command.title}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <StatusBadge value={command.status} />
                        <span>{(command.classification?.divisions || []).join(' + ') || 'unclassified'}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          {detailState.loading && !detail ? (
            <Loading label="Loading command…" />
          ) : !detail ? (
            <Empty>Select a command or create one.</Empty>
          ) : (
            <>
              <Card
                title={detail.title}
                subtitle={`Objective: ${detail.objective}`}
                actions={<StatusBadge value={detail.status} />}
              >
                <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <div><dt className="text-slate-500">Divisions</dt><dd className="font-semibold">{divisions.join(' + ') || '—'}</dd></div>
                  <div><dt className="text-slate-500">Classification source</dt><dd className="font-semibold">{detail.classification?.source || '—'}</dd></div>
                  <div><dt className="text-slate-500">Created</dt><dd className="font-semibold">{formatDate(detail.createdAt)}</dd></div>
                  <div><dt className="text-slate-500">Correlation id</dt><dd className="break-all font-mono text-xs">{detail.correlationId}</dd></div>
                  <div><dt className="text-slate-500">Started</dt><dd className="font-semibold">{formatDate(detail.startedAt)}</dd></div>
                  <div><dt className="text-slate-500">Finished</dt><dd className="font-semibold">{formatDate(detail.finishedAt)}</dd></div>
                </dl>
                {detail.error && (
                  <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
                    Error: {detail.error.code}
                  </p>
                )}
              </Card>

              {detail.status === 'DRAFT' && (
                <Card title="Plan command" subtitle="Planning creates one workflow per division. Nothing starts before approval.">
                  <form className="space-y-4" onSubmit={planCommand}>
                    {divisions.includes('aegis') && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                        <h3 className="font-semibold text-amber-950">AEGIS handoff</h3>
                        <p className="mt-1 text-xs text-amber-900">
                          AEGIS receives only this target, scope, artifact references and optional linked investigation.
                          Never put evidence content or secrets here.
                        </p>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <Field label="Target" hint="1 to 300 characters.">
                            <input className={inputClass} value={handoffTarget} onChange={(event) => setHandoffTarget(event.target.value)} maxLength={300} />
                          </Field>
                          <Field label="Investigation id (optional)" hint="UUID of an ACTIVE, ready AEGIS investigation.">
                            <input className={inputClass} value={investigationId} onChange={(event) => setInvestigationId(event.target.value)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />
                          </Field>
                        </div>
                        <Field label="Scope" hint="1 to 1000 characters.">
                          <textarea className={`${inputClass} mt-3 min-h-20`} value={handoffScope} onChange={(event) => setHandoffScope(event.target.value)} maxLength={1000} />
                        </Field>
                        <Field label="Artifact references (optional)" hint="One per line, up to 20 items.">
                          <textarea className={`${inputClass} mt-3 min-h-20`} value={artifactRefs} onChange={(event) => setArtifactRefs(event.target.value)} />
                        </Field>
                      </div>
                    )}
                    <Button type="submit" disabled={busy}>{busy ? 'Planning…' : 'Plan command'}</Button>
                  </form>
                </Card>
              )}

              {detail.approvals?.length > 0 && (
                <Card title="Approval gates" subtitle="A decision is final. All gates must pass before workflows start.">
                  <div className="space-y-3">
                    {detail.approvals.map((approval) => (
                      <ApprovalCard key={approval.id} approval={approval} onDecision={decide} busy={busy} />
                    ))}
                  </div>
                </Card>
              )}

              <Card title="Linked workflows" subtitle="Division workflows created by this command.">
                {detail.workflows?.length === 0 ? (
                  <Empty>Plan the command to create workflows.</Empty>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="text-xs uppercase text-slate-500">
                        <tr><th className="py-2 pr-3">Division</th><th className="py-2 pr-3">Title</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Error</th><th className="py-2">Created</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(detail.workflows || []).map((workflow) => (
                          <tr key={workflow.id}>
                            <td className="py-2 pr-3 uppercase">{workflow.division}</td>
                            <td className="py-2 pr-3">{workflow.title}</td>
                            <td className="py-2 pr-3"><StatusBadge value={workflow.status} /></td>
                            <td className="py-2 pr-3 text-xs text-rose-700">{workflow.error?.code || '—'}</td>
                            <td className="py-2 text-xs text-slate-500">{formatDate(workflow.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              <Card title="Consolidated results" subtitle="Succeeded task summaries from readable linked workflows.">
                {detail.results?.length === 0 ? (
                  <Empty>No task summaries yet.</Empty>
                ) : (
                  <ul className="space-y-3">
                    {(detail.results || []).map((result, index) => (
                      <li key={`${result.workflowId}-${result.taskKey}-${index}`} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <p className="text-xs font-semibold uppercase text-slate-500">{result.division} · {result.taskKey}</p>
                        <p className="font-medium text-slate-900">{result.title}</p>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{result.summary}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

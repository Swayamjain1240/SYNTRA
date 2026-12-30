import { useState } from 'react';
import { useAsyncData } from '../lib/useAsyncData.js';
import { formatDate, formatNumber, isUuid } from '../lib/format.js';
import { Alert, Button, Card, Empty, Field, Loading, PageHeader, StatusBadge, SummaryCard, inputClass } from '../components/ui.jsx';

export default function MonitoringPage({ api, workspace }) {
  const base = api.wsPath(workspace.id, '');
  const [correlationId, setCorrelationId] = useState('');
  const [trace, setTrace] = useState(null);
  const [traceError, setTraceError] = useState(null);
  const [traceBusy, setTraceBusy] = useState(false);

  const state = useAsyncData(async () => {
    const [overviewRes, auditRes, agentsRes] = await Promise.all([
      api.request('GET', `${base}/observability/overview`),
      api.request('GET', `${base}/observability/audit${api.query({ limit: 50 })}`),
      api.request('GET', `${base}/agents`),
    ]);
    return {
      overview: overviewRes.overview,
      events: auditRes.events,
      agents: agentsRes.agents,
    };
  }, [api, workspace.id]);

  const overview = state.data?.overview;
  const events = state.data?.events || [];
  const agents = state.data?.agents || [];

  async function loadTrace(event) {
    event.preventDefault();
    setTraceError(null);
    setTrace(null);
    if (!isUuid(correlationId.trim()) && !/^[A-Za-z0-9._:-]{1,120}$/.test(correlationId.trim())) {
      setTraceError('Enter a correlation id.');
      return;
    }
    setTraceBusy(true);
    try {
      const res = await api.request('GET', `${base}/observability/traces/${encodeURIComponent(correlationId.trim())}`);
      setTrace(res.trace);
    } catch (err) {
      setTraceError(err);
    } finally {
      setTraceBusy(false);
    }
  }

  return (
    <div>
      <PageHeader title="Monitoring and observability" description="Workflow, task, queue, agent, audit and trace views from persisted state. Process counters reset when the API restarts.">
        <Button variant="secondary" onClick={state.reload} disabled={state.loading}>Refresh</Button>
      </PageHeader>
      <Alert error={state.error} />
      {state.loading && !overview ? (
        <Loading />
      ) : !overview ? (
        <Empty>No observability data.</Empty>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard label="Workflows" value={formatNumber(overview.workflows.total)} detail={`${overview.workflows.active} running`} />
            <SummaryCard label="Tasks" value={formatNumber(overview.tasks.total)} detail={`${overview.tasks.retried} retried`} />
            <SummaryCard label="Queue pending / running" value={`${overview.queue.pending} / ${overview.queue.running}`} detail={`${overview.queue.deadLetter} dead letter, ${overview.queue.staleLeases} stale leases`} />
            <SummaryCard label="Runs failed / timed out" value={`${overview.runs.failed} / ${overview.runs.timedOut}`} detail={`${overview.runs.total} total runs`} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard label="Commands" value={formatNumber(overview.commands.total)} detail={`${overview.approvals.pendingCommand} waiting approval`} />
            <SummaryCard label="Pending approvals" value={formatNumber(overview.approvals.pendingTotal)} detail={`${overview.approvals.pendingWorkflow} workflow gates`} />
            <SummaryCard label="API requests" value={formatNumber(overview.api?.requests ?? 0)} detail={`${formatNumber(overview.api?.errors ?? 0)} errors, avg ${Math.round(overview.api?.avgLatencyMs ?? 0)} ms`} />
            <SummaryCard label="Unread inbox" value={formatNumber(overview.notifications.unread)} detail={`Scanned ${formatDate(overview.generatedAt)}`} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Recent workflows" subtitle="Latest readable workflows.">
              {overview.workflows.recent.length === 0 ? <Empty>No workflows.</Empty> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs uppercase text-slate-500"><tr><th className="py-2 pr-3">Division</th><th className="py-2 pr-3">Title</th><th className="py-2 pr-3">Status</th><th className="py-2">Error</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {overview.workflows.recent.map((workflow) => (
                        <tr key={workflow.id}>
                          <td className="py-2 pr-3 uppercase">{workflow.division}</td>
                          <td className="py-2 pr-3">{workflow.title}</td>
                          <td className="py-2 pr-3"><StatusBadge value={workflow.status} /></td>
                          <td className="py-2 text-xs text-rose-700">{workflow.errorCode || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card title="Recent run failures" subtitle="Failed or timed-out agent runs.">
              {overview.runs.recentFailures.length === 0 ? <Empty>No recent failures.</Empty> : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {overview.runs.recentFailures.map((run) => (
                    <li key={run.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>
                        <span className="font-medium text-slate-900">{run.errorCode || 'unknown_error'}</span>
                        <span className="ml-2 text-xs uppercase text-slate-500">{run.division}</span>
                      </span>
                      <span className="text-xs text-slate-500">{formatDate(run.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card title="Pending approvals" subtitle="Workflow plan gates and command gates that wait for a person.">
            {overview.approvals.items.length === 0 ? <Empty>No pending approvals.</Empty> : (
              <ul className="divide-y divide-slate-100 text-sm">
                {overview.approvals.items.map((item) => (
                  <li key={`${item.type}-${item.workflowId || item.commandId}-${item.gate}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span className="font-medium text-slate-900">{item.title}</span>
                      <span className="ml-2 text-xs uppercase text-slate-500">{item.type} · {item.gate}</span>
                    </span>
                    <span className="text-xs text-slate-500">{formatDate(item.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Agents" subtitle="Registered agents, roles and lifecycle states.">
            {agents.length === 0 ? <Empty>No agents registered.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500"><tr><th className="py-2 pr-3">Name</th><th className="py-2 pr-3">Division</th><th className="py-2 pr-3">Role</th><th className="py-2 pr-3">Lifecycle</th><th className="py-2">Version</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {agents.map((agent) => (
                      <tr key={agent.id}>
                        <td className="py-2 pr-3 font-medium">{agent.name}</td>
                        <td className="py-2 pr-3 uppercase">{agent.division}</td>
                        <td className="py-2 pr-3">{agent.role}</td>
                        <td className="py-2 pr-3"><StatusBadge value={agent.lifecycleState} /></td>
                        <td className="py-2">{agent.currentVersion?.version || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Trace lookup" subtitle="Follow one correlation id across workflows, tasks, runs, jobs and usage.">
            <form className="flex flex-wrap items-end gap-3" onSubmit={loadTrace}>
              <div className="min-w-64 flex-1">
                <Field label="Correlation id">
                  <input className={inputClass} value={correlationId} onChange={(event) => setCorrelationId(event.target.value)} placeholder="Paste a correlation id from a command or workflow" />
                </Field>
              </div>
              <Button type="submit" disabled={traceBusy}>{traceBusy ? 'Loading…' : 'Load trace'}</Button>
            </form>
            <div className="mt-3">
              <Alert error={traceError} onClose={() => setTraceError(null)} />
              {trace && (
                <div className="space-y-3">
                  <p className="text-sm text-slate-600">
                    Workflows {trace.workflows.length} · Tasks {trace.tasks.length} · Runs {trace.runs.length} · Jobs {trace.jobs.length} · Usage {trace.usage.length}
                  </p>
                  <pre className="max-h-96 overflow-auto rounded-xl bg-slate-950 p-3 text-xs text-slate-100">{JSON.stringify(trace, null, 2)}</pre>
                </div>
              )}
            </div>
          </Card>

          <Card title="Audit events" subtitle="Newest 50 readable events. Metadata holds safe IDs, counts and codes.">
            {events.length === 0 ? <Empty>No audit events.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500"><tr><th className="py-2 pr-3">Time</th><th className="py-2 pr-3">Action</th><th className="py-2 pr-3">Division</th><th className="py-2 pr-3">Outcome</th><th className="py-2">Resource</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {events.map((event) => (
                      <tr key={event.id}>
                        <td className="py-2 pr-3 text-xs text-slate-500">{formatDate(event.createdAt)}</td>
                        <td className="py-2 pr-3 font-mono text-xs">{event.action}</td>
                        <td className="py-2 pr-3 uppercase">{event.division}</td>
                        <td className="py-2 pr-3"><StatusBadge value={event.outcome} /></td>
                        <td className="py-2 text-xs">{event.resourceType} {event.resourceId ? `· ${event.resourceId}` : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

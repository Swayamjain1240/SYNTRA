import { useAsyncData } from '../lib/useAsyncData.js';
import { formatDate, formatNumber, formatUsd } from '../lib/format.js';
import { Alert, Card, Empty, Loading, PageHeader, StatusBadge, SummaryCard } from '../components/ui.jsx';

export default function UsagePage({ api, workspace }) {
  const base = api.wsPath(workspace.id, '');
  const state = useAsyncData(async () => {
    const res = await api.request('GET', `${base}/usage${api.query({ limit: 100 })}`);
    return res.usage;
  }, [api, workspace.id]);
  const usage = state.data;

  return (
    <div>
      <PageHeader title="Usage" description="Append-only model usage ledger, UTC-day request quota and per-workflow cost budget. Model provider calls stay off by default in this local baseline.">
        <button type="button" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-100" onClick={state.reload} disabled={state.loading}>Refresh</button>
      </PageHeader>
      <Alert error={state.error} />
      {state.loading && !usage ? (
        <Loading />
      ) : !usage ? (
        <Empty>No usage data.</Empty>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard label="Requests" value={formatNumber(usage.summary.requests)} detail={`${usage.summary.okRequests} ok, ${usage.summary.failedRequests} failed, ${usage.summary.deniedRequests} denied`} />
            <SummaryCard label="Total tokens" value={formatNumber(usage.summary.totalTokens)} detail={`${formatNumber(usage.summary.promptTokens)} prompt, ${formatNumber(usage.summary.completionTokens)} completion`} />
            <SummaryCard label="Estimated cost" value={formatUsd(usage.summary.estimatedCostUsd)} detail="Ledger estimate" />
            <SummaryCard label="Workspace quota" value={`${usage.quota.workspace.used} / ${usage.quota.workspace.limit}`} detail={`${usage.quota.workspace.status} · ${usage.quota.window}`} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="By model">
              {usage.byModel.length === 0 ? <Empty>No model usage rows.</Empty> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs uppercase text-slate-500"><tr><th className="py-2 pr-3">Provider</th><th className="py-2 pr-3">Model</th><th className="py-2 pr-3">Requests</th><th className="py-2 pr-3">Tokens</th><th className="py-2">Cost</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {usage.byModel.map((row) => (
                        <tr key={`${row.provider}-${row.model}`}>
                          <td className="py-2 pr-3">{row.provider}</td>
                          <td className="py-2 pr-3">{row.model}</td>
                          <td className="py-2 pr-3">{formatNumber(row.requests)}</td>
                          <td className="py-2 pr-3">{formatNumber(row.totalTokens)}</td>
                          <td className="py-2">{formatUsd(row.estimatedCostUsd)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
            <Card title="By workflow">
              {usage.byWorkflow.length === 0 ? <Empty>No workflow usage rows.</Empty> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs uppercase text-slate-500"><tr><th className="py-2 pr-3">Workflow id</th><th className="py-2 pr-3">Requests</th><th className="py-2 pr-3">Tokens</th><th className="py-2">Cost</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {usage.byWorkflow.map((row) => (
                        <tr key={row.workflowId}>
                          <td className="break-all py-2 pr-3 font-mono text-xs">{row.workflowId}</td>
                          <td className="py-2 pr-3">{formatNumber(row.requests)}</td>
                          <td className="py-2 pr-3">{formatNumber(row.totalTokens)}</td>
                          <td className="py-2">{formatUsd(row.estimatedCostUsd)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <Card title="Recent ledger rows">
            {usage.recent.length === 0 ? <Empty>No recent usage rows.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500"><tr><th className="py-2 pr-3">Time</th><th className="py-2 pr-3">Provider / model / tags</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Tokens</th><th className="py-2 pr-3">Latency</th><th className="py-2">Cost</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {usage.recent.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2 pr-3 text-xs text-slate-500">{formatDate(row.createdAt)}</td>
                        <td className="py-2 pr-3"><div>{row.provider} / {row.model}{row.fallbackUsed ? ' (fallback)' : ''}</div><div className="text-xs text-slate-500">prompt {row.promptVersion || 'legacy'} · served {row.modelVersion || row.model}</div></td>
                        <td className="py-2 pr-3"><StatusBadge value={row.status} /></td>
                        <td className="py-2 pr-3">{formatNumber(row.totalTokens)}</td>
                        <td className="py-2 pr-3">{formatNumber(row.latencyMs)} ms</td>
                        <td className="py-2">{formatUsd(row.estimatedCostUsd)}</td>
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

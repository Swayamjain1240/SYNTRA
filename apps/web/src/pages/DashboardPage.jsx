import { useAsyncData } from '../lib/useAsyncData.js';
import { workspaceHash } from '../lib/routes.js';
import { formatDate, formatNumber, formatUsd } from '../lib/format.js';
import { Alert, Card, Empty, Loading, PageHeader, StatusBadge, SummaryCard } from '../components/ui.jsx';

export default function DashboardPage({ api, workspace }) {
  const base = api.wsPath(workspace.id, '');
  const { data, error, loading, reload } = useAsyncData(async () => {
    const [overviewRes, inbox] = await Promise.all([
      api.request('GET', `${base}/observability/overview`),
      api.request('GET', `${base}/notifications${api.query({ limit: 5 })}`),
    ]);
    return { overview: overviewRes.overview, inbox };
  }, [api, workspace.id]);

  const overview = data?.overview;
  const inbox = data?.inbox;

  return (
    <div>
      <PageHeader title="Dashboard" description={`Workspace overview for ${workspace.name}. Data comes from persisted API state.`}>
        <button type="button" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-100" onClick={reload} disabled={loading}>
          Refresh
        </button>
      </PageHeader>
      <Alert error={error} />
      {loading && !overview ? (
        <Loading />
      ) : !overview ? (
        <Empty>No overview data.</Empty>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard label="Active workflows" value={formatNumber(overview.workflows.active)} detail={`${formatNumber(overview.workflows.total)} total`} />
            <SummaryCard label="Pending approvals" value={formatNumber(overview.approvals.pendingTotal)} detail={`${overview.approvals.pendingWorkflow} workflow, ${overview.approvals.pendingCommand} command`} />
            <SummaryCard label="Unread notifications" value={formatNumber(overview.notifications.unread)} detail="Caller-owned inbox" />
            <SummaryCard
              label="LLM requests today"
              value={formatNumber(overview.usage?.summary?.requests ?? 0)}
              detail={overview.usage ? `Quota: ${overview.usage.quota.workspace.status}` : 'Usage summary unavailable'}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Command Center', 'Create, plan, approve and follow combined or single-division commands.', 'commands'],
              ['GENESIS', 'Projects, requirements, designs and planning.', 'genesis'],
              ['AEGIS', 'Investigations, scope, authorization, evidence and report.', 'aegis'],
              ['Monitoring', 'Workflows, queue, audit and traces.', 'monitoring'],
            ].map(([title, text, view]) => (
              <a key={view} href={workspaceHash(workspace.id, view)} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-slate-400">
                <h2 className="font-semibold text-slate-900">{title}</h2>
                <p className="mt-1 text-sm text-slate-600">{text}</p>
                <span className="mt-3 inline-block text-sm font-semibold text-slate-900">Open →</span>
              </a>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Recent workflows" subtitle="Latest readable workflows.">
              {overview.workflows.recent.length === 0 ? (
                <Empty>No workflows yet.</Empty>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {overview.workflows.recent.map((workflow) => (
                    <li key={workflow.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <span>
                        <span className="font-medium text-slate-900">{workflow.title}</span>
                        <span className="ml-2 text-xs uppercase text-slate-500">{workflow.division}</span>
                      </span>
                      <StatusBadge value={workflow.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Approval waits" subtitle="Items that stop a plan or workflow.">
              {overview.approvals.items.length === 0 ? (
                <Empty>No pending approvals.</Empty>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {overview.approvals.items.map((item) => (
                    <li key={`${item.type}-${item.workflowId || item.commandId}-${item.gate}`} className="py-2 text-sm">
                      <span className="font-medium text-slate-900">{item.title}</span>
                      <span className="ml-2 text-xs uppercase text-slate-500">{item.type} · {item.gate}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Latest notifications" actions={<a className="text-sm font-semibold underline" href={workspaceHash(workspace.id, 'notifications')}>Open inbox</a>}>
              {!inbox || inbox.notifications.length === 0 ? (
                <Empty>No notifications.</Empty>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {inbox.notifications.slice(0, 5).map((item) => (
                    <li key={item.id} className="py-2 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900">{item.title}</span>
                        <StatusBadge value={item.severity} />
                      </div>
                      <p className="text-xs text-slate-500">{formatDate(item.createdAt)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Usage snapshot" actions={<a className="text-sm font-semibold underline" href={workspaceHash(workspace.id, 'usage')}>Open usage</a>}>
              {overview.usage ? (
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-slate-500">Total tokens</dt><dd className="font-semibold">{formatNumber(overview.usage.summary.totalTokens)}</dd></div>
                  <div><dt className="text-slate-500">Estimated cost</dt><dd className="font-semibold">{formatUsd(overview.usage.summary.estimatedCostUsd)}</dd></div>
                  <div><dt className="text-slate-500">Workspace quota</dt><dd className="font-semibold">{overview.usage.quota.workspace.used} / {overview.usage.quota.workspace.limit}</dd></div>
                  <div><dt className="text-slate-500">Failed requests</dt><dd className="font-semibold">{formatNumber(overview.usage.summary.failedRequests)}</dd></div>
                </dl>
              ) : (
                <Empty>Usage summary is not available.</Empty>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

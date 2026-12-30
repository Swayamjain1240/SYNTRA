import { useState } from 'react';
import { useAsyncData } from '../lib/useAsyncData.js';
import { formatDate } from '../lib/format.js';
import { Alert, Button, Card, Empty, Loading, PageHeader, StatusBadge } from '../components/ui.jsx';

export default function NotificationsPage({ api, workspace }) {
  const base = api.wsPath(workspace.id, '');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const state = useAsyncData(async () => {
    return api.request('GET', `${base}/notifications${api.query({ limit: 100 })}`);
  }, [api, workspace.id]);

  const inbox = state.data;
  const notifications = inbox?.notifications || [];

  async function markRead(id) {
    setError(null);
    setBusy(true);
    try {
      await api.request('POST', `${base}/notifications/${id}/read`, { body: {} });
      await state.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function markAllRead() {
    setError(null);
    setBusy(true);
    try {
      await api.request('POST', `${base}/notifications/read-all`, { body: {} });
      await state.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader title="Notifications" description="Your in-app inbox for approval waits, workflow and command outcomes, and quota alerts. No email or webhook is sent.">
        <Button variant="secondary" disabled={busy || state.loading} onClick={state.reload}>Refresh</Button>
        <Button disabled={busy || !notifications.some((item) => !item.readAt)} onClick={markAllRead}>Mark all read</Button>
      </PageHeader>
      <Alert error={error || state.error} onClose={() => setError(null)} />
      {state.loading && !inbox ? (
        <Loading />
      ) : (
        <Card title={`Inbox · ${inbox?.unreadCount ?? 0} unread`} subtitle="Only you can see these rows.">
          {notifications.length === 0 ? (
            <Empty>No notifications.</Empty>
          ) : (
            <ul className="space-y-3">
              {notifications.map((item) => (
                <li key={item.id} className={`rounded-xl border p-4 ${item.readAt ? 'border-slate-200 bg-white' : 'border-slate-300 bg-slate-50'}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-slate-900">{item.title}</h3>
                        <StatusBadge value={item.severity} />
                        {!item.readAt && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-900">UNREAD</span>}
                      </div>
                      {item.body && <p className="mt-1 text-sm text-slate-700">{item.body}</p>}
                      <p className="mt-1 text-xs text-slate-500">{item.kind} · {formatDate(item.createdAt)}</p>
                    </div>
                    {!item.readAt && (
                      <Button variant="secondary" disabled={busy} onClick={() => markRead(item.id)}>Mark read</Button>
                    )}
                  </div>
                  {item.payload && Object.keys(item.payload).length > 0 && (
                    <details className="mt-2 text-xs text-slate-600">
                      <summary className="cursor-pointer font-semibold">Safe payload</summary>
                      <pre className="mt-1 overflow-auto rounded-lg bg-white p-2">{JSON.stringify(item.payload, null, 2)}</pre>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}

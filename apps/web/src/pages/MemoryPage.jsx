import { useState } from 'react';
import { useAsyncData } from '../lib/useAsyncData.js';
import { formatDate } from '../lib/format.js';
import { Alert, Button, Card, Empty, Field, Loading, PageHeader, inputClass } from '../components/ui.jsx';

const KINDS = ['fact', 'note', 'summary', 'reference'];

export default function MemoryPage({ api, workspace }) {
  const base = api.wsPath(workspace.id, '');
  const [division, setDivision] = useState('genesis');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState('');
  const [kind, setKind] = useState('fact');
  const [content, setContent] = useState('');

  const state = useAsyncData(async () => {
    const res = await api.request('GET', `${base}/memory${api.query({ division })}`);
    return res.memory;
  }, [api, workspace.id, division]);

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

  function createMemory(event) {
    event.preventDefault();
    if (!key.trim() || !content.trim()) {
      setError('Enter a key and content.');
      return;
    }
    run(async () => {
      await api.request('POST', `${base}/memory`, {
        body: { division, key: key.trim(), kind, content: content.trim() },
      });
      setKey('');
      setContent('');
    }, 'Memory record created.');
  }

  const records = state.data || [];

  return (
    <div>
      <PageHeader title="Memory" description="Bounded workspace and division memory. PostgreSQL keyword retrieval is active; Qdrant vector memory is still deferred.">
        <Button variant="secondary" onClick={state.reload} disabled={state.loading}>Refresh</Button>
      </PageHeader>
      <Alert error={state.error || error} notice={notice} onClose={() => { setError(null); setNotice(''); }} />
      <div className="grid gap-6 xl:grid-cols-[360px_1fr]">
        <Card title="Add memory">
          <form className="space-y-3" onSubmit={createMemory}>
            <Field label="Division">
              <select className={inputClass} value={division} onChange={(event) => setDivision(event.target.value)}>
                <option value="genesis">genesis</option>
                <option value="aegis">aegis</option>
              </select>
            </Field>
            <Field label="Key" hint="Lower-case letters, numbers, dots, dashes and underscores.">
              <input className={inputClass} value={key} onChange={(event) => setKey(event.target.value)} maxLength={80} />
            </Field>
            <Field label="Kind">
              <select className={inputClass} value={kind} onChange={(event) => setKind(event.target.value)}>
                {KINDS.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </Field>
            <Field label="Content" hint="Do not store secrets or real AEGIS evidence.">
              <textarea className={`${inputClass} min-h-24`} value={content} onChange={(event) => setContent(event.target.value)} maxLength={8000} />
            </Field>
            <Button type="submit" disabled={busy} className="w-full">Add memory</Button>
          </form>
        </Card>
        <Card title={`${division} memory`}>
          {state.loading && !state.data ? <Loading /> : records.length === 0 ? <Empty>No memory records in this division.</Empty> : (
            <ul className="space-y-3">
              {records.map((record) => (
                <li key={record.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-mono text-sm font-semibold text-slate-900">{record.key}</p>
                    <span className="text-xs text-slate-500">{record.kind} · {record.scope} · {formatDate(record.createdAt)}</span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{record.content}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

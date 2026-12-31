import { useState } from 'react';
import { useAsyncData } from '../lib/useAsyncData.js';
import { formatBytes, formatDate } from '../lib/format.js';
import { Alert, Card, Empty, Loading, PageHeader, inputClass } from '../components/ui.jsx';

const DIVISIONS = ['', 'genesis', 'aegis'];
const KINDS = ['', 'code', 'report', 'document', 'evidence_ref', 'other'];

function shortId(value) {
  return value ? `${String(value).slice(0, 8)}…` : '—';
}

export default function ArtifactsPage({ api, workspace }) {
  const base = api.wsPath(workspace.id, '');
  const [division, setDivision] = useState('');
  const [kind, setKind] = useState('');
  const [downloadError, setDownloadError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const state = useAsyncData(async () => {
    const res = await api.request(
      'GET',
      `${base}/artifacts${api.query({ division, kind, limit: 100 })}`,
    );
    return res.artifacts;
  }, [api, workspace.id, division, kind]);

  const artifacts = state.data || [];

  async function download(artifact) {
    setDownloadError(null);
    setBusyId(artifact.id);
    try {
      const res = await api.download(
        `${base}/artifacts/${encodeURIComponent(artifact.id)}/download`,
      );
      const url = URL.createObjectURL(res.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = res.filename || artifact.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadError(err);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <PageHeader
        title="Artifacts"
        description="Workspace artifacts from completed workflow tasks and workflow reports. Lists refresh every 5 seconds. Role and division rules apply."
      >
        <button
          type="button"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-100"
          onClick={state.reload}
          disabled={state.loading}
        >
          Refresh
        </button>
      </PageHeader>
      <Alert error={state.error || downloadError} />
      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-slate-700">
            Division
            <select
              className={`${inputClass} mt-1`}
              value={division}
              onChange={(event) => setDivision(event.target.value)}
            >
              {DIVISIONS.map((value) => (
                <option key={value || 'all'} value={value}>
                  {value || 'All readable divisions'}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Kind
            <select
              className={`${inputClass} mt-1`}
              value={kind}
              onChange={(event) => setKind(event.target.value)}
            >
              {KINDS.map((value) => (
                <option key={value || 'all'} value={value}>
                  {value || 'All kinds'}
                </option>
              ))}
            </select>
          </label>
        </div>
        {state.loading && !state.data ? (
          <Loading />
        ) : artifacts.length === 0 ? (
          <Empty>No artifacts in this view. Completed workflow tasks and reports appear here.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Division</th>
                  <th className="py-2 pr-3">Kind</th>
                  <th className="py-2 pr-3">Size</th>
                  <th className="py-2 pr-3">SHA-256</th>
                  <th className="py-2 pr-3">Workflow</th>
                  <th className="py-2 pr-3">Created</th>
                  <th className="py-2">File</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {artifacts.map((artifact) => (
                  <tr key={artifact.id}>
                    <td className="py-2 pr-3">
                      <div className="font-semibold text-slate-900">{artifact.title}</div>
                      <div className="text-xs text-slate-500">{artifact.filename} · {artifact.mediaType}</div>
                    </td>
                    <td className="py-2 pr-3">{artifact.division}</td>
                    <td className="py-2 pr-3">{artifact.kind}</td>
                    <td className="py-2 pr-3">{formatBytes(artifact.sizeBytes)}</td>
                    <td className="py-2 pr-3 font-mono text-xs" title={artifact.sha256}>
                      {artifact.sha256 ? `${artifact.sha256.slice(0, 12)}…` : '—'}
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs" title={artifact.workflowId || ''}>
                      {shortId(artifact.workflowId)}
                    </td>
                    <td className="py-2 pr-3 text-xs text-slate-500">{formatDate(artifact.createdAt)}</td>
                    <td className="py-2">
                      <button
                        type="button"
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50"
                        onClick={() => download(artifact)}
                        disabled={busyId === artifact.id}
                      >
                        {busyId === artifact.id ? 'Downloading…' : 'Download'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

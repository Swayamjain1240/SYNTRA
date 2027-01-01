import { useEffect, useState } from 'react';
import { useAsyncData } from '../lib/useAsyncData.js';
import { formatBytes, formatDate, splitList, toIsoFromLocal, toLocalInput } from '../lib/format.js';
import { fileToBase64, validateEvidenceFile } from '../lib/files.js';
import { Alert, Button, Card, Empty, Field, Loading, PageHeader, StatusBadge, inputClass } from '../components/ui.jsx';

const INCIDENT_TYPES = ['incident', 'forensic', 'threat_intel', 'vulnerability', 'identity', 'malware', 'compliance', 'other'];
const EVIDENCE_KINDS = ['log', 'telemetry', 'file', 'context', 'other'];

function checkLabel(key) {
  return {
    investigationActive: 'Investigation is ACTIVE',
    scopeDefined: 'Scope is defined',
    authorized: 'Authorization is granted',
    evidencePresent: 'At least one evidence item exists',
  }[key] || key;
}

function ListBlock({ title, items }) {
  if (!items || items.length === 0) return null;
  return (
    <div>
      <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
        {items.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}
      </ul>
    </div>
  );
}

export default function AegisPage({ api, workspace }) {
  const base = api.wsPath(workspace.id, '');
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [report, setReport] = useState(null);
  const [analyses, setAnalyses] = useState([]);
  const [analysesFor, setAnalysesFor] = useState(null);
  const [analysisError, setAnalysisError] = useState(null);
  const [evidenceBusyId, setEvidenceBusyId] = useState(null);
  const [evidenceError, setEvidenceError] = useState(null);
  const [name, setName] = useState('');
  const [objective, setObjective] = useState('');
  const [incidentType, setIncidentType] = useState('incident');
  const [assetsText, setAssetsText] = useState('');
  const [fromLocal, setFromLocal] = useState('');
  const [toLocal, setToLocal] = useState('');
  const [exclusionsText, setExclusionsText] = useState('');
  const [authority, setAuthority] = useState('');
  const [reference, setReference] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [file, setFile] = useState(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [workflowDetails, setWorkflowDetails] = useState({});
  const [filename, setFilename] = useState('');
  const [evidenceKind, setEvidenceKind] = useState('log');
  const [source, setSource] = useState('');
  const [collectedAt, setCollectedAt] = useState('');

  const listState = useAsyncData(async () => {
    const res = await api.request('GET', `${base}/aegis/investigations`);
    return res.investigations;
  }, [api, workspace.id]);

  const detailState = useAsyncData(async () => {
    if (!selectedId) return null;
    const res = await api.request('GET', `${base}/aegis/investigations/${selectedId}`);
    return res.investigation;
  }, [api, workspace.id, selectedId]);

  const investigations = listState.data || [];
  const inv = detailState.data;

  useEffect(() => {
    if (!selectedId && investigations.length > 0) setSelectedId(investigations[0].id);
  }, [investigations, selectedId]);

  useEffect(() => {
    setReport(null);
    setAnalyses([]);
    setAnalysesFor(null);
    setEvidenceError(null);
  }, [selectedId]);

  useEffect(() => {
    if (!inv) return;
    setIncidentType(inv.incidentType || 'incident');
    setAssetsText((inv.scope?.assets || []).join('\n'));
    setFromLocal(toLocalInput(inv.scope?.timeRange?.from));
    setToLocal(toLocalInput(inv.scope?.timeRange?.to));
    setExclusionsText((inv.scope?.exclusions || []).join('\n'));
  }, [inv?.id, inv?.updatedAt]);

  function flash(message) {
    setNotice(message);
    setError(null);
  }

  async function refreshAll() {
    await Promise.all([listState.reload(), detailState.reload()]);
  }

  async function runAction(fn, message) {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      await fn();
      flash(message);
      await refreshAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function createInvestigation(event) {
    event.preventDefault();
    if (!name.trim() || !objective.trim()) {
      setError('Enter an investigation name and objective.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const res = await api.request('POST', `${base}/aegis/investigations`, {
        body: { name: name.trim(), objective: objective.trim() },
      });
      setName('');
      setObjective('');
      setSelectedId(res.investigation.id);
      flash('Investigation created in DRAFT.');
      await listState.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  function configure(event) {
    event.preventDefault();
    runAction(
      () => api.request('PUT', `${base}/aegis/investigations/${selectedId}/configuration`, { body: { incidentType } }),
      'Incident type saved.',
    );
  }

  function saveScope(event) {
    event.preventDefault();
    const assets = splitList(assetsText);
    if (assets.length === 0 || !fromLocal || !toLocal) {
      setError('Add at least one asset and a valid time range.');
      return;
    }
    runAction(
      () => api.request('PUT', `${base}/aegis/investigations/${selectedId}/scope`, {
        body: {
          assets,
          timeRange: { from: toIsoFromLocal(fromLocal), to: toIsoFromLocal(toLocal) },
          exclusions: splitList(exclusionsText),
        },
      }),
      'Scope saved. A scope change clears prior authorization.',
    );
  }

  function grantAuthorization(event) {
    event.preventDefault();
    if (!confirmed || !authority.trim()) {
      setError('Enter the authority name and confirm that you have authority for this scope.');
      return;
    }
    const body = { confirmed: true, authority: authority.trim() };
    if (reference.trim()) body.reference = reference.trim();
    runAction(
      () => api.request('POST', `${base}/aegis/investigations/${selectedId}/authorization`, { body }),
      'Authorization granted.',
    );
  }

  function chooseFile(event) {
    const chosen = event.target.files?.[0] || null;
    setFile(chosen);
    if (chosen) {
      const problem = validateEvidenceFile(chosen);
      if (problem) {
        setError(problem);
      } else {
        setFilename(chosen.name);
        if (!collectedAt) setCollectedAt(toLocalInput(new Date().toISOString()));
        setError(null);
      }
    }
  }

  async function uploadEvidence(event) {
    event.preventDefault();
    setError(null);
    setNotice('');
    const problem = validateEvidenceFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    if (!filename.trim() || !source.trim() || !collectedAt) {
      setError('Enter the file name, source and collection time.');
      return;
    }
    setBusy(true);
    try {
      const contentBase64 = await fileToBase64(file);
      await api.request('POST', `${base}/aegis/investigations/${selectedId}/evidence`, {
        body: {
          filename: filename.trim(),
          kind: evidenceKind,
          source: source.trim(),
          collectedAt: toIsoFromLocal(collectedAt),
          contentBase64,
        },
      });
      setFile(null);
      setFilename('');
      setSource('');
      setCollectedAt('');
      setFileInputKey((value) => value + 1);
      flash('Evidence metadata and bytes stored. Use the row actions to parse, view history or download it.');
      await refreshAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  function normalizeAnalyses(rows) {
    return (rows || []).map((item) => ({
      ...item,
      indicatorCount: Number.isInteger(item.indicatorCount)
        ? item.indicatorCount
        : Array.isArray(item.result?.indicators) ? item.result.indicators.length : 0,
      levels: item.levels || (item.result?.details?.levels && typeof item.result.details.levels === 'object' ? item.result.details.levels : {}),
    }));
  }

  async function runEvidenceAction(evidenceId, fn, message) {
    setEvidenceBusyId(evidenceId);
    setEvidenceError(null);
    setNotice('');
    try {
      await fn();
      flash(message);
      await detailState.reload();
    } catch (err) {
      setEvidenceError(err);
    } finally {
      setEvidenceBusyId(null);
    }
  }

  function parseEvidence(evidenceId) {
    runEvidenceAction(
      evidenceId,
      async () => {
        await api.request('POST', `${base}/aegis/investigations/${selectedId}/evidence/${evidenceId}/parse`, { body: {} });
        const res = await api.request('GET', `${base}/aegis/investigations/${selectedId}/evidence/${evidenceId}/analyses`);
        setAnalyses(normalizeAnalyses(res.analyses));
        setAnalysesFor(evidenceId);
      },
      'Evidence parsed. Analysis metadata loaded.',
    );
  }

  async function loadAnalyses(evidenceId) {
    setAnalysisError(null);
    setEvidenceBusyId(evidenceId);
    try {
      const res = await api.request('GET', `${base}/aegis/investigations/${selectedId}/evidence/${evidenceId}/analyses`);
      setAnalyses(res.analyses || []);
      setAnalysesFor(evidenceId);
    } catch (err) {
      setAnalysisError(err);
    } finally {
      setEvidenceBusyId(null);
    }
  }

  function downloadEvidence(evidenceId) {
    runEvidenceAction(
      evidenceId,
      async () => {
        const res = await api.download(`${base}/aegis/investigations/${selectedId}/evidence/${evidenceId}/download`);
        const url = URL.createObjectURL(res.blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = res.filename || 'evidence.bin';
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      },
      'Evidence downloaded after integrity verification.',
    );
  }

  function exportReport() {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aegis-report-${report.investigationId}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function createRework() {
    if (!report) return;
    const findings = report.findings.slice(0, 8).map((item) => `- ${item.recommendation || item.observation}`);
    const remediations = report.remediations.slice(0, 8).map((item) => `- [${item.priority}] ${item.remediation}`);
    const objective = [
      `Rework from AEGIS investigation "${report.investigation.name}" (report generated ${report.generatedAt}).`,
      'Review findings and remediations. This draft needs normal GENESIS planning and approval.',
      findings.length ? `Findings:\n${findings.join('\n')}` : '',
      remediations.length ? `Remediations:\n${remediations.join('\n')}` : '',
    ].filter(Boolean).join('\n\n').slice(0, 4000);
    runAction(async () => {
      const res = await api.request('POST', `${base}/workflows`, {
        body: { title: `Rework: ${inv.name}`.slice(0, 160), objective, division: 'genesis' },
      });
      setNotice(`GENESIS rework draft created (${res.workflow.id.slice(0, 8)}…). Open Workflows to plan and approve it.`);
    }, 'GENESIS rework draft created.');
  }

  async function loadWorkflow(workflowId) {
    setError(null);
    try {
      const res = await api.request('GET', `${base}/workflows/${workflowId}`);
      setWorkflowDetails((current) => ({ ...current, [workflowId]: res.workflow }));
    } catch (err) {
      setError(err);
    }
  }

  async function decideWorkflow(workflowId, approvalId, decision) {
    setError(null);
    setNotice('');
    setBusy(true);
    try {
      const res = await api.request('POST', `${base}/workflows/${workflowId}/approvals/${approvalId}/decision`, {
        body: { decision },
      });
      setWorkflowDetails((current) => ({ ...current, [workflowId]: res.workflow }));
      flash(decision === 'approved' ? 'Workflow plan approved. The workflow starts now.' : 'Workflow plan rejected. The workflow is cancelled.');
      await refreshAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function loadReport() {
    setReportBusy(true);
    setError(null);
    setNotice('');
    try {
      const res = await api.request('GET', `${base}/aegis/investigations/${selectedId}/report`);
      setReport(res.report);
    } catch (err) {
      setError(err);
    } finally {
      setReportBusy(false);
    }
  }

  const archived = inv?.status === 'ARCHIVED';
  const scopeLocked = inv?.status === 'ACTIVE';

  return (
    <div>
      <PageHeader title="AEGIS" description="Create an investigation, define scope, grant explicit authorization, upload bounded evidence and run the fifteen-role plan. No active action is taken.">
        <Button variant="secondary" onClick={refreshAll} disabled={busy || listState.loading || detailState.loading}>Refresh</Button>
      </PageHeader>
      <Alert error={error} notice={notice} onClose={() => { setError(null); setNotice(''); }} />

      <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
        <div className="space-y-6">
          <Card title="New investigation">
            <form className="space-y-3" onSubmit={createInvestigation}>
              <Field label="Name">
                <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={120} />
              </Field>
              <Field label="Objective">
                <textarea className={`${inputClass} min-h-24`} value={objective} onChange={(event) => setObjective(event.target.value)} maxLength={4000} />
              </Field>
              <Button type="submit" disabled={busy} className="w-full">{busy ? 'Working…' : 'Create investigation'}</Button>
            </form>
          </Card>
          <Card title="Investigations">
            {listState.loading && investigations.length === 0 ? (
              <Loading />
            ) : investigations.length === 0 ? (
              <Empty>No AEGIS investigations yet.</Empty>
            ) : (
              <ul className="space-y-2">
                {investigations.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`w-full rounded-xl border p-3 text-left text-sm ${selectedId === item.id ? 'border-slate-900 bg-slate-50' : 'border-slate-200 bg-white hover:border-slate-400'}`}
                      onClick={() => { setSelectedId(item.id); setError(null); setNotice(''); }}
                    >
                      <span className="block font-semibold text-slate-900">{item.name}</span>
                      <span className="mt-1 block"><StatusBadge value={item.status} /></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          {detailState.loading && !inv ? (
            <Loading label="Loading investigation…" />
          ) : !inv ? (
            <Empty>Select an investigation or create one.</Empty>
          ) : (
            <>
              <Card title={inv.name} subtitle={inv.objective} actions={<StatusBadge value={inv.status} />}>
                <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <div><dt className="text-slate-500">Incident type</dt><dd className="font-semibold">{inv.incidentType || '—'}</dd></div>
                  <div><dt className="text-slate-500">Owner</dt><dd className="break-all font-mono text-xs">{inv.createdByUserId}</dd></div>
                  <div><dt className="text-slate-500">Created</dt><dd className="font-semibold">{formatDate(inv.createdAt)}</dd></div>
                  <div><dt className="text-slate-500">Correlation id</dt><dd className="break-all font-mono text-xs">{inv.correlationId}</dd></div>
                  <div><dt className="text-slate-500">Linked workflows</dt><dd className="font-semibold">{(inv.workflows || []).length}</dd></div>
                  <div><dt className="text-slate-500">Evidence items</dt><dd className="font-semibold">{(inv.evidence || []).length}</dd></div>
                </dl>
                {!archived && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {inv.status === 'CONFIGURED' && (
                      <Button disabled={busy} onClick={() => runAction(() => api.request('POST', `${base}/aegis/investigations/${selectedId}/activate`), 'Investigation activated. Scope is now locked.')}>Activate investigation</Button>
                    )}
                    <Button variant="danger" disabled={busy} onClick={() => runAction(() => api.request('POST', `${base}/aegis/investigations/${selectedId}/archive`), 'Investigation archived.')}>Archive</Button>
                  </div>
                )}
              </Card>

              {inv.readiness && (
                <Card title="Readiness" subtitle="All four checks must pass before orchestration and task dispatch." actions={<StatusBadge value={inv.readiness.ready ? 'READY' : 'INCOMPLETE'} />}>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {Object.entries(inv.readiness.checks).map(([key, ok]) => (
                      <li key={key} className={`rounded-lg border px-3 py-2 text-sm ${ok ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-950'}`}>
                        {ok ? '✓' : '•'} {checkLabel(key)}
                      </li>
                    ))}
                  </ul>
                  {inv.readiness.blockers?.length > 0 && (
                    <p className="mt-2 text-xs text-slate-600">Blockers: {inv.readiness.blockers.join(', ')}</p>
                  )}
                </Card>
              )}

              {!archived && ['DRAFT', 'CONFIGURED'].includes(inv.status) && (
                <Card title="Configure" subtitle="Select the incident type. This moves DRAFT to CONFIGURED.">
                  <form className="flex flex-wrap items-end gap-3" onSubmit={configure}>
                    <div className="min-w-52 flex-1">
                      <Field label="Incident type">
                        <select className={inputClass} value={incidentType} onChange={(event) => setIncidentType(event.target.value)}>
                          {INCIDENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                        </select>
                      </Field>
                    </div>
                    <Button type="submit" disabled={busy}>Save configuration</Button>
                  </form>
                </Card>
              )}

              <Card title="Scope" subtitle={scopeLocked ? 'Scope is locked after activation.' : 'Assets, time range and exclusions. A scope change clears authorization.'}>
                <form className="space-y-3" onSubmit={saveScope}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Assets" hint="One per line or comma separated, 1 to 20 items.">
                      <textarea className={`${inputClass} min-h-20`} value={assetsText} onChange={(event) => setAssetsText(event.target.value)} disabled={scopeLocked || archived} />
                    </Field>
                    <Field label="Exclusions" hint="Optional, one per line.">
                      <textarea className={`${inputClass} min-h-20`} value={exclusionsText} onChange={(event) => setExclusionsText(event.target.value)} disabled={scopeLocked || archived} />
                    </Field>
                    <Field label="From (local time)">
                      <input className={inputClass} type="datetime-local" value={fromLocal} onChange={(event) => setFromLocal(event.target.value)} disabled={scopeLocked || archived} />
                    </Field>
                    <Field label="To (local time)">
                      <input className={inputClass} type="datetime-local" value={toLocal} onChange={(event) => setToLocal(event.target.value)} disabled={scopeLocked || archived} />
                    </Field>
                  </div>
                  {inv.scope && (
                    <p className="text-xs text-slate-500">Scope defined {formatDate(inv.scope.definedAt)}.</p>
                  )}
                  <Button type="submit" disabled={busy || scopeLocked || archived}>Save scope</Button>
                </form>
              </Card>

              <Card title="Authorization" subtitle="Explicit human authorization is required before evidence upload and analysis.">
                {inv.authorization ? (
                  <div className="space-y-3 text-sm">
                    <p><span className="text-slate-500">Authority:</span> <span className="font-semibold">{inv.authorization.authority}</span></p>
                    {inv.authorization.reference && <p><span className="text-slate-500">Reference:</span> {inv.authorization.reference}</p>}
                    <p className="text-xs text-slate-500">Granted {formatDate(inv.authorization.grantedAt)}</p>
                    {!archived && (
                      <Button variant="danger" disabled={busy} onClick={() => runAction(() => api.request('DELETE', `${base}/aegis/investigations/${selectedId}/authorization`), 'Authorization revoked.')}>Revoke authorization</Button>
                    )}
                  </div>
                ) : (
                  <form className="space-y-3" onSubmit={grantAuthorization}>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Authority" hint="1 to 200 characters.">
                        <input className={inputClass} value={authority} onChange={(event) => setAuthority(event.target.value)} maxLength={200} disabled={archived} />
                      </Field>
                      <Field label="Reference (optional)" hint="Case, ticket or approval reference.">
                        <input className={inputClass} value={reference} onChange={(event) => setReference(event.target.value)} maxLength={200} disabled={archived} />
                      </Field>
                    </div>
                    <label className="flex items-start gap-2 text-sm text-slate-700">
                      <input type="checkbox" className="mt-1" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} disabled={archived} />
                      <span>I confirm that I have authority to investigate this scope.</span>
                    </label>
                    <Button type="submit" disabled={busy || archived}>Grant authorization</Button>
                  </form>
                )}
              </Card>

              <Card title="Evidence" subtitle="Bounded upload: 1 to 12,288 bytes per item. Parse content on request or download verified bytes. No content is sent outside SYNTRA.">
                <form className="space-y-3" onSubmit={uploadEvidence}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="File" hint="Maximum 12,288 bytes. Choose a small test file only.">
                      <input key={fileInputKey} className={inputClass} type="file" onChange={chooseFile} disabled={busy || archived} />
                    </Field>
                    <Field label="File name">
                      <input className={inputClass} value={filename} onChange={(event) => setFilename(event.target.value)} maxLength={200} disabled={busy || archived} />
                    </Field>
                    <Field label="Kind">
                      <select className={inputClass} value={evidenceKind} onChange={(event) => setEvidenceKind(event.target.value)} disabled={busy || archived}>
                        {EVIDENCE_KINDS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
                      </select>
                    </Field>
                    <Field label="Source" hint="Must match an asset in the scope.">
                      <input className={inputClass} value={source} onChange={(event) => setSource(event.target.value)} maxLength={300} disabled={busy || archived} />
                    </Field>
                    <Field label="Collected at (local time)" hint="Must fall inside the scope time range.">
                      <input className={inputClass} type="datetime-local" value={collectedAt} onChange={(event) => setCollectedAt(event.target.value)} disabled={busy || archived} />
                    </Field>
                  </div>
                  <Button type="submit" disabled={busy || archived}>{busy ? 'Uploading…' : 'Upload evidence'}</Button>
                </form>
                <div className="mt-4">
                  <Alert error={evidenceError || analysisError} onClose={() => { setEvidenceError(null); setAnalysisError(null); }} />
                  {!inv.evidence || inv.evidence.length === 0 ? (
                    <Empty>No evidence yet.</Empty>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="text-xs uppercase text-slate-500">
                          <tr><th className="py-2 pr-3">File</th><th className="py-2 pr-3">Kind</th><th className="py-2 pr-3">Source</th><th className="py-2 pr-3">Size</th><th className="py-2 pr-3">Collected</th><th className="py-2 pr-3">SHA-256</th><th className="py-2">Actions</th></tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {inv.evidence.map((item) => (
                            <tr key={item.id}>
                              <td className="py-2 pr-3">{item.filename}</td>
                              <td className="py-2 pr-3">{item.kind}</td>
                              <td className="py-2 pr-3">{item.source}</td>
                              <td className="py-2 pr-3">{formatBytes(item.sizeBytes)}</td>
                              <td className="py-2 pr-3 text-xs text-slate-500">{formatDate(item.collectedAt)}</td>
                              <td className="max-w-48 break-all font-mono text-xs">{item.sha256}</td>
                              <td className="py-2">
                                <div className="flex flex-wrap gap-1">
                                  <Button disabled={evidenceBusyId === item.id || busy || archived} onClick={() => parseEvidence(item.id)}>Parse</Button>
                                  <Button variant="secondary" disabled={evidenceBusyId === item.id} onClick={() => loadAnalyses(item.id)}>History</Button>
                                  <Button variant="secondary" disabled={evidenceBusyId === item.id} onClick={() => downloadEvidence(item.id)}>Download</Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </Card>

              {analysesFor && (
                <Card title="Evidence analysis history" subtitle="Bounded, deterministic analysis metadata for the selected evidence item. Raw content is not shown.">
                  {analyses.length === 0 ? <Empty>No analysis yet. Use Parse on an evidence item while the investigation is active.</Empty> : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="text-xs uppercase text-slate-500">
                          <tr><th className="py-2 pr-3">Created</th><th className="py-2 pr-3">Format</th><th className="py-2 pr-3">Lines</th><th className="py-2 pr-3">Truncated</th><th className="py-2 pr-3">Indicators</th><th className="py-2 pr-3">Levels</th><th className="py-2">Result SHA-256</th></tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {analyses.map((item) => (
                            <tr key={item.id}>
                              <td className="py-2 pr-3 text-xs text-slate-500">{formatDate(item.createdAt)}</td>
                              <td className="py-2 pr-3">{item.format}</td>
                              <td className="py-2 pr-3">{item.lineCount}</td>
                              <td className="py-2 pr-3">{item.truncated ? 'yes' : 'no'}</td>
                              <td className="py-2 pr-3">{item.indicatorCount}</td>
                              <td className="py-2 pr-3 text-xs text-slate-500">{Object.entries(item.levels || {}).filter(([, value]) => value > 0).map(([key, value]) => `${key}:${value}`).join(' ') || '—'}</td>
                              <td className="py-2 break-all font-mono text-xs">{item.resultSha256}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              )}

              <Card title="Orchestration and report" subtitle="Planning needs an ACTIVE investigation with scope, authorization and evidence plus active role agents.">
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={busy || archived}
                    onClick={() => runAction(() => api.request('POST', `${base}/aegis/investigations/${selectedId}/orchestration`, { body: { requireApproval: true } }), 'Investigation workflow planned. Approve its plan gate to start it.')}
                  >
                    Plan fifteen-role investigation
                  </Button>
                  <Button variant="secondary" disabled={reportBusy} onClick={loadReport}>{reportBusy ? 'Loading report…' : 'Load aggregate report'}</Button>
                  {report && <Button variant="secondary" onClick={exportReport}>Export report JSON</Button>}
                  {report && (report.findings.length > 0 || report.remediations.length > 0) && (
                    <Button variant="secondary" disabled={busy} onClick={createRework}>Create GENESIS rework draft</Button>
                  )}
                </div>
                {inv.workflows?.length > 0 && (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="text-xs uppercase text-slate-500">
                        <tr><th className="py-2 pr-3">Title</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Created</th><th className="py-2 pr-3">Finished</th><th className="py-2">Plan gate</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {inv.workflows.map((workflow) => {
                          const detail = workflowDetails[workflow.id];
                          const pending = (detail?.approvals || []).filter((approval) => approval.status === 'PENDING');
                          return (
                            <tr key={workflow.id}>
                              <td className="py-2 pr-3">{workflow.title}</td>
                              <td className="py-2 pr-3"><StatusBadge value={workflow.status} /></td>
                              <td className="py-2 pr-3 text-xs text-slate-500">{formatDate(workflow.createdAt)}</td>
                              <td className="py-2 pr-3 text-xs text-slate-500">{formatDate(workflow.finishedAt)}</td>
                              <td className="py-2">
                                {workflow.status === 'AWAITING_APPROVAL' && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    {!detail && (
                                      <Button variant="secondary" disabled={busy} onClick={() => loadWorkflow(workflow.id)}>Review plan gate</Button>
                                    )}
                                    {detail && pending.length === 0 && <span className="text-xs text-slate-500">No pending gate.</span>}
                                    {pending.map((approval) => (
                                      <span key={approval.id} className="flex flex-wrap items-center gap-2">
                                        <Button disabled={busy} onClick={() => decideWorkflow(workflow.id, approval.id, 'approved')}>Approve plan</Button>
                                        <Button variant="danger" disabled={busy} onClick={() => decideWorkflow(workflow.id, approval.id, 'rejected')}>Reject plan</Button>
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {workflow.status !== 'AWAITING_APPROVAL' && <span className="text-xs text-slate-500">{detail ? 'Decided' : '—'}</span>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              {report && (
                <Card title="Aggregate investigation report" subtitle={`Generated ${formatDate(report.generatedAt)}. Read-only aggregate; not published.`} actions={<StatusBadge value={report.status} />}>
                  <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    {Object.entries(report.counts).map(([key, value]) => (
                      <div key={key} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-center">
                        <p className="text-lg font-bold">{value}</p>
                        <p className="text-[11px] uppercase text-slate-500">{key}</p>
                      </div>
                    ))}
                  </div>
                  <ul className="mt-4 list-disc space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 pl-7 text-xs text-amber-950">
                    {report.disclaimers.map((text) => <li key={text}>{text}</li>)}
                  </ul>
                  <div className="mt-5 space-y-5">
                    {report.analyses?.length > 0 && (
                      <div>
                        <h3 className="mb-2 font-semibold">Evidence analysis metadata</h3>
                        <ul className="space-y-1 text-xs">
                          {report.analyses.map((item) => (
                            <li key={item.id} className="rounded-lg bg-slate-50 px-3 py-2">
                              {item.format} · {item.lineCount} lines · {item.indicatorCount} indicators · truncated {item.truncated ? 'yes' : 'no'} · result SHA-256 {item.resultSha256}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {report.findings.length > 0 && (
                      <div>
                        <h3 className="mb-2 font-semibold">Findings</h3>
                        <ul className="space-y-2">
                          {report.findings.slice(0, 30).map((finding, index) => (
                            <li key={`${finding.taskKey}-${index}`} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                              <p className="font-medium text-slate-900">{finding.observation}</p>
                              <p className="mt-1 text-xs text-slate-500">
                                {finding.role || finding.schema || 'role'} · {finding.classification} · confidence {finding.confidence}
                              </p>
                              {finding.recommendation && <p className="mt-1 text-sm text-slate-700">Recommendation: {finding.recommendation}</p>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {report.remediations.length > 0 && (
                      <div>
                        <h3 className="mb-2 font-semibold">Remediations</h3>
                        <ul className="space-y-2">
                          {report.remediations.map((item, index) => (
                            <li key={`${index}-${item.remediation}`} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                              <p className="font-medium text-slate-900">{item.remediation}</p>
                              <p className="mt-1 text-xs text-slate-500">Priority {item.priority} · confidence {item.confidence} · {item.role || item.source}</p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="grid gap-5 sm:grid-cols-2">
                      <ListBlock title="Limitations" items={report.limitations} />
                      <ListBlock title="Assumptions" items={report.assumptions} />
                      <ListBlock title="Unresolved questions" items={report.unresolvedQuestions} />
                      <ListBlock title="Sources" items={report.sources} />
                    </div>
                    {report.evidence.length > 0 && (
                      <div>
                        <h3 className="mb-2 font-semibold">Evidence metadata</h3>
                        <ul className="space-y-1 text-xs">
                          {report.evidence.map((item) => (
                            <li key={item.id} className="break-all rounded-lg bg-slate-50 px-3 py-2">
                              {item.filename} · {item.kind} · {item.source} · SHA-256 {item.sha256}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </Card>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

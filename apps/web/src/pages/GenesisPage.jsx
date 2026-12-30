import { useEffect, useState } from 'react';
import { useAsyncData } from '../lib/useAsyncData.js';
import { formatDate, splitList } from '../lib/format.js';
import { Alert, Button, Card, Empty, Field, Loading, PageHeader, StatusBadge, inputClass } from '../components/ui.jsx';

function RequirementItem({ requirement, busy, disabled, actions, run }) {
  const [summary, setSummary] = useState(requirement.summary);
  const [note, setNote] = useState('');
  useEffect(() => setSummary(requirement.summary), [requirement.summary, requirement.id]);
  const editable = !disabled && requirement.status === 'DRAFT';
  return (
    <li className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-slate-900">Version {requirement.version}</p>
        <StatusBadge value={requirement.status} />
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {requirement.analysisMode} · created {formatDate(requirement.createdAt)}
        {requirement.reviewedAt ? ` · reviewed ${formatDate(requirement.reviewedAt)}` : ''}
      </p>
      {editable ? (
        <textarea className={`${inputClass} mt-2 min-h-20`} value={summary} onChange={(event) => setSummary(event.target.value)} maxLength={4000} />
      ) : (
        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{requirement.summary}</p>
      )}
      {requirement.reviewNote && <p className="mt-1 text-sm text-slate-600">Review note: {requirement.reviewNote}</p>}
      {!disabled && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {requirement.status === 'DRAFT' && (
            <>
              <Button variant="secondary" disabled={busy || !summary.trim()} onClick={() => run(() => actions.update(requirement.id, { summary: summary.trim() }), 'Draft summary saved.')}>Save summary</Button>
              <Button disabled={busy} onClick={() => run(() => actions.submit(requirement.id), 'Requirements submitted for review.')}>Submit for review</Button>
            </>
          )}
          {requirement.status === 'IN_REVIEW' && (
            <>
              <input className={inputClass} placeholder="Optional review note" maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
              <Button disabled={busy} onClick={() => run(() => actions.review(requirement.id, 'approved', note), 'Requirements approved.')}>Approve</Button>
              <Button variant="danger" disabled={busy} onClick={() => run(() => actions.review(requirement.id, 'rejected', note), 'Requirements rejected.')}>Reject</Button>
            </>
          )}
          {['APPROVED', 'REJECTED'].includes(requirement.status) && (
            <Button variant="secondary" disabled={busy} onClick={() => run(() => actions.revise(requirement.id), 'New draft version created.')}>Revise</Button>
          )}
        </div>
      )}
    </li>
  );
}

function DesignItem({ design, busy, disabled, actions, run }) {
  const [note, setNote] = useState('');
  return (
    <li className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-slate-900">{design.kind} · version {design.version}</p>
        <StatusBadge value={design.status} />
      </div>
      <p className="mt-1 text-xs text-slate-500">
        From requirement v{design.requirementVersion} · {design.analysisMode} · created {formatDate(design.createdAt)}
      </p>
      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{design.summary}</p>
      {design.reviewNote && <p className="mt-1 text-sm text-slate-600">Review note: {design.reviewNote}</p>}
      {!disabled && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {design.status === 'DRAFT' && (
            <Button disabled={busy} onClick={() => run(() => actions.submit(design.id), 'Design submitted for review.')}>Submit for review</Button>
          )}
          {design.status === 'IN_REVIEW' && (
            <>
              <input className={inputClass} placeholder="Optional review note" maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
              <Button disabled={busy} onClick={() => run(() => actions.review(design.id, 'approved', note), 'Design approved.')}>Approve</Button>
              <Button variant="danger" disabled={busy} onClick={() => run(() => actions.review(design.id, 'rejected', note), 'Design rejected.')}>Reject</Button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

export default function GenesisPage({ api, workspace }) {
  const base = api.wsPath(workspace.id, '');
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [objective, setObjective] = useState('');
  const [stackText, setStackText] = useState('');
  const [constraintsText, setConstraintsText] = useState('');

  const projectsState = useAsyncData(async () => {
    const res = await api.request('GET', `${base}/genesis/projects`);
    return res.projects;
  }, [api, workspace.id]);

  const detailState = useAsyncData(async () => {
    if (!selectedId) return null;
    const projectBase = `${base}/genesis/projects/${selectedId}`;
    const [projectRes, requirementsRes, designsRes] = await Promise.all([
      api.request('GET', projectBase),
      api.request('GET', `${projectBase}/requirements`),
      api.request('GET', `${projectBase}/designs`),
    ]);
    return {
      project: projectRes.project,
      requirements: requirementsRes.requirements,
      designs: designsRes.designs,
    };
  }, [api, workspace.id, selectedId]);

  const projects = projectsState.data || [];
  const detail = detailState.data;
  const project = detail?.project;

  useEffect(() => {
    if (!selectedId && projects.length > 0) setSelectedId(projects[0].id);
  }, [projects, selectedId]);

  useEffect(() => {
    if (!project) return;
    setStackText((project.stack || []).join('\n'));
    setConstraintsText((project.constraints || []).join('\n'));
  }, [project?.id, project?.updatedAt]);

  function flash(message) {
    setNotice(message);
    setError(null);
  }

  async function runAction(fn, message) {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      await fn();
      flash(message);
      await Promise.all([projectsState.reload(), detailState.reload()]);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function createProject(event) {
    event.preventDefault();
    if (!name.trim() || !objective.trim()) {
      setError('Enter a project name and an objective.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const res = await api.request('POST', `${base}/genesis/projects`, {
        body: { name: name.trim(), objective: objective.trim() },
      });
      setName('');
      setObjective('');
      setSelectedId(res.project.id);
      flash('Project created.');
      await projectsState.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  function configure(event) {
    event.preventDefault();
    const stack = splitList(stackText);
    if (stack.length === 0) {
      setError('Add at least one stack item.');
      return;
    }
    runAction(
      () => api.request('PUT', `${base}/genesis/projects/${selectedId}/configuration`, {
        body: { stack, constraints: splitList(constraintsText) },
      }),
      'Project configured.',
    );
  }

  const requirementActions = {
    update: (id, body) => api.request('PATCH', `${base}/genesis/projects/${selectedId}/requirements/${id}`, { body }),
    submit: (id) => api.request('POST', `${base}/genesis/projects/${selectedId}/requirements/${id}/submit`, { body: {} }),
    review: (id, decision, note) => api.request('POST', `${base}/genesis/projects/${selectedId}/requirements/${id}/review`, {
      body: { decision, ...(note.trim() ? { note: note.trim() } : {}) },
    }),
    revise: (id) => api.request('POST', `${base}/genesis/projects/${selectedId}/requirements/${id}/revise`, { body: {} }),
  };

  const designActions = {
    submit: (id) => api.request('POST', `${base}/genesis/projects/${selectedId}/designs/${id}/submit`, { body: {} }),
    review: (id, decision, note) => api.request('POST', `${base}/genesis/projects/${selectedId}/designs/${id}/review`, {
      body: { decision, ...(note.trim() ? { note: note.trim() } : {}) },
    }),
  };

  const archived = project?.status === 'ARCHIVED';

  return (
    <div>
      <PageHeader title="GENESIS" description="Create a project, configure its stack, review requirements and approve designs. Each review decision is versioned and audited.">
        <Button variant="secondary" onClick={() => { projectsState.reload(); detailState.reload(); }} disabled={busy || projectsState.loading || detailState.loading}>Refresh</Button>
      </PageHeader>
      <Alert error={error} notice={notice} onClose={() => { setError(null); setNotice(''); }} />

      <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
        <div className="space-y-6">
          <Card title="New project">
            <form className="space-y-3" onSubmit={createProject}>
              <Field label="Name">
                <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={120} />
              </Field>
              <Field label="Objective">
                <textarea className={`${inputClass} min-h-24`} value={objective} onChange={(event) => setObjective(event.target.value)} maxLength={4000} />
              </Field>
              <Button type="submit" disabled={busy} className="w-full">{busy ? 'Working…' : 'Create project'}</Button>
            </form>
          </Card>
          <Card title="Projects">
            {projectsState.loading && projects.length === 0 ? (
              <Loading />
            ) : projects.length === 0 ? (
              <Empty>No GENESIS projects yet.</Empty>
            ) : (
              <ul className="space-y-2">
                {projects.map((item) => (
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
          {detailState.loading && !project ? (
            <Loading label="Loading project…" />
          ) : !project ? (
            <Empty>Select a project or create one.</Empty>
          ) : (
            <>
              <Card title={project.name} subtitle={project.objective} actions={<StatusBadge value={project.status} />}>
                <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <div><dt className="text-slate-500">Stack</dt><dd className="font-semibold">{(project.stack || []).join(', ') || '—'}</dd></div>
                  <div><dt className="text-slate-500">Constraints</dt><dd className="font-semibold">{(project.constraints || []).join(', ') || '—'}</dd></div>
                  <div><dt className="text-slate-500">Created</dt><dd className="font-semibold">{formatDate(project.createdAt)}</dd></div>
                  <div><dt className="text-slate-500">Configured</dt><dd className="font-semibold">{formatDate(project.configuredAt)}</dd></div>
                  <div><dt className="text-slate-500">Archived</dt><dd className="font-semibold">{formatDate(project.archivedAt)}</dd></div>
                  <div><dt className="text-slate-500">Linked workflows</dt><dd className="font-semibold">{(project.workflows || []).length}</dd></div>
                </dl>
                {!archived && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {['DRAFT', 'CONFIGURED'].includes(project.status) && (
                      <Button variant="secondary" disabled={busy} onClick={() => runAction(() => api.request('POST', `${base}/genesis/projects/${selectedId}/activate`), 'Project activated.')}>Activate project</Button>
                    )}
                    <Button variant="danger" disabled={busy} onClick={() => runAction(() => api.request('POST', `${base}/genesis/projects/${selectedId}/archive`), 'Project archived.')}>Archive project</Button>
                  </div>
                )}
              </Card>

              {!archived && (
                <Card title="Stack and constraints" subtitle="Configure works while the project is DRAFT or CONFIGURED.">
                  <form className="space-y-3" onSubmit={configure}>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Stack" hint="One item per line or comma separated. At least one item.">
                        <textarea className={`${inputClass} min-h-24`} value={stackText} onChange={(event) => setStackText(event.target.value)} />
                      </Field>
                      <Field label="Constraints" hint="One item per line or comma separated.">
                        <textarea className={`${inputClass} min-h-24`} value={constraintsText} onChange={(event) => setConstraintsText(event.target.value)} />
                      </Field>
                    </div>
                    <Button type="submit" disabled={busy || !['DRAFT', 'CONFIGURED'].includes(project.status)}>Save configuration</Button>
                  </form>
                </Card>
              )}

              <Card
                title="Requirements"
                subtitle="Analyze the project record, review each version and approve the baseline."
                actions={
                  <Button
                    disabled={busy || archived}
                    onClick={() => runAction(() => api.request('POST', `${base}/genesis/projects/${selectedId}/requirements/analyze`, { body: {} }), 'New requirements draft created.')}
                  >
                    Analyze requirements
                  </Button>
                }
              >
                {detail.requirements.length === 0 ? (
                  <Empty>No requirements version yet. Analyze the project to create a draft.</Empty>
                ) : (
                  <ul className="space-y-3">
                    {detail.requirements.map((requirement) => (
                      <RequirementItem
                        key={requirement.id}
                        requirement={requirement}
                        busy={busy}
                        disabled={archived}
                        actions={requirementActions}
                        run={(fn, message) => runAction(fn, message)}
                      />
                    ))}
                  </ul>
                )}
              </Card>

              <Card
                title="Designs"
                subtitle="Architecture and database proposals need an APPROVED requirements version."
                actions={
                  <>
                    <Button
                      variant="secondary"
                      disabled={busy || archived}
                      onClick={() => runAction(() => api.request('POST', `${base}/genesis/projects/${selectedId}/designs`, { body: { kind: 'architecture' } }), 'Architecture design draft created.')}
                    >
                      New architecture design
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={busy || archived}
                      onClick={() => runAction(() => api.request('POST', `${base}/genesis/projects/${selectedId}/designs`, { body: { kind: 'database' } }), 'Database design draft created.')}
                    >
                      New database design
                    </Button>
                  </>
                }
              >
                {detail.designs.length === 0 ? (
                  <Empty>No design proposals yet.</Empty>
                ) : (
                  <ul className="space-y-3">
                    {detail.designs.map((design) => (
                      <DesignItem
                        key={design.id}
                        design={design}
                        busy={busy}
                        disabled={archived}
                        actions={designActions}
                        run={(fn, message) => runAction(fn, message)}
                      />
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

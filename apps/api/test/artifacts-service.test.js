import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createArtifactService, ArtifactError } from '../src/artifacts/service.js';

const WS = '11111111-1111-4111-8111-111111111111';
const ARTIFACT = '22222222-2222-4222-8222-222222222222';
const USER = '33333333-3333-4333-8333-333333333333';
const WF = '44444444-4444-4444-8444-444444444444';
const TASK = '55555555-5555-4555-8555-555555555555';
const AGENT = '66666666-6666-4666-8666-666666666666';
const RUN = '77777777-7777-4777-8777-777777777777';
const MISSING = '88888888-8888-4888-8888-888888888888';

const CONTENT = Buffer.from('SYNTRA artifact body');
const BASE64 = CONTENT.toString('base64');
const SHA = createHash('sha256').update(CONTENT).digest('hex');

function artifactRow(overrides = {}) {
  return {
    id: ARTIFACT,
    workspace_id: WS,
    division: 'genesis',
    kind: 'report',
    title: 'Build report',
    filename: 'build-report.txt',
    media_type: 'text/plain',
    description: 'Generated report.',
    size_bytes: CONTENT.length,
    sha256: SHA,
    content: CONTENT,
    workflow_id: WF,
    task_id: null,
    agent_id: null,
    run_id: null,
    created_by_user_id: USER,
    correlation_id: 'corr-art-1',
    created_at: '2026-12-31T00:00:00.000Z',
    ...overrides,
  };
}

function fakeStore(overrides = {}) {
  const state = {
    role: 'developer',
    artifacts: [artifactRow()],
    workflow: { id: WF, division: 'genesis' },
    task: { id: TASK, workflow_id: WF, agent_id: AGENT, division: 'genesis' },
    agent: { id: AGENT, division: 'genesis' },
    run: {
      id: RUN,
      workflow_id: WF,
      task_id: TASK,
      agent_id: AGENT,
      division: 'genesis',
    },
    calls: [],
    audits: [],
    inserts: [],
  };
  const base = {
    state,
    async getMembership(workspaceId, userId) {
      if (workspaceId !== WS || userId === 'outsider') return null;
      return state.role;
    },
    async insertArtifact(payload) {
      state.inserts.push(payload);
      return artifactRow({
        id: ARTIFACT,
        division: payload.artifact.division,
        kind: payload.artifact.kind,
        title: payload.artifact.title,
        filename: payload.artifact.filename,
        media_type: payload.artifact.mediaType,
        description: payload.artifact.description,
        size_bytes: payload.artifact.sizeBytes,
        sha256: payload.artifact.sha256,
        content: payload.artifact.content,
        workflow_id: payload.artifact.workflowId,
        task_id: payload.artifact.taskId,
        agent_id: payload.artifact.agentId,
        run_id: payload.artifact.runId,
        created_by_user_id: payload.actorId,
        correlation_id: payload.artifact.correlationId,
      });
    },
    async listArtifacts(payload) {
      state.calls.push(['listArtifacts', payload]);
      return state.artifacts;
    },
    async getArtifact({ workspaceId, artifactId }) {
      if (workspaceId !== WS || artifactId !== ARTIFACT) return null;
      return state.artifacts[0] ?? null;
    },
    async getWorkflow({ workspaceId, workflowId }) {
      return workspaceId === WS && workflowId === WF ? state.workflow : null;
    },
    async getTask({ workspaceId, taskId }) {
      return workspaceId === WS && taskId === TASK ? state.task : null;
    },
    async getAgent({ workspaceId, agentId }) {
      return workspaceId === WS && agentId === AGENT ? state.agent : null;
    },
    async getRun({ workspaceId, runId }) {
      return workspaceId === WS && runId === RUN ? state.run : null;
    },
    async audit(event) {
      state.audits.push(event);
    },
  };
  return Object.assign(base, overrides);
}

async function expectError(fn, code, status) {
  await assert.rejects(fn, (err) => {
    assert.ok(err instanceof ArtifactError);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

function createBody(overrides = {}) {
  return {
    division: 'genesis',
    kind: 'report',
    title: 'Build report',
    filename: 'build-report.txt',
    mediaType: 'text/plain',
    description: 'Generated report.',
    contentBase64: BASE64,
    ...overrides,
  };
}

test('createArtifact validates the envelope and stores metadata without content in the response or audit', async () => {
  const store = fakeStore();
  const service = createArtifactService({ store });
  const cases = [
    [{ ...createBody(), division: 'core' }, 'invalid_division', 400],
    [{ ...createBody(), kind: 'binary' }, 'invalid_kind', 400],
    [{ ...createBody(), title: '' }, 'invalid_title', 400],
    [{ ...createBody(), title: 'x'.repeat(201) }, 'invalid_title', 400],
    [{ ...createBody(), filename: '../secret.txt' }, 'invalid_filename', 400],
    [{ ...createBody(), filename: 'a/b.txt' }, 'invalid_filename', 400],
    [{ ...createBody(), filename: '.env' }, 'invalid_filename', 400],
    [{ ...createBody(), mediaType: 'text' }, 'invalid_media_type', 400],
    [{ ...createBody(), description: 'x'.repeat(1001) }, 'invalid_description', 400],
    [{ ...createBody(), contentBase64: 'not base64' }, 'invalid_content', 400],
    [{ ...createBody(), contentBase64: '' }, 'invalid_content', 400],
    [createBody({ contentBase64: 'x'.repeat(16385) }), 'content_too_large', 413],
    [
      createBody({ contentBase64: Buffer.alloc(12289, 97).toString('base64') }),
      'content_too_large',
      413,
    ],
    [{ ...createBody(), sha256: 'abc' }, 'invalid_sha256', 400],
    [{ ...createBody(), sha256: 'a'.repeat(64) }, 'artifact_hash_mismatch', 400],
    [{ ...createBody(), workflowId: 'bad' }, 'invalid_workflow', 400],
    [{ ...createBody(), taskId: 'bad' }, 'invalid_task', 400],
    [{ ...createBody(), agentId: 'bad' }, 'invalid_agent', 400],
    [{ ...createBody(), runId: 'bad' }, 'invalid_run', 400],
  ];
  for (const [body, code, status] of cases) {
    await expectError(() => service.createArtifact(USER, WS, body), code, status);
  }
  assert.equal(store.state.inserts.length, 0);
  assert.equal(store.state.audits.length, 0);

  const artifact = await service.createArtifact(
    USER,
    WS,
    createBody({ sha256: SHA, workflowId: WF }),
  );
  assert.equal(artifact.id, ARTIFACT);
  assert.equal(artifact.division, 'genesis');
  assert.equal(artifact.kind, 'report');
  assert.equal(artifact.sizeBytes, CONTENT.length);
  assert.equal(artifact.sha256, SHA);
  assert.equal(artifact.workflowId, WF);
  assert.equal('content' in artifact, false);
  const inserted = store.state.inserts[0].artifact;
  assert.equal(inserted.content.toString(), CONTENT.toString());
  assert.equal(inserted.correlationId.length > 0, true);
  const audit = store.state.audits.at(-1);
  assert.equal(audit.action, 'artifact.create');
  assert.equal(audit.outcome, 'ok');
  assert.equal(audit.division, 'genesis');
  assert.deepEqual(audit.metadata, { kind: 'report', sizeBytes: CONTENT.length, sha256: SHA });
  assert.equal(JSON.stringify(audit).includes('SYNTRA artifact body'), false);
});

test('createArtifact checks membership, role, division and context links', async () => {
  const outsider = fakeStore();
  await expectError(
    () => createArtifactService({ store: outsider }).createArtifact('outsider', WS, createBody()),
    'workspace_not_found',
    404,
  );
  assert.equal(outsider.state.inserts.length, 0);
  assert.equal(outsider.state.audits.at(-1).outcome, 'denied');
  assert.deepEqual(outsider.state.audits.at(-1).metadata, { reason: 'not_member' });

  const viewer = fakeStore();
  viewer.state.role = 'viewer';
  await expectError(
    () => createArtifactService({ store: viewer }).createArtifact(USER, WS, createBody()),
    'forbidden',
    403,
  );
  assert.equal(viewer.state.audits.at(-1).metadata.reason, 'insufficient_role');

  const developer = fakeStore();
  const devService = createArtifactService({ store: developer });
  await expectError(
    () => devService.createArtifact(USER, WS, createBody({ division: 'aegis' })),
    'forbidden',
    403,
  );
  assert.equal(developer.state.audits.at(-1).metadata.reason, 'division_forbidden');

  const analyst = fakeStore();
  analyst.state.role = 'security_analyst';
  analyst.state.workflow = { id: WF, division: 'genesis' };
  const analystService = createArtifactService({ store: analyst });
  await expectError(
    () => analystService.createArtifact(USER, WS, createBody({ division: 'aegis', workflowId: WF })),
    'invalid_workflow',
    400,
  );
  assert.equal(analyst.state.audits.at(-1).metadata.reason, 'invalid_workflow');

  const linkStore = fakeStore();
  const linkService = createArtifactService({ store: linkStore });
  const linkCases = [
    [{ workflowId: MISSING }, 'invalid_workflow'],
    [{ taskId: MISSING }, 'invalid_task'],
    [{ workflowId: WF, taskId: TASK, agentId: AGENT, runId: RUN, division: 'genesis' }, null],
    [{ agentId: MISSING }, 'invalid_agent'],
    [{ workflowId: WF, runId: MISSING }, 'invalid_run'],
  ];
  for (const [extra, code] of linkCases) {
    if (code) {
      await expectError(
        () => linkService.createArtifact(USER, WS, createBody(extra)),
        code,
        400,
      );
    } else {
      const ok = await linkService.createArtifact(USER, WS, createBody(extra));
      assert.equal(ok.taskId, TASK);
      assert.equal(ok.agentId, AGENT);
      assert.equal(ok.runId, RUN);
    }
  }

  linkStore.state.task = { id: TASK, workflow_id: WF, agent_id: MISSING, division: 'genesis' };
  await expectError(
    () => linkService.createArtifact(USER, WS, createBody({ workflowId: WF, taskId: TASK, agentId: AGENT })),
    'invalid_task',
    400,
  );
});

test('list, get and download apply division visibility and audit denials', async () => {
  const store = fakeStore();
  const service = createArtifactService({ store });

  await expectError(() => service.listArtifacts(USER, WS, { division: 'aegis' }), 'forbidden', 403);
  await expectError(() => service.listArtifacts(USER, WS, { kind: 'bad' }), 'invalid_kind', 400);
  await expectError(() => service.listArtifacts(USER, WS, { limit: '0' }), 'invalid_limit', 400);
  await expectError(() => service.listArtifacts(USER, WS, { limit: '101' }), 'invalid_limit', 400);

  const listed = await service.listArtifacts(USER, WS, { division: 'genesis', kind: 'report', limit: '10' });
  assert.equal(listed[0].id, ARTIFACT);
  assert.equal('content' in listed[0], false);
  assert.deepEqual(store.state.calls.at(-1)[1], {
    workspaceId: WS,
    actorId: USER,
    divisions: ['genesis'],
    division: 'genesis',
    kind: 'report',
    limit: 10,
  });

  const meta = await service.getArtifact(USER, WS, ARTIFACT);
  assert.equal(meta.title, 'Build report');
  assert.equal('content' in meta, false);

  const downloaded = await service.downloadArtifact(USER, WS, ARTIFACT);
  assert.equal(downloaded.content.toString(), CONTENT.toString());
  assert.equal(downloaded.artifact.filename, 'build-report.txt');
  const audit = store.state.audits.at(-1);
  assert.equal(audit.action, 'artifact.download');
  assert.equal(audit.outcome, 'ok');
  assert.deepEqual(audit.metadata, { kind: 'report', sizeBytes: CONTENT.length, sha256: SHA });
  assert.equal(JSON.stringify(audit).includes('SYNTRA artifact body'), false);

  await expectError(() => service.getArtifact(USER, WS, MISSING), 'artifact_not_found', 404);
  assert.equal(store.state.audits.at(-1).outcome, 'denied');
  assert.deepEqual(store.state.audits.at(-1).metadata, { reason: 'artifact_not_found' });

  store.state.artifacts = [artifactRow({ division: 'aegis' })];
  await expectError(() => service.getArtifact(USER, WS, ARTIFACT), 'forbidden', 403);
  await expectError(() => service.downloadArtifact(USER, WS, ARTIFACT), 'forbidden', 403);

  store.state.role = 'owner';
  const ownerArtifact = await service.getArtifact(USER, WS, ARTIFACT);
  assert.equal(ownerArtifact.division, 'aegis');
  const outsiderStore = fakeStore();
  await expectError(
    () => createArtifactService({ store: outsiderStore }).downloadArtifact('outsider', WS, ARTIFACT),
    'workspace_not_found',
    404,
  );
});

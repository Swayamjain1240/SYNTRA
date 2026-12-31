// Small automated browser smoke test for the signed-in SYNTRA web flows (P10 follow-up).
// Runs against the local stack: web dev server, API, worker and Python AI runtime.
// Uses a fresh test account and workspace with synthetic data only.
// No real evidence, secret or provider key is used. LLM_ENABLED stays false.

import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const WEB_URL = (process.env.WEB_SMOKE_URL || 'http://127.0.0.1:5173').replace(/\/$/, '');
const API_URL = (process.env.API_SMOKE_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
const RUNTIME_URL = (process.env.RUNTIME_SMOKE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const PASSWORD = 'Smoke-Test-Password-123';
const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`;
const email = `web-smoke-${tag}@example.test`;
const workspaceName = `Web Smoke ${tag}`;
const workspaceSlug = `web-smoke-${tag}`;
const commandTitle = `Smoke command ${tag}`;
const projectName = `Smoke project ${tag}`;
const caseName = `Smoke case ${tag}`;
const evidenceText = 'synthetic smoke evidence line\n';

let checks = 0;
function ok(label) {
  checks += 1;
  console.log(`ok ${checks} - ${label}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function preflight(name, url) {
  let res;
  try {
    res = await fetch(url);
  } catch {
    throw new Error(`${name} is not reachable at ${url}. Start the local stack first (see apps/web/README.md).`);
  }
  if (!res.ok) throw new Error(`${name} at ${url} answered ${res.status}.`);
}

async function api(method, apiPath, { token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}${apiPath}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error(`${method} ${apiPath} answered ${res.status} ${data?.error || ''}`.trim());
  }
  return data;
}

async function main() {
  await preflight('Web dev server', `${WEB_URL}/`);
  await preflight('Local API', `${API_URL}/health`);
  await preflight('Python AI runtime', `${RUNTIME_URL}/health`);

  const tempDir = await mkdtemp(path.join(tmpdir(), 'syntra-web-smoke-'));
  const evidencePath = path.join(tempDir, 'smoke-auth.log');
  await writeFile(evidencePath, evidenceText, 'utf8');

  const consoleErrors = [];
  const unexpectedResponses = [];
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
    page.on('response', (response) => {
      // The app calls /api/auth/refresh once on load. A 401 there means "no session" and is expected.
      if (response.status() === 401 && response.url().endsWith('/api/auth/refresh')) return;
      if (response.status() >= 400) unexpectedResponses.push(`${response.status()} ${response.url()}`);
    });
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      const text = message.text();
      // Chrome logs the expected anonymous refresh 401 as a generic resource error. The response hook checks it.
      if (text.includes('Failed to load resource') && text.includes('401')) return;
      consoleErrors.push(`console: ${text}`);
    });

    async function waitNotice(text) {
      await page.getByRole('status').filter({ hasText: text }).waitFor();
    }

    async function openView(view, heading) {
      await page.locator(`nav a[href$="/${view}"]`).click();
      await page.getByRole('heading', { name: heading, exact: true }).waitFor();
    }

    // Register through the UI and create a workspace.
    await page.goto(WEB_URL, { waitUntil: 'domcontentloaded' });
    await page.getByRole('link', { name: 'Create account' }).click();
    await page.getByRole('heading', { name: 'Create a SYNTRA account' }).waitFor();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Display name').fill('Web Smoke User');
    await page.getByLabel('Password').fill(PASSWORD);
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL(/#\/workspaces$/);
    await page.getByRole('heading', { name: 'Workspaces', exact: true }).waitFor();
    ok('register through the login form');

    await page.getByLabel('Name').fill(workspaceName);
    await page.getByLabel('Slug').fill(workspaceSlug);
    await page.getByRole('button', { name: 'Create workspace' }).click();
    await page.waitForURL(/#\/w\/[0-9a-f-]+\/dashboard/);
    const workspaceId = page.url().match(/#\/w\/([0-9a-f-]+)\/dashboard/)[1];
    await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
    ok('create and open a workspace');

    // API setup for test agents only. The browser flows use the same account and workspace.
    const login = await api('POST', '/api/auth/login', { body: { email, password: PASSWORD } });
    const token = login.accessToken;
    const commandAgent = await api('POST', `/api/workspaces/${workspaceId}/agents`, {
      token,
      body: {
        name: 'Smoke Command Agent',
        slug: 'smoke-command-agent',
        division: 'genesis',
        role: 'Command Agent',
        description: 'Handles smoke test command workflows.',
        version: '1.0.0',
        contractVersion: '1.0',
        capabilities: ['project.planning', 'code.implementation', 'quality.verification'],
        modelPolicy: { taskClass: 'analysis', allowedProviders: [], maxTokens: 4000 },
        toolPermissions: { allow: ['artifacts.read'], deny: ['shell.exec', 'filesystem.write', 'network.request'] },
        changelog: 'Initial version',
      },
    });
    await api('PATCH', `/api/workspaces/${workspaceId}/agents/${commandAgent.agent.id}/status`, {
      token,
      body: { lifecycleState: 'active' },
    });
    const roster = await api('POST', `/api/workspaces/${workspaceId}/aegis/roster/install`, {
      token,
      body: {},
    });
    for (const agent of roster.roster.agents) {
      await api('PATCH', `/api/workspaces/${workspaceId}/agents/${agent.id}/status`, {
        token,
        body: { lifecycleState: 'active' },
      });
    }
    ok('register active command agent and AEGIS roster through the API');

    // Command Center: create, plan, approve, wait for the worker and read results.
    await openView('commands', 'Command Center');
    await page.getByLabel('Title').fill(commandTitle);
    await page.getByLabel('Objective').fill('Build a small status API for the smoke test.');
    await page.getByLabel('Divisions').selectOption('genesis');
    await page.getByRole('button', { name: 'Create command' }).click();
    await waitNotice('Command created.');
    await page.getByRole('button', { name: 'Plan command' }).click();
    await waitNotice('Plan created.');
    await page.getByRole('button', { name: 'Approve', exact: true }).first().click();
    await waitNotice('Approval recorded.');
    ok('Command Center create, plan and approve');

    let command = null;
    for (let i = 0; i < 90; i += 1) {
      const list = await api('GET', `/api/workspaces/${workspaceId}/commands`, { token });
      const found = list.commands.find((item) => item.title === commandTitle) || null;
      if (found) {
        // Command status reconciles when the command detail is read.
        const detail = await api('GET', `/api/workspaces/${workspaceId}/commands/${found.id}`, { token });
        command = detail.command;
        if (command.status === 'COMPLETED') break;
        if (['FAILED', 'CANCELLED'].includes(command.status)) {
          throw new Error(`Command workflow ended ${command.status}`);
        }
      }
      await sleep(1000);
    }
    assert.equal(command?.status, 'COMPLETED', 'command did not complete through the worker');
    await page.getByRole('button', { name: 'Refresh' }).click();
    await page.getByText('COMPLETED', { exact: true }).first().waitFor();
    await page.getByText('Requirements and plan').first().waitFor();
    ok('worker completes the command and the page shows consolidated results');

    // GENESIS: project, requirements and a design review.
    await openView('genesis', 'GENESIS');
    await page.getByLabel('Name').fill(projectName);
    await page.getByLabel('Objective').fill('Build a small smoke test service.');
    await page.getByRole('button', { name: 'Create project' }).click();
    await waitNotice('Project created.');
    await page.getByRole('button', { name: 'Save configuration' }).waitFor();
    await page.getByLabel('Stack').fill('Node.js\nPostgreSQL');
    await page.getByLabel('Constraints').fill('Local only');
    await page.getByRole('button', { name: 'Save configuration' }).click();
    await waitNotice('Project configured.');
    await page.getByRole('button', { name: 'Activate project' }).click();
    await waitNotice('Project activated.');
    await page.getByRole('button', { name: 'Analyze requirements' }).click();
    await waitNotice('New requirements draft created.');
    await page.getByRole('button', { name: 'Submit for review' }).first().click();
    await waitNotice('Requirements submitted for review.');
    await page.getByRole('button', { name: 'Approve', exact: true }).first().click();
    await waitNotice('Requirements approved.');
    await page.getByRole('button', { name: 'New architecture design' }).click();
    await waitNotice('Architecture design draft created.');
    await page.getByRole('button', { name: 'Submit for review' }).first().click();
    await waitNotice('Design submitted for review.');
    await page.getByRole('button', { name: 'Approve', exact: true }).first().click();
    await waitNotice('Design approved.');
    ok('GENESIS project, requirements and design review');

    // AEGIS: scope, authorization, evidence, orchestration and the page plan gate.
    await openView('aegis', 'AEGIS');
    await page.getByLabel('Name').fill(caseName);
    await page.getByLabel('Objective').fill('Review synthetic auth logs for the smoke test.');
    await page.getByRole('button', { name: 'Create investigation' }).click();
    await waitNotice('Investigation created in DRAFT.');
    await page.getByRole('button', { name: 'Save configuration' }).click();
    await waitNotice('Incident type saved.');
    await page.getByRole('button', { name: 'Activate investigation' }).waitFor();
    await page.getByLabel('Assets').fill('auth-logs');
    await page.getByLabel('From (local time)').fill('2026-12-01T00:00');
    await page.getByLabel('To (local time)').fill('2026-12-02T00:00');
    await page.getByRole('button', { name: 'Save scope' }).click();
    await waitNotice('Scope saved.');
    await page.getByRole('button', { name: 'Grant authorization' }).waitFor();
    await page.getByRole('textbox', { name: /^Authority/ }).fill('Smoke Test Security Manager');
    await page.getByLabel('Reference (optional)').fill('SMOKE-CASE-1');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Grant authorization' }).click();
    await waitNotice('Authorization granted.');
    await page.getByRole('button', { name: 'Revoke authorization' }).waitFor();
    await page.getByRole('button', { name: 'Activate investigation' }).click();
    await waitNotice('Investigation activated.');
    await page.getByText('Scope is locked after activation.').waitFor();
    await page.locator('input[type="file"]').setInputFiles(evidencePath);
    await page.getByLabel('File name').fill('smoke-auth.log');
    await page.getByLabel('Source').fill('auth-logs');
    await page.getByLabel('Collected at (local time)').fill('2026-12-01T10:00');
    await page.getByRole('button', { name: 'Upload evidence' }).click();
    await waitNotice('Evidence metadata and bytes stored.');
    await page.getByRole('cell', { name: 'smoke-auth.log' }).waitFor();
    await page.getByText('READY', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Plan fifteen-role investigation' }).click();
    await waitNotice('Investigation workflow planned.');
    await page.getByRole('button', { name: 'Review plan gate' }).click();
    await page.getByRole('button', { name: 'Approve plan' }).click();
    await waitNotice('Workflow plan approved.');
    ok('AEGIS scope, authorization, evidence and plan gate approval');

    let workflow = null;
    for (let i = 0; i < 150; i += 1) {
      const list = await api('GET', `/api/workspaces/${workspaceId}/aegis/investigations`, { token });
      const investigation = list.investigations.find((item) => item.name === caseName);
      if (investigation) {
        const detail = await api('GET', `/api/workspaces/${workspaceId}/aegis/investigations/${investigation.id}`, { token });
        const latest = detail.investigation.workflows?.[0];
        if (latest) {
          const res = await api('GET', `/api/workspaces/${workspaceId}/workflows/${latest.id}`, { token });
          workflow = res.workflow;
          if (workflow.status === 'COMPLETED') break;
          if (['FAILED', 'CANCELLED'].includes(workflow.status)) {
            throw new Error(`AEGIS workflow ended ${workflow.status} (${workflow.error?.code || 'no code'})`);
          }
        }
      }
      await sleep(1000);
    }
    assert.equal(workflow?.status, 'COMPLETED', 'AEGIS workflow did not complete through the worker');
    await page.getByRole('button', { name: 'Refresh' }).click();
    await page.locator('table').getByText('COMPLETED', { exact: true }).first().waitFor();
    await page.getByRole('button', { name: 'Load aggregate report' }).click();
    await page.getByText('Aggregate investigation report').waitFor();
    await page.getByRole('heading', { name: 'Evidence metadata' }).waitFor();
    await page.getByText(/smoke-auth\.log · log · auth-logs/).waitFor();
    ok('worker completes the AEGIS workflow and the aggregate report renders');

    // Artifacts: captured workflow outputs list in the new view and download through the browser.
    const artifactsRes = await api('GET', `/api/workspaces/${workspaceId}/artifacts?limit=100`, { token });
    const reportArtifact = artifactsRes.artifacts.find(
      (item) => item.workflowId === workflow.id && item.filename === `workflow-${workflow.id}.json`,
    );
    assert.ok(reportArtifact, 'AEGIS workflow report artifact must exist');
    const taskArtifact = artifactsRes.artifacts.find(
      (item) => item.workflowId === workflow.id && item.taskId && item.division === 'aegis',
    );
    assert.ok(taskArtifact, 'AEGIS task result artifact must exist');
    await openView('artifacts', 'Artifacts');
    await page.getByLabel('Division').selectOption('aegis');
    await page.getByLabel('Kind').selectOption('report');
    await page.getByText(reportArtifact.title).first().waitFor();
    await page.getByText(reportArtifact.filename).first().waitFor();
    const row = page.locator('tbody tr', { hasText: reportArtifact.filename }).first();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      row.getByRole('button', { name: 'Download' }).click(),
    ]);
    assert.equal(download.suggestedFilename(), reportArtifact.filename);
    const downloadPath = await download.path();
    const downloaded = JSON.parse(await readFile(downloadPath, 'utf8'));
    assert.equal(downloaded.type, 'workflow-report');
    assert.equal(downloaded.workflowId, workflow.id);
    assert.ok(downloaded.tasks.length >= 1, 'workflow report must include task summaries');
    ok('artifacts view lists captured workflow outputs and downloads a report');

    // Monitoring: persisted overview, agents, audit events and trace lookup.
    await openView('monitoring', 'Monitoring and observability');
    await page.getByText('Smoke Command Agent').waitFor();
    await page.getByText('Audit events').waitFor();
    await page.getByText('investigation.orchestrate', { exact: true }).first().waitFor();
    await page.getByLabel('Correlation id').fill(command.correlationId);
    await page.getByRole('button', { name: 'Load trace' }).click();
    const traceLine = page.getByText(/Workflows \d+ · Tasks \d+ · Runs \d+ · Jobs \d+ · Usage \d+/);
    await traceLine.waitFor();
    const traceText = await traceLine.textContent();
    assert.ok(Number(traceText.match(/Workflows (\d+)/)[1]) >= 1, 'trace must include the command workflow');
    ok('monitoring overview, agents, audit and trace lookup');

    // Inbox: unread notices exist, then mark all read.
    await openView('notifications', 'Notifications');
    await page.locator('section ul li').first().waitFor();
    await page.getByText(/Inbox · [1-9]\d* unread/).waitFor();
    await page.getByRole('button', { name: 'Mark all read' }).click();
    await page.getByText('Inbox · 0 unread').waitFor();
    ok('inbox shows notifications and marks all read');

    // Usage page renders the ledger summary and sections.
    await openView('usage', 'Usage');
    await page.getByText('Workspace quota').waitFor();
    await page.getByText('Recent ledger rows').waitFor();
    ok('usage page renders summary, quota and ledger');

    // Logout, log in through the form and reload to restore the session from the cookie.
    await page.getByRole('button', { name: 'Log out' }).click();
    await page.getByRole('heading', { name: 'Log in to SYNTRA' }).waitFor();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL(/#\/workspaces$/);
    await page.locator('a', { hasText: workspaceName }).click();
    await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
    await page.reload();
    await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
    ok('logout, login and refresh-cookie session restore');

    assert.deepEqual(unexpectedResponses, [], `unexpected HTTP responses: ${unexpectedResponses.join(' | ')}`);
    assert.deepEqual(consoleErrors, [], `browser console errors: ${consoleErrors.join(' | ')}`);
    ok('no browser console, page or unexpected response errors');
    console.log(`browser smoke passed (${checks} checks)`);
  } finally {
    if (browser) await browser.close();
    await rm(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('browser smoke failed:', error.message);
  process.exit(1);
});

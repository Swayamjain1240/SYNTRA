import { useState } from 'react';
import { workspaceHash, navigate } from '../lib/routes.js';
import { Alert, Button, Field, inputClass } from '../components/ui.jsx';

function LandingPage({ authed, onEnter }) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12">
      <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm sm:p-12">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-500">Local-first multi-agent control plane</p>
        <h1 className="mt-3 text-4xl font-black tracking-tight text-slate-950 sm:text-5xl">SYNTRA</h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600">
          Coordinate controlled GENESIS software engineering workflows and AEGIS defensive security
          investigations from one Command Center. State stays in PostgreSQL. Human approval gates
          stay explicit.
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <h2 className="font-semibold text-slate-900">GENESIS</h2>
            <p className="mt-1 text-sm text-slate-600">
              Projects, requirements, architecture and database designs, and a full role roster from
              product discovery to release planning.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <h2 className="font-semibold text-slate-900">AEGIS</h2>
            <p className="mt-1 text-sm text-slate-600">
              Investigations with scope, explicit authorization, bounded evidence metadata, a
              fifteen-role DAG, dispatch-time gates and an aggregate report.
            </p>
          </div>
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          {authed ? (
            <Button onClick={onEnter}>Open workspaces</Button>
          ) : (
            <>
              <a href="#/login" className="inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700">
                Log in
              </a>
              <a href="#/register" className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100">
                Create account
              </a>
            </>
          )}
        </div>
        <p className="mt-6 text-xs text-slate-500">
          Local development only. Do not send secrets, private data or real AEGIS evidence to the
          experimental model provider. No active scanning, containment or remediation action runs.
        </p>
      </div>
    </div>
  );
}

export function AuthPage({ api, mode, token: initialToken = '', onAuth, onBack }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [token, setToken] = useState(initialToken);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [localToken, setLocalToken] = useState('');
  const isRegister = mode === 'register';
  const isForgot = mode === 'forgot';
  const isReset = mode === 'reset';

  async function submit(event) {
    event.preventDefault();
    setError(null);
    setNotice('');
    if (isForgot) {
      if (!email.trim()) { setError('Enter your email address.'); return; }
      setBusy(true);
      try {
        const data = await api.request('POST', '/auth/password/forgot', { body: { email: email.trim() }, auth: false });
        setLocalToken(data.token || '');
        setNotice(data.token ? 'Local recovery token created.' : 'If the account exists, a recovery token was created.');
      } catch (err) { setError(err); } finally { setBusy(false); }
      return;
    }
    if (isReset) {
      if (!token.trim() || !password) { setError('Enter the reset token and a new password.'); return; }
      setBusy(true);
      try {
        await api.request('POST', '/auth/password/reset', { body: { token: token.trim(), password }, auth: false });
        setPassword('');
        setNotice('Password reset. Log in with the new password.');
      } catch (err) { setError(err); } finally { setBusy(false); }
      return;
    }
    if (!email.trim() || !password) {
      setError('Enter an email address and a password.');
      return;
    }
    setBusy(true);
    try {
      const data = isRegister
        ? await api.register({ email: email.trim(), password, displayName: displayName.trim() })
        : await api.login({ email: email.trim(), password });
      api.setAccessToken(data.accessToken);
      onAuth(data.user);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const title = isRegister ? 'Create a SYNTRA account' : isForgot ? 'Recover your password' : isReset ? 'Set a new password' : 'Log in to SYNTRA';
  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <button type="button" className="mb-6 text-sm font-semibold text-slate-600 underline" onClick={onBack}>
        Back to overview
      </button>
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        <p className="mt-1 text-sm text-slate-600">
          The access token stays in memory. The refresh token stays in an HttpOnly cookie.
        </p>
        {!isForgot && !isReset && (
          <div className="mt-4 flex gap-2 text-sm">
            <a href="#/login" className={`rounded-lg px-3 py-1 font-semibold ${!isRegister ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}>
              Log in
            </a>
            <a href="#/register" className={`rounded-lg px-3 py-1 font-semibold ${isRegister ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}>
              Create account
            </a>
          </div>
        )}
        <form className="mt-6 space-y-4" onSubmit={submit}>
          <Alert error={error} notice={notice} onClose={() => { setError(null); setNotice(''); }} />
          {localToken && (
            <p className="break-all rounded-lg bg-amber-50 p-3 font-mono text-xs text-amber-950">
              Local reset token: {localToken}
            </p>
          )}
          {!isReset && (
            <Field label="Email">
              <input className={inputClass} type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
            </Field>
          )}
          {isRegister && (
            <Field label="Display name" hint="Optional, up to 120 characters.">
              <input className={inputClass} type="text" autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
            </Field>
          )}
          {isReset && (
            <Field label="Reset token">
              <input className={inputClass} value={token} onChange={(event) => setToken(event.target.value)} />
            </Field>
          )}
          {!isForgot && (
            <Field label={isReset ? 'New password' : 'Password'} hint={isRegister || isReset ? 'Use 12 to 128 characters.' : 'Use your local account password.'}>
              <input
                className={inputClass}
                type="password"
                autoComplete={isRegister || isReset ? 'new-password' : 'current-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>
          )}
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? 'Working…' : isForgot ? 'Create recovery token' : isReset ? 'Reset password' : isRegister ? 'Create account' : 'Log in'}
          </Button>
        </form>
        {!isForgot && !isReset && (
          <p className="mt-4 text-xs text-slate-500">
            <a href="#/forgot" className="font-semibold text-slate-700 underline">Forgot password?</a>
            {' '}Email verification is available in Settings after login. Google login is not enabled in this local baseline.
          </p>
        )}
        {isForgot && !localToken && (
          <p className="mt-4 text-xs text-slate-500">SMTP is disabled in local mode. After you request a token, use <a href="#/reset" className="font-semibold underline">the reset page</a> with that token.</p>
        )}
      </div>
    </div>
  );
}

export function WorkspacesPage({ api, workspaces, loading, onReload, notice }) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [localNotice, setLocalNotice] = useState('');
  const [inviteToken, setInviteToken] = useState('');

  async function acceptInvite(event) {
    event.preventDefault();
    setError(null);
    setLocalNotice('');
    if (!inviteToken.trim()) { setError('Enter an invitation token.'); return; }
    setBusy(true);
    try {
      const data = await api.request('POST', '/invitations/accept', { body: { token: inviteToken.trim() } });
      setInviteToken('');
      setLocalNotice(data.alreadyMember ? 'You are already a member.' : 'Invitation accepted.');
      await onReload();
      if (data?.workspace?.id) navigate(workspaceHash(data.workspace.id, 'dashboard'));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function create(event) {
    event.preventDefault();
    setError(null);
    setLocalNotice('');
    if (!name.trim() || !slug.trim()) {
      setError('Enter a workspace name and slug.');
      return;
    }
    setBusy(true);
    try {
      const data = await api.createWorkspace({ name: name.trim(), slug: slug.trim() });
      setName('');
      setSlug('');
      setLocalNotice('Workspace created.');
      await onReload();
      if (data?.workspace?.id) navigate(workspaceHash(data.workspace.id, 'dashboard'));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <Alert error={error} notice={localNotice || notice} onClose={() => { setError(null); setLocalNotice(''); }} />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section>
          <h1 className="text-2xl font-bold text-slate-900">Workspaces</h1>
          <p className="mt-1 text-sm text-slate-600">Choose a workspace or create a new one. You see only workspaces where you are a member.</p>
          <form className="mt-4 flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-4" onSubmit={acceptInvite}>
            <input className={`${inputClass} min-w-0 flex-1`} placeholder="Paste invitation token" value={inviteToken} onChange={(event) => setInviteToken(event.target.value)} />
            <Button type="submit" variant="secondary" disabled={busy}>Accept invitation</Button>
          </form>
          {loading ? (
            <p className="mt-6 text-sm text-slate-600">Loading workspaces…</p>
          ) : workspaces.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
              No workspace yet. Create the first workspace on the right.
            </div>
          ) : (
            <ul className="mt-6 space-y-3">
              {workspaces.map((workspace) => (
                <li key={workspace.id}>
                  <a
                    href={workspaceHash(workspace.id, 'dashboard')}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-slate-400"
                  >
                    <span>
                      <span className="block font-semibold text-slate-900">{workspace.name}</span>
                      <span className="block text-xs text-slate-500">/{workspace.slug}</span>
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold uppercase text-slate-700">{workspace.role}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside>
          <form className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" onSubmit={create}>
            <h2 className="text-base font-semibold text-slate-900">Create workspace</h2>
            <div className="mt-4 space-y-3">
              <Field label="Name">
                <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={120} />
              </Field>
              <Field label="Slug" hint="Lower-case letters, numbers and hyphens, 2 to 63 characters.">
                <input className={inputClass} value={slug} onChange={(event) => setSlug(event.target.value)} maxLength={63} placeholder="local-lab" />
              </Field>
              <Button type="submit" disabled={busy} className="w-full">{busy ? 'Creating…' : 'Create workspace'}</Button>
            </div>
          </form>
        </aside>
      </div>
    </div>
  );
}

export { LandingPage };

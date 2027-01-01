import { useEffect, useState } from 'react';
import { Alert, Button, Card, Field, PageHeader, inputClass } from '../components/ui.jsx';

export default function SettingsPage({ api }) {
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [verified, setVerified] = useState(false);
  const [compact, setCompact] = useState(false);
  const [verifyToken, setVerifyToken] = useState('');
  const [localToken, setLocalToken] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [me, pref] = await Promise.all([
          api.request('GET', '/auth/me'),
          api.request('GET', '/auth/preferences'),
        ]);
        if (!active) return;
        setDisplayName(me.user.displayName || '');
        setEmail(me.user.email);
        setVerified(Boolean(me.user.emailVerified));
        setCompact(Boolean(pref.preferences.compact));
      } catch (err) {
        if (active) setError(err);
      }
    })();
    return () => { active = false; };
  }, [api]);

  async function run(fn, message) {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      await fn();
      setNotice(message);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  function saveProfile(event) {
    event.preventDefault();
    run(() => api.request('PATCH', '/auth/me', { body: { displayName: displayName.trim() } }), 'Display name saved.');
  }

  function savePreferences(event) {
    event.preventDefault();
    run(() => api.request('PATCH', '/auth/preferences', { body: { compact } }), 'Preferences saved.');
  }

  function requestVerification() {
    run(async () => {
      const res = await api.request('POST', '/auth/verify-email/request', { body: {} });
      setLocalToken(res.token || '');
      if (res.alreadyVerified) setVerified(true);
    }, 'Verification token created.');
  }

  function confirmVerification(event) {
    event.preventDefault();
    run(async () => {
      const res = await api.request('POST', '/auth/verify-email/confirm', { body: { token: verifyToken.trim() } });
      setVerified(Boolean(res.user.emailVerified));
      setVerifyToken('');
    }, 'Email verified.');
  }

  return (
    <div>
      <PageHeader title="Account settings" description="Profile, preferences and local email verification. No secret is stored in browser storage." />
      <Alert error={error} notice={notice} onClose={() => { setError(null); setNotice(''); }} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Profile" subtitle={`${email} · ${verified ? 'email verified' : 'email not verified'}`}>
          <form className="space-y-3" onSubmit={saveProfile}>
            <Field label="Display name">
              <input className={inputClass} value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={120} />
            </Field>
            <Button type="submit" disabled={busy}>Save profile</Button>
          </form>
        </Card>
        <Card title="Preferences">
          <form className="space-y-3" onSubmit={savePreferences}>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={compact} onChange={(event) => setCompact(event.target.checked)} />
              Use compact density preference
            </label>
            <Button type="submit" disabled={busy}>Save preferences</Button>
          </form>
        </Card>
        <Card title="Email verification" subtitle="SMTP is disabled in local mode. The API returns a one-time token.">
          <div className="space-y-3">
            <Button type="button" disabled={busy || verified} onClick={requestVerification}>
              {verified ? 'Email verified' : 'Create verification token'}
            </Button>
            {localToken && (
              <p className="break-all rounded-lg bg-amber-50 p-3 font-mono text-xs text-amber-950">{localToken}</p>
            )}
            <form className="space-y-2" onSubmit={confirmVerification}>
              <Field label="Verification token">
                <input className={inputClass} value={verifyToken} onChange={(event) => setVerifyToken(event.target.value)} />
              </Field>
              <Button type="submit" disabled={busy || !verifyToken.trim()}>Confirm email</Button>
            </form>
          </div>
        </Card>
        <Card title="Sessions">
          <p className="text-sm text-slate-600">Revoke every active session for this account.</p>
          <Button
            variant="danger"
            disabled={busy}
            className="mt-3"
            onClick={() => run(() => api.request('POST', '/auth/logout-all', { body: {} }), 'All sessions revoked. Log in again.')}
          >
            Log out all sessions
          </Button>
        </Card>
      </div>
    </div>
  );
}

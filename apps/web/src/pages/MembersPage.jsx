import { useState } from 'react';
import { useAsyncData } from '../lib/useAsyncData.js';
import { formatDate } from '../lib/format.js';
import { Alert, Button, Card, Empty, Field, Loading, PageHeader, StatusBadge, inputClass } from '../components/ui.jsx';

const ROLES = ['owner', 'admin', 'developer', 'security_analyst', 'viewer'];

export default function MembersPage({ api, workspace }) {
  const base = api.wsPath(workspace.id, '');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('developer');
  const [localToken, setLocalToken] = useState('');

  const state = useAsyncData(async () => {
    const [membersRes, invitationsRes] = await Promise.all([
      api.request('GET', `${base}/members`),
      api.request('GET', `${base}/invitations`),
    ]);
    return { members: membersRes.members, invitations: invitationsRes.invitations };
  }, [api, workspace.id]);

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

  async function invite(event) {
    event.preventDefault();
    if (!email.trim()) {
      setError('Enter an email address.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const res = await api.request('POST', `${base}/invitations`, {
        body: { email: email.trim(), role },
      });
      setEmail('');
      setLocalToken(res.localToken || '');
      setNotice('Invitation created. Share the local token only in this local environment.');
      await state.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const members = state.data?.members || [];
  const invitations = state.data?.invitations || [];

  return (
    <div>
      <PageHeader title="Members and settings" description="Manage workspace members, roles, invitations and workspace name. Owner/admin rules are enforced by the API.">
        <Button variant="secondary" onClick={state.reload} disabled={state.loading}>Refresh</Button>
      </PageHeader>
      <Alert error={state.error || error} notice={notice} onClose={() => { setError(null); setNotice(''); }} />
      {localToken && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">Local invitation token</p>
          <p className="mt-1 break-all font-mono text-xs">{localToken}</p>
          <p className="mt-1 text-xs">Invited user signs in, then accepts the token from the Workspaces page.</p>
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card title="Members">
            {state.loading && !state.data ? <Loading /> : members.length === 0 ? <Empty>No members.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase text-slate-500">
                    <tr><th className="py-2 pr-3">User</th><th className="py-2 pr-3">Role</th><th className="py-2 pr-3">Joined</th><th className="py-2">Actions</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {members.map((member) => (
                      <tr key={member.userId}>
                        <td className="py-2 pr-3">
                          <div className="font-semibold text-slate-900">{member.displayName || 'Unnamed'}</div>
                          <div className="text-xs text-slate-500">{member.email}</div>
                        </td>
                        <td className="py-2 pr-3">
                          <select
                            className={inputClass}
                            value={member.role}
                            disabled={busy}
                            onChange={(event) => run(
                              () => api.request('PATCH', `${base}/members/${member.userId}`, { body: { role: event.target.value } }),
                              'Member role updated.',
                            )}
                          >
                            {ROLES.map((value) => <option key={value} value={value}>{value}</option>)}
                          </select>
                        </td>
                        <td className="py-2 pr-3 text-xs text-slate-500">{formatDate(member.createdAt)}</td>
                        <td className="py-2">
                          <Button
                            variant="danger"
                            disabled={busy}
                            onClick={() => run(
                              () => api.request('DELETE', `${base}/members/${member.userId}`),
                              'Member removed.',
                            )}
                          >
                            Remove
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title="Pending invitations">
            {invitations.length === 0 ? <Empty>No pending invitations.</Empty> : (
              <ul className="space-y-2">
                {invitations.map((invitation) => (
                  <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                    <div>
                      <p className="font-semibold text-slate-900">{invitation.email}</p>
                      <p className="text-xs text-slate-500">{invitation.role} · expires {formatDate(invitation.expiresAt)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge value="PENDING" />
                      <Button variant="danger" disabled={busy} onClick={() => run(() => api.request('DELETE', `${base}/invitations/${invitation.id}`), 'Invitation revoked.')}>Revoke</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <Card title="Invite a member">
          <form className="space-y-3" onSubmit={invite}>
            <Field label="Email">
              <input className={inputClass} type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
            </Field>
            <Field label="Role">
              <select className={inputClass} value={role} onChange={(event) => setRole(event.target.value)}>
                {ROLES.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </Field>
            <Button type="submit" disabled={busy} className="w-full">{busy ? 'Working…' : 'Create invitation'}</Button>
            <p className="text-xs text-slate-500">SMTP stays disabled. In local mode the API returns a one-time token for testing.</p>
          </form>
        </Card>
      </div>
    </div>
  );
}

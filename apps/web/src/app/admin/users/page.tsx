'use client';

import { Hint } from '@/components/Hint';
import { Icon } from '@/components/Icon';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Modal } from '@/components/Modal';
import { api, type AdminUser, type LinkResult, type Role } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/date';

/** Super admin is chosen like a role, but it covers every profile. */
type Choice = Role | 'superadmin';
const CHOICES: { value: Choice; label: string }[] = [
  { value: 'viewer', label: 'Viewer' },
  { value: 'editor', label: 'Editor' },
  { value: 'admin', label: 'Admin' },
  { value: 'superadmin', label: 'Super admin (all profiles)' },
];
const labelOf = (c: Choice) => CHOICES.find((x) => x.value === c)!.label;
const toBody = (c: Choice) => (c === 'superadmin' ? { role: 'admin' as Role, superAdmin: true } : { role: c, superAdmin: false });
type AddResult = { user: AdminUser; token?: string; purpose?: 'invite' | 'reset' };
const NEW_PERSON = { name: '', email: '', choice: 'viewer' as Choice };

type Shown = { name: string; purpose: 'invite' | 'reset'; url: string; expiresAt: string };

function statusText(u: AdminUser) {
  if (u.status === 'deactivated') return { label: 'Deactivated', tone: 'off', note: '' };
  if (u.status === 'invited') {
    return u.link && !u.link.expired
      ? { label: 'Invited', tone: 'wait', note: `link works until ${fmtDate(u.link.expiresAt)}` }
      : { label: 'Invite expired', tone: 'off', note: 'make a new link' };
  }
  if (u.link && !u.link.expired) return { label: 'Active', tone: 'ok', note: `reset link works until ${fmtDate(u.link.expiresAt)}` };
  return { label: 'Active', tone: 'ok', note: '' };
}

export default function UsersPage() {
  const { user: me, loading } = useAuth();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [error, setError] = useState('');
  const [shown, setShown] = useState<Shown | null>(null);
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState(NEW_PERSON);
  const [added, setAdded] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [draft, setDraft] = useState<Choice>('viewer');
  const [confirmRemove, setConfirmRemove] = useState(false);

  const load = useCallback(async () => {
    try {
      setUsers(await api<AdminUser[]>('/users'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load users');
    }
  }, []);

  useEffect(() => {
    if (me?.superAdmin) load();
  }, [me, load]);

  async function run(fn: () => Promise<unknown>) {
    setError('');
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed');
    }
  }

  // The link carries a one-time token in the #fragment. It is shown once; only a hash is stored.
  const show = (r: LinkResult) => {
    setCopied(false);
    setShown({
      name: r.user.name,
      purpose: r.purpose,
      url: `${window.location.origin}/accept-invite#token=${r.token}`,
      expiresAt: r.user.link?.expiresAt ?? '',
    });
  };

  const profileName = me?.profiles?.find((p) => p.id === me.activeProfileId)?.name ?? 'this profile';
  const choiceOf = (u: AdminUser): Choice => (u.superAdmin ? 'superadmin' : u.memberships?.find((m) => m.profileId === me?.activeProfileId)?.role ?? 'viewer');

  const closeAdd = () => { setAdding(false); setForm(NEW_PERSON); setAddError(''); };

  // A refusal stays inside the pop-up with what was typed; the result (link or note) shows on the page.
  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setAddError(''); setError(''); setAdded(''); setShown(null);
    try {
      const r = await api<AddResult>('/users', { method: 'POST', body: { name: form.name, email: form.email, ...toBody(form.choice) } });
      if (r.token && r.purpose) show({ user: r.user, token: r.token, purpose: r.purpose });
      else {
        const next = r.user.status === 'deactivated' ? 'The account is deactivated: activate it so they can sign in.'
          : r.user.status === 'invited' ? 'The invite link already sent to them still works and now opens this profile too. If it is lost, use New invite link.'
          : 'They sign in with the password they already have.';
        setAdded(`${r.user.name} (${r.user.email}) already had an account and is now in ${profileName}. ${next}`);
      }
      closeAdd();
      await load();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Could not add this person');
    } finally {
      setBusy(false);
    }
  }

  function openRole(u: AdminUser) {
    setDraft(choiceOf(u)); setConfirmRemove(false); setEditing(u);
  }
  async function saveRole() {
    if (!editing) return;
    await run(() => api(`/users/${editing.id}/role`, { method: 'PUT', body: toBody(draft) }));
    setEditing(null);
  }
  async function removeFromProfile() {
    if (!editing) return;
    await run(() => api(`/users/${editing.id}/membership`, { method: 'DELETE' }));
    setEditing(null);
  }

  async function copy() {
    if (!shown) return;
    try {
      await navigator.clipboard.writeText(shown.url);
      setCopied(true);
    } catch {
      document.querySelector<HTMLInputElement>('#link-url')?.select(); // no clipboard access: select it so Ctrl+C works
    }
  }

  if (loading) return <p className="muted">Loading…</p>;
  if (!me?.superAdmin) return <p>Only super admins manage users and profile access.</p>;

  return (
    <>
      <div className="head-row">
        <h1>Users</h1>
        <button type="button" className="primary" onClick={() => setAdding(true)}><Icon name="plus" size={14} />Add person</button>
      </div>
      <p className="muted">People who can open <b>{profileName}</b>. To manage another profile, switch to it at the top of the sidebar.</p>
      <Hint>In a profile, a person is a <b>Viewer</b> (can only look), an <b>Editor</b> (can also add findings, notes and chart markers) or an <b>Admin</b> (can also manage that profile&apos;s data sources). A <b>super admin</b> is an admin in every profile, shows in every profile&apos;s list, and is the only one who can create profiles, save keys and manage users. You never set anyone&apos;s password: add them, then send them a one-time link so they choose their own. <b>Remove</b> takes away only this profile. <b>Deactivate</b> stops the person signing in at all, and keeps their history.</Hint>
      {error && <p className="error" role="alert">{error}</p>}
      {added && <p className="success" role="status"><Icon name="check" size={16} /> {added}</p>}

      {shown && (
        <div className="card link-card" role="status">
          <strong>{shown.purpose === 'invite' ? `Invite link for ${shown.name}` : `Password reset link for ${shown.name}`}</strong>
          <p className="muted">
            Send this to {shown.name} yourself, for example in a chat message. It works once and expires on {fmtDate(shown.expiresAt)}.
            <b> It is shown only now.</b> If you lose it, make a new one.
          </p>
          <div className="row">
            <input id="link-url" type="text" readOnly value={shown.url} onFocus={(e) => e.currentTarget.select()} aria-label="One-time link" />
            <button className="primary" onClick={copy}><Icon name={copied ? 'check' : 'copy'} size={14} />{copied ? 'Copied' : 'Copy link'}</button>
            <button onClick={() => setShown(null)}>Done</button>
          </div>
        </div>
      )}

      <div className="table-scroll"><table>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
        <tbody>
          {users.map((u) => {
            const self = u.id === me.id;
            const st = statusText(u);
            return (
              <tr key={u.id}>
                <td>{u.name}{self && <span className="muted"> (you)</span>}</td>
                <td>{u.email}</td>
                <td>{labelOf(choiceOf(u))} {!self && <button type="button" className="link" onClick={() => openRole(u)}>Change</button>}</td>
                <td><span className={`status ${st.tone}`}>{st.label}</span>{st.note && <span className="muted status-note">{st.note}</span>}</td>
                <td className="muted">{u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : 'Never'}</td>
                <td>
                  <div className="row">
                    <button disabled={self} title="Applies to every profile" onClick={() => run(() => api(`/users/${u.id}`, { method: 'PATCH', body: { active: u.status === 'deactivated' } }))}>
                      {u.status === 'deactivated' ? 'Activate' : 'Deactivate'}
                    </button>
                    {u.status !== 'deactivated' && (
                      <button onClick={() => run(async () => show(await api<LinkResult>(`/users/${u.id}/link`, { method: 'POST' })))}>
                        <Icon name="link" size={14} />{u.status === 'invited' ? 'New invite link' : 'Reset password link'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
      <Modal open={adding} onClose={closeAdd} title="Add person">
        <form className="stack" onSubmit={add}>
          <p className="muted">They are added to <b>{profileName}</b>. Someone new gets a one-time link for you to send; they choose their own password.</p>
          <label className="field"><span>Name</span>
            <input type="text" data-autofocus placeholder="Full name" required autoComplete="off" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="field"><span>Email</span>
            <input type="email" placeholder="name@company.com" required autoComplete="off" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
          <label className="field"><span>Role</span>
            <select value={form.choice} onChange={(e) => setForm({ ...form, choice: e.target.value as Choice })}>
              {CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </label>
          {form.choice === 'superadmin' && <p className="muted">A super admin is an admin in every profile and can manage profiles, keys and users.</p>}
          {addError && <p className="error" role="alert">{addError}</p>}
          <p className="row">
            <button className="primary" disabled={busy}><Icon name="plus" size={14} />Add person</button>
            <button type="button" onClick={closeAdd}>Cancel</button>
          </p>
        </form>
      </Modal>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? `Role for ${editing.name}` : 'Role'}>
        <label className="field"><span>Role in {profileName}</span>
          <select value={draft} onChange={(e) => setDraft(e.target.value as Choice)}>
            {CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>
        {editing?.superAdmin && draft !== 'superadmin' && (
          <p className="muted">They stop being a super admin. They keep this role here, plus any other profile they were added to separately.</p>
        )}
        {!editing?.superAdmin && draft === 'superadmin' && <p className="muted">They become an admin in every profile and can manage profiles, keys and users.</p>}
        <p className="row" style={{ marginTop: 14 }}><button className="primary" onClick={() => void saveRole()}>Save role</button><button onClick={() => setEditing(null)}>Cancel</button></p>
        {editing && !editing.superAdmin && (
          <div className="remove-here">
            {!confirmRemove
              ? <button type="button" onClick={() => setConfirmRemove(true)}>Remove from {profileName}</button>
              : <div className="row"><span>{editing.name} will no longer open {profileName}.</span><button type="button" className="primary" onClick={() => void removeFromProfile()}>Yes, remove</button><button type="button" onClick={() => setConfirmRemove(false)}>Keep</button></div>}
          </div>
        )}
      </Modal>
    </>
  );
}

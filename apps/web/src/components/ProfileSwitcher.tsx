'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from './AuthProvider';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { api } from '@/lib/api';
import { switchProfile } from '@/lib/profile';

/** The profile in use, with a list to switch (one click or the W key away). Everything below it in the app belongs to this profile. */
export function ProfileSwitcher() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const profiles = user?.profiles ?? [];
  const active = profiles.find((p) => p.id === user?.activeProfileId) ?? profiles[0];

  useEffect(() => {
    const openIt = () => setOpen(true);
    window.addEventListener('pt-open-profiles', openIt);
    return () => window.removeEventListener('pt-open-profiles', openIt);
  }, []);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector<HTMLElement>('button')?.focus(); } };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    box.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  if (!active) return null;
  // One profile and nobody to add another: just show its name.
  if (profiles.length < 2 && !user?.superAdmin) return <div className="profile-name" title="Profile">{active.name}</div>;

  return (
    <div className="profile-area">
    <div className="profile-switch" ref={box}>
      <button type="button" className="profile-btn" aria-haspopup="menu" aria-expanded={open} title="Switch profile (W)" onClick={() => setOpen((v) => !v)}>
        <span className="profile-dot" aria-hidden>{active.name.slice(0, 1).toUpperCase()}</span>
        <span className="profile-label"><small>Profile</small>{active.name}</span>
        <Icon name="chevronDown" size={16} />
      </button>
      {open && (
        <div className="profile-menu" role="menu" aria-label="Profiles">
          {profiles.map((p) => (
            <button key={p.id} type="button" role="menuitemradio" aria-checked={p.id === active.id} className="profile-item"
              onClick={() => (p.id === active.id ? setOpen(false) : switchProfile(p.id))}>
              <span className="profile-dot" aria-hidden>{p.name.slice(0, 1).toUpperCase()}</span>
              <span className="profile-label">{p.name}<small>{p.role}</small></span>
              {p.id === active.id && <Icon name="check" size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
    {user?.superAdmin && <AddProfile />}
    </div>
  );
}

/** A profile needs only a name. It opens on Data sources, which is where the new profile is connected. */
function AddProfile() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => { setOpen(false); setName(''); setError(''); };

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const p = await api<{ id: string }>('/profiles', { method: 'POST', body: { name } });
      switchProfile(p.id, '/admin/data');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the profile');
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="profile-add" onClick={() => setOpen(true)}><Icon name="plus" size={14} />Add profile</button>
      <Modal open={open} onClose={close} title="Add profile">
        <form onSubmit={create}>
          <p className="muted">A profile is one site or product, with its own data, connections and people.</p>
          <label className="field"><span>Profile name</span>
            <input type="text" data-autofocus required maxLength={80} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <p className="row" style={{ marginTop: 14 }}>
            <button className="primary" disabled={busy || !name.trim()}>Create profile</button>
            <button type="button" onClick={close}>Cancel</button>
          </p>
        </form>
      </Modal>
    </>
  );
}

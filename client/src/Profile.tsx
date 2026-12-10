import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { displayNameMessage, validDisplayName } from './account-validation';
import { HttpError, requestData } from './api-client';
import { home, roleLabel, type User } from './auth-api';
import { Button, Card, ErrorState, FormField } from './components/ui';
import { AccountAvatar, AccountIcon } from './components/account-icons';
import { PasswordChange } from './PasswordChange';

interface OwnProfile extends User { email: string; accountVersion: number }
interface ProfileProps {
  user: User;
  onIdentity: (user: User) => void;
  onSignIn: (notice?: string) => void;
  retryAt: number;
  onRateLimit: (deadline: number) => void;
}
const profilePath = '/account/profile';

export function Profile({ user, onIdentity, onSignIn, retryAt, onRateLimit }: ProfileProps) {
  const [saved, setSaved] = useState<OwnProfile | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [reload, setReload] = useState(0);
  const lifetime = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const callbacks = useRef({ onIdentity, onSignIn });
  callbacks.current = { onIdentity, onSignIn };

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    setFailed(false);
    void requestData<OwnProfile>(profilePath, undefined, { signal: controller.signal }).then(value => {
      if (controller.signal.aborted || !value) return;
      setSaved(value);
      setName(value.displayName);
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return;
      if (failure instanceof HttpError && failure.status === 401) callbacks.current.onSignIn();
      else setFailed(true);
    });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => { if (error && !pending) nameInput.current?.focus(); }, [error, pending]);

  async function refreshVersion(signal: AbortSignal) {
    const latest = await requestData<OwnProfile>(profilePath, undefined, { signal });
    if (signal.aborted || !latest) return;
    setSaved(latest);
    setNeedsRefresh(false);
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const signal = lifetime.current?.signal;
    if (!saved || !signal || signal.aborted || writing.current) return;
    const displayName = name.trim();
    if (!needsRefresh && displayName === saved.displayName) return;
    setMessage('');
    setError('');
    if (!needsRefresh && !validDisplayName(displayName)) { setError(displayNameMessage); return; }
    writing.current = true;
    setPending(true);
    try {
      if (needsRefresh) {
        await refreshVersion(signal);
        if (!signal.aborted) setMessage('Latest profile loaded. Your unsaved edit is ready for review.');
        return;
      }
      const result = await requestData<{ profile: OwnProfile; changed: boolean }>(profilePath,
        { displayName, expectedVersion: saved.accountVersion }, { method: 'PATCH', signal });
      if (!result || signal.aborted) return;
      setSaved(result.profile);
      setName(result.profile.displayName);
      setMessage('Profile saved.');
      const { id, role, displayName: updated } = result.profile;
      callbacks.current.onIdentity({ id, role, displayName: updated });
      try {
        const identity = await requestData<{ user: User }>('/auth/me', undefined, { signal });
        if (identity && !signal.aborted) callbacks.current.onIdentity(identity.user);
      } catch (failure) {
        if (!signal.aborted && failure instanceof HttpError && failure.status === 401) callbacks.current.onSignIn();
      }
    } catch (failure) {
      if (signal.aborted) return;
      if (failure instanceof HttpError && failure.status === 401) callbacks.current.onSignIn();
      else if (failure instanceof HttpError && failure.code === 'ACCOUNT_CHANGED') {
        setNeedsRefresh(true);
        setMessage('Your profile changed elsewhere. Your unsaved edit is kept. Review it before saving again.');
        try { await refreshVersion(signal); }
        catch (refreshFailure) {
          if (signal.aborted) return;
          if (refreshFailure instanceof HttpError && refreshFailure.status === 401) callbacks.current.onSignIn();
          else setMessage('Your unsaved edit is kept. Refresh the latest profile before saving again.');
        }
      } else if (failure instanceof HttpError && failure.status === 422 && Object.hasOwn(failure.fields, 'displayName')) {
        setError(displayNameMessage);
      } else if (failure instanceof HttpError && failure.code === 'ACCOUNT_VERSION_EXHAUSTED') {
        setMessage('This profile cannot be saved because its account version is exhausted.');
      } else {
        setMessage('Unable to save or refresh your profile. Please try again.');
      }
    } finally {
      writing.current = false;
      if (!signal.aborted) setPending(false);
    }
  }

  return <div className="profile-page">
    <header className="profile-intro">
      {user.role !== 'MANAGER' && <a href={home(user)} className="ui-ghost-link">Back to home</a>}
      <h2>My Profile</h2>
      <p>Manage your personal information and password.</p>
    </header>
    <div className="profile-summary">
      <AccountAvatar name={user.displayName} />
      <div><strong>{user.displayName}</strong><span className="profile-role-badge">{roleLabel[user.role]}</span></div>
    </div>
    <Card className="profile-card" aria-labelledby="personal-info-title">
      <h3 id="personal-info-title">Personal information</h3>
      {failed ? <ErrorState title="Unable to load your profile." onRetry={() => setReload(value => value + 1)} /> :
        saved ? <>
          <dl className="profile-identity">
            <div><dt>Email address</dt><dd>{saved.email}</dd><AccountIcon name="lock" /></div>
            <div><dt>Account role</dt><dd>{roleLabel[saved.role]}</dd><AccountIcon name="lock" /></div>
          </dl>
          <p className="profile-note">Email and role cannot be changed here.</p>
          <form onSubmit={submit} noValidate aria-busy={pending}>
            <FormField id="profile-display-name" label="Display name" error={error}>
              <input id="profile-display-name" ref={nameInput} autoComplete="name" value={name}
                disabled={pending} onChange={event => setName(event.target.value)} aria-invalid={Boolean(error)}
                aria-describedby={error ? 'profile-display-name-error' : undefined} />
            </FormField>
            {message && <p role="status">{message}</p>}
            <div className="profile-actions profile-save-actions">
              <Button type="submit" pending={pending} disabled={pending || needsRefresh || name.trim() === saved.displayName}>Save changes</Button>
              {needsRefresh && <Button type="button" variant="secondary" disabled={pending} onClick={() => void submit()}>Refresh profile</Button>}
            </div>
          </form>
        </> : <p role="status">Loading profile…</p>}
    </Card>
    {saved && <PasswordChange onSignIn={onSignIn} retryAt={retryAt} onRateLimit={onRateLimit} />}
  </div>;
}

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { hasPasswordLineBreak, newPasswordMessage, passwordHelp, validNewPassword } from './account-validation';
import { HttpError, requestData } from './api-client';
import { AccountIcon } from './components/account-icons';
import { Button, Card, FormField, InlineNotice } from './components/ui';

const inputs = [
  { name: 'currentPassword', label: 'Current password', autocomplete: 'current-password' },
  { name: 'newPassword', label: 'New password', autocomplete: 'new-password' },
  { name: 'confirmPassword', label: 'Confirm new password', autocomplete: 'new-password' },
] as const;
type Field = typeof inputs[number]['name'];
type Errors = Partial<Record<Field, string>>;
const empty = { currentPassword: '', newPassword: '', confirmPassword: '' };
const hidden = { currentPassword: false, newPassword: false, confirmPassword: false };
const messages = {
  currentPassword: 'Enter your current password (up to 256 characters).',
  newPassword: newPasswordMessage,
  confirmPassword: 'Enter the same password again.',
};

export function PasswordChange({ onSignIn, retryAt, onRateLimit }: {
  onSignIn: (notice?: string) => void;
  retryAt: number;
  onRateLimit: (deadline: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const disclosure = useRef<HTMLButtonElement>(null);
  const [values, setValues] = useState(empty);
  const [visibility, setVisibility] = useState(hidden);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.ceil((retryAt - Date.now()) / 1000)));
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (pending) return;
    const first = inputs.find(({ name }) => errors[name]);
    if (first) document.getElementById(`profile-${first.name}`)?.focus();
  }, [errors, pending]);
  useEffect(() => {
    if (!retryAt) return;
    let timer: number;
    function tick() {
      const wait = Math.max(0, retryAt - Date.now());
      setRemaining(Math.ceil(wait / 1000));
      if (wait > 0) timer = window.setTimeout(tick, Math.min(wait, 1000));
    }
    tick();
    return () => window.clearTimeout(timer);
  }, [retryAt]);

  function clear() { setValues(empty); setVisibility(hidden); }

  function collapse() {
    clear();
    setErrors({});
    setMessage('');
    setExpanded(false);
    disclosure.current?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (active.current || Date.now() < retryAt) return;
    const invalid: Errors = {};
    if (!values.currentPassword || values.currentPassword.length > 256) invalid.currentPassword = messages.currentPassword;
    if (!validNewPassword(values.newPassword)) invalid.newPassword = messages.newPassword;
    else if (values.newPassword === values.currentPassword) invalid.newPassword = 'Choose a password different from your current password.';
    if (!values.confirmPassword || values.confirmPassword !== values.newPassword) invalid.confirmPassword = messages.confirmPassword;
    setErrors(invalid);
    setMessage('');
    if (Object.keys(invalid).length) { clear(); return; }

    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setPending(true);
    try {
      await requestData('/account/password', values, { signal, expectedStatus: 204 });
      if (!signal.aborted) onSignIn('Password changed. Please sign in again.');
    } catch (failure) {
      if (signal.aborted) return;
      if (failure instanceof HttpError && failure.status === 401) onSignIn('Please sign in again.');
      else if (failure instanceof HttpError && failure.code === 'CURRENT_PASSWORD_INVALID') {
        setErrors({ currentPassword: 'The current password is incorrect.' });
      } else if (failure instanceof HttpError && failure.status === 422) {
        const rejected: Errors = {};
        for (const { name } of inputs) if (Object.hasOwn(failure.fields, name)) rejected[name] = messages[name];
        setErrors(rejected);
        if (!Object.keys(rejected).length) setMessage('Check the password fields and try again.');
      } else if (failure instanceof HttpError && failure.status === 429) {
        const delay = Math.min(900, failure.retryAfter ?? 900);
        onRateLimit(Date.now() + delay * 1000);
        setRemaining(delay);
        setMessage('Too many password change attempts.');
      } else if (failure instanceof HttpError && failure.status === 503) {
        setMessage('Password change is temporarily unavailable. Please try again later.');
      } else if (failure instanceof HttpError && failure.code === 'ACCOUNT_VERSION_EXHAUSTED') {
        setMessage('The password cannot be changed because the account version is exhausted.');
      } else if (failure instanceof HttpError) {
        setMessage('Unable to change the password. Please try again.');
      } else {
        clear();
        setMessage('We could not confirm the password change. Checking your session…');
        try {
          await requestData('/auth/me', undefined, { signal });
          if (!signal.aborted) setMessage('We could not confirm the password change. Check your current password before trying again.');
        } catch (check) {
          if (signal.aborted) return;
          if (check instanceof HttpError && check.status === 401) onSignIn('Please sign in again.');
          else setMessage('We could not confirm the password change or check your session. Try signing in.');
        }
      }
    } finally {
      active.current = null;
      if (!signal.aborted) { clear(); setPending(false); }
    }
  }

  function rejectLineBreak(name: Field, value: string, prevent: () => void) {
    if (name !== 'currentPassword' && hasPasswordLineBreak(value)) {
      prevent();
      setErrors({ [name]: 'Passwords cannot contain line breaks.' });
    }
  }

  return <Card className="profile-card" aria-labelledby="profile-security-title">
    <h3 id="profile-security-title">Security</h3>
    <button ref={disclosure} type="button" className="password-disclosure" aria-expanded={expanded}
      aria-controls="profile-password-panel" disabled={pending}
      onClick={() => expanded ? collapse() : setExpanded(true)}>
      <span className="security-icon"><AccountIcon name="lock" /></span>
      <span><strong>Change password</strong><span className="profile-note">Signs you out on all devices.</span></span>
      <span className="security-chevron"><AccountIcon name="chevron" /></span>
    </button>
    <div id="profile-password-panel" hidden={!expanded}>
      {expanded && <form className="profile-password-form" onSubmit={submit} noValidate aria-busy={pending}>
        {inputs.map(({ name, label, autocomplete }) => {
          const id = `profile-${name}`;
          const describedBy = [name === 'newPassword' && 'profile-password-help', errors[name] && `${id}-error`].filter(Boolean).join(' ');
          return <div className="profile-password-field" key={name}>
            <FormField id={id} label={label} error={errors[name]}>
              <div className="profile-password-input">
                <input id={id} type={visibility[name] ? 'text' : 'password'} autoComplete={autocomplete} value={values[name]}
                  disabled={pending} aria-invalid={Boolean(errors[name])} aria-describedby={describedBy || undefined}
                  onChange={event => setValues({ ...values, [name]: event.target.value })}
                  onPaste={event => rejectLineBreak(name, event.clipboardData.getData('text/plain'), () => event.preventDefault())}
                  onDrop={event => rejectLineBreak(name, event.dataTransfer.getData('text/plain'), () => event.preventDefault())} />
                <button className="password-eye" type="button" aria-controls={id} aria-pressed={visibility[name]}
                  aria-label={`${visibility[name] ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
                  disabled={pending} onClick={() => setVisibility({ ...visibility, [name]: !visibility[name] })}>
                  <AccountIcon name={visibility[name] ? 'eyeOff' : 'eye'} />
                </button>
              </div>
            </FormField>
            {name === 'newPassword' && <p className="profile-note" id="profile-password-help">{passwordHelp}</p>}
          </div>;
        })}
        {message && <InlineNotice>{message}</InlineNotice>}
        {remaining > 0 && <p>Try again in {remaining} seconds.</p>}
        <div className="profile-actions">
          <Button type="submit" pending={pending} disabled={pending || remaining > 0}>{pending ? 'Updating password…' : 'Update password'}</Button>
          <Button variant="secondary" type="button" disabled={pending} onClick={collapse}>Cancel</Button>
        </div>
      </form>}
    </div>
  </Card>;
}

import { useEffect, useRef, useState } from 'react';
import type { FormEvent, MouseEvent } from 'react';
import { HttpError, requestData } from './api-client';
import { displayNameMessage, hasPasswordLineBreak, newPasswordMessage, passwordHelp, validDisplayName, validNewPassword } from './account-validation';
import { Button, Card, FormField, InlineNotice } from './components/ui';

const inputs = [
  { name: 'displayName', label: 'Display name', autoComplete: 'name' },
  { name: 'email', label: 'Email', autoComplete: 'email' },
  { name: 'password', label: 'Password', autoComplete: 'new-password' },
  { name: 'confirmPassword', label: 'Confirm password', autoComplete: 'new-password' },
] as const;

type Field = typeof inputs[number]['name'];
type Fields = Partial<Record<Field, string>>;

const fieldMessage = {
  displayName: displayNameMessage,
  email: 'Enter a valid email address (up to 254 characters).',
  password: newPasswordMessage,
  confirmPassword: 'Enter the same password again.',
};

const empty = { displayName: '', email: '', password: '', confirmPassword: '' };

function validate({ displayName, email, password, confirmPassword }: typeof empty): Fields {
  const fields: Fields = {};
  if (!validDisplayName(displayName)) fields.displayName = fieldMessage.displayName;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || /[\p{Cc}\p{Cs}]/u.test(email)) {
    fields.email = fieldMessage.email;
  }
  if (!validNewPassword(password)) fields.password = fieldMessage.password;
  if (!confirmPassword || confirmPassword !== password) fields.confirmPassword = fieldMessage.confirmPassword;
  return fields;
}

export function Register({ onRegistered, onSignIn, retryAt, onRateLimit }: {
  onRegistered: () => void;
  onSignIn: (event: MouseEvent<HTMLAnchorElement>) => void;
  retryAt: number;
  onRateLimit: (retryAt: number) => void;
}) {
  const [values, setValues] = useState(empty);
  const [visible, setVisible] = useState({ password: false, confirmPassword: false });
  const [fields, setFields] = useState<Fields>({});
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.ceil((retryAt - Date.now()) / 1000)));
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (pending) return;
    const firstInvalid = inputs.find(({ name }) => fields[name]);
    if (firstInvalid) document.getElementById(`registration-${firstInvalid.name}`)?.focus();
  }, [fields, pending]);
  useEffect(() => {
    if (!retryAt) return;
    let timer: number;
    function update() {
      const wait = Math.max(0, retryAt - Date.now());
      setRemaining(Math.ceil(wait / 1000));
      if (wait > 0) timer = window.setTimeout(update, Math.min(wait, 1000));
    }
    update();
    return () => window.clearTimeout(timer);
  }, [retryAt]);

  function clearSecrets() {
    setValues(previous => ({ ...previous, password: '', confirmPassword: '' }));
    setVisible({ password: false, confirmPassword: false });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (request.current || Date.now() < retryAt) return;
    const body = { ...values, displayName: values.displayName.trim(), email: values.email.trim().toLowerCase() };
    const errors = validate(body);
    setFields(errors);
    setMessage('');
    if (Object.keys(errors).length) {
      clearSecrets();
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    try {
      await requestData<unknown>('/auth/register', body, { signal: controller.signal, expectedStatus: 201 });
      if (!controller.signal.aborted) onRegistered();
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof HttpError && error.status === 409) {
        setFields({ email: 'This email address is unavailable.' });
      } else if (error instanceof HttpError && error.status === 422) {
        const errors: Fields = {};
        for (const { name } of inputs) if (Object.hasOwn(error.fields, name)) errors[name] = fieldMessage[name];
        setFields(errors);
        if (Object.keys(errors).length === 0 || Object.hasOwn(error.fields, 'form')) setMessage('Please check the registration fields and try again.');
      } else if (error instanceof HttpError && error.status === 429) {
        const seconds = Math.min(error.retryAfter ?? 900, 900);
        onRateLimit(Date.now() + seconds * 1000);
        setRemaining(seconds);
        setMessage('Too many registration attempts.');
      } else if (error instanceof HttpError && error.status === 503) {
        setMessage('Registration is temporarily unavailable. Please try again later.');
      } else if (error instanceof HttpError && [400, 403, 413, 415].includes(error.status)) {
        setMessage('Unable to submit registration. Please check the form and try again.');
      } else {
        setMessage('We could not confirm whether your account was created. Try signing in to check.');
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) {
        clearSecrets();
        setPending(false);
      }
    }
  }

  return <Card className="card login-card registration-card" aria-labelledby="register-title" title="Create account" titleId="register-title" badge="R">
    <form noValidate onSubmit={submit} aria-busy={pending}>
      {inputs.map(({ name, label, autoComplete }) => {
        const id = `registration-${name}`;
        const secret = name === 'password' || name === 'confirmPassword';
        const description = [name === 'password' && 'registration-password-help', fields[name] && `${id}-error`].filter(Boolean).join(' ');
        return <div className="registration-field" key={name}>
          <FormField id={id} label={label} error={fields[name]}>
            <input id={id} name={name} type={secret ? (visible[name] ? 'text' : 'password') : name === 'email' ? 'email' : 'text'}
              autoComplete={autoComplete} required value={values[name]} disabled={pending} aria-invalid={Boolean(fields[name])}
              aria-describedby={description || undefined}
              onPaste={event => {
                if (!secret || !hasPasswordLineBreak(event.clipboardData.getData('text/plain'))) return;
                event.preventDefault();
                setFields({ [name]: 'Passwords cannot contain line breaks.' });
              }}
              onDrop={event => {
                if (!secret || !hasPasswordLineBreak(event.dataTransfer.getData('text/plain'))) return;
                event.preventDefault();
                setFields({ [name]: 'Passwords cannot contain line breaks.' });
              }}
              onChange={event => setValues({ ...values, [name]: event.target.value })} />
          </FormField>
          {name === 'password' && <p className="registration-password-help" id="registration-password-help">
            {passwordHelp}
          </p>}
          {secret && <Button variant="secondary" className="password-toggle" type="button" disabled={pending}
            aria-controls={id} aria-pressed={visible[name]} onClick={() => setVisible({ ...visible, [name]: !visible[name] })}>
            {visible[name] ? 'Hide' : 'Show'} {name === 'password' ? 'password' : 'confirmation'}
          </Button>}
        </div>;
      })}
      {message && <InlineNotice>{message}</InlineNotice>}
      {retryAt > 0 && <p className="registration-retry" role={remaining > 0 ? undefined : 'status'}>
        {remaining > 0 ? `Try again in ${remaining} ${remaining === 1 ? 'second' : 'seconds'}.` : 'You can try again now.'}
      </p>}
      <Button type="submit" pending={pending} disabled={pending || remaining > 0}>{pending ? 'Creating account…' : 'Create account'}</Button>
      {pending && <span role="status">Creating account. Please wait.</span>}
    </form>
    <p className="registration-sign-in">Already have an account? <a className="ui-ghost-link" href="/login" onClick={onSignIn}>Sign in</a></p>
  </Card>;
}

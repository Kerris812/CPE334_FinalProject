import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { HttpError, requestData } from './api-client';
import { displayNameMessage, newPasswordMessage, passwordHelp, validDisplayName, validNewPassword } from './account-validation';
import { Button, Card, EmptyState, ErrorState, FormField, InlineNotice, PageHeader } from './components/ui';

interface Queue { id: string; code: string; name?: string }
export interface ManagedUser {
  id: string; displayName: string; email: string; role: 'CUSTOMER' | 'OPERATOR';
  status: 'ACTIVE' | 'INACTIVE' | 'DELETED'; createdAt: string; deletedAt: string | null;
  accountVersion: number; queues: Queue[];
}
interface Listing {
  asOf: string; items: ManagedUser[]; page: { nextCursor: string | null };
}
type Filters = { q: string; role: string; status: string };
type DialogAction = 'create' | 'edit' | 'activate' | 'deactivate' | 'delete';
type DialogState = { action: DialogAction; user?: ManagedUser };
const blank: Filters = { q: '', role: '', status: '' };
const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });
const titles: Record<DialogAction, string> = { create: 'Create account', edit: 'Edit account', activate: 'Activate account', deactivate: 'Deactivate account', delete: 'Delete account' };

function AccountDialog({ state, queues, onClose, onSaved, onExpired, onDenied, onConflict }: {
  state: DialogState; queues: Queue[]; onClose: () => void; onSaved: (message: string) => void;
  onExpired: () => void; onDenied: () => void; onConflict: (message: string) => void;
}) {
  const { action, user } = state;
  const create = action === 'create';
  const edit = action === 'edit';
  const [displayName, setName] = useState(user?.displayName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [role, setRole] = useState<'CUSTOMER' | 'OPERATOR'>('CUSTOMER');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmation] = useState('');
  const [queueIds, setQueueIds] = useState(queues.map(queue => queue.id));
  const [fields, setFields] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const sending = useRef(false);
  const alive = useRef(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    alive.current = true;
    const previous = document.activeElement as HTMLElement | null;
    const element = dialog.current;
    element?.showModal();
    (first.current ?? element?.querySelector<HTMLElement>('button'))?.focus();
    return () => {
      alive.current = false;
      element?.close();
      if (previous?.isConnected) previous.focus();
      else document.getElementById('manager-results')?.focus();
    };
  }, []);
  function close() { if (!sending.current) onClose(); }
  function focusError(errors: Record<string, string>) {
    const key = Object.keys(errors)[0];
    document.getElementById(`manager-${key}`)?.focus();
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    const errors: Record<string, string> = {};
    if (create || edit) {
      if (!validDisplayName(displayName.trim())) errors.displayName = displayNameMessage;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 254 || /[\p{Cc}\p{Cs}]/u.test(email)) errors.email = 'Enter a valid email address.';
    }
    if (create) {
      if (!validNewPassword(password)) errors.password = newPasswordMessage;
      if (password !== confirmPassword) errors.confirmPassword = 'Enter the same password again.';
      if (role === 'OPERATOR' && !queueIds.length) errors.queueIds = 'Select at least one queue.';
    }
    setFields(errors); setMessage('');
    if (Object.keys(errors).length) { focusError(errors); return; }
    sending.current = true; setPending(true);
    const path = '/manager/users' + (user ? `/${user.id}` : '');
    try {
      if (create) {
        await requestData<ManagedUser>(path, { displayName: displayName.trim(), email: email.trim(), role, password, confirmPassword,
          ...(role === 'OPERATOR' ? { queueIds } : {}) }, { expectedStatus: 201 });
      } else if (edit && user) {
        await requestData(path, { displayName: displayName.trim(), email: email.trim(), expectedVersion: user.accountVersion }, { method: 'PATCH' });
      } else if (user) {
        if (action === 'delete') await requestData(path, { expectedVersion: user.accountVersion }, { method: 'DELETE', expectedStatus: 204 });
        else await requestData(path + '/status', { isActive: action === 'activate', expectedVersion: user.accountVersion });
      }
      if (alive.current) onSaved(create ? 'Account created. The current filters may hide it.' : 'Account updated.');
    } catch (error) {
      if (!alive.current || (error instanceof DOMException && error.name === 'AbortError')) return;
      if (error instanceof HttpError && error.status === 401) onExpired();
      else if (error instanceof HttpError && error.status === 403) onDenied();
      else if (error instanceof HttpError && (error.status === 409 || error.status === 404)) {
        const conflict = error.code === 'CUSTOMER_HAS_ACTIVE_ENTRY' ? 'Resolve this customer’s active queue entry before deactivating or deleting the account.' :
          error.code === 'EMAIL_UNAVAILABLE' ? 'This email address is unavailable. Review the account and try another email.' :
          error.code === 'ACCOUNT_VERSION_EXHAUSTED' ? 'This account cannot accept further changes. Contact support.' : 'The account changed or is no longer available. Review the refreshed list before trying again.';
        onConflict(conflict);
      } else if (error instanceof HttpError && error.status === 422) {
        setFields(error.fields); focusError(error.fields);
      } else {
        // A lost response may follow a committed write. Close stale confirmation,
        // refresh reads and require a new deliberate action instead of replaying.
        onConflict('Unable to confirm the update. Check the refreshed accounts before trying again.');
      }
    } finally {
      sending.current = false;
      if (alive.current) { setPending(false); setPassword(''); setConfirmation(''); }
    }
  }
  function trapFocus(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return;
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('input:not(:disabled),select:not(:disabled),button:not(:disabled),a[href]')];
    const firstControl = controls[0]; const last = controls.at(-1);
    if (!firstControl || !last) event.preventDefault();
    else if (event.shiftKey ? document.activeElement === firstControl : document.activeElement === last) {
      event.preventDefault(); (event.shiftKey ? last : firstControl).focus();
    }
  }
  return <dialog ref={dialog} className="termination-dialog manager-dialog" aria-labelledby="manager-dialog-title" onKeyDown={trapFocus}
    onCancel={event => { event.preventDefault(); close(); }}>
    <form onSubmit={submit} noValidate aria-busy={pending}>
      <h3 id="manager-dialog-title">{titles[action]}</h3>
      {user && <p className="manager-target">{user.displayName} · {user.email}</p>}
      {(create || edit) && <>
        <FormField id="manager-displayName" label="Display name" error={fields.displayName}>
          <input ref={first} id="manager-displayName" value={displayName} onChange={event => setName(event.target.value)} disabled={pending} autoComplete="name"
            aria-invalid={!!fields.displayName} aria-describedby={fields.displayName ? 'manager-displayName-error' : undefined} />
        </FormField>
        <FormField id="manager-email" label="Email" error={fields.email}>
          <input id="manager-email" type="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} disabled={pending} autoComplete="email"
            aria-invalid={!!fields.email} aria-describedby={fields.email ? 'manager-email-error' : undefined} />
        </FormField>
      </>}
      {edit && <><p>Role: {user?.role === 'OPERATOR' ? 'Operator' : 'Customer'}</p>
        {user?.role === 'OPERATOR' && <p>Assigned queues: {user.queues.map(queue => queue.code).join(', ') || 'None'}</p>}
        <p>Changing the email signs this account out on all devices.</p></>}
      {create && <>
        <FormField id="manager-role" label="Role" error={fields.role}>
          <select id="manager-role" value={role} onChange={event => setRole(event.target.value as typeof role)} disabled={pending}
            aria-invalid={!!fields.role} aria-describedby={fields.role ? 'manager-role-error' : undefined}>
            <option value="CUSTOMER">Customer</option><option value="OPERATOR">Operator</option>
          </select>
        </FormField>
        {role === 'OPERATOR' && <fieldset id="manager-queueIds" tabIndex={-1} aria-describedby={fields.queueIds ? 'manager-queueIds-error' : undefined}>
          <legend>Assigned queues</legend>
          {queues.map(queue => <label className="manager-checkbox" key={queue.id}><input type="checkbox" checked={queueIds.includes(queue.id)} disabled={pending}
            onChange={event => setQueueIds(previous => event.target.checked ? [...previous, queue.id] : previous.filter(id => id !== queue.id))} />Queue {queue.code}</label>)}
          {!queues.length && <p>Restaurant queues are unavailable. Refresh the accounts page before creating an Operator.</p>}
          {fields.queueIds && <InlineNotice id="manager-queueIds-error">{fields.queueIds}</InlineNotice>}
        </fieldset>}
        <p id="manager-password-help">{passwordHelp} This sets the initial password; no email invitation is sent.</p>
        <FormField id="manager-password" label="Password" error={fields.password}>
          <input id="manager-password" type="password" value={password} onChange={event => setPassword(event.target.value)} disabled={pending} autoComplete="new-password"
            aria-invalid={!!fields.password} aria-describedby={fields.password ? 'manager-password-help manager-password-error' : 'manager-password-help'} />
        </FormField>
        <FormField id="manager-confirmPassword" label="Confirm password" error={fields.confirmPassword}>
          <input id="manager-confirmPassword" type="password" value={confirmPassword} onChange={event => setConfirmation(event.target.value)} disabled={pending} autoComplete="new-password"
            aria-invalid={!!fields.confirmPassword} aria-describedby={fields.confirmPassword ? 'manager-confirmPassword-error' : undefined} />
        </FormField>
      </>}
      {action === 'deactivate' && <p>This blocks sign-in and signs the account out on all devices. You can activate it again later.</p>}
      {action === 'activate' && <p>This restores sign-in access. The user must sign in again; previous sessions remain revoked.</p>}
      {action === 'delete' && <p>This removes account access and keeps service and audit history. Deletion cannot be undone here.</p>}
      {['deactivate', 'delete'].includes(action) && <p>{user?.role === 'CUSTOMER' ? 'Customers with active queue entries must finish or cancel through the existing queue workflow first.' : 'Other assigned Operators may finish active service. Counters and queue entries are preserved.'}</p>}
      {fields.form && <InlineNotice>{fields.form}</InlineNotice>}{message && <InlineNotice>{message}</InlineNotice>}
      <div className="manager-actions">
        <Button type="button" variant="secondary" onClick={close} disabled={pending}>Cancel</Button>
        <Button type="submit" pending={pending} disabled={pending || (create && role === 'OPERATOR' && !queues.length)}>{pending ? 'Saving…' : titles[action]}</Button>
      </div>
    </form>
  </dialog>;
}

export function ManagerUsers({ onUnauthenticated }: { onUnauthenticated: () => void }) {
  const [draft, setDraft] = useState<Filters>(blank);
  const [query, setQuery] = useState({ filters: blank, cursor: '' });
  const [result, setResult] = useState<Listing | null>(null);
  const [queues, setQueues] = useState<Queue[]>([]);
  const [queuesReady, setQueuesReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [failure, setFailure] = useState<'load' | 'forbidden' | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const generation = useRef(0);
  const detailAbort = useRef<AbortController | null>(null);
  const expired = useRef(onUnauthenticated); expired.current = onUnauthenticated;
  const heading = useRef<HTMLHeadingElement>(null);
  const focusResults = useRef(false);
  function denied() { generation.current++; setResult(null); setDialog(null); setQueues([]); setFailure('forbidden'); setLoading(false); }
  useEffect(() => {
    const controller = new AbortController();
    const revision = generation.current;
    const current = () => !controller.signal.aborted && revision === generation.current;
    const params = new URLSearchParams();
    Object.entries({ ...query.filters, cursor: query.cursor }).forEach(([key, value]) => { if (value) params.set(key, value); });
    setQueuesReady(false);
    void Promise.all([
      requestData<Listing>('/manager/users' + (params.size ? `?${params}` : ''), undefined, { signal: controller.signal }),
      requestData<Queue[]>('/manager/queues', undefined, { signal: controller.signal }),
    ]).then(([data, choices]) => {
      if (!current()) return;
      if (!data || !choices) throw new Error('Missing account resource.');
      setResult(data); setQueues(choices); setQueuesReady(true);
    }).catch(error => {
      if (!current()) return;
      setResult(null);
      if (error instanceof HttpError && error.status === 401) expired.current();
      else if (error instanceof HttpError && error.status === 403) denied();
      else {
        setFailure('load');
        if (error instanceof HttpError && error.status === 422) {
          setFields(error.fields);
          document.getElementById(`manager-filter-${Object.keys(error.fields)[0]}`)?.focus();
        }
      }
    }).finally(() => { if (current()) setLoading(false); });
    return () => controller.abort();
  }, [query]);
  useEffect(() => () => { detailAbort.current?.abort(); }, []);
  useEffect(() => {
    if (!loading && focusResults.current) { focusResults.current = false; heading.current?.focus(); }
  }, [loading]);
  function load(filters = query.filters, cursor = '') {
    detailAbort.current?.abort(); setOpening(false);
    generation.current++; setLoading(true); setResult(null); setFailure(null); setFields({});
    focusResults.current = true; setQuery({ filters, cursor });
  }
  async function open(action: DialogAction, user?: ManagedUser) {
    if (opening || dialog || loading || failure) return;
    setNotice('');
    if (action === 'create') { setDialog({ action }); return; }
    if (!user) return;
    const controller = new AbortController(); detailAbort.current?.abort(); detailAbort.current = controller;
    const revision = generation.current;
    setOpening(true);
    try {
      const data = await requestData<ManagedUser>(`/manager/users/${user.id}`, undefined, { signal: controller.signal });
      if (!controller.signal.aborted && revision === generation.current && data) setDialog({ action, user: data });
    } catch (error) {
      if (controller.signal.aborted || revision !== generation.current) return;
      if (error instanceof HttpError && error.status === 401) expired.current();
      else if (error instanceof HttpError && error.status === 403) denied();
      else { setNotice('The account could not be loaded. Review the refreshed accounts before trying again.'); load(); }
    } finally { if (!controller.signal.aborted) setOpening(false); }
  }
  function apply(event: FormEvent) {
    event.preventDefault(); setNotice('');
    const q = draft.q.trim();
    if ([...q].length > 100 || /[\p{Cc}\p{Cs}]/u.test(q)) {
      setFields({ q: 'Enter a name or email of at most 100 characters.' }); document.getElementById('manager-filter-q')?.focus(); return;
    }
    load({ ...draft, q });
  }
  if (failure === 'forbidden') return <Card title="Access denied"><p>You do not have permission to manage accounts.</p><a className="ui-ghost-link" href="/account/profile">My Profile</a></Card>;
  const disabled = loading || opening || !!failure || !!dialog;
  return <div className="manager-page">
    <PageHeader id="manager-title" action={<Button onClick={() => void open('create')} disabled={disabled || !queuesReady}>Create account</Button>}>Accounts</PageHeader>
    <p className="ui-card-description">Manage Customer and Operator access. Service and queue history are preserved.</p>
    <Card title="Find accounts" titleAs="h3"><form noValidate onSubmit={apply}>
      <div className="manager-fields">
        <div><FormField id="manager-filter-q" label="Name or email" error={fields.q}>
          <input id="manager-filter-q" type="search" value={draft.q} onChange={event => setDraft({ ...draft, q: event.target.value })}
            aria-invalid={!!fields.q} aria-describedby={fields.q ? 'manager-filter-q-error' : undefined} />
        </FormField></div>
        <div><FormField id="manager-filter-role" label="Role" error={fields.role}>
          <select id="manager-filter-role" value={draft.role} onChange={event => setDraft({ ...draft, role: event.target.value })}>
            <option value="">All roles</option><option value="CUSTOMER">Customer</option><option value="OPERATOR">Operator</option>
          </select>
        </FormField></div>
        <div><FormField id="manager-filter-status" label="Status" error={fields.status}>
          <select id="manager-filter-status" value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value })}>
            <option value="">Active and inactive</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="DELETED">Deleted</option>
          </select>
        </FormField></div>
      </div>
      <div className="manager-actions"><Button type="submit" disabled={!!dialog}>Apply filters</Button>
        <Button type="button" variant="secondary" disabled={!!dialog} onClick={() => { setDraft(blank); setNotice(''); load(blank); }}>Clear filters</Button></div>
    </form></Card>
    {notice && <p role="status" className="ui-notice">{notice}</p>}
    <section aria-labelledby="manager-results">
      <div className="manager-actions manager-results-header"><h3 id="manager-results" ref={heading} tabIndex={-1}>Customer and Operator accounts</h3>
        <Button variant="secondary" disabled={!!dialog} onClick={() => { setNotice(''); load(); }}>Refresh accounts</Button></div>
      {result && <p className="ui-card-description">Updated <time dateTime={result.asOf}>{dateFormat.format(new Date(result.asOf))}</time> (Bangkok time)</p>}
      {loading && <p role="status">Loading accounts…</p>}{opening && <p role="status">Loading account details…</p>}
      {failure === 'load' && <Card><ErrorState title="Unable to load accounts." onRetry={() => load(query.filters, query.cursor)} /></Card>}
      {result && !result.items.length && <Card><EmptyState title={Object.values(query.filters).some(Boolean) ? 'No accounts match these filters' : 'No Customer or Operator accounts yet'} helper="Create an account or adjust the filters." /></Card>}
      {!!result?.items.length && <ul className="manager-accounts" aria-label="Managed accounts">{result.items.map(user => <li key={user.id}>
        <Card title={user.displayName} titleAs="h4">
          <dl className="manager-details">
            <div><dt>Email</dt><dd>{user.email}</dd></div><div><dt>Role</dt><dd>{user.role === 'OPERATOR' ? 'Operator' : 'Customer'}</dd></div>
            <div><dt>Status</dt><dd>{user.status === 'ACTIVE' ? 'Active' : user.status === 'INACTIVE' ? 'Inactive' : 'Deleted'}</dd></div>
            <div><dt>Created</dt><dd>{dateFormat.format(new Date(user.createdAt))}</dd></div>
            {user.role === 'OPERATOR' && <div><dt>Queues</dt><dd>{user.queues.map(queue => queue.code).join(', ') || 'None'}</dd></div>}
          </dl>
          {user.status !== 'DELETED' && <div className="manager-actions" role="group" aria-label={`Actions for ${user.displayName}`}>
            <Button variant="secondary" disabled={disabled} onClick={() => void open('edit', user)}>Edit</Button>
            <Button variant="secondary" disabled={disabled} onClick={() => void open(user.status === 'ACTIVE' ? 'deactivate' : 'activate', user)}>{user.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</Button>
            <Button variant="ghost" disabled={disabled} onClick={() => void open('delete', user)}>Delete</Button>
          </div>}
        </Card>
      </li>)}</ul>}
      <div className="manager-actions">
        {query.cursor && <Button variant="secondary" disabled={disabled} onClick={() => load()}>Back to first page</Button>}
        {result?.page.nextCursor && <Button variant="secondary" disabled={disabled} onClick={() => load(query.filters, result.page.nextCursor!)}>Next page</Button>}
      </div>
    </section>
    {dialog && <AccountDialog state={dialog} queues={queues} onClose={() => setDialog(null)} onExpired={onUnauthenticated} onDenied={denied}
      onSaved={message => { setDialog(null); setNotice(message); load(); }}
      onConflict={message => { setDialog(null); setNotice(message); load(query.filters, query.cursor); }} />}
  </div>;
}

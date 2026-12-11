import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { HttpError, requestData } from './api-client';
import { ManagerIcon } from './components/ManagerIcon';
import { displayNameMessage, newPasswordMessage, passwordHelp, validDisplayName, validNewPassword } from './account-validation';
import { Button, Card, EmptyState, ErrorState, FormField, InlineNotice } from './components/ui';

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
const createdDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', dateStyle: 'medium' });
const titles: Record<DialogAction, string> = { create: 'Create account', edit: 'Edit account', activate: 'Activate account', deactivate: 'Deactivate account', delete: 'Delete account' };

function AccountActions({ user, disabled, onAction }: { user: ManagedUser; disabled: boolean; onAction: (action: DialogAction, user: ManagedUser) => void }) {
  const [expanded, setExpanded] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded) return;
    function outside(event: PointerEvent) { if (!container.current?.contains(event.target as Node)) setExpanded(false); }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [expanded]);
  function choose(action: DialogAction) { trigger.current?.focus(); setExpanded(false); onAction(action, user); }
  return <div ref={container} className="accounts-action-menu" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false); }} onKeyDown={event => {
    if (event.key === 'Escape') { event.stopPropagation(); setExpanded(false); trigger.current?.focus(); }
  }}>
    <button ref={trigger} type="button" className="ui-button ui-button--ghost accounts-more" aria-label={`Actions for ${user.displayName}`} aria-expanded={expanded} disabled={disabled} onClick={() => setExpanded(value => !value)}><ManagerIcon name="more" /></button>
    {expanded && <div className="accounts-action-panel" role="group" aria-label={`Actions for ${user.displayName}`}>
      {user.status !== 'DELETED' && <Button variant="ghost" aria-label="Edit" onClick={() => choose('edit')}><ManagerIcon name="edit" />Edit account</Button>}
      <a href={`/manager/activity?targetUserId=${user.id}`}><ManagerIcon name="history" />View account activity</a>
      {user.status !== 'DELETED' && <>
        <Button variant="ghost" onClick={() => choose(user.status === 'ACTIVE' ? 'deactivate' : 'activate')}><ManagerIcon name="userStatus" />{user.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}</Button>
        <Button variant="ghost" className="ui-button--danger" aria-label="Delete" onClick={() => choose('delete')}><ManagerIcon name="trash" />Delete account</Button>
      </>}
    </div>}
  </div>;
}

function AccountDialog({ state, queues, returnFocus, onClose, onSaved, onExpired, onDenied, onConflict }: {
  state: DialogState; queues: Queue[]; returnFocus: HTMLElement | null; onClose: () => void; onSaved: (message: string) => void;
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
  const [visiblePasswords, setVisiblePasswords] = useState({ password: false, confirmation: false });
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
    const previous = returnFocus ?? document.activeElement as HTMLElement | null;
    const element = dialog.current;
    element?.showModal();
    (first.current ?? element?.querySelector<HTMLElement>('button'))?.focus();
    return () => {
      alive.current = false;
      element?.close();
      if (previous?.isConnected && previous.tagName !== 'BODY' && !(previous instanceof HTMLButtonElement && previous.disabled)) previous.focus();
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
  return <dialog ref={dialog} className={`termination-dialog manager-dialog button-system ${create ? 'manager-create-dialog' : ''}`} aria-labelledby="manager-dialog-title" onKeyDown={trapFocus}
    onCancel={event => { event.preventDefault(); close(); }}>
    <form onSubmit={submit} noValidate aria-busy={pending}>
      <header className="manager-dialog-heading">
        <h3 id="manager-dialog-title">{titles[action]}</h3>
        {create && <><p>No invitation email is sent. Share the password with them directly.</p>
          <Button type="button" variant="ghost" className="manager-dialog-close" aria-label="Close create account" onClick={close} disabled={pending}><ManagerIcon name="close" /></Button></>}
      </header>
      {user && <p className="manager-target">{user.displayName} · {user.email}</p>}
      {(create || edit) && <>
        <div className="manager-account-field"><FormField id="manager-displayName" label="Display name" error={fields.displayName}>
          <input ref={first} id="manager-displayName" value={displayName} onChange={event => setName(event.target.value)} disabled={pending} autoComplete="name"
            aria-invalid={!!fields.displayName} aria-describedby={fields.displayName ? 'manager-displayName-error' : undefined} />
        </FormField></div>
        <div className="manager-account-field"><FormField id="manager-email" label="Email" error={fields.email}>
          <input id="manager-email" type="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} disabled={pending} autoComplete="email"
            aria-invalid={!!fields.email} aria-describedby={fields.email ? 'manager-email-error' : undefined} />
        </FormField></div>
      </>}
      {edit && <><p>Role: {user?.role === 'OPERATOR' ? 'Operator' : 'Customer'}</p>
        {user?.role === 'OPERATOR' && <p>Assigned queues: {user.queues.map(queue => queue.code).join(', ') || 'None'}</p>}
        <p>Changing the email signs this account out on all devices.</p></>}
      {create && <>
        <div className="manager-account-field manager-account-field--wide"><FormField id="manager-role" label="Role" error={fields.role}>
          <select id="manager-role" value={role} onChange={event => setRole(event.target.value as typeof role)} disabled={pending}
            aria-invalid={!!fields.role} aria-describedby={fields.role ? 'manager-role-error' : undefined}>
            <option value="CUSTOMER">Customer</option><option value="OPERATOR">Operator</option>
          </select>
        </FormField></div>
        {role === 'OPERATOR' && <fieldset id="manager-queueIds" tabIndex={-1} aria-describedby={fields.queueIds ? 'manager-queueIds-error' : undefined}>
          <legend>Assigned queues</legend>
          {queues.map(queue => <label className="manager-checkbox" key={queue.id}><input type="checkbox" checked={queueIds.includes(queue.id)} disabled={pending}
            onChange={event => setQueueIds(previous => event.target.checked ? [...previous, queue.id] : previous.filter(id => id !== queue.id))} />Queue {queue.code}</label>)}
          {!queues.length && <p>Restaurant queues are unavailable. Refresh the accounts page before creating an Operator.</p>}
          {fields.queueIds && <InlineNotice id="manager-queueIds-error">{fields.queueIds}</InlineNotice>}
        </fieldset>}
        <div className="manager-account-field"><FormField id="manager-password" label="Password" error={fields.password}>
          <div className="manager-password-control"><input id="manager-password" type={visiblePasswords.password ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} disabled={pending} autoComplete="new-password"
            aria-invalid={!!fields.password} aria-describedby={fields.password ? 'manager-password-help manager-password-error' : 'manager-password-help'} />
          <Button type="button" variant="ghost" className="manager-password-toggle" aria-label={visiblePasswords.password ? 'Hide password' : 'Show password'} aria-pressed={visiblePasswords.password} onClick={() => setVisiblePasswords(previous => ({ ...previous, password: !previous.password }))} disabled={pending}><ManagerIcon name="eye" /></Button></div>
        </FormField><p id="manager-password-help" className="manager-password-help">At least 15 characters<span className="accounts-sr-only">. {passwordHelp}</span></p></div>
        <div className="manager-account-field"><FormField id="manager-confirmPassword" label="Confirm password" error={fields.confirmPassword}>
          <div className="manager-password-control"><input id="manager-confirmPassword" type={visiblePasswords.confirmation ? 'text' : 'password'} value={confirmPassword} onChange={event => setConfirmation(event.target.value)} disabled={pending} autoComplete="new-password"
            aria-invalid={!!fields.confirmPassword} aria-describedby={fields.confirmPassword ? 'manager-confirmPassword-error' : undefined} />
          <Button type="button" variant="ghost" className="manager-password-toggle" aria-label={visiblePasswords.confirmation ? 'Hide confirm password' : 'Show confirm password'} aria-pressed={visiblePasswords.confirmation} onClick={() => setVisiblePasswords(previous => ({ ...previous, confirmation: !previous.confirmation }))} disabled={pending}><ManagerIcon name="eye" /></Button></div>
        </FormField></div>
      </>}
      {action === 'deactivate' && <p>This blocks sign-in and signs the account out on all devices. You can activate it again later.</p>}
      {action === 'activate' && <p>This restores sign-in access. The user must sign in again; previous sessions remain revoked.</p>}
      {action === 'delete' && <p>This removes account access and keeps service and audit history. Deletion cannot be undone here.</p>}
      {['deactivate', 'delete'].includes(action) && <p>{user?.role === 'CUSTOMER' ? 'Customers with active queue entries must finish or cancel through the existing queue workflow first.' : 'Other assigned Operators may finish active service. Counters and queue entries are preserved.'}</p>}
      {fields.form && <InlineNotice>{fields.form}</InlineNotice>}{message && <InlineNotice>{message}</InlineNotice>}
      <div className="manager-actions manager-dialog-footer">
        <Button type="button" variant={create ? 'ghost' : 'secondary'} onClick={close} disabled={pending}>Cancel</Button>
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
  const focusOrigin = useRef<HTMLElement | null>(null);
  const focusResults = useRef(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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
  useEffect(() => () => { detailAbort.current?.abort(); if (searchTimer.current) clearTimeout(searchTimer.current); }, []);
  useEffect(() => {
    if (!loading && focusResults.current) { focusResults.current = false; heading.current?.focus(); }
  }, [loading]);
  function load(filters = query.filters, cursor = '', moveFocus = true) {
    detailAbort.current?.abort(); setOpening(false);
    generation.current++; setLoading(true); setResult(null); setFailure(null); setFields({});
    focusResults.current = moveFocus; setQuery({ filters, cursor });
  }
  async function open(action: DialogAction, user?: ManagedUser) {
    if (opening || dialog || loading || failure) return;
    focusOrigin.current = document.activeElement as HTMLElement | null;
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
  function filter(next: Filters, debounce = false) {
    setDraft(next); setNotice('');
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const q = next.q.trim();
    if ([...q].length > 100 || /[\p{Cc}\p{Cs}]/u.test(q)) {
      setFields({ q: 'Enter a name or email of at most 100 characters.' }); return;
    }
    setFields({});
    const update = () => load({ ...next, q }, '', false);
    if (debounce) searchTimer.current = setTimeout(update, 300);
    else update();
  }
  if (failure === 'forbidden') return <Card title="Access denied"><p>You do not have permission to manage accounts.</p><a className="ui-ghost-link" href="/account/profile">My Profile</a></Card>;
  const disabled = loading || opening || !!failure || !!dialog;
  return <div className="manager-page accounts-page button-system">
    <div className="accounts-heading">
      <div><h2 id="manager-title">Accounts</h2></div>
      <Button className="accounts-main-action" onClick={() => void open('create')} disabled={disabled || !queuesReady}><ManagerIcon name="plus" />Create account</Button>
    </div>
    <div className="accounts-workspace-panel">
    <section className="accounts-filters" aria-label="Find accounts">
      <form noValidate onSubmit={event => event.preventDefault()}>
        <div className="manager-fields accounts-filter-fields">
          <div className="accounts-search-field"><FormField id="manager-filter-q" label="Name or email" error={fields.q}>
            <div className="accounts-search-input"><ManagerIcon name="search" />
              <input id="manager-filter-q" type="search" placeholder="Search accounts…" value={draft.q} onChange={event => filter({ ...draft, q: event.target.value }, true)}
                aria-invalid={!!fields.q} aria-describedby={fields.q ? 'manager-filter-q-error' : undefined} />
            </div>
          </FormField></div>
          <div><FormField id="manager-filter-role" label="Role" error={fields.role}>
            <select id="manager-filter-role" value={draft.role} onChange={event => filter({ ...draft, role: event.target.value })}
              aria-invalid={!!fields.role} aria-describedby={fields.role ? 'manager-filter-role-error' : undefined}>
              <option value="">All roles</option><option value="CUSTOMER">Customer</option><option value="OPERATOR">Operator</option>
            </select>
          </FormField></div>
          <div><FormField id="manager-filter-status" label="Status" error={fields.status}>
            <select id="manager-filter-status" value={draft.status} onChange={event => filter({ ...draft, status: event.target.value })}
              aria-invalid={!!fields.status} aria-describedby={fields.status ? 'manager-filter-status-error' : undefined}>
              <option value="">Active and inactive</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="DELETED">Deleted</option>
            </select>
          </FormField></div>
        </div>
        <div className="manager-actions manager-actions--right accounts-filter-actions">
          <Button type="button" variant="ghost" disabled={!!dialog} onClick={() => filter(blank)}>Reset</Button>
          <Button className="accounts-refresh-icon" variant="secondary" aria-label="Refresh accounts" title="Refresh accounts" disabled={!!dialog} onClick={() => { setNotice(''); load(); }}><ManagerIcon name="refresh" /></Button>
        </div>
      </form>
    </section>
    {notice && <p role="status" className="ui-notice">{notice}</p>}
    <section aria-labelledby="manager-results">
      <h3 className="accounts-sr-only" id="manager-results" ref={heading} tabIndex={-1}>Customer and Operator accounts</h3>
      {loading && <p role="status">Loading accounts…</p>}{opening && <p role="status">Loading account details…</p>}
      {failure === 'load' && <Card><ErrorState title="Unable to load accounts." onRetry={() => load(query.filters, query.cursor)} /></Card>}
      {result && !result.items.length && <div className="accounts-empty"><EmptyState title={Object.values(query.filters).some(Boolean) ? 'No accounts match these filters' : 'No Customer or Operator accounts yet'} helper="Create an account or adjust the filters." /></div>}
      {!!result?.items.length && <div className="accounts-table-panel">
        <table className="accounts-table" aria-label="Managed accounts" role="table">
          <thead><tr role="row"><th scope="col">Account</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Queues</th><th scope="col">Created</th><th scope="col" className="accounts-actions-heading"><span className="accounts-sr-only">Actions</span></th></tr></thead>
          <tbody>{result.items.map(user => <tr key={user.id} role="row">
            <td data-label="Account" className="accounts-identity"><div className="accounts-person"><span className={`accounts-avatar accounts-avatar--${user.role.toLowerCase()}`} aria-hidden="true">{user.displayName.trim().split(/\s+/u).slice(0,2).map(part => [...part][0]).join('').toUpperCase()}</span><div><h4>{user.displayName}</h4><span className="accounts-email">{user.email}</span></div></div></td>
            <td data-label="Role"><span className={`accounts-role accounts-role--${user.role.toLowerCase()}`}>{user.role === 'OPERATOR' ? 'Operator' : 'Customer'}</span></td>
            <td data-label="Status"><span className={`accounts-status accounts-status--${user.status.toLowerCase()}`}><span aria-hidden="true" />{user.status === 'ACTIVE' ? 'Active' : user.status === 'INACTIVE' ? 'Inactive' : 'Deleted'}</span></td>
            <td data-label="Queues">{user.queues.length ? <span className="accounts-queues">{user.queues.map(queue => <span key={queue.id}>{queue.code}</span>)}</span> : <span className="accounts-muted">None</span>}</td>
            <td data-label="Created"><time className="accounts-created" dateTime={user.createdAt}>{createdDate.format(new Date(user.createdAt))}</time></td>
            <td data-label="Actions" className="accounts-row-actions"><AccountActions user={user} disabled={disabled} onAction={(action, target) => void open(action, target)} /></td>
          </tr>)}</tbody>
        </table>
        <div className="accounts-table-footer"><p>Showing {result.items.length} {result.items.length === 1 ? 'account' : 'accounts'} on this page</p>
          <div className="manager-actions manager-actions--right">
            {query.cursor && <Button variant="secondary" disabled={disabled} onClick={() => load()}>Back to first page</Button>}
            {result.page.nextCursor && <Button variant="secondary" disabled={disabled} onClick={() => load(query.filters, result.page.nextCursor!)}>Next page</Button>}
          </div>
          <p className="accounts-workspace-updated">Updated <time dateTime={result.asOf}>{dateFormat.format(new Date(result.asOf))}</time> ICT</p>
        </div>
      </div>}
      {!result?.items.length && query.cursor && <div className="manager-actions manager-actions--right"><Button variant="secondary" disabled={loading || opening || !!dialog} onClick={() => load()}>Back to first page</Button></div>}
    </section>
    {result && !result.items.length && <p className="accounts-workspace-updated">Updated <time dateTime={result.asOf}>{dateFormat.format(new Date(result.asOf))}</time> ICT</p>}
    </div>
    {dialog && <AccountDialog state={dialog} queues={queues} returnFocus={focusOrigin.current} onClose={() => setDialog(null)} onExpired={onUnauthenticated} onDenied={denied}
      onSaved={message => { setDialog(null); setNotice(message); load(); }}
      onConflict={message => { setDialog(null); setNotice(message); load(query.filters, query.cursor); }} />}
  </div>;
}

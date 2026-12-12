import { Fragment, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { HttpError, requestData } from './api-client';
import { ManagerIcon } from './components/ManagerIcon';
import { Button, Card, EmptyState, ErrorState, FormField, InlineNotice } from './components/ui';

export const actionLabels = {
  ACCOUNT_CREATED: 'Account created', PROFILE_UPDATED: 'Account edited', ACCOUNT_ACTIVATED: 'Account activated',
  ACCOUNT_DEACTIVATED: 'Account deactivated', ACCOUNT_DELETED: 'Account deleted',
};
type Action = keyof typeof actionLabels;
interface Snapshot { displayName: string; email: string; role: 'CUSTOMER' | 'OPERATOR'; isActive: boolean; deletedAt: string | null; queueIds: string[] }
interface Identity { id: string; displayName: string; email: string }
interface ActivityItem { id: string; action: Action; occurredAt: string; actor: Identity; target: Identity; before: Snapshot | null; after: Snapshot }
interface ActivityPage { asOf: string; items: ActivityItem[]; page: { nextCursor: string | null } }
interface Queue { id: string; code: string }
type Filters = { actorId: string; targetUserId: string; action: string; fromDate: string; toDate: string };
const empty: Filters = { actorId: '', targetUserId: '', action: '', fromDate: '', toDate: '' };
const uuid = (value: string) => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);
const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });
const activityDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', dateStyle: 'medium' });
const activityTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', timeStyle: 'short' });
function initialFilters(): Filters { return { ...empty, targetUserId: new URLSearchParams(window.location.search).get('targetUserId') ?? '' }; }
function validate(filters: Filters) {
  const errors: Record<string, string> = {};
  for (const key of ['actorId', 'targetUserId'] as const) if (filters[key] && !uuid(filters[key])) errors[key] = 'Enter a valid account ID.';
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  for (const key of ['fromDate', 'toDate'] as const) {
    const value = filters[key]; if (!value) continue;
    const time = new Date(value + 'T00:00:00Z');
    if (!/^20\d\d-\d\d-\d\d$/.test(value) || !Number.isFinite(+time) || time.toISOString().slice(0, 10) !== value) errors[key] = 'Enter a valid date from 2000 to 2099.';
    else if (value > today) errors[key] = 'Enter a date no later than today in Bangkok.';
  }
  if (filters.fromDate && !filters.toDate) errors.toDate = 'Enter an end date.';
  if (!filters.fromDate && filters.toDate) errors.fromDate = 'Enter a start date.';
  if (filters.fromDate && filters.toDate && !errors.fromDate && !errors.toDate) {
    if (filters.fromDate > filters.toDate) errors.toDate = 'End date must be on or after start date.';
    else if (Date.parse(filters.toDate) - Date.parse(filters.fromDate) >= 366 * 86400000) errors.toDate = 'Choose at most 366 calendar days.';
  }
  return errors;
}
function Changes({ before, after, queues }: { before: Snapshot | null; after: Snapshot; queues: Queue[] }) {
  const labels: Record<keyof Snapshot, string> = { displayName: 'Display name', email: 'Email', role: 'Role', isActive: 'Access', deletedAt: 'Deleted at', queueIds: 'Assigned queues' };
  function value(snapshot: Snapshot, key: keyof Snapshot) {
    switch (key) {
      case 'role': return snapshot.role === 'CUSTOMER' ? 'Customer' : 'Operator';
      case 'isActive': return snapshot.isActive ? 'Active' : 'Inactive';
      case 'deletedAt': return snapshot.deletedAt ? dateFormat.format(new Date(snapshot.deletedAt)) : 'Not deleted';
      case 'queueIds': return snapshot.queueIds.map(id => queues.find(queue => queue.id === id)?.code ?? `Queue ${id}`).join(', ') || 'None';
      default: return snapshot[key];
    }
  }
  const fields = (Object.keys(labels) as (keyof Snapshot)[]).filter(key => !before || JSON.stringify(before[key]) !== JSON.stringify(after[key]));
  return <div className="activity-change-panel">
    {before === null && <p>New account. No previous values.</p>}
    <dl className="activity-change-list">{fields.map(key => <div key={key}>
      <dt>{labels[key]}</dt><dd>{before && <><span className="activity-value-label">Before: </span>{value(before, key)}<br /></>}
        <span className="activity-value-label">After: </span>{value(after, key)}</dd>
    </div>)}</dl>
  </div>;
}
export function ManagerActivity({ userId, onUnauthenticated }: { userId: string; onUnauthenticated: () => void }) {
  const [draft, setDraft] = useState<Filters>(initialFilters);
  const [actorMode, setActorMode] = useState<'all' | 'mine' | 'specific'>('all');
  const [query, setQuery] = useState(() => ({ filters: initialFilters(), cursor: '' }));
  const [result, setResult] = useState<ActivityPage | null>(null);
  const [queues, setQueues] = useState<Queue[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<'load' | 'forbidden' | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const generation = useRef(0); const expired = useRef(onUnauthenticated); expired.current = onUnauthenticated;
  const heading = useRef<HTMLHeadingElement>(null); const moveFocus = useRef(false);
  useEffect(() => {
    const controller = new AbortController(); const revision = generation.current;
    const current = () => !controller.signal.aborted && revision === generation.current;
    const params = new URLSearchParams();
    Object.entries({ ...query.filters, cursor: query.cursor }).forEach(([key, value]) => { if (value) params.set(key, value); });
    void Promise.all([
      requestData<ActivityPage>('/manager/activity' + (params.size ? `?${params}` : ''), undefined, { signal: controller.signal }),
      requestData<Queue[]>('/manager/queues', undefined, { signal: controller.signal }),
    ]).then(([data, choices]) => {
      if (!current()) return;
      if (!data || !choices) throw new Error('Missing activity resource.');
      setResult(data); setQueues(choices);
    }).catch(error => {
      if (!current()) return;
      setResult(null); setQueues([]);
      if (error instanceof HttpError && error.status === 401) expired.current();
      else if (error instanceof HttpError && error.status === 403) setFailure('forbidden');
      else {
        setFailure('load');
        if (error instanceof HttpError && error.status === 422) {
          moveFocus.current = false; setErrors(error.fields);
          document.getElementById(`activity-${Object.keys(error.fields)[0]}`)?.focus();
        }
      }
    }).finally(() => { if (current()) setLoading(false); });
    return () => controller.abort();
  }, [query]);
  useEffect(() => { if (!loading && moveFocus.current) { moveFocus.current = false; heading.current?.focus(); } }, [loading]);
  function load(filters = query.filters, cursor = '') {
    setExpanded(new Set()); generation.current++; moveFocus.current = true; setResult(null); setErrors({}); setFailure(null); setLoading(true); setQuery({ filters, cursor });
  }
  function apply(event: FormEvent) {
    event.preventDefault();
    const filters = { ...draft, targetUserId: draft.targetUserId.trim(), actorId: actorMode === 'mine' ? userId : actorMode === 'specific' ? draft.actorId.trim() : '' };
    const fields = validate(filters);
    if (actorMode === 'specific' && !filters.actorId) fields.actorId = 'Enter a Manager account ID.';
    setErrors(fields);
    const first = Object.keys(fields)[0];
    if (first) document.getElementById(`activity-${first}`)?.focus();
    else load(filters);
  }
  if (failure === 'forbidden') return <Card title="Access denied"><p>You do not have permission to view the activity log.</p><a className="ui-ghost-link" href="/account/profile">My Profile</a></Card>;
  return <div className="manager-page activity-page button-system">
    <div className="accounts-heading activity-heading"><div><h2 id="activity-title">Activity log</h2></div></div>
    <section className="accounts-filters activity-filters" aria-label="Filter activity"><form noValidate onSubmit={apply}>
      <div className={`manager-fields accounts-filter-fields activity-filter-fields${actorMode === 'specific' ? ' activity-filter-fields--specific' : ''}`}>
        <div><FormField id="activity-manager" label="Manager">
          <select id="activity-manager" value={actorMode} onChange={event => setActorMode(event.target.value as typeof actorMode)}>
            <option value="all">All Managers</option><option value="mine">My actions</option><option value="specific">Specific Manager</option>
          </select>
        </FormField></div>
        {actorMode === 'specific' && <div><FormField id="activity-actorId" label="Manager account ID" error={errors.actorId}>
          <input id="activity-actorId" value={draft.actorId} onChange={event => setDraft({ ...draft, actorId: event.target.value })} aria-invalid={!!errors.actorId} aria-describedby={errors.actorId ? 'activity-actorId-error' : undefined} />
        </FormField></div>}
        <div><FormField id="activity-targetUserId" label="Target account ID" error={errors.targetUserId}>
          <input id="activity-targetUserId" value={draft.targetUserId} onChange={event => setDraft({ ...draft, targetUserId: event.target.value })} aria-invalid={!!errors.targetUserId} aria-describedby={errors.targetUserId ? 'activity-targetUserId-error' : undefined} />
        </FormField></div>
        <div><FormField id="activity-action" label="Action" error={errors.action}>
          <select id="activity-action" value={draft.action} onChange={event => setDraft({ ...draft, action: event.target.value })} aria-invalid={!!errors.action} aria-describedby={errors.action ? 'activity-action-error' : undefined}>
            <option value="">All actions</option>{Object.entries(actionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </FormField></div>
        {(['fromDate', 'toDate'] as const).map(key => <div key={key}><FormField id={`activity-${key}`} label={key === 'fromDate' ? 'From date' : 'To date'} error={errors[key]}>
          <input id={`activity-${key}`} type="date" value={draft[key]} onChange={event => setDraft({ ...draft, [key]: event.target.value })} aria-invalid={!!errors[key]} aria-describedby={errors[key] ? `activity-date-hint activity-${key}-error` : 'activity-date-hint'} />
        </FormField></div>)}
      </div>
      <p id="activity-date-hint" className="accounts-sr-only">Bangkok calendar dates, up to 366 days. Leave both dates blank for all activity.</p>
      <div className="manager-actions manager-actions--right activity-filter-actions"><Button type="button" variant="ghost" onClick={() => { setDraft(empty); setActorMode('all'); load(empty); }}>Clear filters</Button><Button className="accounts-main-action" type="submit">Apply filters</Button></div>
    </form></section>
    <section aria-labelledby="activity-results">
      <div className="accounts-results-heading">
        <h3 id="activity-results" tabIndex={-1} ref={heading}>Recorded changes</h3>
        <div className="accounts-results-tools">
          {result && <p className="accounts-updated">Updated <time dateTime={result.asOf}>{dateFormat.format(new Date(result.asOf))}</time></p>}
          <Button className="accounts-main-action" variant="secondary" onClick={() => load()}><ManagerIcon name="refresh" />Refresh latest</Button>
        </div>
      </div>
      {loading && <p role="status">Loading activity…</p>}
      {errors.cursor && <InlineNotice>Pagination is no longer valid. Return to the first page or clear the filters.</InlineNotice>}
      {failure && <Card><ErrorState title="Unable to load activity." onRetry={() => load(query.filters, query.cursor)} /></Card>}
      {result && !result.items.length && <div className="accounts-empty"><EmptyState title={Object.values(query.filters).some(Boolean) ? 'No activity matches these filters' : 'No account activity yet'} helper="Manager account changes will appear here." /></div>}
      {!!result?.items.length && <div className="accounts-table-panel activity-table-panel">
        <table className="accounts-table activity-log-table" aria-label="Account activity" role="table">
          <thead><tr role="row"><th scope="col">When</th><th scope="col">Action</th><th scope="col">Manager</th><th scope="col">Target account</th><th scope="col"><span className="accounts-sr-only">Changes</span></th></tr></thead>
          <tbody>{result.items.map(item => {
            const open = expanded.has(item.id);
            const panelId = `activity-changes-${item.id}`;
            return <Fragment key={item.id}>
              <tr className="activity-record-row" role="row">
                <td data-label="When"><time className="accounts-created activity-when" dateTime={item.occurredAt}><strong>{activityDate.format(new Date(item.occurredAt))}</strong><span>{activityTime.format(new Date(item.occurredAt))}</span></time></td>
                <td data-label="Action"><div className={`activity-action-label activity-action--${item.action.toLowerCase()}`}><span aria-hidden="true" /><h4>{actionLabels[item.action]}</h4></div></td>
                <td data-label="Manager" className="activity-person"><span>{item.actor.displayName}</span><span className="accounts-email">{item.actor.email}</span></td>
                <td data-label="Target account" className="activity-person"><span>{item.target.displayName}</span><span className="accounts-email">{item.target.email}</span></td>
                <td data-label="Changes" className="activity-view-cell"><Button variant="ghost" className="activity-view-changes" aria-expanded={open} aria-controls={panelId}
                  onClick={() => setExpanded(previous => { const next = new Set(previous); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; })}>View changes</Button></td>
              </tr>
              {open && <tr className="activity-detail-row" role="row"><td colSpan={5}><section id={panelId} aria-label={`Changes: ${actionLabels[item.action]} for ${item.target.displayName}`}><Changes before={item.before} after={item.after} queues={queues} /></section></td></tr>}
            </Fragment>;
          })}</tbody>
        </table>
        <div className="accounts-table-footer"><p>Showing {result.items.length} {result.items.length === 1 ? 'change' : 'changes'} on this page</p>
          <div className="manager-actions manager-actions--right">{query.cursor && <Button className="accounts-main-action" variant="secondary" onClick={() => load()}>Back to first page</Button>}
            {result.page.nextCursor && <Button variant="secondary" disabled={loading} onClick={() => load(query.filters, result.page.nextCursor!)}>Next page</Button>}</div>
        </div>
      </div>}
      {!result?.items.length && query.cursor && <div className="manager-actions manager-actions--right"><Button className="accounts-main-action" variant="secondary" onClick={() => load()}>Back to first page</Button></div>}
    </section>
  </div>;
}

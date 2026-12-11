import { useEffect, useRef, useState } from 'react';
import { HttpError, requestData } from './api-client';
import { ManagerIcon } from './components/ManagerIcon';
import { Button, Card, EmptyState, ErrorState, FormField, PageHeader } from './components/ui';

const labels = { COMPLETED: 'Completed', CANCELLED: 'Cancelled', NO_SHOW: 'No-show' };
const empty = { status: '', fromDate: '', toDate: '' };
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short',
});
const visitDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', dateStyle: 'medium' });
const visitTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', timeStyle: 'short' });
const calendarFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', dateStyle: 'short' });
type Field = keyof typeof empty;
type Errors = Partial<Record<Field, string>>;
type Query = { filters: typeof empty; cursor: string };
type HistoryResult = { query: Query; page: HistoryPage };
const sameView = (left: Query, right: Query) => left.cursor === right.cursor &&
  left.filters.status === right.filters.status &&
  left.filters.fromDate === right.filters.fromDate &&
  left.filters.toDate === right.filters.toDate;
interface Visit {
  id: string;
  queueCode: string;
  queueName: string;
  displayNumber: string;
  joinedAt: string;
  terminalAt: string | null;
  status: keyof typeof labels;
  partySize: number;
}
interface HistoryPage {
  asOf: string;
  items: Visit[];
  page: { nextCursor: string | null };
}

function validation({ fromDate, toDate }: typeof empty): Errors {
  const today = calendarFormat.format(new Date());
  const errors: Errors = {};
  for (const [key, value] of [['fromDate', fromDate], ['toDate', toDate]] as const) {
    if (!value) continue;
    const time = new Date(value + 'T00:00:00Z');
    if (!/^20\d\d-\d\d-\d\d$/.test(value) || !Number.isFinite(+time) || time.toISOString().slice(0, 10) !== value) {
      errors[key] = 'Enter a valid date from 2000 to 2099.';
    } else if (value > today) errors[key] = 'Enter a date no later than today in Bangkok.';
  }
  if (!fromDate && toDate) errors.fromDate = 'Enter a start date.';
  if (!toDate && fromDate) errors.toDate = 'Enter an end date.';
  if (fromDate && toDate && !errors.fromDate && !errors.toDate) {
    if (fromDate > toDate) errors.toDate = 'End date must be on or after start date.';
    else if (Date.parse(toDate) - Date.parse(fromDate) >= 366 * 86400000) errors.toDate = 'Choose at most 366 calendar days.';
  }
  return errors;
}

export function CustomerHistory({ onUnauthenticated }: { onUnauthenticated: () => void }) {
  const [draft, setDraft] = useState(empty);
  const [errors, setErrors] = useState<Errors>({});
  const [query, setQuery] = useState<Query>({ filters: empty, cursor: '' });
  const [snapshot, setSnapshot] = useState<HistoryResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<'load' | 'forbidden' | null>(null);
  const version = useRef(0);
  const onExpired = useRef(onUnauthenticated);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  onExpired.current = onUnauthenticated;

  useEffect(() => {
    const controller = new AbortController();
    const current = version.current;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...query.filters, cursor: query.cursor })) {
      if (value) params.set(key, value);
    }
    const suffix = params.size ? `?${params}` : '';
    const isCurrent = () => !controller.signal.aborted && current === version.current;
    void requestData<HistoryPage>('/customer/history' + suffix, undefined, { signal: controller.signal }).then(data => {
      if (isCurrent()) {
        if (data) setSnapshot({ query, page: data });
        else setFailure('load');
      }
    }).catch(error => {
      if (!isCurrent()) return;
      if (error instanceof HttpError && error.status === 401) {
        setSnapshot(null);
        onExpired.current();
      } else if (error instanceof HttpError && error.status === 403) {
        setSnapshot(null);
        setFailure('forbidden');
      }
      else {
        setFailure('load');
        if (error instanceof HttpError && error.status === 422) {
          const { status, fromDate, toDate } = error.fields;
          const field = status ? 'status' : fromDate ? 'fromDate' : toDate ? 'toDate' : null;
          if (field) {
            moveFocus.current = false;
            setErrors({ status, fromDate, toDate });
            document.getElementById(`history-${field}`)?.focus();
          }
        }
        if (error instanceof HttpError && error.status < 500) setSnapshot(null);
      }
    }).finally(() => {
      if (isCurrent()) setLoading(false);
    });
    return () => controller.abort();
  }, [query]);

  useEffect(() => {
    if (!loading && moveFocus.current) {
      moveFocus.current = false;
      resultsHeading.current?.focus();
    }
  }, [loading]);

  function load(filters = query.filters, cursor = '', focusResults = true) {
    version.current += 1;
    moveFocus.current = focusResults;
    const next = { filters, cursor };
    if (!sameView(query, next)) setSnapshot(null);
    setLoading(true);
    setFailure(null);
    setQuery(next);
  }
  function filter(next: typeof empty) {
    setDraft(next);
    const nextErrors = validation(next);
    setErrors(nextErrors);
    if (!Object.keys(nextErrors).length && !sameView(query, { filters: next, cursor: '' })) load(next, '', false);
  }
  function clear() {
    setDraft(empty);
    setErrors({});
    load(empty, '', false);
  }
  if (failure === 'forbidden') return <Card title="Access denied">
    <p>You do not have permission to view this page.</p>
    <a className="ui-ghost-link" href="/queues">Back to Queues</a>
  </Card>;

  const result = snapshot && sameView(snapshot.query, query) ? snapshot.page : null;
  const filtered = Object.values(query.filters).some(Boolean);
  const nextCursor = result?.page.nextCursor;

  return <div className="history-page">
    <PageHeader id="history-title" action={<nav className="history-navigation" aria-label="Customer queues">
      <a className="ui-ghost-link" href="/my-queue">Back to My Queue</a>
      <a className="ui-ghost-link" href="/queues">Queues</a>
    </nav>}>My Queue History</PageHeader>
    <Card className="history-filter-panel" aria-label="Filter history">
      <form noValidate onSubmit={event => event.preventDefault()}>
        <p id="history-date-hint" className="accounts-sr-only">Outcome date — Bangkok time. Leave both dates blank to see all history.</p>
        <div className="history-fields">
          <div><FormField id="history-status" label="Status" error={errors.status}>
            <select id="history-status" value={draft.status} onChange={event => filter({ ...draft, status: event.target.value })} aria-invalid={Boolean(errors.status)} aria-describedby={errors.status ? 'history-status-error' : undefined}>
              <option value="">All outcomes</option>
              {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </FormField></div>
          {(['fromDate', 'toDate'] as const).map(field => <div key={field}>
            <FormField id={`history-${field}`} label={field === 'fromDate' ? 'From date' : 'To date'} error={errors[field]}>
              <input id={`history-${field}`} type="date" value={draft[field]} onChange={event => filter({ ...draft, [field]: event.target.value })} aria-invalid={Boolean(errors[field])} aria-describedby={errors[field] ? `history-date-hint history-${field}-error` : 'history-date-hint'} />
            </FormField>
          </div>)}
        </div>
        <div className="history-actions">
          <Button type="button" variant="ghost" aria-label="Clear filters" onClick={clear}>Reset</Button>
        </div>
      </form>
    </Card>
    <section aria-labelledby="history-results">
      <div className="history-actions history-results-heading">
        <h3 id="history-results" ref={resultsHeading} tabIndex={-1}>Previous visits</h3>
        <div className="history-results-tools">
          {result && <p className="history-updated">Updated <time dateTime={result.asOf}>{dateFormat.format(new Date(result.asOf))}</time> (Bangkok time)</p>}
          <Button className="history-main-action" variant="secondary" onClick={() => load()}><ManagerIcon name="refresh" />Refresh latest</Button>
        </div>
      </div>
      {loading && <p role="status">{result ? 'Refreshing your history…' : 'Loading your history…'}</p>}
      {failure && <Card><ErrorState title="Unable to load history." helper={result ? 'Showing stale results from your last successful update.' : undefined}
        onRetry={() => load(query.filters, query.cursor)} /></Card>}
      {result && !result.items.length && <Card><EmptyState title={filtered ? 'No visits match these filters' : 'No previous queue visits yet'} /></Card>}
      {!!result?.items.length && <div className="accounts-table-panel history-table-panel">
        <table className="accounts-table history-table" aria-label="History entries" role="table">
          <thead><tr role="row"><th scope="col">Queue number</th><th scope="col">Queue</th><th scope="col">Status</th><th scope="col">Party size</th><th scope="col">Joined</th><th scope="col">Outcome time</th></tr></thead>
          <tbody>{result.items.map(visit => <tr key={visit.id} role="row">
            <td className="history-number" data-label="Queue number"><h4>{visit.displayNumber}</h4></td>
            <td data-label="Queue"><span className="history-queue-name">{visit.queueName}</span><span className="history-queue-code">Queue {visit.queueCode}</span></td>
            <td data-label="Status"><span className={`history-outcome history-outcome--${visit.status.toLowerCase()}`}><span aria-hidden="true" />{labels[visit.status]}</span></td>
            <td data-label="Party size">{visit.partySize}</td>
            <td data-label="Joined"><time className="history-time" dateTime={visit.joinedAt}><span>{visitDate.format(new Date(visit.joinedAt))}</span>{' '}<span>{visitTime.format(new Date(visit.joinedAt))}</span></time></td>
            <td data-label="Outcome time">{visit.terminalAt ? <time className="history-time" dateTime={visit.terminalAt}><span>{visitDate.format(new Date(visit.terminalAt))}</span>{' '}<span>{visitTime.format(new Date(visit.terminalAt))}</span></time> : <span className="accounts-muted">Not recorded</span>}</td>
          </tr>)}</tbody>
        </table>
        <div className="accounts-table-footer"><p>Showing {result.items.length} {result.items.length === 1 ? 'visit' : 'visits'} on this page</p>
          <div className="history-actions history-pagination">
            {query.cursor && <Button variant="secondary" onClick={() => load()}>Back to first page</Button>}
            {nextCursor && <Button variant="secondary" onClick={() => load(query.filters, nextCursor)}>Next page</Button>}
          </div>
        </div>
      </div>}
      {!result?.items.length && query.cursor && <div className="history-actions history-pagination"><Button variant="secondary" onClick={() => load()}>Back to first page</Button></div>}

    </section>
  </div>;
}

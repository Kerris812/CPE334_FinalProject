import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { HttpError, requestData } from './api-client';
import { Button, Card, EmptyState, ErrorState, FormField, PageHeader } from './components/ui';

const labels = { COMPLETED: 'Completed', CANCELLED: 'Cancelled', NO_SHOW: 'No-show' };
const empty = { status: '', fromDate: '', toDate: '' };
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short',
});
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

  function load(filters = query.filters, cursor = '') {
    version.current += 1;
    moveFocus.current = true;
    const next = { filters, cursor };
    if (!sameView(query, next)) setSnapshot(null);
    setLoading(true);
    setFailure(null);
    setQuery(next);
  }
  function apply(event: FormEvent) {
    event.preventDefault();
    const nextErrors = validation(draft);
    setErrors(nextErrors);
    const first = Object.keys(nextErrors)[0];
    if (first) document.getElementById(`history-${first}`)?.focus();
    else load(draft);
  }
  function clear() {
    setDraft(empty);
    setErrors({});
    load(empty);
  }
  if (failure === 'forbidden') return <Card title="Access denied">
    <p>You do not have permission to view this page.</p>
    <a className="ui-ghost-link" href="/queues">Back to Queues</a>
  </Card>;

  const result = snapshot && sameView(snapshot.query, query) ? snapshot.page : null;
  const filtered = Object.values(query.filters).some(Boolean);
  const nextCursor = result?.page.nextCursor;

  return <div className="history-page">
    <PageHeader id="history-title">My Queue History</PageHeader>
    <p className="ui-card-description">Review your previous restaurant queue visits.</p>
    <nav className="history-actions" aria-label="Customer queues">
      <a className="ui-ghost-link" href="/my-queue">Back to My Queue</a>
      <a className="ui-ghost-link" href="/queues">Queues</a>
    </nav>
    <Card title="Filters" titleAs="h3">
      <form noValidate onSubmit={apply}>
        <p id="history-date-hint">Outcome date — Bangkok time. Leave both dates blank to see all history.</p>
        <div className="history-fields">
          <div><FormField id="history-status" label="Status" error={errors.status}>
            <select id="history-status" value={draft.status} onChange={event => {
              setDraft({ ...draft, status: event.target.value });
              setErrors(previous => ({ ...previous, status: undefined }));
            }} aria-invalid={Boolean(errors.status)} aria-describedby={errors.status ? 'history-status-error' : undefined}>
              <option value="">All outcomes</option>
              {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </FormField></div>
          {(['fromDate', 'toDate'] as const).map(field => <div key={field}>
            <FormField id={`history-${field}`} label={field === 'fromDate' ? 'From date' : 'To date'} error={errors[field]}>
              <input id={`history-${field}`} type="date" value={draft[field]} onChange={event => {
                setDraft({ ...draft, [field]: event.target.value });
                setErrors({});
              }} aria-invalid={Boolean(errors[field])} aria-describedby={errors[field] ? `history-date-hint history-${field}-error` : 'history-date-hint'} />
            </FormField>
          </div>)}
        </div>
        <div className="history-actions">
          <Button type="submit">Apply filters</Button>
          <Button type="button" variant="secondary" onClick={clear}>Clear filters</Button>
        </div>
      </form>
    </Card>
    <section aria-labelledby="history-results">
      <div className="history-actions history-results-heading">
        <h3 id="history-results" ref={resultsHeading} tabIndex={-1}>Previous visits</h3>
        <Button variant="secondary" onClick={() => load()}>Refresh latest</Button>
      </div>
      <p>Times are shown in Bangkok. Refresh latest to see recently finished visits.</p>
      {result && <p className="ui-card-description">Updated <time dateTime={result.asOf}>{dateFormat.format(new Date(result.asOf))}</time> (Bangkok time)</p>}
      {loading && <p role="status">{result ? 'Refreshing your history…' : 'Loading your history…'}</p>}
      {failure && <Card><ErrorState title="Unable to load history." helper={result ? 'Showing stale results from your last successful update.' : undefined}
        onRetry={() => load(query.filters, query.cursor)} /></Card>}
      {result && !result.items.length && <Card><EmptyState title={filtered ? 'No visits match these filters' : 'No previous queue visits yet'} /></Card>}
      {!!result?.items.length && <ul className="history-visits" aria-label="History entries">
        {result.items.map(visit => <li key={visit.id}><Card title={visit.displayNumber} titleAs="h4">
          <div className="history-visit-summary">
            <strong>{visit.queueName} ({visit.queueCode})</strong>
            <span className="history-outcome">{labels[visit.status]}</span>
          </div>
          <dl className="history-details">
            <div><dt>Party size</dt><dd>{visit.partySize}</dd></div>
            <div><dt>Joined</dt><dd><time dateTime={visit.joinedAt}>{dateFormat.format(new Date(visit.joinedAt))}</time></dd></div>
            <div><dt>Outcome time</dt><dd>{visit.terminalAt ? <time dateTime={visit.terminalAt}>{dateFormat.format(new Date(visit.terminalAt))}</time> : 'Not recorded'}</dd></div>
          </dl>
        </Card></li>)}
      </ul>}
      <div className="history-actions">
        {query.cursor && <Button variant="secondary" onClick={() => load()}>Back to first page</Button>}
        {nextCursor && <Button variant="secondary" onClick={() => load(query.filters, nextCursor)}>Next page</Button>}
      </div>
    </section>
  </div>;
}

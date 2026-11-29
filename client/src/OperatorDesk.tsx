import { useCallback, useEffect, useRef, useState } from 'react';
import { HttpError, requestData } from './api-client';
import type { DashboardCounter, DashboardQueue, OperatorDashboard } from './queue-api';
import { useRemovedControlFocus } from './useRemovedControlFocus';
import { useQueueResource } from './useQueueResource';
import { Button, Card, EmptyState, ErrorState, InlineNotice, PageHeader, StatBlock, StatusBadge } from './components/ui';
import { QueueNumberDisplay } from './QueueNumberDisplay';
import { NoShowControl, TerminationControl } from './components/TerminationControl';

const conflicts: Record<string, string> = {
  QUEUE_EMPTY: 'There are no waiting customers.',
  SERVICE_SLOT_BUSY: 'Finish the active service before calling next.',
  QUEUE_HEAD_CHANGED: 'The next waiting entry changed. Review the refreshed queue before calling.',
  CONCURRENT_UPDATE: 'The queue changed. Review the refreshed counter before trying again.',
  INVALID_TRANSITION: 'This action is no longer valid. The desk has been refreshed.',
  QUEUE_NOT_OPEN: 'This queue is not open.',
  COUNTER_ACCESS_DENIED: 'This counter is no longer available for the queue.',
  QUEUE_ACCESS_DENIED: 'You no longer have permission for this action.',
};

function accessDenied(error: unknown) {
  return error instanceof HttpError && error.status === 403;
}

const serviceTime = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok',
});

export function OperatorDesk({ onUnauthenticated }: { onUnauthenticated: () => void }) {
  const load = useCallback(async () => {
    const dashboard = (await requestData<OperatorDashboard>('/operator/dashboard'))!;
    return { dashboard, received: performance.now() };
  }, []);
  const resource = useQueueResource(load, true);
  const { data, error, loading, refreshing, retry, refreshScope } = resource;
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const gate = useRef(false);
  const rememberFocus = useRemovedControlFocus('operator-dashboard-title');

  useEffect(() => {
    if (error instanceof HttpError && error.status === 401) onUnauthenticated();
  }, [error, onUnauthenticated]);

  const serverTime = useCallback(() => {
    return data ? Date.parse(data.dashboard.asOf) + performance.now() - data.received : Date.now();
  }, [data]);

  function beginMutation() {
    if (gate.current || !data || loading || refreshing || error) return null;
    gate.current = true;
    setPending(true);
    setMessage('');
    setFailure('');
    return () => {
      gate.current = false;
      setPending(false);
    };
  }

  async function act(path: string, body: Record<string, string>, success: string) {
    const release = beginMutation();
    if (!release) return;
    let refresh = retry;
    try {
      await requestData(path, body);
      setMessage(success);
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) {
        refresh = () => {};
        onUnauthenticated();
      } else {
        if (accessDenied(error)) refresh = refreshScope;
        setFailure((error instanceof HttpError && conflicts[error.code]) || 'Unable to confirm the update. Check the refreshed dashboard before trying again.');
      }
    } finally {
      refresh();
      release();
    }
  }

  const blocked = pending || refreshing;
  const termination = {
    disabled: blocked, beginMutation, onUnauthenticated, onRefresh: retry, onScopeChanged: refreshScope,
    onSuccess: setMessage, onFailure: setFailure,
  };
  const dashboard = data?.dashboard;

  return <section className="operator-desk" aria-labelledby="operator-dashboard-title" onFocusCapture={rememberFocus}>
    <PageHeader id="operator-dashboard-title" action={
      <Button className="dashboard-refresh" variant="secondary" disabled={loading || blocked} pending={refreshing} onClick={retry}>Refresh</Button>
    }>Operator dashboard</PageHeader>
    {!error && dashboard && <p className="dashboard-snapshot">Updated <time dateTime={dashboard.asOf}>{serviceTime.format(new Date(dashboard.asOf))}</time> Bangkok time</p>}
    <div role="status">{pending ? 'Saving service update…' : message}</div>
    {failure && <InlineNotice>{failure}</InlineNotice>}
    {loading ? <p role="status">Loading operator dashboard…</p>
      : error ? <ErrorState title={accessDenied(error) ? 'You do not have permission to access this queue.' : 'Unable to load the operator dashboard. Please retry.'} onRetry={retry} pending={refreshing} />
      : !dashboard?.queues.length ? <EmptyState title="No queues assigned." />
      : <div className="dashboard-grid ui-grid" aria-busy={blocked}>
        {dashboard.queues.map(queue => <QueuePanel key={queue.id} queue={queue}
          counter={dashboard.counters.find(counter => counter.eligibleQueueIds.includes(queue.id))}
          act={act} termination={termination} serverTime={serverTime} />)}
      </div>}
  </section>;
}

function QueuePanel({ queue, counter, act, termination, serverTime }: {
  queue: DashboardQueue;
  counter?: DashboardCounter;
  act: (path: string, body: Record<string, string>, success: string) => Promise<void>;
  termination: Pick<React.ComponentProps<typeof TerminationControl>, 'disabled' | 'beginMutation' | 'onUnauthenticated' | 'onRefresh' | 'onScopeChanged' | 'onSuccess' | 'onFailure'>;
  serverTime: () => number;
}) {
  const heading = `dashboard-queue-${queue.id}`;
  const head = queue.waitingEntries[0];
  const active = queue.activeEntries[0];
  const minutes = queue.nextWaitingEstimatedWaitMinutes;
  const canCall = queue.state === 'OPEN' && head && counter && !counter.busy && !active;

  return <Card title={`${queue.code} — ${queue.name}`} titleId={heading} titleAs="h3" aria-labelledby={heading} data-focus-heading={heading} className="dashboard-queue">
    <div className="dashboard-counter">
      <span className="availability">{queue.state}</span>
      {counter ? <div className="dashboard-counter-status">
        <strong>{counter.name}</strong>
        <StatusBadge status={counter.busy ? 'OCCUPIED' : 'AVAILABLE'} />
      </div> : <p>No service counter configured.</p>}
    </div>
    <section className="dashboard-section" aria-labelledby={`${heading}-active`}>
      <h4 id={`${heading}-active`}>Active service</h4>
      {active ? <>
        <div className="dashboard-active">
          <QueueNumberDisplay label="Current queue number" regionLabel="Active queue entry" number={active.displayNumber} status={active.status} />
          <p>Party size: {active.partySize}</p>
        </div>
        <div className="dashboard-times">
          {active.calledAt && <p>Called <time dateTime={active.calledAt}>{serviceTime.format(new Date(active.calledAt))}</time></p>}
          {active.servingAt && <p>Started <time dateTime={active.servingAt}>{serviceTime.format(new Date(active.servingAt))}</time></p>}
        </div>
        <div className="dashboard-actions">
          {active.status === 'CALLED' && <>
            <Button key={active.id} disabled={termination.disabled} onClick={() => void act(`/operator/entries/${active.id}/start-service`, {}, 'Service started.')}>Start Service</Button>
            <NoShowControl key={`${active.id}:${active.calledAt}:${active.counterId}`} {...termination} entry={{ ...active, counterName: counter?.name }} serverTime={serverTime} />
          </>}
          {active.status === 'SERVING' && <Button key={active.id} disabled={termination.disabled}
            onClick={() => void act(`/operator/entries/${active.id}/complete`, {}, 'Service completed.')}>Complete Service</Button>}
        </div>
      </> : <p>No active service.</p>}
    </section>
    <section className="dashboard-section" aria-labelledby={`${heading}-waiting`}>
      <div className="dashboard-waiting-heading">
        <h4 id={`${heading}-waiting`}>Waiting list</h4>
        <StatBlock value={queue.waitingCount} label="Waiting parties" strong />
      </div>
      {head ? <>
        <p>Estimated wait: {minutes === null ? 'unavailable' : minutes === 0 ? 'less than 1 minute' : `about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`}</p>
        <ol className="dashboard-waiting-list" role="list" aria-label="Waiting parties in FIFO order">
          {queue.waitingEntries.map(entry => <li key={entry.id}>
            <div><strong>{entry.displayNumber}</strong><p>Party size: {entry.partySize}</p></div>
            <TerminationControl {...termination} action="operator-cancel" entry={entry} />
          </li>)}
        </ol>
        <p>Next: {head.displayNumber}{counter && <> at {counter.name}</>}</p>
      </> : <p>No waiting customers.</p>}
      <Button key={head?.id} disabled={termination.disabled || !canCall} onClick={() => {
        if (canCall) void act(`/operator/queues/${queue.id}/call-next`, { counterId: counter.id, expectedEntryId: head.id }, 'Next customer called.');
      }}>Call Next</Button>
    </section>
  </Card>;
}

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { CustomerQueues } from '../../src/CustomerQueues';
import { OperatorDesk } from '../../src/OperatorDesk';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const asOf = '2026-11-29T10:00:00.000Z';
const r = { id: 'queue-r', code: 'R', name: 'Queue R', state: 'OPEN' };
const s = { id: 'queue-s', code: 'S', name: 'Queue S', state: 'OPEN' };
const head = { id: 'entry-1', displayNumber: 'R-0001', partySize: 4, status: 'WAITING' };
const tail = { ...head, id: 'entry-2', displayNumber: 'R-0002' };
const active = { id: 'entry-s', displayNumber: 'S-0001', partySize: 5, status: 'SERVING', counterId: 'counter-s', calledAt: asOf, servingAt: asOf, completedAt: null, cancelledAt: null, noShowAt: null };
const counterR = { id: 'counter-r', code: 'R', name: 'Counter R', eligibleQueueIds: [r.id], busy: false, occupant: null };
const counterS = { id: 'counter-s', code: 'S', name: 'Counter S', eligibleQueueIds: [s.id], busy: true, occupant: { queueId: s.id, entryId: active.id } };

function dashboard(waiters = [head, tail]) {
  return {
    asOf,
    queues: [
      { ...r, waitingCount: waiters.length, waitingEntries: waiters, activeEntries: [], nextWaitingEstimatedWaitMinutes: waiters.length ? 0 : null },
      { ...s, waitingCount: 0, waitingEntries: [], activeEntries: [active], nextWaitingEstimatedWaitMinutes: null },
    ],
    counters: [counterR, counterS],
  };
}

function reply(data: unknown) {
  return new Response(JSON.stringify({ data }), { status: 200 });
}

function operatorMock(load: () => Response | Promise<Response> = () => reply(dashboard()), post = () => reply({})) {
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'POST') return post();
    if (url.endsWith('/operator/dashboard')) return load();
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<OperatorDesk onUnauthenticated={vi.fn()} />);
  return fetcher;
}

test('S2-TEST-10/11: one dashboard shows both assigned queues, FIFO row actions, and the occupied dedicated counter', async () => {
  operatorMock();
  await screen.findAllByText(head.displayNumber, { exact: false });
  expect(screen.queryByRole('combobox', { name: /assigned queue/i })).toBeNull();
  const waitingList = screen.getAllByRole('list').find(list => list.textContent?.includes(tail.displayNumber));
  expect(waitingList).toBeDefined();
  const waiting = waitingList!.textContent ?? '';
  expect(waiting).toContain(head.displayNumber);
  expect(waiting).toContain(tail.displayNumber);
  expect(waiting.indexOf(head.displayNumber)).toBeLessThan(waiting.indexOf(tail.displayNumber));
  expect(within(waitingList!).getAllByRole('button', { name: /cancel/i })).toHaveLength(2);
  expect(screen.getAllByText('Counter R', { exact: false }).length).toBeGreaterThan(0);
  expect(screen.getAllByText('Counter S', { exact: false }).length).toBeGreaterThan(0);
  expect(screen.getAllByText(active.displayNumber, { exact: false }).length).toBeGreaterThan(0);
  expect(screen.getByText(/estimated wait.*(?:less than 1 minute|0 minutes)/i)).toBeTruthy();
});

test('S2-TEST-10: a stale call refreshes the whole dashboard before presenting the new head and never replays the mutation', async () => {
  let conflict = false;
  const fetcher = operatorMock(
    () => reply(dashboard(conflict ? [tail] : [head, tail])),
    () => {
      conflict = true;
      return new Response(JSON.stringify({ error: { code: 'QUEUE_HEAD_CHANGED', message: 'Review the new head.' } }), { status: 409 });
    },
  );
  fireEvent.click(await within(await screen.findByRole('region', { name: 'R — Queue R' })).findByRole('button', { name: /call next/i }));
  await screen.findByRole('alert');
  await waitFor(() => expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/operator/dashboard'))).toHaveLength(2));
  await waitFor(() => expect(screen.queryByText(head.displayNumber, { exact: false })).toBeNull());
  expect(screen.getAllByText(tail.displayNumber, { exact: false }).length).toBeGreaterThan(0);
  const writes = fetcher.mock.calls.filter(([, options]) => options?.method === 'POST');
  expect(writes).toHaveLength(1);
  expect(JSON.parse(String(writes[0][1]?.body))).toEqual({ counterId: counterR.id, expectedEntryId: head.id });
});

const privateEntry = { ...head, queueCode: 'R', joinedAt: asOf, calledAt: null, servingAt: null, completedAt: null, cancelledAt: null, noShowAt: null };

test.each([[2, 'about 2 minutes'], [0, 'less than 1 minute'], [null, 'unavailable']] as const)('S2-TEST-23: WAITING renders position and the server ETA %s', async (estimatedWaitMinutes, wording) => {
  vi.stubGlobal('fetch', vi.fn(async () => reply({ ...privateEntry, position: 3, estimatedWaitMinutes })));
  render(<CustomerQueues myQueue onUnauthenticated={vi.fn()} />);
  await screen.findByText(head.displayNumber);
  expect(screen.getByText(/position\s*3/i)).toBeTruthy();
  expect(screen.getByText(new RegExp('estimated wait:?\\s*' + wording, 'i'))).toBeTruthy();
});

test('S2-TEST-23/26: visible ten-second customer poll replaces the wait panel with terminal status', async () => {
  vi.useFakeTimers();
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  const fetcher = vi.fn()
    .mockImplementationOnce(async () => reply({ ...privateEntry, position: 1, estimatedWaitMinutes: 10 }))
    .mockImplementation(async () => reply({ ...privateEntry, status: 'NO_SHOW', noShowAt: asOf, position: null, estimatedWaitMinutes: null }));
  vi.stubGlobal('fetch', fetcher);
  await act(async () => { render(<CustomerQueues myQueue onUnauthenticated={vi.fn()} />); });
  expect(screen.getByText(head.displayNumber)).toBeTruthy();
  const initialEstimate = screen.queryByText(/estimated wait.*10 minutes/i);
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(screen.getByText('NO SHOW', { exact: true })).toBeTruthy();
  expect(screen.getByText('Marked no-show', { exact: true }).closest('div')?.querySelector('time')?.dateTime).toBe(asOf);
  expect(screen.queryByText(/estimated wait/i)).toBeNull();
  expect(screen.getByRole('link', { name: /join a queue/i })).toBeTruthy();
  expect(initialEstimate).toBeTruthy();
});

test('S2-TEST-10: dashboard refresh keeps actions disabled during conflict recovery and coalesces visibility reads', async () => {
  let releaseRefresh!: (response: Response) => void;
  const pendingRefresh = new Promise<Response>(resolve => { releaseRefresh = resolve; });
  let reads = 0;
  const fetcher = operatorMock(
    () => {
      reads++;
      if (reads === 2) return pendingRefresh;
      return reply(dashboard(reads === 1 ? [head, tail] : [tail]));
    },
    () => new Response(JSON.stringify({ error: { code: 'QUEUE_HEAD_CHANGED' } }), { status: 409 }),
  );
  try {
    await waitFor(() => expect(reads).toBe(1));
    const panel = within(await screen.findByRole('region', { name: 'R — Queue R' }));
    const call = panel.getByRole('button', { name: /call next/i });
    fireEvent.click(call);
    await screen.findByRole('alert');
    await waitFor(() => expect(reads).toBe(2));
    expect((panel.getByRole('button', { name: /call next/i }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(reads).toBe(2);
    await act(async () => { releaseRefresh(reply(dashboard([tail]))); });
    await waitFor(() => expect(screen.queryAllByText(head.displayNumber, { exact: false })).toHaveLength(0));
    expect(fetcher.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
    // An idle visibility return must also initiate a fresh read (Phase 6).
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await waitFor(() => expect(reads).toBe(3));
  } finally {
    releaseRefresh(reply(dashboard([tail])));
  }
});

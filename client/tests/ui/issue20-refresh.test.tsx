import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { OperatorDesk } from '../../src/OperatorDesk';
import { dashboardQueue, dashboardSnapshot } from '../operator-dashboard-fixture';

const r = { id: 'r', code: 'R', name: 'Small parties', state: 'OPEN' };
const s = { id: 's', code: 'S', name: 'Large parties', state: 'OPEN' };
const head = { id: 'one', displayNumber: 'R-0001', partySize: 4, status: 'WAITING' };
const next = { ...head, id: 'two', displayNumber: 'R-0002' };
const t1 = '2026-11-29T10:00:00.000Z';
const t2 = '2026-11-29T10:00:10.000Z';
const t3 = '2026-11-29T10:00:20.000Z';
const reply = (data: unknown) => new Response(JSON.stringify({ data }));
const error = (status: number, code: string) => new Response(JSON.stringify({ error: { code } }), { status });
const section = () => within(screen.getByRole('region', { name: 'R — Small parties' }));
const viewport = (state: 'visible' | 'hidden') => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('S2-TEST-10: visible polling is single-flight, pauses while hidden, and ends on unmount', async () => {
  vi.useFakeTimers();
  viewport('visible');
  let resolvePoll!: (value: Response) => void;
  const poll = new Promise<Response>(resolve => { resolvePoll = resolve; });
  const data = dashboardSnapshot([dashboardQueue(r, [head])], t1);
  const fetcher = vi.fn().mockImplementation(async () => reply(data)).mockImplementationOnce(async () => reply(data)).mockImplementationOnce(() => poll);
  vi.stubGlobal('fetch', fetcher);
  const { unmount } = render(<OperatorDesk onUnauthenticated={vi.fn()} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(9999); });
  expect(fetcher).toHaveBeenCalledTimes(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(fetcher).toHaveBeenCalledTimes(2);
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
  expect(fetcher).toHaveBeenCalledTimes(2);
  await act(async () => { resolvePoll(reply(data)); viewport('hidden'); });
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
  expect(fetcher).toHaveBeenCalledTimes(2);
  await act(async () => { viewport('visible'); });
  expect(fetcher).toHaveBeenCalledTimes(3);
  unmount();
  await act(async () => { viewport('visible'); await vi.advanceTimersByTimeAsync(20_000); });
  expect(fetcher).toHaveBeenCalledTimes(3);
});

test('S2-TEST-10: a pre-mutation poll cannot replace the accepted head or snapshot timestamp', async () => {
  vi.useFakeTimers();
  viewport('visible');
  let finishWrite!: (value: Response) => void;
  let finishPoll!: (value: Response) => void;
  let finishRead!: (value: Response) => void;
  const write = new Promise<Response>(resolve => { finishWrite = resolve; });
  const poll = new Promise<Response>(resolve => { finishPoll = resolve; });
  const fresh = new Promise<Response>(resolve => { finishRead = resolve; });
  const initial = dashboardSnapshot([dashboardQueue(r, [head, next])], t1);
  let reads = 0;
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return write;
    reads++;
    return reads === 1 ? reply(initial) : reads === 2 ? poll : fresh;
  });
  vi.stubGlobal('fetch', fetcher);
  const { container } = render(<OperatorDesk onUnauthenticated={vi.fn()} />);
  await act(async () => {});
  fireEvent.click(section().getByRole('button', { name: 'Call Next' }));
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(reads).toBe(2);
  await act(async () => { finishWrite(reply({})); });
  expect(reads).toBe(2);
  await act(async () => { finishPoll(reply({ ...initial, asOf: t2 })); });
  expect(reads).toBe(3);
  expect(container.querySelector('.dashboard-snapshot time')?.getAttribute('datetime')).toBe(t1);
  expect((section().getByRole('button', { name: 'Call Next' }) as HTMLButtonElement).disabled).toBe(true);
  await act(async () => { finishRead(reply(dashboardSnapshot([dashboardQueue(r, [next])], t3))); });
  expect(container.querySelector('.dashboard-snapshot time')?.getAttribute('datetime')).toBe(t3);
  expect(screen.queryAllByText(head.displayNumber, { exact: false })).toHaveLength(0);
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
});

test.each([
  [403, 'COUNTER_ACCESS_DENIED', /counter is no longer available/],
  [403, 'QUEUE_ACCESS_DENIED', /no longer have permission/],
  [409, 'QUEUE_NOT_OPEN', /queue is not open/],
  [409, 'QUEUE_EMPTY', /no waiting customers/],
  [409, 'CONCURRENT_UPDATE', /queue changed/],
  [0, 'TRANSPORT', /Unable to confirm the update/],
] as const)('S2-TEST-10: %s %s refreshes scope or state without mutation replay', async (status, code, message) => {
  const initial = dashboardSnapshot([dashboardQueue(r, [head]), dashboardQueue(s)], t1);
  const updated = dashboardSnapshot([dashboardQueue(s)], t2);
  let reads = 0;
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      if (!status) throw new Error('Connection lost');
      return error(status, code);
    }
    return reply(++reads === 1 ? initial : updated);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<OperatorDesk onUnauthenticated={vi.fn()} />);
  const panel = await screen.findByRole('region', { name: 'R — Small parties' });
  fireEvent.click(within(panel).getByRole('button', { name: 'Call Next' }));
  await screen.findByText(message);
  await waitFor(() => expect(screen.queryByRole('region', { name: 'R — Small parties' })).toBeNull());
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  expect(reads).toBe(2);
});

test('S2-TEST-10: a 401 refresh clears private content and stops further polling', async () => {
  vi.useFakeTimers();
  viewport('visible');
  const onUnauthenticated = vi.fn();
  const initial = dashboardSnapshot([dashboardQueue(r, [head])], t1);
  const fetcher = vi.fn().mockImplementation(async () => error(401, 'UNAUTHENTICATED')).mockImplementationOnce(async () => reply(initial));
  vi.stubGlobal('fetch', fetcher);
  render(<OperatorDesk onUnauthenticated={onUnauthenticated} />);
  await act(async () => {});
  expect(section().getByText(head.displayNumber, { exact: true })).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(screen.queryByRole('region', { name: 'R — Small parties' })).toBeNull();
  expect(onUnauthenticated).toHaveBeenCalledTimes(1);
  await act(async () => { viewport('visible'); await vi.advanceTimersByTimeAsync(20_000); });
  expect(fetcher).toHaveBeenCalledTimes(2);
});

import { dashboardQueue, dashboardSnapshot } from '../operator-dashboard-fixture';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CustomerQueues } from '../../src/CustomerQueues';
import { OperatorDesk } from '../../src/OperatorDesk';

const entry = { id: 'entry', queueCode: 'R', displayNumber: 'R-0001', partySize: 4, status: 'WAITING', joinedAt: '2026-11-06T10:00:00.000Z' };
const queue = { id: 'queue', code: 'R', name: 'Queue R', state: 'OPEN' };
const response = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ data }) });

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value(this: HTMLDialogElement) { this.open = false; } });
});
afterEach(() => { cleanup(); Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal'); Reflect.deleteProperty(HTMLDialogElement.prototype, 'close'); vi.unstubAllGlobals(); });

test('S2-TEST-26: customer confirms cancellation and sees refreshed terminal status', async () => {
  let current = entry;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method === 'POST') current = { ...entry, status: 'CANCELLED' };
    return response(current);
  });
  vi.stubGlobal('fetch', fetcher);
  render(<CustomerQueues myQueue onUnauthenticated={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel Queue' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText(/lose your current position/i)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm cancellation' }));
  await screen.findByText('CANCELLED');
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === 'POST')).toEqual([
    ['/api/v1/customer/entries/entry/cancel', expect.objectContaining({ body: '{}' })],
  ]);
});

test('S2-TEST-26: operator validates the reason and uses the waiting entry ID', async () => {
  let waiting: typeof entry | null = entry;
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'POST') { waiting = null; return response({ ...entry, status: 'CANCELLED' }); }
    return response(dashboardSnapshot([dashboardQueue(queue, waiting ? [waiting] : [])]));
  });
  vi.stubGlobal('fetch', fetcher);
  render(<OperatorDesk onUnauthenticated={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel waiting entry' }));
  const dialog = screen.getByRole('dialog');
  const confirm = within(dialog).getByRole('button', { name: 'Confirm cancellation' });
  fireEvent.click(confirm);
  expect(within(dialog).getByText(/enter a single-line reason/i)).toBeTruthy();
  fireEvent.change(within(dialog).getByLabelText('Cancellation reason'), { target: { value: 'Requested by guest' } });
  fireEvent.click(confirm);
  await screen.findByText('No waiting customers.');
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === 'POST')).toEqual([
    ['/api/v1/operator/entries/entry/cancel', expect.objectContaining({ body: '{"reason":"Requested by guest"}' })],
  ]);
});

test('S2-TEST-26: no-show remains manual and requires confirmation after eligibility', async () => {
  let active = { ...entry, status: 'CALLED', calledAt: new Date(Date.now() - 301000).toISOString() };
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'POST') { active = { ...active, status: 'NO_SHOW' }; return response(active); }
    return response(dashboardSnapshot([dashboardQueue(queue, [], active.status === 'CALLED' ? [active] : [])]));
  });
  vi.stubGlobal('fetch', fetcher);
  render(<OperatorDesk onUnauthenticated={vi.fn()} />);
  const button = await screen.findByRole('button', { name: 'Mark no-show' });
  expect((button as HTMLButtonElement).disabled).toBe(false);
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(0);
  fireEvent.click(button);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm no-show' }));
  await screen.findByText('No active service.');
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === 'POST')).toEqual([
    ['/api/v1/operator/entries/entry/no-show', expect.objectContaining({ body: '{}' })],
  ]);
});

test('S2-TEST-10/26: premature no-show reports server eligibility, refreshes occupancy, and requires a new confirmation', async () => {
  const calledAt = '2026-11-29T10:00:00.000Z';
  const eligibleAt = '2026-11-29T10:05:00.000Z';
  const called = { ...entry, status: 'CALLED', calledAt };
  let reads = 0;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method === 'POST') return {
      ok: false, status: 409, json: async () => ({ error: { code: 'NO_SHOW_TOO_EARLY', details: { eligibleAt } } }),
    };
    const asOf = ++reads === 1 ? eligibleAt : calledAt;
    return response(dashboardSnapshot([dashboardQueue(queue, [], [called])], asOf));
  });
  vi.stubGlobal('fetch', fetcher);
  render(<OperatorDesk onUnauthenticated={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Mark no-show' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm no-show' }));
  await screen.findByText(`No-show is available at ${new Date(eligibleAt).toLocaleTimeString()}.`);
  expect(reads).toBe(2);
  expect(screen.getByText('OCCUPIED')).toBeTruthy();
  expect((screen.getByRole('button', { name: 'Mark no-show' }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
});

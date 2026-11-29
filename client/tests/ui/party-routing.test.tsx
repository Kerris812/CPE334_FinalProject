import { dashboardQueue, dashboardSnapshot } from '../operator-dashboard-fixture';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { App } from '../../src/App';
const queues = [{ id: 'r', code: 'R', name: 'Restaurant Waiting Queue', state: 'OPEN' }, { id: 's', code: 'S', name: 'Large parties', state: 'OPEN' }];
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState({}, '', '/'); });
function customer(available = queues) {
  window.history.replaceState({}, '', '/queues');
  let joined = false;
  const entry = { id: 'e', queueCode: 'S', displayNumber: 'S-0001', partySize: 5, status: 'WAITING' };
  const fetcher = vi.fn(async (path: string, options?: RequestInit) => {
    const post = options?.method === 'POST';
    if (post) joined = true;
    const data = path.endsWith('/auth/me') ? { user: { id: 'c', displayName: 'Guest', role: 'CUSTOMER' } }
      : path.endsWith('/entries/latest') ? joined ? { ...entry, position: 1, estimatedWaitMinutes: 0 } : null
      : post ? entry : available;
    return { ok: true, status: post ? 201 : 200, json: async () => ({ data }) };
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}
test('TEST-057 party size derives queue, explains ranges and submits matching ID', async () => { const fetcher = customer(); render(<App />); const field = await screen.findByLabelText('Party size'); expect(screen.queryByLabelText('Restaurant queue')).toBeNull(); await screen.findByText('Parties of 1–4 use Queue R; parties of 5–8 use Queue S.'); fireEvent.change(field, { target: { value: '5' } }); fireEvent.click(screen.getByRole('button', { name: 'Join queue' })); await screen.findByText('S-0001'); expect(fetcher.mock.calls.find(([, options]) => options?.method === 'POST')?.[0]).toBe('/api/v1/queues/s/entries'); });
test('TEST-057 missing matching queue disables joining instead of falling back', async () => { customer([queues[0]]); render(<App />); fireEvent.change(await screen.findByLabelText('Party size'), { target: { value: '8' } }); await screen.findByText('Queue S is not open for joining.'); expect((screen.getByRole('button', { name: 'Join queue' }) as HTMLButtonElement).disabled).toBe(true); });
test('TEST-057 public overview fetches independent privacy-safe R/S responses', async () => { window.history.replaceState({}, '', '/board'); const fetcher = vi.fn(async (path: string) => ({ ok: true, status: 200, json: async () => ({ data: path.endsWith('/auth/me') ? { user: null } : { queueCode: path.includes('/S/') ? 'S' : 'R', calledNumber: path.includes('/S/') ? 'S-0002' : 'R-0001', serviceState: 'CALLED', waitingCount: 2 } }) })); vi.stubGlobal('fetch', fetcher); render(<App />); await screen.findByText('R-0001'); await screen.findByText('S-0002'); expect(screen.queryByLabelText('Password')).toBeNull(); expect(fetcher.mock.calls.some(([url]) => url === '/api/v1/public/queues/S/board')).toBe(true); });
test('TEST-057 rejected action refreshes capacity and prevents further invalid calls', async () => {
  window.history.replaceState({}, '', '/operator/desk'); let called = false;
  vi.stubGlobal('fetch', vi.fn(async (path: string, options?: RequestInit) => { if (options?.method === 'POST') { called = true; return { ok: false, status: 409, json: async () => ({ error: { code: 'SERVICE_SLOT_BUSY' } }) }; } return { ok: true, status: 200, json: async () => ({ data: path.endsWith('/auth/me') ? { user: { id: 'a', displayName: 'Operator A', role: 'OPERATOR' } } : dashboardSnapshot([dashboardQueue(queues[0], called ? [] : [{ id: 'e', displayNumber: 'R-0001', partySize: 4, status: 'WAITING' }], called ? [{ id: 'e', displayNumber: 'R-0001', partySize: 4, status: 'CALLED' }] : [])]) }) }; }));
  render(<App />); await screen.findByText('No active service.'); fireEvent.click(screen.getByRole('button', { name: 'Call Next' })); await screen.findByText('CALLED'); await waitFor(() => expect((screen.getByRole('button', { name: 'Call Next' }) as HTMLButtonElement).disabled).toBe(true)); expect(screen.getAllByText('Finish the active service before calling next.').length).toBeGreaterThan(0);
});

import { dashboardQueue, dashboardSnapshot } from '../operator-dashboard-fixture';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { App } from '../../src/App';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState({}, '', '/'); });
const queue = { id: 'q', code: 'R', name: 'Restaurant', state: 'OPEN' };
function mock(queues = [queue], failure = 0) {
  window.history.replaceState({}, '', '/operator/desk'); let status = 'WAITING';
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    let data: unknown;
    if (url.endsWith('/auth/me')) data = { user: { id: 'operator', displayName: 'Host', role: 'OPERATOR' } };
    else if (options?.method === 'POST') { status = status === 'WAITING' ? 'CALLED' : status === 'CALLED' ? 'SERVING' : 'COMPLETED'; data = {}; }
    else { if (failure) return { ok: false, status: failure, json: async () => ({ error: { code: failure === 403 ? 'QUEUE_ACCESS_DENIED' : 'INTERNAL_ERROR' } }) }; const entry = { id: 'e', displayNumber: 'R-0001', partySize: 4, status }; data = dashboardSnapshot(queues.map(row => dashboardQueue(row, status === 'WAITING' ? [entry] : [], ['CALLED', 'SERVING'].includes(status) ? [entry] : []))); }
    return { ok: true, status: 200, json: async () => ({ data }) };
  }); vi.stubGlobal('fetch', fetcher); return fetcher;
}
test('operator desk drives valid actions from API state and refreshes', async () => { const fetcher = mock(); render(<App />); await screen.findByRole('region', { name: 'R — Restaurant' }); const call = await screen.findByRole('button', { name: 'Call Next' }); await waitFor(() => expect(call.hasAttribute('disabled')).toBe(false)); fireEvent.click(call); fireEvent.click(call); await screen.findByText('CALLED'); expect(fetcher.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1); fireEvent.click(screen.getByRole('button', { name: 'Start Service' })); await screen.findByText('SERVING'); fireEvent.click(screen.getByRole('button', { name: 'Complete Service' })); await screen.findByText('Service completed.'); });
test('operator with no assignments sees an empty state', async () => { mock([]); render(<App />); await screen.findByText('No queues assigned.'); });
for (const code of [403, 500]) test(`operator desk handles ${code} safely`, async () => { mock([queue], code); render(<App />); await screen.findByText(code === 403 ? 'You do not have permission to access this queue.' : 'Unable to load the operator dashboard. Please retry.'); expect(screen.queryByRole('button', { name: 'Call Next' })).toBeNull(); });

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { App } from '../../src/App';

const user = { id: 'customer', displayName: 'Fixture', role: 'CUSTOMER' };
const item = { id: 'visit', queueCode: 'R', queueName: 'Restaurant', displayNumber: 'R-0007', joinedAt: '2025-01-01T23:00:00Z', terminalAt: null, status: 'NO_SHOW', partySize: 2 };
const response = (data: unknown) => new Response(JSON.stringify({ data }));
const listing = (items: unknown[], cursor: string | null = null) => response({ asOf: '2025-01-02T12:00:00Z', items, page: { nextCursor: cursor } });
function open(role = 'CUSTOMER', read: (path: string) => Promise<Response> = async () => listing([item])) {
  history.replaceState({}, '', '/customer/history');
  const fetchMock = vi.fn(async (path: string) => path.endsWith('/auth/me') ? response({ user: { ...user, role } }) : read(path));
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  return fetchMock;
}
const button = (name: string) => screen.getByRole('button', { name });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test.each(['OPERATOR', 'MANAGER'])('TEST-22 denies direct access and hides history navigation for %s', async role => {
  const fetchMock = open(role);
  await screen.findByRole('heading', { name: 'Access denied' });
  fireEvent.click(screen.getByRole('button', { name: /^Account:/ }));
  expect(screen.queryByRole('link', { name: 'My History' })).toBeNull();
  expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/api/v1/auth/me']);
});

test('TEST-22 shows Bangkok dates and missing outcome time, with keyboard-accessible navigation and server pages', async () => {
  const fetchMock = open('CUSTOMER', async path => path.includes('cursor=') ? listing([]) : listing([item], 'next'));
  await screen.findByText('R-0007');
  expect(screen.getByText('Not recorded')).toBeTruthy();
  expect(screen.getByText('2 Jan 2025').closest('time')?.textContent).toContain('06:00');
  fireEvent.click(screen.getByRole('button', { name: /^Account:/ }));
  expect(screen.getByRole('link', { name: 'My History' }).getAttribute('aria-current')).toBe('page');
  fireEvent.click(button('Next page'));
  await screen.findByText('No previous queue visits yet');
  expect(fetchMock.mock.calls.at(-1)?.[0]).toContain('cursor=next');
  fireEvent.click(button('Back to first page'));
  await screen.findByText('R-0007');
});

test('TEST-22 rejects stale results, validates dates and retries an error deliberately', async () => {
  let finish!: (reply: Response) => void;
  let failed = false;
  const fetchMock = open('CUSTOMER', path => {
    if (!path.includes('status=')) return new Promise(resolve => { finish = resolve; });
    if (!failed) { failed = true; return Promise.resolve(new Response(null, { status: 503 })); }
    return Promise.resolve(listing([]));
  });
  await screen.findByText('Loading your history…');
  fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2025-01-01' } });
  expect(await screen.findByText('Enter an end date.')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('From date'), { target: { value: '' } });
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'COMPLETED' } });
  await screen.findByText('Unable to load history.');
  expect(fetchMock).toHaveBeenCalledTimes(3);
  fireEvent.click(button('Retry'));
  await screen.findByText('No visits match these filters');
  await act(async () => finish(listing([item])));
  expect(screen.queryByText('R-0007')).toBeNull();
});

test('TEST-22 aborts history on logout and discards a late private response', async () => {
  let finish!: (reply: Response) => void;
  history.replaceState({}, '', '/customer/history');
  const request = vi.fn((path: string, _init?: RequestInit) => {
    if (path.endsWith('/auth/me')) return Promise.resolve(response({ user }));
    if (path.endsWith('/auth/logout')) return Promise.resolve(new Response(null, { status: 204 }));
    return new Promise<Response>(resolve => { finish = resolve; });
  });
  vi.stubGlobal('fetch', request);
  render(<App />);
  await screen.findByText('Loading your history…');
  const signal = await waitFor(() => {
    const pending = request.mock.calls.find(([path]) => path.endsWith('/customer/history'))?.[1]?.signal;
    expect(pending).toBeDefined();
    return pending!;
  });
  fireEvent.click(screen.getByRole('button', { name: /^Account:/ }));
  fireEvent.click(button('Log out'));
  await screen.findByRole('heading', { name: 'Sign in' });
  expect(signal?.aborted).toBe(true);
  await act(async () => finish(listing([item])));
  expect(screen.queryByText('R-0007')).toBeNull();
});

test('TEST-22 clears a forbidden read and offers only navigation back to queues', async () => {
  open('CUSTOMER', async () => new Response(null, { status: 403 }));
  await screen.findByRole('heading', { name: 'Access denied' });
  expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Back to Queues' }).getAttribute('href')).toBe('/queues');
});

test('a failed refresh retains the last timestamp and explicitly marks authorized results stale until retry', async () => {
  let count = 0;
  open('CUSTOMER', async () => {
    count++;
    if (count === 2) throw new TypeError('Network failure');
    return listing(count === 1 ? [item] : [{ ...item, displayNumber: 'R-0008' }]);
  });
  await screen.findByText('R-0007');
  const updated = screen.getByText(/Updated/).textContent;
  fireEvent.click(button('Refresh latest'));
  await screen.findByText(/Showing stale results/i);
  expect(screen.getByText('R-0007')).toBeTruthy();
  expect(screen.getByText(/Updated/).textContent).toBe(updated);
  fireEvent.click(button('Retry'));
  await screen.findByText('R-0008');
  expect(screen.queryByText(/Showing stale results/i)).toBeNull();
});

test('a failed refresh preserves data only until a later denial', async () => {
  let count = 0;
  open('CUSTOMER', async () => {
    count++;
    if (count === 1) return listing([item]);
    return new Response(null, { status: count === 2 ? 503 : 403 });
  });
  await screen.findByText('R-0007');
  fireEvent.click(button('Refresh latest'));
  await screen.findByText(/Showing stale results/i);
  fireEvent.click(button('Retry'));
  await screen.findByRole('heading', { name: 'Access denied' });
  expect(screen.queryByText('R-0007')).toBeNull();
});

test('an initially empty history remains idle without automatic polling', async () => {
  const fetchMock = open('CUSTOMER', async () => listing([]));
  await screen.findByText('No previous queue visits yet');
  vi.useFakeTimers();
  try {
    await act(async () => vi.advanceTimersByTimeAsync(31000));
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/api/v1/auth/me', '/api/v1/customer/history']);
  } finally {
    vi.useRealTimers();
  }
});

test('a same-view stale result clears when refresh loses the session', async () => {
  let reads = 0;
  let expire = false;
  const request = vi.fn(async (path: string) => {
    if (path.endsWith('/auth/me')) return expire ? new Response(null, { status: 401 }) : response({ user });
    if (++reads === 1) return listing([item]);
    if (reads === 2) return new Response(null, { status: 503 });
    expire = true;
    return new Response(null, { status: 401 });
  });
  history.replaceState({}, '', '/customer/history');
  vi.stubGlobal('fetch', request);
  render(<App />);
  await screen.findByText('R-0007');
  fireEvent.click(button('Refresh latest'));
  await screen.findByText(/Showing stale results/i);
  fireEvent.click(button('Retry'));
  await screen.findByRole('heading', { name: 'Sign in' });
  expect(screen.queryByText('R-0007')).toBeNull();
});

test('History filters apply automatically, retain input focus and wait for a valid date pair', async () => {
  const fetchMock = open();
  await screen.findByText('R-0007');
  expect(screen.queryByRole('button', { name: 'Apply filters' })).toBeNull();
  const status = screen.getByLabelText('Status');
  status.focus();
  fireEvent.change(status, { target: { value: 'COMPLETED' } });
  await waitFor(() => expect(fetchMock.mock.calls.some(([path]) => path.includes('status=COMPLETED'))).toBe(true));
  expect(document.activeElement).toBe(status);
  const before = fetchMock.mock.calls.length;
  const from = screen.getByLabelText('From date'); from.focus();
  fireEvent.change(from, { target: { value: '2025-01-01' } });
  expect(screen.getByText('Enter an end date.')).toBeTruthy();
  expect(fetchMock.mock.calls).toHaveLength(before);
  expect(document.activeElement).toBe(from);
  fireEvent.change(screen.getByLabelText('To date'), { target: { value: '2025-01-02' } });
  await waitFor(() => expect(fetchMock.mock.calls.some(([path]) => path.includes('fromDate=2025-01-01') && path.includes('toDate=2025-01-02'))).toBe(true));
  fireEvent.click(button('Clear filters'));
  await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('/api/v1/customer/history'));
});

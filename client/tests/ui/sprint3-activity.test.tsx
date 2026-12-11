import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../../src/App';

const managerId = '10000000-0000-0000-0000-000000000001';
const targetId = '10000000-0000-0000-0000-000000000002';
const user = { id: managerId, displayName: 'Manager fixture', role: 'MANAGER' };
const item = { id: 'event', action: 'ACCOUNT_CREATED', occurredAt: '2026-12-10T00:00:00Z', actor: { ...user, email: 'manager@example.test' },
  target: { id: targetId, displayName: 'Original target', email: 'target@example.test' }, before: null,
  after: { displayName: 'Original target', email: 'target@example.test', role: 'OPERATOR', isActive: true, deletedAt: null, queueIds: ['queue-r'] } };
const response = (data: unknown) => new Response(JSON.stringify({ data }));
const listing = (items: unknown[] = [item], cursor: string | null = null) => response({ asOf: '2026-12-11T00:00:00Z', items, page: { nextCursor: cursor } });
let role = 'MANAGER'; let fetchMock: ReturnType<typeof vi.fn>;
let read: (path: string, init?: RequestInit) => Promise<Response>;
beforeEach(() => {
  history.replaceState({}, '', '/manager/activity'); role = 'MANAGER';
  read = async () => listing();
  fetchMock = vi.fn(async (path: string, init?: RequestInit) => path.endsWith('/auth/me') ? response({ user: { ...user, role } }) :
    path === '/api/v1/manager/queues' ? response([{ id: 'queue-r', code: 'R' }]) : read(path, init));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const open = () => render(<App />);
const button = (name: string) => screen.getByRole('button', { name });
const activityCalls = () => fetchMock.mock.calls.filter(([path]) => path.startsWith('/api/v1/manager/activity'));

test.each(['CUSTOMER', 'OPERATOR'])('TEST-38 rejects direct activity access and hides the link for %s', async nextRole => {
  role = nextRole; open(); await screen.findByRole('heading', { name: 'Access denied' });
  expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/api/v1/auth/me']);
  fireEvent.click(screen.getByRole('button', { name: /^Account:/ })); expect(screen.queryByRole('link', { name: 'Activity log' })).toBeNull();
});

test('TEST-40 shows event-time identities, readable safe changes and keyboard navigation', async () => {
  open(); await screen.findByRole('heading', { name: 'Account created' });
  expect(screen.getByText('manager@example.test', { selector: 'span' })).toBeTruthy(); expect(screen.getByText('target@example.test', { selector: 'span' })).toBeTruthy();
  expect(screen.getByText('10 Dec 2026').closest('time')?.textContent).toContain('07:00');
  fireEvent.click(screen.getByText('View changes'));
  expect(screen.getByText('New account. No previous values.')).toBeTruthy();
  expect(screen.getByText('Assigned queues').nextElementSibling?.textContent).toContain('R');
  expect(screen.queryByText('passwordHash')).toBeNull();
  expect(fetchMock.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
  expect(activityCalls()[0][1].headers['X-Expected-Account']).toBe(managerId);
  fireEvent.click(screen.getByRole('button', { name: /^Account:/ }));
  expect(screen.getByRole('link', { name: 'Activity log' }).getAttribute('aria-current')).toBe('page');
  screen.getByRole('link', { name: 'My Profile' }).focus();
  fireEvent.keyDown(screen.getByRole('link', { name: 'My Profile' }), { key: 'ArrowDown' });
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Activity log' })));
});

test('TEST-40 target links prefill filters; My actions, action, dates and pagination use scoped queries', async () => {
  history.replaceState({}, '', `/manager/activity?targetUserId=${targetId}`);
  read = async path => path.includes('cursor=') ? listing([]) : listing([item], 'next');
  open(); await screen.findByRole('heading', { name: 'Account created' });
  expect(activityCalls()[0][0]).toContain(`targetUserId=${targetId}`);
  fireEvent.change(screen.getByLabelText('Manager', { exact: true }), { target: { value: 'mine' } });
  fireEvent.change(screen.getByLabelText('Action', { exact: true }), { target: { value: 'ACCOUNT_CREATED' } });
  fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2024-02-29' } });
  fireEvent.change(screen.getByLabelText('To date'), { target: { value: '2024-02-29' } });
  fireEvent.click(button('Apply filters'));
  await waitFor(() => expect(activityCalls().at(-1)?.[0]).toContain(`actorId=${managerId}`));
  await screen.findByRole('heading', { name: 'Account created' }); fireEvent.click(button('Next page'));
  await screen.findByText('No activity matches these filters'); expect(activityCalls().at(-1)?.[0]).toContain('cursor=next');
  fireEvent.click(button('Clear filters'));
  await waitFor(() => expect(activityCalls().at(-1)?.[0]).toBe('/api/v1/manager/activity'));
});

test('TEST-40 validation links errors and prevents invalid UUID/date submissions', async () => {
  open(); await screen.findByRole('heading', { name: 'Account created' });
  fireEvent.change(screen.getByLabelText('Target account ID'), { target: { value: 'bad' } }); fireEvent.click(button('Apply filters'));
  expect(await screen.findByText('Enter a valid account ID.')).toBeTruthy(); expect(activityCalls()).toHaveLength(1);
  expect(document.activeElement).toBe(screen.getByLabelText('Target account ID'));
  fireEvent.change(screen.getByLabelText('Target account ID'), { target: { value: '' } });
  fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2024-02-29' } }); fireEvent.click(button('Apply filters'));
  expect(await screen.findByText('Enter an end date.')).toBeTruthy(); expect(activityCalls()).toHaveLength(1);
});

test('TEST-40 discards delayed filters, retries reads deliberately and clears forbidden results', async () => {
  open(); await screen.findByRole('heading', { name: 'Account created' });
  let finish!: (reply: Response) => void;
  read = path => path.includes('action=PROFILE_UPDATED') ? new Promise(resolve => { finish = resolve; }) : Promise.resolve(listing([]));
  fireEvent.change(screen.getByLabelText('Action', { exact: true }), { target: { value: 'PROFILE_UPDATED' } }); fireEvent.click(button('Apply filters'));
  await waitFor(() => expect(finish).toBeDefined());
  fireEvent.change(screen.getByLabelText('Action', { exact: true }), { target: { value: 'ACCOUNT_DELETED' } }); fireEvent.click(button('Apply filters'));
  await screen.findByText('No activity matches these filters'); await act(async () => finish(listing()));
  expect(screen.queryByText('target@example.test')).toBeNull();
  read = async () => new Response(null, { status: 503 }); fireEvent.click(button('Refresh latest')); await screen.findByText('Unable to load activity.');
  read = async () => listing(); fireEvent.click(button('Retry')); await screen.findByRole('heading', { name: 'Account created' });
  read = async () => new Response(null, { status: 403 }); fireEvent.click(button('Refresh latest'));
  await screen.findByRole('heading', { name: 'Access denied' }); expect(screen.queryByText('target@example.test')).toBeNull();
});

test('TEST-40 auth loss aborts pending private activity and discards late responses', async () => {
  let finish!: (reply: Response) => void; read = () => new Promise(resolve => { finish = resolve; });
  open(); await screen.findByText('Loading activity…');
  const pendingSignal = activityCalls()[0][1].signal;
  fireEvent.click(screen.getByRole('button', { name: /^Account:/ }));
  fetchMock.mockImplementation(async (path: string) => path.endsWith('/auth/logout') ? new Response(null, { status: 204 }) : response({ user }));
  fireEvent.click(button('Log out')); await screen.findByRole('heading', { name: 'Sign in' }); expect(pendingSignal.aborted).toBe(true);
  await act(async () => finish(listing())); expect(screen.queryByText('target@example.test')).toBeNull();
});

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../../src/App';

const identity = { id: 'manager-fixture', displayName: 'Manager', role: 'MANAGER' };
const target = { id: 'customer-fixture', displayName: 'Customer fixture', email: 'customer@example.test', role: 'CUSTOMER', status: 'ACTIVE', createdAt: '2026-12-01T00:00:00Z', deletedAt: null, accountVersion: 4, queues: [] };
const queues = [{ id: 'queue-r', code: 'R' }, { id: 'queue-s', code: 'S' }];
const response = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status });
const listing = (items: unknown[] = [target], cursor: string | null = null) => response({ asOf: '2026-12-10T00:00:00Z', items, page: { nextCursor: cursor } });
let fetchMock: ReturnType<typeof vi.fn>;
let read: (path: string, init?: RequestInit) => Promise<Response>;
let mutate: (path: string, init: RequestInit) => Promise<Response>;
const writes = () => fetchMock.mock.calls.filter(([path, init]) => path.startsWith('/api/v1/manager/') && init.method !== 'GET');
const button = (name: string) => screen.getByRole('button', { name });
async function open() { render(<App />); await screen.findByRole('heading', { name: target.displayName }); }
async function action(name: string) {
  fireEvent.click(button(`Actions for ${target.displayName}`));
  fireEvent.click(within(screen.getByRole('group', { name: `Actions for ${target.displayName}` })).getByRole('button', { name }));
  return await screen.findByRole('dialog');
}
beforeEach(() => {
  history.replaceState({}, '', '/manager/users');
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  read = async path => path === '/api/v1/manager/queues' ? response(queues) : path === `/api/v1/manager/users/${target.id}` ? response(target) : listing();
  mutate = async () => response({ user: target, changed: true });
  fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith('/auth/me')) return response({ user: identity });
    if (init?.method !== 'GET') return mutate(path, init!);
    return read(path, init);
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test.each(['CUSTOMER', 'OPERATOR'])('TEST-24 direct Manager page is forbidden for %s before any private request', async role => {
  fetchMock.mockImplementation(async () => response({ user: { ...identity, role } }));
  render(<App />);
  await screen.findByRole('heading', { name: 'Access denied' });
  expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/api/v1/auth/me']);
});

test('TEST-33 Manager navigation uses Accounts and edit sends only allowed fields with loaded version', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: /^Account:/ }));
  expect(screen.getByRole('link', { name: 'Home' }).getAttribute('href')).toBe('/manager/users');
  expect(screen.getByRole('link', { name: 'My Profile' }).getAttribute('href')).toBe('/account/profile');
  fireEvent.click(screen.getByRole('button', { name: /^Account:/ }));
  const dialog = await action('Edit');
  fireEvent.change(within(dialog).getByLabelText('Display name'), { target: { value: 'Changed Customer' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Edit account' }));
  await screen.findByText('Account updated.');
  const [path, init] = writes()[0];
  expect(path).toBe(`/api/v1/manager/users/${target.id}`); expect(init.method).toBe('PATCH');
  expect(JSON.parse(init.body)).toEqual({ displayName: 'Changed Customer', email: target.email, expectedVersion: 4 });
  expect(init.headers['X-Expected-Account']).toBe(identity.id);
});

test('TEST-33 creates Operators with explicit queue IDs and Customers without assignments; passwords clear after attempts', async () => {
  await open(); fireEvent.click(button('Create account'));
  const dialog = await screen.findByRole('dialog');
  for (const [label, value] of [['Display name', 'New Operator'], ['Email', 'new@example.test'], ['Password', 'Synthetic long password 2026'], ['Confirm password', 'Synthetic long password 2026']]) {
    fireEvent.change(within(dialog).getByLabelText(label, { exact: true }), { target: { value } });
  }
  fireEvent.change(within(dialog).getByLabelText('Role'), { target: { value: 'OPERATOR' } });
  fireEvent.click(within(dialog).getByLabelText('Queue S'));
  mutate = async () => new Response(JSON.stringify({ error: { code: 'VALIDATION_ERROR', details: { fields: { displayName: 'Try another name.' } } } }), { status: 422 });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create account' }));
  await screen.findByText('Try another name.');
  expect(JSON.parse(writes()[0][1].body)).toMatchObject({ role: 'OPERATOR', queueIds: ['queue-r'] });
  expect((within(dialog).getByLabelText('Password', { exact: true }) as HTMLInputElement).value).toBe('');
  expect((within(dialog).getByLabelText('Confirm password', { exact: true }) as HTMLInputElement).value).toBe('');
  fireEvent.change(within(dialog).getByLabelText('Role'), { target: { value: 'CUSTOMER' } });
  for (const label of ['Password', 'Confirm password']) fireEvent.change(within(dialog).getByLabelText(label, { exact: true }), { target: { value: 'Synthetic long password 2026' } });
  mutate = async () => response(target, 201);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create account' }));
  await screen.findByText(/Account created/);
  expect(JSON.parse(writes()[1][1].body).queueIds).toBeUndefined();
});

test('TEST-33 confirmation supports cancellation and single submission; active Customer conflict refreshes without replay', async () => {
  await open();
  const dialog = await action('Delete');
  expect(within(dialog).getByText(/Deletion cannot be undone/)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(writes()).toHaveLength(0);
  const confirm = await action('Deactivate');
  let resolve!: (reply: Response) => void;
  mutate = () => new Promise(done => { resolve = done; });
  const submit = within(confirm).getByRole('button', { name: 'Deactivate account' });
  fireEvent.click(submit); fireEvent.click(submit);
  expect(writes()).toHaveLength(1);
  expect(JSON.parse(writes()[0][1].body)).toEqual({ isActive: false, expectedVersion: 4 });
  await act(async () => resolve(new Response(JSON.stringify({ error: { code: 'CUSTOMER_HAS_ACTIVE_ENTRY' } }), { status: 409 })));
  await screen.findByText(/Resolve this customer’s active queue entry/);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(writes()).toHaveLength(1);
});

test('TEST-34 search/filter/page query changes reset pagination and stale replies cannot replace the current view', async () => {
  await open();
  let late!: (reply: Response) => void;
  read = path => path.includes('/queues') ? Promise.resolve(response(queues)) :
    path.includes('q=old') ? new Promise(resolve => { late = resolve; }) :
    path.includes('cursor=') ? Promise.resolve(listing([])) : Promise.resolve(listing([{ ...target, id: 'new-target', displayName: 'New Operator', role: 'OPERATOR' }], 'next'));
  fireEvent.change(screen.getByLabelText('Name or email'), { target: { value: 'old' } });
  await waitFor(() => expect(late).toBeDefined());
  fireEvent.change(screen.getByLabelText('Name or email'), { target: { value: 'new' } }); fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'OPERATOR' } });
  await screen.findByRole('heading', { name: 'New Operator' });
  await act(async () => late(listing()));
  expect(screen.queryByRole('heading', { name: target.displayName })).toBeNull();
  fireEvent.click(button('Next page'));
  await waitFor(() => expect(fetchMock.mock.calls.some(([path]) => path.includes('q=new') && path.includes('role=OPERATOR') && path.includes('cursor=next'))).toBe(true));
  fireEvent.click(button('Reset'));
  await waitFor(() => expect(fetchMock.mock.calls.some(([path]) => path === '/api/v1/manager/users')).toBe(true));
});

test('Accounts filters apply automatically and Clear cancels pending search without moving focus', async () => {
  await open();
  expect(screen.queryByRole('button', { name: 'Apply filters' })).toBeNull();
  const search = screen.getByLabelText('Name or email');
  search.focus();
  fireEvent.change(search, { target: { value: 'automatic' } });
  await waitFor(() => expect(fetchMock.mock.calls.some(([path]) => path.includes('q=automatic'))).toBe(true));
  expect(document.activeElement).toBe(search);
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'INACTIVE' } });
  await waitFor(() => expect(fetchMock.mock.calls.some(([path]) => path.includes('status=INACTIVE'))).toBe(true));
  fireEvent.change(search, { target: { value: 'cancelled-search' } });
  fireEvent.click(button('Reset'));
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 350)); });
  expect(fetchMock.mock.calls.some(([path]) => path.includes('cancelled-search'))).toBe(false);
});

test('TEST-34 deleted rows are read-only and forbidden responses clear private results', async () => {
  read = async path => path.endsWith('/queues') ? response(queues) : listing([{ ...target, status: 'DELETED' }]);
  await open();
  expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Reactivate' })).toBeNull();
  read = async () => new Response(null, { status: 403 });
  fireEvent.click(button('Refresh accounts'));
  await screen.findByRole('heading', { name: 'Access denied' });
  expect(screen.queryByText(target.email)).toBeNull();
});

 test('Account action menu supports Escape, activity navigation and focus restoration after cancellation', async () => {
  await open();
  const trigger = button(`Actions for ${target.displayName}`);
  fireEvent.click(trigger);
  expect(screen.getByRole('link', { name: 'View account activity' }).getAttribute('href')).toBe(`/manager/activity?targetUserId=${target.id}`);
  fireEvent.keyDown(trigger, { key: 'Escape' });
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(trigger);
  await action('Edit');
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  expect(document.activeElement).toBe(trigger);
 });

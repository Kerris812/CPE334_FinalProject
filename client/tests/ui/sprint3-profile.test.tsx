import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../../src/App';

const user = { id: 'test-id', displayName: 'Profile Fixture', role: 'CUSTOMER' };
const initial = { ...user, email: 'profile@example.test', accountVersion: 0 };
const endpoint = '/api/v1/account/profile';
const passwordEndpoint = '/api/v1/account/password';
const response = (status: number, data?: unknown, headers?: HeadersInit) =>
  new Response(data === undefined ? null : JSON.stringify(data), { status, headers });
let fetchMock: ReturnType<typeof vi.fn>;
let current = initial;
let identity = user;
let passwordResponse: () => Promise<Response>;
let profileResponse: (() => Promise<Response>) | undefined;
const requests = (path: string, method: string) => fetchMock.mock.calls.filter(([url, init]) => url === path && init?.method === method);
const control = (name: string) => screen.getByLabelText<HTMLInputElement>(name, { exact: true });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const newPassword = '  browser-test-fixture 🐱  ';
function fillPasswords() {
  if (!screen.queryByLabelText('Current password', { exact: true })) fireEvent.click(screen.getByRole('button', { name: /^Change password/ }));
  for (const [label, value] of [['Current password', 'old'], ['New password', newPassword], ['Confirm new password', newPassword]]) {
    fireEvent.change(control(label), { target: { value } });
  }
}
async function profile() { render(<App />); await screen.findByRole('heading', { name: 'My Profile' }); await screen.findByLabelText('Display name'); }

beforeEach(() => {
  history.replaceState({}, '', '/account/profile');
  current = initial;
  identity = user;
  profileResponse = undefined;
  passwordResponse = async () => response(204);
  fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith('/auth/me')) return response(200, { data: { user: identity } });
    if (path === endpoint && init?.method === 'PATCH') {
      if (profileResponse) return profileResponse();
      const { displayName } = JSON.parse(String(init.body));
      current = { ...current, displayName, accountVersion: current.accountVersion + 1 };
      identity = { ...identity, displayName };
      return response(200, { data: { profile: current, changed: true } });
    }
    if (path === endpoint) return response(200, { data: current });
    if (path === passwordEndpoint) return passwordResponse();
    return response(200, { data: [] });
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test.each(['CUSTOMER', 'OPERATOR', 'MANAGER'])('S3-ACC-TEST-08 %s has profile navigation and read-only identity fields', async role => {
  identity = { ...user, role };
  current = { ...initial, role };
  await profile();
  expect(screen.queryByRole('link', { name: /^My Profile$/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^Account:/ }));
  const link = screen.getByRole('link', { name: /^My Profile$/ });
  expect(link.getAttribute('href')).toBe('/account/profile');
  expect(link.getAttribute('aria-current')).toBe('page');
  const destination = { CUSTOMER: '/queues', OPERATOR: '/operator/desk', MANAGER: '/account/profile' }[role];
  const homeLink = screen.getByRole('link', { name: /^Home$/ });
  expect(homeLink.getAttribute('href')).toBe(destination);
  expect(homeLink.hasAttribute('aria-current')).toBe(false);
  expect(screen.getByRole('link', { name: /Nai Cha Restaurant Queue/ }).getAttribute('href')).toBe(destination);
  const label = role[0] + role.slice(1).toLowerCase();
  expect(screen.getByRole('button', { name: new RegExp(`, ${label}$`) })).toBeTruthy();
  expect(screen.getByText(label, { selector: '.profile-role-badge' })).toBeTruthy();
  expect(screen.getByText(label, { selector: '.profile-identity dd' })).toBeTruthy();
  expect(screen.getByText(initial.email)).toBeTruthy();
  expect(screen.queryByRole('textbox', { name: 'Email' })).toBeNull();
  expect(screen.queryByRole('combobox')).toBeNull();
});

test('S3-ACC-TEST-09 saves only name and version and refreshes the header', async () => {
  await profile();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save changes' }).disabled).toBe(true);
  fireEvent.change(control('Display name'), { target: { value: '  Fresh Display  ' } });
  click('Save changes');
  await screen.findByText('Profile saved.');
  expect(document.querySelector('.app-header')?.textContent).toContain('Fresh Display');
  expect(requests('/api/v1/auth/me', 'GET')).toHaveLength(2);
  expect(JSON.parse(requests(endpoint, 'PATCH')[0][1].body)).toEqual({ displayName: 'Fresh Display', expectedVersion: 0 });
});

test('S3-ACC-TEST-10 retains an unsaved draft after a committed edit elsewhere', async () => {
  await profile();
  profileResponse = async () => {
    current = { ...current, displayName: 'Elsewhere', accountVersion: 2 };
    return response(409, { error: { code: 'ACCOUNT_CHANGED' } });
  };
  fireEvent.change(control('Display name'), { target: { value: 'Unsaved edit' } });
  click('Save changes');
  await screen.findByText(/unsaved/i);
  await waitFor(() => expect(requests(endpoint, 'GET')).toHaveLength(2));
  expect(control('Display name').value).toBe('Unsaved edit');
  expect(requests(endpoint, 'PATCH')).toHaveLength(1);
  profileResponse = undefined;
  click('Save changes');
  await screen.findByText('Profile saved.');
  expect(JSON.parse(requests(endpoint, 'PATCH')[1][1].body).expectedVersion).toBe(2);
});

test('S3-ACC-TEST-11 rejects pasted line breaks in new passwords without applying the paste', async () => {
  await profile();
  fireEvent.click(screen.getByRole('button', { name: /^Change password/ }));
  const accepted = fireEvent.paste(control('New password'), { clipboardData: { getData: () => 'valid-looking\nvalue' } });
  expect(accepted).toBe(false);
  expect(screen.getByRole('alert').textContent).toMatch(/line break/i);
  expect(requests(passwordEndpoint, 'POST')).toHaveLength(0);
});

test('Issue #23 registration rejects pasted CR/LF before the browser can strip it', async () => {
  history.replaceState({}, '', '/register');
  fetchMock.mockResolvedValueOnce(response(401));
  render(<App />);
  const field = await screen.findByLabelText('Password', { exact: true });
  expect(fireEvent.paste(field, { clipboardData: { getData: () => 'valid-looking\r\nvalue' } })).toBe(false);
  expect(screen.getByRole('alert').textContent).toMatch(/line break/i);
});

test('S3-ACC-TEST-12 changes password once, clears private UI and requires fresh sign-in', async () => {
  let release!: (result: Response) => void;
  passwordResponse = () => new Promise(resolve => { release = resolve; });
  await profile();
  fillPasswords();
  const form = control('New password').form!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(requests(passwordEndpoint, 'POST')).toHaveLength(1);
  release(response(204));
  await screen.findByText('Password changed. Please sign in again.');
  expect(location.pathname).toBe('/login');
  expect(screen.queryByText(initial.email)).toBeNull();
  expect(screen.getByLabelText<HTMLInputElement>('Password', { exact: true }).value).toBe('');
});

test.each([422, 429, 503])('S3-ACC-TEST-14 gives safe feedback for %s and clears all secrets', async status => {
  const code = status === 422 ? 'CURRENT_PASSWORD_INVALID' : status === 429 ? 'RATE_LIMITED' : 'SERVICE_UNAVAILABLE';
  passwordResponse = async () => response(status, { error: { code, details: { fields: { currentPassword: 'diagnostic' } } } }, { 'Retry-After': '90' });
  await profile();
  fillPasswords();
  click('Update password');
  await screen.findByText(status === 422 ? /current password is incorrect/i : status === 429 ? /try again in/i : /temporarily unavailable/i);
  for (const name of ['Current password', 'New password', 'Confirm new password']) expect(control(name).value).toBe('');
  expect(screen.getByText(initial.email)).toBeTruthy();
  expect(requests(passwordEndpoint, 'POST')).toHaveLength(1);
});

test('S3-ACC-TEST-14 checks session once after an uncertain response without replay', async () => {
  await profile();
  passwordResponse = () => Promise.reject(new Error('offline'));
  fillPasswords();
  const before = requests('/api/v1/auth/me', 'GET').length;
  fetchMock.mockImplementationOnce(() => passwordResponse()).mockResolvedValueOnce(response(401));
  click('Update password');
  await screen.findByText('Please sign in again.');
  expect(requests(passwordEndpoint, 'POST')).toHaveLength(1);
  expect(requests('/api/v1/auth/me', 'GET').length).toBe(before + 1);
});

test('account disclosure closes on Escape and outside pointer input', async () => {
  await profile();
  const trigger = screen.getByRole('button', { name: /^Account:/ });
  fireEvent.click(trigger);
  const link = screen.getByRole('link', { name: /^My Profile$/ });
  link.focus();
  fireEvent.keyDown(link, { key: 'Escape' });
  expect(document.activeElement).toBe(trigger);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(trigger);
  fireEvent.pointerDown(screen.getByRole('heading', { name: 'My Profile' }));
  expect(screen.queryByRole('button', { name: 'Log out' })).toBeNull();
});

test('password disclosure starts closed and Cancel clears fields and visibility', async () => {
  await profile();
  const disclosure = screen.getByRole('button', { name: /^Change password/ });
  expect(disclosure.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByLabelText('New password', { exact: true })).toBeNull();
  fillPasswords();
  click('Show new password');
  expect(control('New password').type).toBe('text');
  click('Cancel');
  expect(document.activeElement).toBe(disclosure);
  expect(screen.queryByLabelText('New password', { exact: true })).toBeNull();
  fireEvent.click(disclosure);
  for (const label of ['Current password', 'New password', 'Confirm new password']) {
    expect(control(label).value).toBe('');
    expect(control(label).type).toBe('password');
  }
  expect(requests(passwordEndpoint, 'POST')).toHaveLength(0);
});

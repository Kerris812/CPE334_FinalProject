import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../../src/App';

const endpoint = '/api/v1/auth/register';
const confirmation = 'Account created. Please sign in.';
const password = '  🐱 registration fixture  ';
const email = 'Customer@Example.test';
const response = (status: number, body?: unknown, headers?: HeadersInit) => new Response(
  body === undefined ? null : JSON.stringify(body), { status, headers },
);
const errorResponse = (status: number, code: string, fields?: Record<string, string>, headers?: HeadersInit) =>
  response(status, { error: { code, details: { fields } } }, headers);
const user = { id: 'customer-test', displayName: 'New Customer', role: 'CUSTOMER' };
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.history.replaceState({}, '', '/register');
  window.localStorage.clear();
  window.sessionStorage.clear();
  fetchMock = vi.fn(async (path: string) => {
    if (path.endsWith('/auth/me')) return errorResponse(401, 'UNAUTHENTICATED');
    if (path.endsWith('/operator/dashboard')) return response(200, { data: { asOf: new Date().toISOString(), queues: [], counters: [] } });
    if (path.endsWith('/entries/latest')) return response(200, { data: null });
    return response(200, { data: [] });
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label, { exact: true });
const submit = () => screen.getByRole<HTMLButtonElement>('button', { name: /^Create account$/ });
const writes = () => fetchMock.mock.calls.filter(([url]) => url === endpoint);
function fill(values: Record<string, string> = {}) {
  for (const [label, value] of Object.entries({
    'Display name': '  New Customer  ', Email: email, Password: password, 'Confirm password': password, ...values,
  })) fireEvent.change(field(label), { target: { value } });
}
async function start() {
  render(<App />);
  await screen.findByRole('heading', { name: 'Create account' });
}
function expectCleared() {
  expect(field('Password').value).toBe('');
  expect(field('Confirm password').value).toBe('');
  expect(field('Password').type).toBe('password');
  expect(field('Confirm password').type).toBe('password');
  expect(field('Display name').value).toBe('  New Customer  ');
  expect(field('Email').value).toBe(email);
}

test('F15-06 links Sign in to registration and keeps an anonymous direct route through restore', async () => {
  window.history.replaceState({}, '', '/login');
  const login = render(<App />);
  const link = await screen.findByRole('link', { name: 'Create account' });
  expect(link.getAttribute('href')).toBe('/register');
  fireEvent.click(link);
  await screen.findByRole('heading', { name: 'Create account' });
  expect(window.location.pathname).toBe('/register');
  login.unmount();
  let finish!: (result: Response) => void;
  fetchMock.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
  render(<App />);
  expect(screen.getByRole('status').textContent).toContain('Restoring');
  finish(errorResponse(401, 'UNAUTHENTICATED'));
  await screen.findByRole('heading', { name: 'Create account' });
  expect(window.location.pathname).toBe('/register');
  expect(screen.getByRole('link', { name: 'View public board' }).getAttribute('href')).toBe('/board');
  expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login');
});

test.each([['CUSTOMER', '/queues'], ['OPERATOR', '/operator/desk']])('F15-06 restores %s directly to %s from registration', async (role, path) => {
  fetchMock.mockResolvedValueOnce(response(200, { data: { user: { ...user, role } } }));
  render(<App />);
  await waitFor(() => expect(window.location.pathname).toBe(path));
  expect(screen.queryByRole('heading', { name: 'Create account' })).toBeNull();
  expect(writes()).toHaveLength(0);
});

test('F15-06 exposes labelled registration fields and independent visibility controls', async () => {
  await start();
  for (const [label, autocomplete] of [['Display name', 'name'], ['Email', 'email'], ['Password', 'new-password'], ['Confirm password', 'new-password']]) {
    expect(field(label).autocomplete).toBe(autocomplete);
    expect(field(label).value).toBe('');
  }
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.queryByRole('radio')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
  expect(field('Password').type).toBe('text');
  expect(field('Confirm password').type).toBe('password');
  fireEvent.click(screen.getByRole('button', { name: 'Show confirmation' }));
  expect(field('Confirm password').type).toBe('text');
  expect(screen.getByRole('button', { name: 'Hide confirmation' }).getAttribute('aria-pressed')).toBe('true');
});

test('F15-06 validates Unicode, email length, confirmation and both password limits before POST', async () => {
  await start();
  for (const [label, value] of [
    ['Display name', '🐱'.repeat(101)], ['Display name', 'A\u2028B'], ['Display name', '   '],
    ['Email', 'bad-email'], ['Email', 'a'.repeat(243) + '@example.test'],
    ['Password', '🐱'.repeat(14)], ['Password', '🐱'.repeat(129)], ['Password', 'a'.repeat(257)],
    ['Confirm password', 'mismatch'],
  ]) {
    fill({ [label]: value, ...(label === 'Password' ? { 'Confirm password': value } : {}) });
    fireEvent.click(submit());
    expect(field(label).getAttribute('aria-invalid')).toBe('true');
    const ids = field(label).getAttribute('aria-describedby')?.split(' ') ?? [];
    expect(ids.some(id => document.getElementById(id)?.getAttribute('role') === 'alert')).toBe(true);
    expect(document.activeElement).toBe(field(label));
    expect(field('Password').value).toBe('');
    expect(field('Confirm password').value).toBe('');
  }
  expect(writes()).toHaveLength(0);
});

test('F15-06 submits once, preserves exact Unicode credentials and shows a one-time 201 notice', async () => {
  await start();
  const displayName = '界'.repeat(100);
  const email = 'A'.repeat(241) + '@Example.test';
  fill({ 'Display name': ` ${displayName} `, Email: email });
  let finish!: (result: Response) => void;
  fetchMock.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
  const form = submit().form!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(writes()).toHaveLength(1);
  expect(JSON.parse(writes()[0][1].body)).toEqual({ displayName, email: email.toLowerCase(), password, confirmPassword: password });
  expect(screen.queryByText(confirmation)).toBeNull();
  finish(response(201, { data: { user } }));
  await screen.findByText(confirmation);
  expect(window.location.pathname).toBe('/login');
  expect(field('Password').value).toBe('');
  fireEvent.click(screen.getByRole('link', { name: 'Create account' }));
  fireEvent.click(screen.getByRole('link', { name: 'Sign in' }));
  expect(screen.queryByText(confirmation)).toBeNull();
});

test.each([[409, 'EMAIL_UNAVAILABLE'], [422, 'VALIDATION_ERROR']])('F15-06 handles %s with linked feedback, email focus and clean secrets', async (status, code) => {
  await start();
  fill();
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
  fetchMock.mockResolvedValueOnce(errorResponse(status, code, { email: 'Diagnostic text is private.' }));
  fireEvent.click(submit());
  await waitFor(() => expect(field('Email').getAttribute('aria-invalid')).toBe('true'));
  expect(document.activeElement).toBe(field('Email'));
  expect(document.getElementById(field('Email').getAttribute('aria-describedby')!)?.textContent).toMatch(/email/i);
  expect(screen.queryByText(/Diagnostic text is private/)).toBeNull();
  expectCleared();
});

test('F15-06 honors Retry-After, clears secrets and never automatically retries', async () => {
  await start();
  fill();
  fetchMock.mockResolvedValueOnce(errorResponse(429, 'RATE_LIMITED', undefined, { 'Retry-After': '1' }));
  fireEvent.click(submit());
  await screen.findByText(/try again in 1 second/i);
  expectCleared();
  expect(submit().disabled).toBe(true);
  fireEvent.submit(submit().form!);
  expect(writes()).toHaveLength(1);
  fireEvent.click(screen.getByRole('link', { name: 'Sign in' }));
  fireEvent.click(screen.getByRole('link', { name: 'Create account' }));
  expect(submit().disabled).toBe(true);
  await waitFor(() => expect(submit().disabled).toBe(false), { timeout: 2500 });
  expect(writes()).toHaveLength(1);
  expect(screen.queryByText(confirmation)).toBeNull();
});

test('F15-06 handles 503 with a deliberate retry', async () => {
  await start();
  fill();
  fetchMock.mockResolvedValueOnce(errorResponse(503, 'SERVICE_UNAVAILABLE'));
  fireEvent.click(submit());
  await screen.findByText(/temporarily unavailable/i);
  expectCleared();
  expect(writes()).toHaveLength(1);
  fill();
  fetchMock.mockResolvedValueOnce(response(201, { data: { user } }));
  fireEvent.click(submit());
  await screen.findByText(confirmation);
  expect(writes()).toHaveLength(2);
});

test.each(['offline', 'unexpected status'])('F15-06 treats %s as uncertain without replay or credential persistence', async condition => {
  await start();
  const logged = (['log', 'info', 'warn', 'error'] as const).map(level => vi.spyOn(console, level).mockImplementation(() => {}));
  fill();
  if (condition === 'offline') fetchMock.mockRejectedValueOnce(new Error(password));
  else fetchMock.mockResolvedValueOnce(response(200, { data: { user } }));
  fireEvent.click(submit());
  await screen.findByText(/try signing in/i);
  expect(writes()).toHaveLength(1);
  expectCleared();
  expect(window.location.pathname).toBe('/register');
  expect(window.location.search).toBe('');
  expect(window.location.hash).toBe('');
  expect(window.localStorage.length).toBe(0);
  expect(window.sessionStorage.length).toBe(0);
  expect(JSON.stringify(logged.map(spy => spy.mock.calls)).includes(password)).toBe(false);
  expect(screen.queryByText(confirmation)).toBeNull();
});

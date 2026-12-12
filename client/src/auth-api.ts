import { HttpError, requestData } from './api-client';
export interface User {
  id: string;
  displayName: string;
  role: 'CUSTOMER' | 'OPERATOR' | 'MANAGER';
}
export const roleLabel: Record<User['role'], string> = { CUSTOMER: 'Customer', OPERATOR: 'Operator', MANAGER: 'Manager' };
export class AuthError extends Error {
  constructor(public status: number, public fields: Record<string, string> = {}) {
    super(status === 401 ? 'Invalid email or password.' : 'Unable to connect. Please try again.');
  }
}
export async function authRequest(path: string, body?: { email: string; password: string } | Record<string, never>): Promise<User | null> {
  try { return (await requestData<{ user: User }>(`/auth/${path}`, body))?.user ?? null; }
  catch (error) { if (error instanceof HttpError) throw new AuthError(error.status, error.fields); throw error; }
}

export function home(user: User) {
  switch (user.role) {
    case 'CUSTOMER': return '/queues';
    case 'OPERATOR': return '/operator/desk';
    case 'MANAGER': return '/manager/users';
    default: return '/login';
  }
}

export const isUnauthenticated = (error: unknown) => error instanceof AuthError && error.status === 401;

/** Navigation follows the server-authenticated identity; backend guards remain authoritative. */
export const isPublicBoard = (path: string) => /^\/board(?:\/[^/]+)?\/?$/.test(path);
export function routeAccess(user: User, path: string): 'allowed' | 'forbidden' | 'missing' {
  if (isPublicBoard(path) || path === '/account/profile') return 'allowed';
  if (path === '/queues' || path === '/my-queue' || path === '/customer/history') return user.role === 'CUSTOMER' ? 'allowed' : 'forbidden';
  if (path === '/operator' || path.startsWith('/operator/')) return user.role === 'OPERATOR' ? 'allowed' : 'forbidden';
  if (path === '/manager/users' || path === '/manager/activity') return user.role === 'MANAGER' ? 'allowed' : 'forbidden';
  return 'missing';
}

export class HttpError extends Error {
  constructor(public status: number, public code: string, public fields: Record<string, string> = {}, public eligibleAt?: string, public retryAfter?: number) { super(code); }
}

export const sessionChangeKey = 'nai-cha:session-changed';

// The App owns the lifetime of this binding. Requests started by an obsolete
// private screen cannot apply responses after that binding has been replaced.
let privateAccount: { id: string | null } | undefined;
export function bindPrivateAccount(id?: string | null) {
  privateAccount = id === undefined ? undefined : { id };
}

function signalSessionChange() {
  try {
    window.localStorage.setItem(sessionChangeKey, 'changed');
    window.localStorage.removeItem(sessionChangeKey);
  } catch {
    // Browsers that block storage still revalidate on return and bind each read.
  }
}

export async function requestData<T>(path: string, body?: unknown, { signal, expectedStatus, method }: { signal?: AbortSignal; expectedStatus?: number; method?: 'PATCH' | 'DELETE' } = {}): Promise<T | null> {
  const privatePath = /^\/(?:account|customer|operator|queues|manager)(?:[/?]|$)/.test(path) || path === '/auth/logout';
  const account = privatePath ? privateAccount : undefined;
  const assertCurrent = () => {
    if (account && (!account.id || account !== privateAccount)) {
      throw new DOMException('Private account changed.', 'AbortError');
    }
  };
  assertCurrent();
  const headers = {
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...(account?.id ? { 'X-Expected-Account': account.id } : {}),
  };
  const response = await fetch(`/api/v1${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'), credentials: 'same-origin', cache: 'no-store',
    ...(signal ? { signal } : {}),
    ...(Object.keys(headers).length ? { headers } : {}),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if ((path === '/auth/login' && response.status === 200) ||
      (['/auth/logout', '/account/password'].includes(path) && response.status === 204)) signalSessionChange();
  assertCurrent();
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    assertCurrent();
    const delay = response.status === 429 ? response.headers?.get('Retry-After') : null;
    const seconds = delay && /^[1-9]\d*$/.test(delay) ? Number(delay) : NaN;
    const retryAfter = Number.isSafeInteger(seconds) ? seconds : undefined;
    throw new HttpError(response.status, payload?.error?.code ?? 'CONNECTION_ERROR', payload?.error?.details?.fields ?? {}, payload?.error?.details?.eligibleAt, retryAfter);
  }
  if (expectedStatus !== undefined && response.status !== expectedStatus) throw new Error('Unexpected response status.');
  if (response.status === 204) return null;
  const payload = await response.json();
  assertCurrent();
  return payload.data;
}

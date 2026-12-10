export class HttpError extends Error {
  constructor(public status: number, public code: string, public fields: Record<string, string> = {}, public eligibleAt?: string, public retryAfter?: number) { super(code); }
}
export async function requestData<T>(path: string, body?: unknown, { signal, expectedStatus, method }: { signal?: AbortSignal; expectedStatus?: number; method?: 'PATCH' } = {}): Promise<T | null> {
  const response = await fetch(`/api/v1${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'), credentials: 'same-origin', cache: 'no-store',
    ...(signal ? { signal } : {}),
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const delay = response.status === 429 ? response.headers?.get('Retry-After') : null;
    const seconds = delay && /^[1-9]\d*$/.test(delay) ? Number(delay) : NaN;
    const retryAfter = Number.isSafeInteger(seconds) ? seconds : undefined;
    throw new HttpError(response.status, payload?.error?.code ?? 'CONNECTION_ERROR', payload?.error?.details?.fields ?? {}, payload?.error?.details?.eligibleAt, retryAfter);
  }
  if (expectedStatus !== undefined && response.status !== expectedStatus) throw new Error('Unexpected response status.');
  if (response.status === 204) return null;
  return (await response.json()).data;
}

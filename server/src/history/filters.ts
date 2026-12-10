import { createHash } from 'node:crypto';
import { ApiError } from '../http/errors.js';

const day = 86400000;
const bangkokOffset = 7 * 3600000;
export const outcomes = ['COMPLETED', 'CANCELLED', 'NO_SHOW'] as const;
export type Outcome = typeof outcomes[number];

function invalid(fields: Record<string, string>): never {
  throw new ApiError(422, 'VALIDATION_ERROR', 'Check the history filters and try again.', { fields });
}

function calendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return NaN;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? +date : NaN;
}

const kind = 'customer-history';
interface Cursor {
  v: 1;
  kind: typeof kind;
  filtersHash: string;
  lastAt: string;
  lastId: string;
}

function readCursor(raw: string, filtersHash: string): Cursor {
  try {
    if (!/^[A-Za-z0-9_-]{1,2048}$/.test(raw)) throw new Error();
    const bytes = Buffer.from(raw, 'base64url');
    if (bytes.toString('base64url') !== raw) throw new Error();
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!value || Object.keys(value).sort().join(',') !== 'filtersHash,kind,lastAt,lastId,v' ||
        value.v !== 1 || value.kind !== kind || value.filtersHash !== filtersHash ||
        typeof value.lastId !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value.lastId) ||
        typeof value.lastAt !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?Z$/.test(value.lastAt) ||
        !Number.isFinite(calendarDate(value.lastAt.slice(0, 10)))) throw new Error();
    return value;
  } catch {
    return invalid({ cursor: 'Use a valid cursor for these history filters.' });
  }
}

export function encodeCursor(filtersHash: string, lastAt: string, lastId: string) {
  const cursor: Cursor = { v: 1, kind, filtersHash, lastAt, lastId };
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function historyFilters(query: Record<string, unknown>, customerId: string, now: Date) {
  const fields = Object.create(null) as Record<string, string>;
  for (const [key, value] of Object.entries(query)) {
    if (!['status', 'fromDate', 'toDate', 'limit', 'cursor'].includes(key)) fields[key] = 'Unknown query parameter.';
    else if (typeof value !== 'string') fields[key] = 'Supply this parameter only once.';
  }
  if (Object.keys(fields).length) invalid(fields);
  const { status = null, fromDate = null, toDate = null, limit = '25', cursor } = query as Record<string, string | undefined>;
  const from = fromDate === null ? NaN : calendarDate(fromDate);
  const to = toDate === null ? NaN : calendarDate(toDate);
  const today = new Date(+now + bangkokOffset).toISOString().slice(0, 10);
  if (status !== null && !outcomes.includes(status as Outcome)) fields.status = 'Choose a terminal outcome.';
  if (!/^(?:[1-9]\d?|100)$/.test(limit)) fields.limit = 'Use an integer from 1 to 100.';
  if (fromDate === null && toDate !== null) fields.fromDate = 'Enter a start date.';
  if (toDate === null && fromDate !== null) fields.toDate = 'Enter an end date.';
  for (const [key, value, time] of [['fromDate', fromDate, from], ['toDate', toDate, to]] as const) {
    if (value === null) continue;
    if (!/^20/.test(value) || !Number.isFinite(time)) fields[key] = 'Enter a valid date from 2000 to 2099.';
    else if (value > today) fields[key] = 'Enter a date no later than today in Bangkok.';
  }
  if (from > to) fields.toDate ??= 'End date must be on or after start date.';
  if (to - from >= 366 * day) fields.toDate ??= 'Choose at most 366 calendar days.';
  if (Object.keys(fields).length) invalid(fields);
  const filtersHash = createHash('sha256').update(JSON.stringify({ customerId, status, fromDate, toDate })).digest('hex');
  return {
    filters: {
      fromDate, toDate, timezone: 'Asia/Bangkok', status: status as Outcome | null,
      startInclusive: fromDate === null ? null : new Date(from - bangkokOffset).toISOString(),
      endExclusive: toDate === null ? null : new Date(to + day - bangkokOffset).toISOString(),
    },
    limit: Number(limit),
    filtersHash,
    cursor: cursor === undefined ? null : readCursor(cursor, filtersHash),
  };
}
